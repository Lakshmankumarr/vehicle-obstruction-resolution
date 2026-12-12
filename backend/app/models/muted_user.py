"""
MutedUser model for 24-hour sender muting enforcement.
"""
import uuid
from datetime import datetime
from sqlalchemy import Column, String, DateTime, ForeignKey, Index
from app.core.database import Base


class MutedUser(Base):
    __tablename__ = "muted_users"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    muterId = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    mutedUserId = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    expiresAt = Column(DateTime, nullable=False)
    createdAt = Column(DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (
        Index("ix_muted_pair", "muterId", "mutedUserId"),
    )
