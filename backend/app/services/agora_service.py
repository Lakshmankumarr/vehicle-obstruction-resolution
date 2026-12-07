"""
Agora RTC token generation service.
Generates short-lived RTC tokens for Secured Mode (App ID + Primary Certificate).
The App Certificate stays server-side only - never exposed to clients.
"""
import time
from typing import Optional
from loguru import logger

from app.core.config import settings

try:
    from agora_token_builder import RtcTokenBuilder
    AGORA_SDK_AVAILABLE = True
except ImportError:
    AGORA_SDK_AVAILABLE = False


class AgoraService:
    """Generates Agora RTC tokens for in-app VoIP voice calling."""

    # Role constants (integers expected by RtcTokenBuilder.buildTokenWithUid)
    ROLE_PUBLISHER = 1  # Can publish audio/video
    ROLE_SUBSCRIBER = 2  # Can only subscribe

    def is_configured(self) -> bool:
        """Check if Agora credentials are configured."""
        return bool(settings.AGORA_APP_ID and settings.AGORA_APP_CERTIFICATE)

    def is_sdk_available(self) -> bool:
        """Check if the agora-token-builder package is installed."""
        return AGORA_SDK_AVAILABLE

    def generate_rtc_token(
        self,
        channel_name: str,
        uid: int = 0,
        expiry_seconds: Optional[int] = None,
    ) -> str:
        """
        Generate an RTC token for a channel with Role_Publisher.

        Args:
            channel_name: The Agora channel name (usually the callId).
            uid: Numeric user ID for the RTC session (0 lets Agora auto-assign).
            expiry_seconds: Token lifetime in seconds (default from settings, 3600).

        Returns:
            The RTC token string.

        Raises:
            RuntimeError: If the SDK is not installed or credentials missing.
        """
        if not AGORA_SDK_AVAILABLE:
            raise RuntimeError(
                "agora-token-builder is not installed. Run: pip install agora-token-builder"
            )

        if not self.is_configured():
            raise RuntimeError(
                "Agora not configured. Set AGORA_APP_ID and AGORA_APP_CERTIFICATE in .env"
            )

        if expiry_seconds is None:
            expiry_seconds = settings.AGORA_TOKEN_EXPIRY_SECONDS

        privilege_expired_ts = int(time.time()) + expiry_seconds
        token = RtcTokenBuilder.buildTokenWithUid(
            settings.AGORA_APP_ID,
            settings.AGORA_APP_CERTIFICATE,
            channel_name,
            uid,
            self.ROLE_PUBLISHER,
            privilege_expired_ts,
        )
        logger.debug(f"Generated Agora RTC token for channel {channel_name}, uid={uid}, expiry={expiry_seconds}s")
        return token


agora_service = AgoraService()
