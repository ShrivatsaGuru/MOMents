from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import List
import os
import shutil
from datetime import datetime
from .. import models, schemas, auth
from ..database import get_db
from ..services.deepgram_service import deepgram_service
from ..services.gemini_service import gemini_service
from ..services.email_service import email_service

router = APIRouter(prefix="/api/meetings", tags=["meetings"])

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

@router.post("/", response_model=schemas.Meeting, status_code=status.HTTP_201_CREATED)
async def create_meeting(
    meeting: schemas.MeetingCreate,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Create a new meeting"""
    # Create meeting
    db_meeting = models.Meeting(
        title=meeting.title,
        description=meeting.description,
        scheduled_date=meeting.scheduled_date,
        creator_id=current_user.id
    )

    db.add(db_meeting)
    db.commit()
    db.refresh(db_meeting)

    # Add participants (non-registered users who will receive emails)
    for participant in meeting.participants:
        db_participant = models.Participant(
            meeting_id=db_meeting.id,
            name=participant.name,
            email=participant.email
        )
        db.add(db_participant)

    db.commit()
    db.refresh(db_meeting)

    # Check if meeting is scheduled for future date/time
    if meeting.scheduled_date and meeting.scheduled_date > datetime.utcnow():
        print(f"\n📅 Meeting scheduled for future: {meeting.scheduled_date}")
        print(f"📧 Sending invitation emails to {len(db_meeting.meeting_participants)} participants...")

        # Format the scheduled date nicely
        formatted_date = meeting.scheduled_date.strftime("%B %d, %Y at %I:%M %p")

        # Send invitation emails to all participants
        for participant in db_meeting.meeting_participants:
            try:
                await email_service.send_meeting_invitation(
                    to_email=participant.email,
                    participant_name=participant.name,
                    meeting_title=meeting.title,
                    meeting_description=meeting.description or "",
                    scheduled_date=formatted_date,
                    creator_name=current_user.full_name or current_user.username
                )
                print(f"✓ Invitation sent to {participant.name} ({participant.email})")
            except Exception as e:
                print(f"❌ Failed to send invitation to {participant.name} ({participant.email}): {e}")

        print(f"✅ Meeting scheduled and invitations sent!\n")

    return db_meeting

@router.get("/", response_model=List[schemas.Meeting])
def get_meetings(
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Get all meetings for current user"""
    meetings = db.query(models.Meeting).filter(
        or_(
            models.Meeting.creator_id == current_user.id,
            models.Meeting.participants.any(id=current_user.id)
        )
    ).order_by(models.Meeting.created_at.desc()).all()
    return meetings

@router.get("/{meeting_id}", response_model=schemas.MeetingWithTranscript)
def get_meeting(
    meeting_id: int,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Get a specific meeting with transcript"""
    meeting = db.query(models.Meeting).filter(models.Meeting.id == meeting_id).first()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")

    # Check if user has access to this meeting
    if meeting.creator_id != current_user.id and current_user not in meeting.participants:
        raise HTTPException(status_code=403, detail="Access denied")

    return meeting

@router.put("/{meeting_id}", response_model=schemas.Meeting)
def update_meeting(
    meeting_id: int,
    meeting_update: schemas.MeetingUpdate,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Update a meeting"""
    meeting = db.query(models.Meeting).filter(models.Meeting.id == meeting_id).first()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")

    if meeting.creator_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only creator can update meeting")

    # Update fields
    if meeting_update.title is not None:
        meeting.title = meeting_update.title
    if meeting_update.description is not None:
        meeting.description = meeting_update.description
    if meeting_update.scheduled_date is not None:
        meeting.scheduled_date = meeting_update.scheduled_date
    if meeting_update.status is not None:
        meeting.status = meeting_update.status

    meeting.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(meeting)
    return meeting

@router.delete("/{meeting_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meeting(
    meeting_id: int,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Delete a meeting"""
    meeting = db.query(models.Meeting).filter(models.Meeting.id == meeting_id).first()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")

    if meeting.creator_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only creator can delete meeting")

    # Delete audio file if exists
    if meeting.audio_file_path and os.path.exists(meeting.audio_file_path):
        os.remove(meeting.audio_file_path)

    db.delete(meeting)
    db.commit()
    return None

@router.post("/{meeting_id}/upload-audio")
async def upload_audio(
    meeting_id: int,
    audio_file: UploadFile = File(...),
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Upload audio file for a meeting and transcribe it"""
    meeting = db.query(models.Meeting).filter(models.Meeting.id == meeting_id).first()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")

    if meeting.creator_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only creator can upload audio")

    # Save audio file
    file_extension = os.path.splitext(audio_file.filename)[1]
    file_path = os.path.join(UPLOAD_DIR, f"meeting_{meeting_id}_{datetime.now().timestamp()}{file_extension}")

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(audio_file.file, buffer)

    # Update meeting
    meeting.audio_file_path = file_path
    meeting.is_live_recording = False
    meeting.status = "processing"
    db.commit()

    try:
        # Transcribe audio
        raw_transcript = await deepgram_service.transcribe_audio_file(file_path)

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

        # Save transcript
        transcript = models.Transcript(
            meeting_id=meeting_id,
            raw_transcript=raw_transcript,
            formatted_summary=formatted_summary
        )
        db.add(transcript)

        # Update meeting status
        meeting.status = "completed"
        db.commit()

        # Send email to all meeting participants
        for participant in meeting.meeting_participants:
            await email_service.send_meeting_summary(
                participant.email,
                meeting.title,
                formatted_summary
            )

        return {
            "message": "Audio uploaded and transcribed successfully",
            "transcript_id": transcript.id,
            "raw_transcript": raw_transcript,
            "formatted_summary": formatted_summary
        }
    except Exception as e:
        meeting.status = "failed"
        db.commit()
        raise HTTPException(status_code=500, detail=f"Error processing audio: {str(e)}")

@router.post("/search", response_model=List[schemas.MeetingWithTranscript])
def search_meetings(
    search_query: schemas.SearchQuery,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Search meetings by keywords"""
    keywords = search_query.keywords.lower()

    # Search in meeting title, description, and transcripts
    meetings = db.query(models.Meeting).filter(
        or_(
            models.Meeting.creator_id == current_user.id,
            models.Meeting.participants.any(id=current_user.id)
        )
    ).all()

    # Filter meetings based on keywords
    results = []
    for meeting in meetings:
        # Search in title and description
        if (keywords in meeting.title.lower() or
            (meeting.description and keywords in meeting.description.lower())):
            results.append(meeting)
            continue

        # Search in transcripts
        for transcript in meeting.transcripts:
            if (keywords in transcript.raw_transcript.lower() or
                keywords in transcript.formatted_summary.lower()):
                results.append(meeting)
                break

    return results[:search_query.limit]
