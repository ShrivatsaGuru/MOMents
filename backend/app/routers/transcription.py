from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from deepgram import (
    DeepgramClient,
    LiveTranscriptionEvents,
    LiveOptions,
)
import json
import asyncio
from .. import models
from ..database import get_db
from ..services.gemini_service import gemini_service
from ..services.email_service import email_service
import os
from dotenv import load_dotenv

load_dotenv()

router = APIRouter(prefix="/api/transcription", tags=["transcription"])

DEEPGRAM_API_KEY = os.getenv("DEEPGRAM_API_KEY")

@router.websocket("/live/{meeting_id}")
async def live_transcription(websocket: WebSocket, meeting_id: int):
    """WebSocket endpoint for live meeting transcription"""
    await websocket.accept()

    print(f"\n{'='*60}")
    print(f"WebSocket connection accepted for meeting {meeting_id}")
    print(f"{'='*60}\n")

    # Get database session
    db = next(get_db())
    meeting = db.query(models.Meeting).filter(models.Meeting.id == meeting_id).first()

    if not meeting:
        await websocket.send_json({"error": "Meeting not found"})
        await websocket.close()
        db.close()
        return

    # Update meeting status
    meeting.is_live_recording = True
    meeting.status = "in_progress"
    db.commit()
    print(f"✓ Meeting {meeting_id} status updated to in_progress")

    # Collection for transcripts
    full_transcript = []

    # Thread-safe list for messages from Deepgram callbacks
    from threading import Lock
    message_list = []
    message_lock = Lock()

    try:
        # Create Deepgram client
        print("✓ Creating Deepgram client...")
        deepgram = DeepgramClient(DEEPGRAM_API_KEY)

        # Create a live websocket connection
        print("✓ Creating Deepgram live connection...")
        dg_connection = deepgram.listen.live.v("1")

        print("✓ Setting up Deepgram event handlers...")

        # Define event handlers - these are SYNCHRONOUS callbacks running in Deepgram's thread
        def on_open(self, open_event, **kwargs):
            print(f"\n{'*'*60}")
            print(f"🎤 DEEPGRAM CONNECTION OPENED!")
            print(f"{'*'*60}\n")
            with message_lock:
                message_list.append({"type": "status", "message": "Listening"})

        def on_message(self, result, **kwargs):
            try:
                sentence = result.channel.alternatives[0].transcript

                if len(sentence) > 0:
                    is_final = result.is_final
                    print(f"\n📝 Deepgram transcript: '{sentence}' (final: {is_final})")

                    # Add to full transcript if final
                    if is_final:
                        full_transcript.append(sentence)
                        print(f"✓ Added to transcript. Total sentences: {len(full_transcript)}\n")

                    # Add message to thread-safe list
                    with message_lock:
                        message_list.append({
                            "type": "transcript",
                            "text": sentence,
                            "is_final": is_final
                        })
            except Exception as e:
                print(f"❌ Error in on_message: {e}")
                import traceback
                traceback.print_exc()

        def on_error(self, error, **kwargs):
            print(f"\n❌ DEEPGRAM ERROR: {error}\n")
            with message_lock:
                message_list.append({
                    "type": "error",
                    "message": str(error)
                })

        def on_close(self, close_event, **kwargs):
            print(f"\n🔌 Deepgram connection closed\n")

        # Register event handlers
        dg_connection.on(LiveTranscriptionEvents.Open, on_open)
        dg_connection.on(LiveTranscriptionEvents.Transcript, on_message)
        dg_connection.on(LiveTranscriptionEvents.Error, on_error)
        dg_connection.on(LiveTranscriptionEvents.Close, on_close)

        # Configure Deepgram options
        # Browser sends WebM container with Opus codec - Deepgram auto-detects format
        print("✓ Configuring Deepgram options...")
        options = LiveOptions(
            model="nova-2",
            punctuate=True,
            language="en-US",
            interim_results=True,
            smart_format=True,
        )

        print(f"   Model: nova-2")
        print(f"   Format: WebM/Opus (auto-detected)")
        print(f"   Interim results: True")
        print(f"   Smart format: True")

        # Start Deepgram connection
        print("\n🚀 Starting Deepgram connection...")
        start_result = dg_connection.start(options)
        if start_result is False:
            raise Exception("Failed to connect to Deepgram")

        print("✓ Deepgram connection started successfully!")
        await websocket.send_json({"type": "status", "message": "Recording started, speak now!"})

        # Give Deepgram a moment to fully establish connection
        await asyncio.sleep(1)

        print("\n⏺️  RECORDING NOW - SPEAK INTO YOUR MICROPHONE!\n")

        # Create tasks for both receiving audio and processing Deepgram messages
        stop_requested = False

        async def receive_audio():
            """Receive audio from browser and send to Deepgram"""
            nonlocal stop_requested
            try:
                while not stop_requested:
                    data = await websocket.receive()

                    if "bytes" in data:
                        # Forward audio bytes to Deepgram
                        audio_data = data["bytes"]
                        if len(audio_data) > 0:
                            print(f"📤 Sending {len(audio_data)} bytes to Deepgram")
                            dg_connection.send(audio_data)

                    elif "text" in data:
                        message = json.loads(data["text"])
                        if message.get("type") == "stop":
                            print("\n⏹️  Stop recording signal received\n")
                            stop_requested = True
                            break

            except WebSocketDisconnect:
                print("🔌 Client disconnected")
                stop_requested = True
            except Exception as e:
                print(f"❌ Error receiving data: {e}")
                import traceback
                traceback.print_exc()
                stop_requested = True

        async def process_deepgram_messages():
            """Process messages from Deepgram thread-safe list and send to frontend"""
            nonlocal stop_requested
            try:
                while not stop_requested:
                    # Check for new messages in thread-safe list
                    messages_to_send = []
                    with message_lock:
                        if len(message_list) > 0:
                            messages_to_send = message_list.copy()
                            message_list.clear()

                    # Send all pending messages to frontend
                    for msg in messages_to_send:
                        try:
                            await websocket.send_json(msg)
                        except Exception as e:
                            print(f"❌ Error sending message to frontend: {e}")

                    # Small delay to avoid busy-waiting
                    await asyncio.sleep(0.05)
            except Exception as e:
                print(f"❌ Error processing Deepgram messages: {e}")

        # Run both tasks concurrently
        await asyncio.gather(
            receive_audio(),
            process_deepgram_messages()
        )

        # Small delay to let final audio packets process
        print("\n⏳ Waiting for final audio to process...")
        await asyncio.sleep(1)

        # Finish Deepgram connection gracefully
        print("📤 Finishing Deepgram connection...")
        dg_connection.finish()

        # Wait for final transcripts from Deepgram
        print("⏳ Waiting for final transcripts from Deepgram...")
        await asyncio.sleep(4)

        # Send any remaining messages to frontend
        with message_lock:
            for msg in message_list:
                try:
                    await websocket.send_json(msg)
                except:
                    pass
            message_list.clear()

        # Combine full transcript
        raw_transcript = " ".join(full_transcript)
        print(f"\n{'='*60}")
        print(f"📋 FINAL TRANSCRIPT")
        print(f"{'='*60}")
        print(f"Sentences captured: {len(full_transcript)}")
        print(f"Total characters: {len(raw_transcript)}")
        if len(raw_transcript) > 0:
            print(f"Preview: {raw_transcript[:150]}...")
        print(f"{'='*60}\n")

        if not raw_transcript or len(raw_transcript.strip()) == 0:
            error_msg = "No transcript was captured. Please make sure you spoke clearly and your microphone is working."
            print(f"❌ {error_msg}")
            await websocket.send_json({
                "type": "error",
                "message": error_msg
            })
            meeting.status = "failed"
            db.commit()
            await websocket.close()
            db.close()
            return

        # Notify frontend that we're processing
        await websocket.send_json({
            "type": "status",
            "message": "Generating MOM..."
        })

        print("🤖 Sending to Gemini for summarization...")
        # Format scheduled date and time if available
        scheduled_date_str = None
        scheduled_time_str = None
        if meeting.scheduled_date:
            scheduled_date_str = meeting.scheduled_date.strftime("%B %d, %Y")
            scheduled_time_str = meeting.scheduled_date.strftime("%I:%M %p")

        # Format attendees list from meeting participants
        attendees_str = None
        if meeting.meeting_participants:
            attendees_list = [f"{p.name} ({p.email})" for p in meeting.meeting_participants]
            attendees_str = ", ".join(attendees_list)

        formatted_summary = await gemini_service.format_transcript(raw_transcript, scheduled_date_str, scheduled_time_str, attendees_str)
        print("✓ Gemini summarization complete")

        # Save transcript to database
        transcript = models.Transcript(
            meeting_id=meeting_id,
            raw_transcript=raw_transcript,
            formatted_summary=formatted_summary
        )
        db.add(transcript)

        # Update meeting status
        meeting.status = "completed"
        db.commit()
        print("✓ Transcript saved to database")

        # Send formatted summary to client
        await websocket.send_json({
            "type": "summary",
            "raw_transcript": raw_transcript,
            "formatted_summary": formatted_summary
        })

        # Send emails to all meeting participants
        participant_count = len(meeting.meeting_participants)
        print(f"📧 Sending emails to {participant_count} participants...")
        for participant in meeting.meeting_participants:
            try:
                await email_service.send_meeting_summary(
                    participant.email,
                    meeting.title,
                    formatted_summary
                )
                print(f"✓ Email sent to {participant.name} ({participant.email})")
            except Exception as e:
                print(f"❌ Failed to send email to {participant.name} ({participant.email}): {e}")

        await websocket.send_json({
            "type": "status",
            "message": f"Meeting completed! Emails sent to {participant_count} participants."
        })

        print(f"\n{'='*60}")
        print(f"✅ MEETING COMPLETED SUCCESSFULLY!")
        print(f"{'='*60}\n")

    except Exception as e:
        print(f"\n{'='*60}")
        print(f"❌ ERROR IN LIVE TRANSCRIPTION")
        print(f"{'='*60}")
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()
        print(f"{'='*60}\n")

        meeting.status = "failed"
        db.commit()
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except:
            pass

    finally:
        print("🔌 Closing WebSocket connection")
        try:
            await websocket.close()
        except:
            pass
        db.close()
