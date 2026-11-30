"""
Agora RTC token generation endpoint.
Generates short-lived RTC tokens for in-app VoIP voice calling (Secured Mode).
The App Certificate is never exposed to clients - only the token is returned.
"""
from fastapi import APIRouter, HTTPException, Query, Depends, status
from loguru import logger

from app.core.config import settings
from app.api.dependencies import get_current_user
from app.models.user import User
from app.services.agora_service import agora_service

router = APIRouter()


@router.get("/token")
def generate_agora_token(
    channelName: str = Query(..., min_length=1, max_length=255, description="Agora channel name (usually the callId)"),
    uid: int = Query(0, ge=0, description="Numeric user ID for the RTC session (0 = auto-assign)"),
    current_user: User = Depends(get_current_user),
):
    """
    Generates a short-lived Agora RTC token for a voice call channel.

    Requires authentication. Returns { token, uid, appId } with Role_Publisher
    and a 3600-second expiry. The App Certificate stays server-side only.
    """
    if not agora_service.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Agora RTC is not configured. Set AGORA_APP_ID and AGORA_APP_CERTIFICATE in backend .env",
        )

    try:
        token = agora_service.generate_rtc_token(
            channel_name=channelName,
            uid=uid,
        )
        return {
            "token": token,
            "uid": uid,
            "appId": settings.AGORA_APP_ID,
        }
    except Exception as e:
        logger.error(f"Failed to generate Agora token for channel {channelName}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to generate Agora RTC token",
        )
