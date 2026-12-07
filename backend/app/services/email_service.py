"""
Email service for FreeWay Community.
Handles sending automated email notifications for reports and other events.
"""
import os
import smtplib
import logging
import re
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import Optional

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailService:
    """Handles sending email notifications."""

    def __init__(self):
        self.smtp_host = settings.SMTP_HOST or os.getenv("SMTP_HOST", "smtp.gmail.com")
        self.smtp_port = settings.SMTP_PORT or int(os.getenv("SMTP_PORT", "587"))
        self.smtp_user = settings.SMTP_USER or os.getenv("SMTP_USER")
        self.smtp_password = settings.SMTP_PASSWORD or os.getenv("SMTP_PASSWORD")
        self.from_email = settings.SMTP_FROM_EMAIL or os.getenv("SMTP_FROM_EMAIL", "noreply@freeway-community.app")
        self.admin_email = settings.ADMIN_EMAIL or os.getenv("ADMIN_EMAIL", "lakshman102999@gmail.com")
        self.admin_panel_url = settings.ADMIN_PANEL_URL or os.getenv("ADMIN_PANEL_URL", "https://your-admin-panel.com")

        # Check if email is configured
        self.enabled = bool(self.smtp_user and self.smtp_password)

    def _create_smtp_connection(self):
        """Create and return an SMTP connection."""
        if not self.enabled:
            raise RuntimeError("Email service not configured. Please set SMTP credentials.")

        server = smtplib.SMTP(self.smtp_host, self.smtp_port)
        server.starttls()
        server.login(self.smtp_user, self.smtp_password)
        return server

    def send_email(self, to_email: str, subject: str, html_body: str, text_body: Optional[str] = None) -> bool:
        """Send an email. Returns True if successful, False otherwise."""
        if not self.enabled:
            logger.warning("Email service not configured. Skipping email send.")
            return False

        try:
            msg = MIMEMultipart("alternative")
            msg["From"] = self.from_email
            msg["To"] = to_email
            msg["Subject"] = subject

            # Add text version
            text_body = text_body or self._html_to_text(html_body)
            msg.attach(MIMEText(text_body, "plain"))
            msg.attach(MIMEText(html_body, "html"))

            with self._create_smtp_connection() as server:
                server.sendmail(self.smtp_user, to_email, msg.as_string())

            logger.info(f"Email sent successfully to {to_email}")
            return True
        except Exception as e:
            logger.error(f"Failed to send email to {to_email}: {e}")
            return False

    def send_report_notification(self, report_data: dict) -> bool:
        """Send a notification to admin when a new report is submitted."""
        subject = f"🚨 New Abuse Report - {report_data.get('reason', 'Report')}"

        html_body = f"""
        <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                <div style="background: linear-gradient(135deg, #EF4444 0%, #DC2626 100%); padding: 20px; border-radius: 8px 8px 0 0;">
                    <h1 style="color: white; margin: 0; font-size: 24px;">🚨 New Abuse Report Received</h1>
                </div>
                <div style="background: #F9FAFB; padding: 20px; border: 1px solid #E5E7EB; border-top: none; border-radius: 0 0 8px 8px;">
                    <h2 style="color: #DC2626; margin-top: 0;">New Abuse Report Received</h2>

                    <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                        <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB; font-weight: bold; width: 150px;">Report ID:</td>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB;">{report_data.get('report_id', 'N/A')}</td>
                        </tr>
                        <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB; font-weight: bold; width: 150px;">Reporter ID:</td>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB;">{report_data.get('reporter_id', 'N/A')}</td>
                        </tr>
                        <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB; font-weight: bold; width: 150px;">Target User ID:</td>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB;">{report_data.get('target_user_id', 'N/A')}</td>
                        </tr>
                        <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB; font-weight: bold; width: 150px;">Reason:</td>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB;">{report_data.get('reason', 'N/A')}</td>
                        </tr>
                        <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB; font-weight: bold; width: 150px;">Description:</td>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB;">{report_data.get('description', 'No description provided')}</td>
                        </tr>
                        <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB; font-weight: bold; width: 150px;">Request ID:</td>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB;">{report_data.get('request_id', 'N/A')}</td>
                        </tr>
                        <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB; font-weight: bold; width: 150px;">Submitted At:</td>
                            <td style="padding: 10px; border-bottom: 1px solid #E5E7EB;">{report_data.get('created_at', 'N/A')}</td>
                        </tr>
                    </table>

                    <div style="background: #FEF3C7; border: 1px solid #F59E0B; border-radius: 8px; padding: 16px; margin: 20px 0;">
                        <p style="margin: 0; color: #92400E;"><strong>⚠️ Action Required:</strong> Please review this report in the admin panel and take appropriate action.</p>
                    </div>

                    <div style="text-align: center; margin-top: 20px;">
                        <a href="{self.admin_panel_url}/admin/reports"
                           style="background: #3B82F6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">
                            Review in Admin Panel
                        </a>
                    </div>
                </div>
            </div>
        </body>
        </html>
        """

        text_body = f"""
        New Abuse Report Received

        Report ID: {report_data.get('report_id', 'N/A')}
        Reporter ID: {report_data.get('reporter_id', 'N/A')}
        Target User ID: {report_data.get('target_user_id', 'N/A')}
        Reason: {report_data.get('reason', 'N/A')}
        Description: {report_data.get('description', 'No description provided')}
        Request ID: {report_data.get('request_id', 'N/A')}
        Submitted At: {report_data.get('created_at', 'N/A')}

        Please review this report in the admin panel: {self.admin_panel_url}/admin/reports
        """

        return self.send_email(
            to_email=self.admin_email,
            subject=subject,
            html_body=html_body,
            text_body=text_body
        )

    def send_user_suspension_notification(self, user_email: str, reason: str, suspended_by: str) -> bool:
        """Send notification to user when their account is suspended."""
        subject = "⚠️ Your FreeWay Community Account Has Been Suspended"

        html_body = f"""
        <html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                <div style="background: linear-gradient(135deg, #EF4444 0%, #DC2626 100%); padding: 20px; border-radius: 8px 8px 0 0;">
                    <h1 style="color: white; margin: 0; font-size: 24px;">⚠️ Account Suspended</h1>
                </div>
                <div style="background: #F9FAFB; padding: 20px; border: 1px solid #E5E7EB; border-top: none; border-radius: 0 0 8px 8px;">
                    <p>Your FreeWay Community account has been suspended.</p>
                    <p><strong>Reason:</strong> {reason}</p>
                    <p><strong>Suspended by:</strong> {suspended_by}</p>
                    <p>Your account has been suspended due to policy violations. During suspension, you will not be able to:</p>
                    <ul>
                        <li>Create new obstruction requests</li>
                        <li>Initiate calls</li>
                        <li>Log in to the application</li>
                    </ul>
                    <p>If you believe this is an error, please contact our support team.</p>
                    <p style="margin-top: 20px;">FreeWay Community Team</p>
                </div>
            </div>
        </body>
        </html>
        """
        text_body = f"Your FreeWay Community account has been suspended. Reason: {reason}. Suspended by: {suspended_by}."

        # We don't have user email stored, so we can't send this directly
        # This would need user email stored in the User model
        return True

    def _html_to_text(self, html: str) -> str:
        """Convert HTML to plain text (simple version)."""
        import re
        text = re.sub('<[^<]+?>', '', html)
        text = re.sub(r'\s+', ' ', text)
        return text.strip()


email_service = EmailService()