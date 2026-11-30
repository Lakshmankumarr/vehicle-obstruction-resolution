"""
Call session model for in-app VoIP calling system (Agora RTC Free Plan).
"""
import uuid
from sqlalchemy import Column, String, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.core.database import Base, GUID
from app.utils.datetime import now_utc


class CallSession(Base):
    """In-app VoIP voice call session tied to an accepted obstruction request (Agora RTC Free Plan)."""
    __tablename__ = "call_sessions"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4, index=True)

    requestId = Column(GUID(), ForeignKey("requests.id", ondelete="CASCADE"), nullable=False, index=True)

    callerId = Column(GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    calleeId = Column(GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    # Agora voice channel name (same as callId)
    channelName = Column(String(255), nullable=False, index=True)

    status = Column(String(20), default="RINGING", nullable=False, index=True)  # RINGING, ACTIVE, ENDED, DECLINED, MISSED, EXPIRED

    createdAt = Column(DateTime(timezone=True), default=now_utc, nullable=False)
    startedAt = Column(DateTime(timezone=True), nullable=True)
    endedAt = Column(DateTime(timezone=True), nullable=True)
    expiresAt = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("idx_call_request", "requestId"),
        Index("idx_call_status", "status"),
    )

    def __repr__(self):
        return f"<CallSession(id={self.id}, requestId={self.requestId}, status={self.status})>"
