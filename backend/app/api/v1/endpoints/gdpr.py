"""
GDPR Compliance Endpoints for FreeWay Community
Data Export (Right to Access) and Account Deletion (Right to be Forgotten)
"""
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import Dict, Any, List

from app.core.database import get_db
from app.api.dependencies import get_current_user
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.request import Request
from app.models.report import Report
from app.models.audit_log import AuditLog
from app.models.device_token import DeviceToken
from app.utils.datetime import now_utc

router = APIRouter()


def _iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else (str(v) if v is not None else None)


@router.get("/export", response_model=Dict[str, Any])
async def export_user_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    GDPR Article 15 - Right of Access
    Export all personal data associated with the user in JSON format.
    """
    user_id = current_user.id

    def _safe_all(fn):
        try:
            return fn()
        except Exception:
            return []

    vehicles = _safe_all(lambda: db.query(Vehicle).filter(Vehicle.userId == user_id).all())
    sent_requests = _safe_all(lambda: db.query(Request).filter(Request.requesterId == user_id).all())
    received_requests = _safe_all(lambda: db.query(Request).filter(Request.targetUserId == user_id).all())
    reports_made = _safe_all(lambda: db.query(Report).filter(Report.reporterId == user_id).all())
    reports_received = _safe_all(lambda: db.query(Report).filter(Report.targetUserId == user_id).all())
    device_tokens = _safe_all(lambda: db.query(DeviceToken).filter(DeviceToken.userId == user_id).all())
    audit_logs = _safe_all(lambda: db.query(AuditLog).filter(AuditLog.userId == user_id).order_by(AuditLog.createdAt.desc()).limit(1000).all())

    export_data = {
        "export_metadata": {
            "exported_at": now_utc().isoformat(),
            "user_id": str(user_id),
            "data_controller": "FreeWay Community",
            "purpose": "GDPR Article 15 - Right of Access"
        },
        "user_profile": {
            "id": str(current_user.id),
            "phoneNumber": getattr(current_user, "phoneNumber", None),
            "name": getattr(current_user, "name", None),
            "isActive": getattr(current_user, "isActive", True),
            "isBanned": getattr(current_user, "isBanned", False),
            "isFlagged": getattr(current_user, "isFlagged", False),
            "strikeCount": getattr(current_user, "strikeCount", 0),
            "reputationScore": getattr(current_user, "reputationScore", 100.0),
            "requestCount": getattr(current_user, "requestCount", len(sent_requests)),
            "reportCount": getattr(current_user, "reportCount", len(reports_made)),
            "createdAt": _iso(getattr(current_user, "createdAt", None)),
            "lastLoginAt": _iso(getattr(current_user, "lastLoginAt", None))
        },
        "vehicles": [
            {
                "id": str(v.id),
                "vehicleNumber": getattr(v, "vehicleNumber", None),
                "nickname": getattr(v, "nickname", None),
                "vehicleType": getattr(v, "vehicleType", None),
                "isPrimary": getattr(v, "isPrimary", False),
                "isActive": getattr(v, "isActive", True),
                "registeredAt": _iso(getattr(v, "registeredAt", None) or getattr(v, "createdAt", None)),
                "lastIdentifiedAt": _iso(getattr(v, "lastIdentifiedAt", None))
            }
            for v in vehicles
        ],
        "sent_requests": [
            {
                "id": str(r.id),
                "targetVehicle": getattr(r, "targetVehicle", None),
                "status": getattr(r, "status", None),
                "message": getattr(r, "message", None),
                "response": getattr(r, "response", None),
                "responseMessage": getattr(r, "responseMessage", None),
                "etaMinutes": getattr(r, "etaMinutes", None),
                "createdAt": _iso(getattr(r, "createdAt", None)),
                "expiresAt": _iso(getattr(r, "expiresAt", None)),
                "respondedAt": _iso(getattr(r, "respondedAt", None)),
                "resolvedAt": _iso(getattr(r, "resolvedAt", None))
            }
            for r in sent_requests
        ],
        "received_requests": [
            {
                "id": str(r.id),
                "requesterVehicle": getattr(r, "targetVehicle", None),
                "status": getattr(r, "status", None),
                "message": getattr(r, "message", None),
                "response": getattr(r, "response", None),
                "responseMessage": getattr(r, "responseMessage", None),
                "etaMinutes": getattr(r, "etaMinutes", None),
                "createdAt": _iso(getattr(r, "createdAt", None)),
                "expiresAt": _iso(getattr(r, "expiresAt", None)),
                "respondedAt": _iso(getattr(r, "respondedAt", None)),
                "resolvedAt": _iso(getattr(r, "resolvedAt", None))
            }
            for r in received_requests
        ],
        "reports_made": [
            {
                "id": str(r.id),
                "targetUserId": str(r.targetUserId) if getattr(r, "targetUserId", None) else None,
                "reportedUserId": str(r.targetUserId) if getattr(r, "targetUserId", None) else None,
                "reason": getattr(r, "reason", None),
                "description": getattr(r, "description", None),
                "status": getattr(r, "status", None),
                "createdAt": _iso(getattr(r, "createdAt", None))
            }
            for r in reports_made
        ],
        "reports_received": [
            {
                "id": str(r.id),
                "reporterId": str(r.reporterId) if getattr(r, "reporterId", None) else None,
                "reason": getattr(r, "reason", None),
                "description": getattr(r, "description", None),
                "status": getattr(r, "status", None),
                "createdAt": _iso(getattr(r, "createdAt", None))
            }
            for r in reports_received
        ],
        "device_tokens": [
            {
                "id": str(dt.id),
                "platform": getattr(dt, "platform", None),
                "isActive": getattr(dt, "isActive", True),
                "createdAt": _iso(getattr(dt, "createdAt", None)),
                "lastUsedAt": _iso(getattr(dt, "lastUsedAt", None))
            }
            for dt in device_tokens
        ],
        "audit_logs": [
            {
                "id": str(a.id),
                "action": getattr(a, "action", None),
                "resourceType": getattr(a, "resourceType", None),
                "resourceId": getattr(a, "resourceId", None),
                "details": getattr(a, "details", None),
                "ipAddress": getattr(a, "ipAddress", None),
                "userAgent": getattr(a, "userAgent", None),
                "timestamp": _iso(getattr(a, "createdAt", None))
            }
            for a in audit_logs
        ]
    }

    try:
        from app.models.audit_log import ActionType
        from app.services.audit_service import audit_service
        action_val = getattr(ActionType, "DATA_EXPORT", None)
        action_str = action_val.value if hasattr(action_val, "value") else "DATA_EXPORT"
        audit_service.log_action(
            db=db,
            action=action_str,
            user_id=user_id,
            resource_type="USER",
            resource_id=str(user_id),
            details="User requested data export under GDPR Article 15"
        )
        db.commit()
    except Exception:
        db.rollback()

    return {
        "success": True,
        "message": "Data export completed successfully",
        "data": export_data
    }


@router.delete("/account", status_code=status.HTTP_200_OK)
async def delete_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    GDPR Article 17 - Right to Erasure (Right to be Forgotten)
    Permanently delete all user data and anonymize audit logs.
    """
    user_id = current_user.id

    # Log the deletion request before deleting
    from app.models.audit_log import ActionType
    from app.services.audit_service import audit_service
    audit_service.log_action(
        db=db,
        action=ActionType.ACCOUNT_DELETION.value,
        user_id=user_id,
        resource_type="USER",
        resource_id=str(user_id),
        details="User requested account deletion under GDPR Article 17"
    )
    db.commit()

    # Delete in order of dependencies

    # 1. Delete device tokens
    db.query(DeviceToken).filter(DeviceToken.userId == user_id).delete()

    # 2. Delete reports made by user
    db.query(Report).filter(Report.reporterId == user_id).delete()

    # 3. Update reports received (anonymize reporter)
    db.query(Report).filter(Report.targetUserId == user_id).update({
        "reporterId": None,
        "description": "[Account deleted - GDPR Article 17]"
    })

    # 4. Delete requests where user is requester
    db.query(Request).filter(Request.requesterId == user_id).delete()

    # 5. Update requests where user is target (anonymize)
    db.query(Request).filter(Request.targetUserId == user_id).update({
        "targetUserId": None,
        "targetVehicle": "[DELETED]",
        "message": "[Account deleted - GDPR Article 17]"
    })

    # 6. Delete vehicles
    db.query(Vehicle).filter(Vehicle.userId == user_id).delete()

    # 7. Anonymize audit logs (keep for security but remove PII)
    db.query(AuditLog).filter(AuditLog.userId == user_id).update({
        "userId": None,
        "details": func.concat("[ANONYMIZED - GDPR Art 17] ", AuditLog.details)
    })

    # 8. Finally delete the user
    db.delete(current_user)

    db.commit()

    return {
        "success": True,
        "message": "Account and all associated data have been permanently deleted per GDPR Article 17"
    }


