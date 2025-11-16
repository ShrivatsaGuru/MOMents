import os
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

class GeminiService:
    def __init__(self):
        if not GEMINI_API_KEY:
            raise ValueError("GEMINI_API_KEY not found in environment variables")
        genai.configure(api_key=GEMINI_API_KEY)
        # Using gemini-1.5-flash (faster and more cost-effective)
        # If you want to use a different model, change it here
        # Options: 'gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-pro'
        self.model = genai.GenerativeModel('gemini-2.5-flash')

    async def format_transcript(self, raw_transcript: str, scheduled_date: str = None, scheduled_time: str = None, attendees: str = None) -> str:
        """Format meeting transcript using Gemini API"""
        date_instruction = f"Date: {scheduled_date}" if scheduled_date else "Date: [Extract or mention if not specified]"
        time_instruction = f"Time: {scheduled_time}" if scheduled_time else "Time: [Extract time from transcript or mention if not specified]"
        attendees_instruction = f"Attendees: {attendees}" if attendees else "Attendees: [List all participants mentioned]"

        prompt = f"""
You are a professional meeting summarizer. Please analyze the following meeting transcript and format it STRICTLY according to this template:

Subject: [Extract the main topic/purpose of the meeting]
{date_instruction}
{time_instruction}
Location: [Extract or mention if not specified]
{attendees_instruction}

-------------------------------------------------------

Meeting Objective:
[Summarize the main purpose of the meeting in 1-2 sentences]
--------------------------------------------------------

Discussion Points:
[For each major topic discussed, create a section with:]
 Topic Name: [Name of the discussion point]
 Background: [Context and background information]
 Details:
    -> [Key point 1]
    -> [Key point 2]
    -> [Additional details as bullet points]
 Key Remarks: [Important statements or decisions by specific attendees]

--------------------------------------------------------
 Final Vote and Outcome (if applicable):
[Describe any votes, decisions, or conclusions reached]
 Result: [Outcome of the vote or decision]
 Outcome: [What was decided or passed]

--------------------------------------------------------

Next Steps:
[List action items and what will happen next]

--------------------------------------------------------

 Conclusion Sentiment: [Overall mood and sentiment of the meeting conclusion]
 Agreement/Disagreement:
     Agreed: [Number or list of those who agreed]
     Disagreed: [Number or list of those who disagreed]
     [Additional analysis of the agreement level]

Here is the meeting transcript to format:

{raw_transcript}

Please format this transcript according to the template above. Be thorough and extract all relevant information.
"""
        try:
            response = self.model.generate_content(prompt)
            return response.text
        except Exception as e:
            raise Exception(f"Error formatting transcript with Gemini: {str(e)}")

gemini_service = GeminiService()
