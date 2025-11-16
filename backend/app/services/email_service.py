import os
import aiosmtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from dotenv import load_dotenv

load_dotenv()

SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
EMAIL_FROM = os.getenv("EMAIL_FROM")

class EmailService:
    def __init__(self):
        self.smtp_host = SMTP_HOST
        self.smtp_port = SMTP_PORT
        self.smtp_user = SMTP_USER
        self.smtp_password = SMTP_PASSWORD
        self.email_from = EMAIL_FROM

    async def send_meeting_invitation(self, to_email: str, participant_name: str, meeting_title: str,
                                      meeting_description: str, scheduled_date: str, creator_name: str):
        """Send meeting invitation to participant"""
        try:
            message = MIMEMultipart("alternative")
            message["Subject"] = f"Meeting Invitation: {meeting_title}"
            message["From"] = self.email_from
            message["To"] = to_email

            # Create HTML email body
            html = f"""
            <html>
                <body style="font-family: Arial, sans-serif; padding: 20px; background-color: #f9f9f9;">
                    <div style="max-width: 600px; margin: 0 auto; background-color: white; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
                        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 10px 10px 0 0;">
                            <h1 style="color: white; margin: 0; font-size: 28px;">📅 Meeting Invitation</h1>
                        </div>

                        <div style="padding: 30px;">
                            <p style="font-size: 16px; color: #333; margin-bottom: 10px;">
                                Hello <strong>{participant_name}</strong>,
                            </p>

                            <p style="font-size: 16px; color: #555; line-height: 1.6;">
                                You have been invited to a meeting by <strong>{creator_name}</strong>.
                            </p>

                            <div style="background-color: #f5f5f5; padding: 25px; border-radius: 8px; margin: 25px 0; border-left: 4px solid #667eea;">
                                <h2 style="color: #667eea; margin-top: 0; font-size: 22px;">
                                    {meeting_title}
                                </h2>

                                {f'<p style="color: #555; font-size: 15px; line-height: 1.6; margin: 15px 0;">{meeting_description}</p>' if meeting_description else ''}

                                <div style="margin-top: 20px;">
                                    <p style="margin: 10px 0; font-size: 16px;">
                                        <strong style="color: #667eea;">📅 Date & Time:</strong><br/>
                                        <span style="font-size: 18px; color: #333; font-weight: 600;">{scheduled_date}</span>
                                    </p>
                                </div>
                            </div>

                            <div style="background-color: #e8f4ff; padding: 20px; border-radius: 8px; margin: 25px 0;">
                                <p style="margin: 0; color: #0066cc; font-size: 14px;">
                                    <strong>ℹ️ Note:</strong> You will receive a detailed summary with meeting notes after the meeting is completed.
                                </p>
                            </div>

                            <p style="font-size: 14px; color: #555; margin-top: 30px;">
                                Please mark your calendar for this meeting. We look forward to your participation!
                            </p>

                            <p style="font-size: 14px; color: #555; margin-top: 20px;">
                                Best regards,<br/>
                                <strong>MOMents Team</strong>
                            </p>
                        </div>

                        <div style="background-color: #f5f5f5; padding: 20px; border-radius: 0 0 10px 10px; text-align: center;">
                            <p style="color: #999; font-size: 12px; margin: 0;">
                                This email was sent from MOMents - Your Meeting Management System<br/>
                                Powered by shrivatsaindra77@gmail.com
                            </p>
                        </div>
                    </div>
                </body>
            </html>
            """

            part = MIMEText(html, "html")
            message.attach(part)

            # Send email
            await aiosmtplib.send(
                message,
                hostname=self.smtp_host,
                port=self.smtp_port,
                start_tls=True,
                username=self.smtp_user,
                password=self.smtp_password,
            )
            return True
        except Exception as e:
            print(f"Error sending invitation email to {to_email}: {str(e)}")
            return False

    async def send_meeting_summary(self, to_email: str, meeting_title: str, summary: str):
        """Send meeting summary to participant"""
        try:
            message = MIMEMultipart("alternative")
            message["Subject"] = f"MOMents: Meeting Summary - {meeting_title}"
            message["From"] = self.email_from
            message["To"] = to_email

            # Create HTML email body
            html = f"""
            <html>
                <body style="font-family: Arial, sans-serif; padding: 20px;">
                    <h1 style="color: #4A90E2;">MOMents - Meeting Summary</h1>
                    <h2 style="color: #333;">{meeting_title}</h2>
                    <div style="background-color: #f5f5f5; padding: 20px; border-radius: 5px; margin-top: 20px;">
                        <pre style="white-space: pre-wrap; font-family: 'Courier New', monospace; font-size: 14px;">
{summary}
                        </pre>
                    </div>
                    <hr style="margin-top: 30px; border: none; border-top: 1px solid #ddd;">
                    <p style="color: #777; font-size: 12px;">
                        This email was sent from MOMents - Your Meeting Management System
                    </p>
                </body>
            </html>
            """

            part = MIMEText(html, "html")
            message.attach(part)

            # Send email
            await aiosmtplib.send(
                message,
                hostname=self.smtp_host,
                port=self.smtp_port,
                start_tls=True,
                username=self.smtp_user,
                password=self.smtp_password,
            )
            return True
        except Exception as e:
            print(f"Error sending email to {to_email}: {str(e)}")
            return False

email_service = EmailService()