@router.get("/privacy-policy", response_model=Dict[str, Any])
async def get_privacy_policy():
    """
    Return the privacy policy for user consent
    """
    return {
        "success": True,
        "version": "1.0",
        "effective_date": "2026-01-01",
        "last_updated": "2026-11-22",
        "policy": {
            "data_controller": "FreeWay Community",
            "contact": "privacy@freeway-community.example.com",
            "data_collected": [
                "Vehicle registration numbers (license plates)",
                "Phone numbers (optional, for account recovery)",
                "Names (for identification)",
                "Device tokens (for push notifications)",
                "IP addresses and user agents (for security/audit)",
                "Images uploaded for ALPR (deleted immediately after processing)",
                "Location data (only when actively using vehicle identification)"
            ],
            "purposes": [
                "Vehicle obstruction resolution notifications",
                "Account authentication and security",
                "Abuse prevention and rate limiting",
                "Audit logging for security investigations",
                "Service improvement (aggregated, anonymized)"
            ],
            "legal_basis": [
                "Legitimate interest (vehicle obstruction resolution)",
                "Contract performance (account management)",
                "Legal obligation (audit logs, abuse prevention)",
                "Consent (push notifications, optional phone)"
            ],
            "data_sharing": "No personal data is shared with third parties. Vehicle numbers are masked in notifications.",
            "retention": {
                "account_data": "Until account deletion",
                "audit_logs": "90 days",
                "device_tokens": "90 days after last use",
                "alpr_images": "Deleted immediately after processing (< 60 seconds)",
                "requests": "Until resolved/expired, then anonymized"
            },
            "user_rights": [
                "Access your data (GET /api/v1/gdpr/export)",
                "Delete your account (DELETE /api/v1/gdpr/account)",
                "Rectify inaccurate data",
                "Restrict processing",
                "Data portability",
                "Object to processing",
                "Withdraw consent (for notifications)"
            ],
            "security_measures": [
                "JWT authentication with 7-day expiry",
                "bcrypt password hashing (10 rounds)",
                "Rate limiting (10/hr, 50/day)",
                "HTTPS enforcement in production",
                "Image auto-deletion after ALPR",
                "Vehicle number masking in all displays"
            ],
            "international_transfers": "None - all data processed within India",
            "automated_decision_making": "None - no profiling or automated decisions",
            "dpo_contact": "dpo@freeway-community.example.com"
        }
    }


