import os
from deepgram import DeepgramClient, PrerecordedOptions, LiveTranscriptionEvents, LiveOptions
from dotenv import load_dotenv
import asyncio

load_dotenv()

DEEPGRAM_API_KEY = os.getenv("DEEPGRAM_API_KEY")

class DeepgramService:
    def __init__(self):
        if not DEEPGRAM_API_KEY:
            raise ValueError("DEEPGRAM_API_KEY not found in environment variables")
        self.client = DeepgramClient(DEEPGRAM_API_KEY)

    async def transcribe_audio_file(self, audio_file_path: str) -> str:
        """Transcribe a pre-recorded audio file"""
        try:
            with open(audio_file_path, 'rb') as audio:
                payload = {"buffer": audio.read()}

            options = PrerecordedOptions(
                model="nova-2",
                smart_format=True,
                punctuate=True,
                paragraphs=True,
                utterances=True,
            )

            response = self.client.listen.prerecorded.v("1").transcribe_file(payload, options)

            # Extract transcript from response
            transcript = response['results']['channels'][0]['alternatives'][0]['transcript']
            return transcript
        except Exception as e:
            raise Exception(f"Error transcribing audio file: {str(e)}")

    def create_live_transcription_connection(self):
        """Create a connection for live transcription"""
        try:
            dg_connection = self.client.listen.live.v("1")
            return dg_connection
        except Exception as e:
            raise Exception(f"Error creating live transcription connection: {str(e)}")

deepgram_service = DeepgramService()
