"""
In-app VoIP calling service for FreeWay Community.
Provides privacy-preserving voice calls using Agora RTC Free Plan (10,000 min/month recurring).
No PSTN phone numbers required - uses Firebase userId + callId for identity.
"""
import uuid
from datetime import timedelta
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session
from sqlalchemy import or_
from fastapi import HTTPException, status
from loguru import logger

from app.core.config import settings
from app.models.user import User
from app.models.request import Request, RequestStatus
from app.models.call_session import CallSession
from app.services.notification_service import notification_service
from app.services.firestore_service import firestore_service
from app.models.audit_log import AuditLog, ActionType
from app.utils.datetime import now_utc, format_ist


class CallService:
    """Manages in-app VoIP call session lifecycle using Agora RTC Free Plan."""

    # Call session expiry: 15 minutes after creation
    CALL_EXPIRY_MINUTES = 15
    # Call duration limit: 10 minutes max
    CALL_MAX_DURATION_MINUTES = 10

    def _get_anonymous_identifier(self, user: User) -> str:
        """Get a privacy-preserving anonymous identifier for a user (no phone numbers)."""
        return f"FW-{user.id.hex[:8].upper()}"

    def create_call_session(
        self,
        db: Session,
        requester: User,
        request_id: str,
        response_type: str,
    ) -> Dict[str, Any]:
        """Creates a masked call session for an accepted obstruction request."""
        req = db.query(Request).filter(Request.id == request_id).first()
        if not req:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")

        # Only the requester can initiate a call session, and only for accepted requests
        if req.requesterId != requester.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the requester can initiate a call.")

        # Call can only be initiated after request is accepted (ACKNOWLEDGED or ON_MY_WAY)
        if req.status not in [
            RequestStatus.PENDING.value,
            RequestStatus.ACKNOWLEDGED.value,
            RequestStatus.ON_MY_WAY.value,
            RequestStatus.MOVING.value,
        ]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Call can only be initiated after request is accepted. Current status: {req.status}",
            )

        # Check if there's already an active call for this request
        existing_call = db.query(CallSession).filter(
            CallSession.requestId == req.id,
            CallSession.status.in_(["RINGING", "ACTIVE"]),
        ).first()
        if existing_call:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An active call session already exists for this request.",
            )

        target_user = db.query(User).filter(User.id == req.targetUserId).first()
        if not target_user or not target_user.isActive:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle owner not found or inactive.")

        from datetime import datetime as _dt
        from app.models.muted_user import MutedUser
        MutedUser.__table__.create(bind=db.get_bind(), checkfirst=True)
        active_mute = db.query(MutedUser).filter(
            MutedUser.muterId == str(target_user.id),
            MutedUser.mutedUserId == str(requester.id),
            MutedUser.expiresAt > _dt.utcnow(),
        ).first()
        if active_mute:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This vehicle owner has muted calls and alerts from you for 24 hours."
            )

        # Create call session
        now = now_utc()
        expires = now + timedelta(minutes=self.CALL_EXPIRY_MINUTES)
        call_session = CallSession(
            requestId=req.id,
            callerId=requester.id,
            calleeId=target_user.id,
            channelName="",  # Will be set to callId after commit
            status="RINGING",
            createdAt=now,
            expiresAt=expires,
        )
        db.add(call_session)

        # Audit log
        audit = AuditLog(
            userId=requester.id,
            action=ActionType.CALL_CREATE.value,
            resourceType="CALL_SESSION",
            resourceId=str(call_session.id),
            details=f"VoIP call initiated for request {req.id}"
        )
        db.add(audit)

        db.commit()
        db.refresh(call_session)

        # Set channelName to callId (Agora voice channel = callId)
        call_session.channelName = str(call_session.id)
        db.commit()
        db.refresh(call_session)

        # Sync call session to Firestore
        firestore_service.sync_call_session({
            "id": str(call_session.id),
            "requestId": str(call_session.requestId),
            "callerId": str(call_session.callerId),
            "calleeId": str(call_session.calleeId),
            "channelName": call_session.channelName,
            "status": call_session.status,
            "createdAt": call_session.createdAt.isoformat() if call_session.createdAt else None,
            "expiresAt": call_session.expiresAt.isoformat() if call_session.expiresAt else None,
        })

        # Notify target user (vehicle owner) about incoming call
        masked_caller = self._get_anonymous_identifier(requester)
        masked_callee = self._get_anonymous_identifier(target_user)

        # Send FCM notification to target user
        notification_service.dispatch_notification(
            db=db,
            user_id=target_user.id,
            title="ðŸ“ž Incoming Voice Call",
            body=f"Someone needs to coordinate with you about a vehicle. Tap to answer via in-app call.",
            data={
                "type": "INCOMING_CALL",
                "callId": str(call_session.id),
                "requestId": str(req.id),
                "callerId": masked_caller,
                "calleeId": masked_callee,
            },
        )

        # Also notify requester
        notification_service.send_call_initiation(
            db=db,
            requester=requester,
            request_id=req.id,
            target_user=target_user,
            call_id=str(call_session.id),
        )

        return {
            "success": True,
            "callId": call_session.id,
            "callerId": masked_caller,
            "calleeId": masked_callee,
            "status": "RINGING",
        }

    def accept_call_session(
        self,
        db: Session,
        target_user: User,
        call_id: str,
    ) -> Dict[str, Any]:
        """Accepts an incoming call session."""
        call = db.query(CallSession).filter(CallSession.id == call_id).first()
        if not call:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call session not found.")

        if call.calleeId != target_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized to accept this call.")

        if call.status != "RINGING":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Call is not in ring state. Current status: {call.status}",
            )

        # Check if call expired
        now = now_utc()
        expires_at = call.expiresAt.replace(tzinfo=now.tzinfo) if (call.expiresAt and call.expiresAt.tzinfo is None) else call.expiresAt
        if expires_at and now > expires_at:
            call.status = "EXPIRED"
            db.commit()
            raise HTTPException(status_code=status.HTTP_410_GONE, detail="Call session has expired.")

        # Update call status
        call.status = "ACTIVE"
        call.startedAt = now
        call.endedAt = now + timedelta(minutes=self.CALL_MAX_DURATION_MINUTES)
        db.commit()

        # Sync call session to Firestore
        firestore_service.sync_call_session({
            "id": str(call.id),
            "requestId": str(call.requestId),
            "callerId": str(call.callerId),
            "calleeId": str(call.calleeId),
            "channelName": call.channelName,
            "status": call.status,
            "createdAt": call.createdAt.isoformat() if call.createdAt else None,
            "startedAt": call.startedAt.isoformat() if call.startedAt else None,
            "endedAt": call.endedAt.isoformat() if call.endedAt else None,
            "expiresAt": call.expiresAt.isoformat() if call.expiresAt else None,
        })

        # Get requester for notification
        requester = db.query(User).filter(User.id == call.callerId).first()
        masked_caller = self._get_anonymous_identifier(requester) if requester else "Unknown"
        masked_callee = self._get_anonymous_identifier(target_user)

        # Notify requester that call was accepted
        if requester:
            notification_service.dispatch_notification(
                db=db,
                user_id=requester.id,
                title="ðŸ“ž Call Connected",
                body="Vehicle owner accepted your call. You are now connected via masked number.",
                data={
                    "type": "CALL_CONNECTED",
                    "callId": str(call.id),
                    "maskedCaller": masked_caller,
                    "maskedCallee": masked_callee,
                },
            )

        # Audit log
        audit = AuditLog(
            userId=target_user.id,
            action=ActionType.CALL_ACCEPT.value,
            resourceType="CALL_SESSION",
            resourceId=str(call.id),
            details=f"Masked call accepted for request {call.requestId}"
        )
        db.add(audit)
        db.commit()

        return {
            "success": True,
            "callId": call.id,
            "callerId": masked_caller,
            "calleeId": masked_callee,
            "status": "ACTIVE",
        }

    def terminate_call_session(
        self,
        db: Session,
        user: User,
        call_id: str,
        reason: str = "normal",
    ) -> Dict[str, Any]:
        """Terminates a call session."""
        call = db.query(CallSession).filter(CallSession.id == call_id).first()
        if not call:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call session not found.")

        # Only caller or callee can terminate
        if call.callerId != user.id and call.calleeId != user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized to terminate this call.")

        # Update call status
        call.status = "ENDED"
        call.endedAt = now_utc()
        db.commit()

        # Sync call session to Firestore
        firestore_service.sync_call_session({
            "id": str(call.id),
            "requestId": str(call.requestId),
            "callerId": str(call.callerId),
            "calleeId": str(call.calleeId),
            "channelName": call.channelName,
            "status": call.status,
            "createdAt": call.createdAt.isoformat() if call.createdAt else None,
            "startedAt": call.startedAt.isoformat() if call.startedAt else None,
            "endedAt": call.endedAt.isoformat() if call.endedAt else None,
            "expiresAt": call.expiresAt.isoformat() if call.expiresAt else None,
        })

        # Notify the other party
        other_user_id = call.calleeId if call.callerId == user.id else call.callerId
        other_user = db.query(User).filter(User.id == other_user_id).first()

        if other_user:
            notification_service.dispatch_notification(
                db=db,
                user_id=other_user.id,
                title="ðŸ“ž Call Ended",
                body=f"Call ended: {reason.title()}.",
                data={
                    "type": "CALL_TERMINATED",
                    "callId": str(call.id),
                    "reason": reason,
                },
            )

        # Audit log
        audit = AuditLog(
            userId=user.id,
            action=ActionType.CALL_TERMINATE.value,
            resourceType="CALL_SESSION",
            resourceId=str(call.id),
            details=f"Masked call terminated: {reason}"
        )
        db.add(audit)
        db.commit()

        return {
            "success": True,
            "callId": call.id,
            "status": "ENDED",
        }

    def get_call_session_status(
        self,
        db: Session,
        call_id: str,
        user_id: str,
    ) -> Dict[str, Any]:
        """Gets the current status of a call session."""
        call = db.query(CallSession).filter(CallSession.id == call_id).first()
        if not call:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call session not found.")

        # Only caller or callee can view
        if call.callerId != user_id and call.calleeId != user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized to view this call session.")

        requester = db.query(User).filter(User.id == call.callerId).first()
        callee = db.query(User).filter(User.id == call.calleeId).first()

        return {
            "success": True,
            "callId": call.id,
            "channelName": call.channelName,
            "status": call.status,
            "callerId": self._get_anonymous_identifier(requester) if requester else "Unknown",
            "calleeId": self._get_anonymous_identifier(callee) if callee else "Unknown",
            "createdAt": format_ist(call.createdAt) if call.createdAt else None,
            "startedAt": format_ist(call.startedAt) if call.startedAt else None,
            "endedAt": format_ist(call.endedAt) if call.endedAt else None,
            "expiresAt": format_ist(call.expiresAt) if call.expiresAt else None,
        }


call_service = CallService()