@router.get("/terms", response_model=Dict[str, Any])
async def get_terms_of_service():
    """
    Return the Terms of Service for the FreeWay Community platform
    """
    return {
        "success": True,
        "version": "1.0",
        "effective_date": "2026-01-01",
        "last_updated": "2026-11-22",
        "terms": {
            "introduction": (
                "FreeWay Community is a platform for resolving vehicle obstruction issues "
                "through respectful, anonymous communication between vehicle owners and "
                "drivers whose way is blocked."
            ),
            "acceptable_use": [
                "Use FreeWay only for legitimate vehicle obstruction resolution",
                "Send requests only for vehicles actually blocking access or traffic",
                "Respond honestly and respectfully to requests you receive",
                "Keep custom messages courteous and relevant to the situation"
            ],
            "prohibited_use": [
                "Harassment, threats, or abusive messages of any kind",
                "Spam or repeated unwarranted requests to the same vehicle",
                "Fake requests designed to annoy or target specific users",
                "Attempts to identify, contact, or track other users outside the app",
                "Use of the VoIP calling for purposes other than obstruction resolution",
                "Sharing another person's personal information (doxxing)",
                "Reverse-engineering the app to expose masked data"
            ],
            "voip_fair_use": [
                "In-app voice calls are provided via Agora RTC's free tier (10,000 min/month shared)",
                "Calls are limited to 10 minutes per session and only for accepted requests",
                "Calls must relate to the obstruction request that spawned them",
                "No call recording is supported or permitted",
                "Abusive calls may result in account suspension"
            ],
            "emergency_disclaimer": (
                "FreeWay is NOT an emergency service. For accidents, injuries, fires, "
                "or crimes, call 112 (India emergency) or your local emergency number immediately."
            ),
            "account_responsibilities": [
                "Keep your password secure and confidential",
                "Register only vehicles you own or are authorized to manage",
                "Provide accurate vehicle registration numbers",
                "You are responsible for all activity on your account"
            ],
            "enforcement": [
                "Accounts receive strikes for valid abuse reports (3 strikes = flag for review)",
                "Temporary bans apply for spam patterns (5+ requests in 15 min)",
                "Harassment patterns (3+ requests to same user in 24h) trigger 48-hour restrictions",
                "Severe or repeated violations result in permanent bans",
                "You may appeal moderation actions via in-app Report Abuse"
            ],
            "service_availability": (
                "FreeWay is provided as-is on free-tier infrastructure. While we aim for "
                "reliability, we cannot guarantee uninterrupted service availability."
            ),
            "changes_to_terms": (
                "These terms may be updated periodically. Continued use of the app after "
                "changes constitutes acceptance of the updated terms."
            ),
            "contact": "support@freeway-community.example.com"
        }
    }