"""
MutedUser model for 24-hour sender muting enforcement.
"""
import uuid
from datetime import datetime
from sqlalchemy import Column, String, DateTime, Index
from app.core.database import Base
from app.models.user import User


class MutedUser(Base):
    __tablename__ = "muted_users"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    muterId = Column(User.__table__.c.id.type, nullable=False, index=True)
    mutedUserId = Column(User.__table__.c.id.type, nullable=False, index=True)
    expiresAt = Column(DateTime, nullable=False)
    createdAt = Column(DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (
        Index("ix_muted_pair", "muterId", "mutedUserId"),
    )
