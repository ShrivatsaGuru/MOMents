from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import datetime

# User Schemas
class UserBase(BaseModel):
    email: EmailStr
    username: str
    full_name: Optional[str] = None

class UserCreate(UserBase):
    password: str

class UserLogin(BaseModel):
    username: str
    password: str

class User(UserBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True

# Token Schemas
class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    username: Optional[str] = None

# Participant Schemas
class ParticipantCreate(BaseModel):
    name: str
    email: EmailStr

class Participant(BaseModel):
    id: int
    name: str
    email: str
    created_at: datetime

    class Config:
        from_attributes = True

# Meeting Schemas
class MeetingBase(BaseModel):
    title: str
    description: Optional[str] = None
    scheduled_date: Optional[datetime] = None

class MeetingCreate(MeetingBase):
    participants: List[ParticipantCreate] = []

class MeetingUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    scheduled_date: Optional[datetime] = None
    status: Optional[str] = None

class ParticipantInfo(BaseModel):
    id: int
    email: str
    username: str
    full_name: Optional[str] = None

    class Config:
        from_attributes = True

class Meeting(MeetingBase):
    id: int
    creator_id: int
    created_at: datetime
    updated_at: datetime
    audio_file_path: Optional[str] = None
    is_live_recording: bool
    status: str
    participants: List[ParticipantInfo] = []
    meeting_participants: List[Participant] = []

    class Config:
        from_attributes = True

# Transcript Schemas
class TranscriptBase(BaseModel):
    raw_transcript: str
    formatted_summary: Optional[str] = None

class TranscriptCreate(TranscriptBase):
    meeting_id: int

class Transcript(TranscriptBase):
    id: int
    meeting_id: int
    created_at: datetime

    class Config:
        from_attributes = True

# Meeting with Transcript
class MeetingWithTranscript(Meeting):
    transcripts: List[Transcript] = []

# Search
class SearchQuery(BaseModel):
    keywords: str
    limit: Optional[int] = 10
