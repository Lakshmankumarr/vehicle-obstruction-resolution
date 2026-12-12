"""
Profile endpoints for user information, updates, and rate limits
"""
import re
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.dependencies import get_current_user
from app.models.user import User
from app.models.audit_log import ActionType
from app.services.rate_limit_service import rate_limit_service
from app.services.audit_service import audit_service
from app.core.config import settings
from pydantic import BaseModel, Field, field_validator


router = APIRouter()


class UpdateProfileRequest(BaseModel):
    """Schema for updating user profile fields."""
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    phoneNumber: Optional[str] = Field(None, max_length=20)

    @field_validator("phoneNumber")
    @classmethod
    def validate_phone(cls, v):
        if v is None:
            return v
        digits = re.sub(r"\D", "", v)
        if len(digits) < 10 or len(digits) > 13:
            raise ValueError("Phone number must be 10-13 digits (E.164 / +91 format)")
        return v.strip()


class UpdateProfileResponse(BaseModel):
    """Response confirming profile update."""
    success: bool
    message: str
    name: Optional[str] = None
    phoneNumber: Optional[str] = None


class RateLimitInfo(BaseModel):
    """Rate limit information"""
    hourly_limit: int
    hourly_remaining: int
    daily_limit: int
    daily_remaining: int
    reset_time: str


class ProfileResponse(BaseModel):
    """Profile response"""
    success: bool
    userId: str
    vehicleNumber: str
    isActive: bool
    requestCount: int
    reportCount: int
    rateLimits: RateLimitInfo


@router.patch("/me", response_model=UpdateProfileResponse)
async def update_profile(
    req: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Update current user profile (name, phone number).
    Phone numbers are normalized to +91XXXXXXXXXX format for India.
    """
    # Normalize phone to E.164-style +91 format
    new_phone = None
    if req.phoneNumber is not None:
        digits = re.sub(r"\D", "", req.phoneNumber)
        # Strip leading country code 91 if a 12-digit number was given
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        if len(digits) != 10:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phone number must be a valid 10-digit Indian mobile number."
            )
        new_phone = f"+91{digits}"

        # Check uniqueness against other users
        existing = db.query(User).filter(
            User.phoneNumber == new_phone,
            User.id != current_user.id
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Phone number is already associated with another account."
            )

    if req.name is not None:
        current_user.name = req.name.strip()
    if new_phone is not None:
        current_user.phoneNumber = new_phone

    audit_service.log_action(
        db=db,
        action=ActionType.USER_LOGIN.value,  # reuse generic action for profile updates
        user_id=current_user.id,
        resource_type="USER",
        resource_id=str(current_user.id),
        details="Profile updated (name/phone)"
    )

    db.commit()
    db.refresh(current_user)

    return UpdateProfileResponse(
        success=True,
        message="Profile updated successfully.",
        name=current_user.name,
        phoneNumber=current_user.phoneNumber,
    )


@router.get("/me", response_model=ProfileResponse)
async def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get current user profile with rate limit information
    """
    from app.models.request import Request
    from app.utils.datetime import now_ist
    from datetime import timedelta
    from sqlalchemy import func
    
    # Get rate limit status from Redis
    rate_status = rate_limit_service.check_rate_limit(current_user.id)
    
    # Calculate actual request counts from database
    current_time = now_ist()
    one_hour_ago = current_time - timedelta(hours=1)
    one_day_ago = current_time - timedelta(days=1)
    
    # Count requests in the last hour
    hourly_count = db.query(func.count(Request.id)).filter(
        Request.requesterId == current_user.id,
        Request.createdAt >= one_hour_ago
    ).scalar() or 0
    
    # Count requests in the last 24 hours
    daily_count = db.query(func.count(Request.id)).filter(
        Request.requesterId == current_user.id,
        Request.createdAt >= one_day_ago
    ).scalar() or 0
    
    # Calculate remaining requests
    hourly_remaining = max(0, settings.RATE_LIMIT_HOURLY - hourly_count)
    daily_remaining = max(0, settings.RATE_LIMIT_DAILY - daily_count)
    
    return ProfileResponse(
        success=True,
        userId=str(current_user.id),
        vehicleNumber=current_user.vehicleNumber,
        isActive=current_user.isActive,
        requestCount=current_user.requestCount,
        reportCount=current_user.reportCount,
        rateLimits=RateLimitInfo(
            hourly_limit=settings.RATE_LIMIT_HOURLY,
            hourly_remaining=hourly_remaining,
            daily_limit=settings.RATE_LIMIT_DAILY,
            daily_remaining=daily_remaining,
            reset_time=rate_status.reset_time.isoformat() if rate_status.reset_time else ""
        )
    )


class MuteUserRequest(BaseModel):
    targetUserId: str = Field(..., min_length=1, max_length=64)
    hours: int = Field(default=24, ge=1, le=168)


@router.post("/mute")
def mute_sender_24h(
    req: MuteUserRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mute a sender for 24 hours so they cannot send requests or calls to current_user."""
    from datetime import datetime, timedelta
    from app.models.muted_user import MutedUser
    MutedUser.__table__.create(bind=db.get_bind(), checkfirst=True)

    target_id = str(req.targetUserId).strip()
    if target_id == str(current_user.id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot mute yourself.")

    now = datetime.utcnow()
    expires_at = now + timedelta(hours=req.hours)
    db.query(MutedUser).filter(
        MutedUser.muterId == str(current_user.id),
        MutedUser.mutedUserId == target_id,
    ).delete(synchronize_session=False)

    entry = MutedUser(
        muterId=str(current_user.id),
        mutedUserId=target_id,
        expiresAt=expires_at,
        createdAt=now,
    )
    db.add(entry)
    db.commit()
    return {"success": True, "muted": True, "expiresAt": expires_at.isoformat() + "Z"}


@router.post("/unmute")
def unmute_sender_24h(
    req: MuteUserRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Unmute a previously muted sender immediately."""
    from app.models.muted_user import MutedUser
    MutedUser.__table__.create(bind=db.get_bind(), checkfirst=True)

    target_id = str(req.targetUserId).strip()
    db.query(MutedUser).filter(
        MutedUser.muterId == str(current_user.id),
        MutedUser.mutedUserId == target_id,
    ).delete(synchronize_session=False)
    db.commit()
    return {"success": True, "muted": False}


@router.get("/mute-status/{target_user_id}")
def get_mute_status(
    target_user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Check whether current_user currently has target_user_id muted."""
    from datetime import datetime
    from app.models.muted_user import MutedUser
    MutedUser.__table__.create(bind=db.get_bind(), checkfirst=True)

    now = datetime.utcnow()
    active = db.query(MutedUser).filter(
        MutedUser.muterId == str(current_user.id),
        MutedUser.mutedUserId == str(target_user_id).strip(),
        MutedUser.expiresAt > now,
    ).first()
    return {
        "muted": bool(active),
        "expiresAt": (active.expiresAt.isoformat() + "Z") if active else None,
    }
