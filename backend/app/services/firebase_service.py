"""
Firebase Cloud Messaging service
Validates: Requirements 10.1, 16.1, 16.2, 16.3
"""
import firebase_admin
from firebase_admin import credentials, messaging
from typing import Optional
from loguru import logger
import os

from app.core.config import settings


class FirebaseService:
    """
    Firebase Cloud Messaging service for push notifications

    Validates:
    - Requirement 10.1: Push notification delivery via Firebase
    - Requirement 16.1: Device token storage and management
    - Requirement 16.2: Multiple device support per user
    - Requirement 16.3: Platform type recording (iOS/Android)
    """

    _instance: Optional['FirebaseService'] = None
    _initialized: bool = False

    def __new__(cls):
        """Singleton pattern to ensure only one Firebase instance"""
        if cls._instance is None:
            cls._instance = super(FirebaseService, cls).__new__(cls)
        return cls._instance

    def initialize(self):
        """Initialize Firebase Admin SDK (lazy initialization)"""
        if FirebaseService._initialized:
            logger.info("Firebase already initialized, skipping")
            return

        try:
            cred = None

            # 1. Inline credentials (preferred for Render/cloud hosts): raw or base64 JSON
            if settings.FIREBASE_CREDENTIALS_JSON:
                import base64
                import json
                raw = settings.FIREBASE_CREDENTIALS_JSON.strip()
                if raw.startswith("{"):
                    cred_dict = json.loads(raw)
                else:
                    cred_dict = json.loads(base64.b64decode(raw).decode("utf-8"))
                cred = credentials.Certificate(cred_dict)
                logger.info("Using Firebase credentials from FIREBASE_CREDENTIALS_JSON env var")
            elif settings.FIREBASE_CREDENTIALS_PATH and os.path.exists(settings.FIREBASE_CREDENTIALS_PATH):
                # 2. Credentials file (local development)
                cred = credentials.Certificate(settings.FIREBASE_CREDENTIALS_PATH)
            else:
                logger.warning(
                    "Firebase credentials not found (no FIREBASE_CREDENTIALS_JSON and "
                    f"file missing: {settings.FIREBASE_CREDENTIALS_PATH}). "
                    "Firebase notifications will not work."
                )
                return

            # Check if Firebase app already exists
            try:
                firebase_admin.get_app()
                logger.info("Firebase Admin SDK already initialized")
            except ValueError:
                firebase_admin.initialize_app(cred)
                logger.info("Firebase Admin SDK initialized successfully")

            FirebaseService._initialized = True
        except Exception as e:
            logger.error(f"Failed to initialize Firebase Admin SDK: {e}")
            raise

    def is_initialized(self) -> bool:
        """Check if Firebase is initialized"""
        return FirebaseService._initialized

    def send_push(self, token: str, title: str, body: str, data: dict = None):
        """Send push notification to a single device token"""
        if not self.is_initialized():
            logger.warning("Firebase not initialized, cannot send push")
            return False

        try:
            str_data = {str(k): str(v) for k, v in (data or {}).items() if v is not None}
            msg_type = str_data.get("type", "")
            is_call_event = msg_type in ("INCOMING_CALL", "CALL_TERMINATED")
            is_emergency_event = (
                str_data.get("isEmergency", "").lower() == "true"
                or str_data.get("priority", "").lower() == "emergency"
                or msg_type == "EMERGENCY_ALERT"
            )
            is_data_only = is_call_event or is_emergency_event
            if is_data_only:
                str_data.setdefault("title", title)
                str_data.setdefault("body", body)

            message = messaging.Message(
                notification=None if is_data_only else messaging.Notification(
                    title=title,
                    body=body,
                ),
                data=str_data,
                token=token,
                android=messaging.AndroidConfig(
                    priority="high",
                    ttl=30 if is_call_event else None,
                    notification=None if is_data_only else messaging.AndroidNotification(
                        channel_id="freeway_notifications",
                        priority="high",
                        default_sound=True,
                        default_vibrate_timings=True,
                    ),
                ),
                apns=messaging.APNSConfig(
                    payload=messaging.APNSPayload(
                        aps=messaging.Aps(
                            sound="default",
                            badge=1,
                            content_available=True,
                        )
                    ),
                ),
            )
            response = messaging.send(message)
            logger.info(f"Push notification sent: {response}")
            return True
        except Exception as e:
            logger.error(f"Failed to send push notification: {e}")
            # Log specific error for debugging
            if "registration token" in str(e).lower() or "invalid" in str(e).lower():
                logger.warning(f"Invalid FCM token: {token[:20]}...")
            return False


# Global Firebase service instance
firebase_service = FirebaseService()

