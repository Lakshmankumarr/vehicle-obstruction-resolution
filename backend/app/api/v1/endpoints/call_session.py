"""
Masked call session API endpoints.
Handles call initiation, acceptance, and termination with privacy-preserving masked numbers.
"""
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.dependencies import get_current_user
from app.models.user import User
from app.models.request import Request, RequestStatus
from app.models.call_session import CallSession
from app.schemas.call_session import (
    CreateCallSessionRequest,
    CreateCallSessionResponse,
    AcceptCallRequest,
    AcceptCallResponse,
    TerminateCallRequest,
    TerminateCallResponse,
    CallStatusResponse,
)
from app.services.call_service import call_service

router = APIRouter()


@router.post(
    "/session",
    response_model=CreateCallSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_call_session(
    req: CreateCallSessionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Initiates a masked call session for an accepted obstruction request."""
    res = call_service.create_call_session(
        db=db,
        requester=current_user,
        request_id=req.requestId,
        response_type=req.responseType,
    )
    return CreateCallSessionResponse(**res)


@router.post(
    "/session/accept",
    response_model=AcceptCallResponse,
    status_code=status.HTTP_200_OK,
)
def accept_call_session(
    req: AcceptCallRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Accepts an incoming call session."""
    res = call_service.accept_call_session(
        db=db,
        target_user=current_user,
        call_id=req.callId,
    )
    return AcceptCallResponse(**res)


@router.post(
    "/session/terminate",
    response_model=TerminateCallResponse,
    status_code=status.HTTP_200_OK,
)
def terminate_call_session(
    req: TerminateCallRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Terminates a call session."""
    res = call_service.terminate_call_session(
        db=db,
        user=current_user,
        call_id=req.callId,
        reason=req.reason,
    )
    return TerminateCallResponse(**res)


@router.get(
    "/session/{call_id}",
    response_model=CallStatusResponse,
    status_code=status.HTTP_200_OK,
)
def get_call_session_status(
    call_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Gets the current status of a call session."""
    res = call_service.get_call_session_status(
        db=db,
        call_id=call_id,
        user_id=current_user.id,
    )
    return CallStatusResponse(**res)
