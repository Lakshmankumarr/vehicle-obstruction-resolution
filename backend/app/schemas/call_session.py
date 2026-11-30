"""
Schemas for in-app VoIP call session endpoints (ZEGOCLOUD Free Tier).
No PSTN phone numbers - privacy via Firebase userId + callId.
"""
from uuid import UUID
from pydantic import BaseModel, Field
from typing import Optional


class CreateCallSessionRequest(BaseModel):
    requestId: UUID = Field(..., description="The obstruction request ID to link the call to")
    responseType: str = Field(..., description="Type of response expected (e.g., 'ON_MY_WAY', 'ACKNOWLEDGED')")


class CreateCallSessionResponse(BaseModel):
    success: bool = Field(..., description="Whether the call session was created successfully")
    callId: UUID = Field(..., description="The unique call session ID (also ZEGOCLOUD roomId)")
    callerId: str = Field(..., description="Anonymous identifier for the caller (FW-<uuid>)")
    calleeId: str = Field(..., description="Anonymous identifier for the callee (FW-<uuid>)")
    status: str = Field(..., description="Initial status of the call session (RINGING)")


class AcceptCallRequest(BaseModel):
    callId: UUID = Field(..., description="The unique call session ID to accept")


class AcceptCallResponse(BaseModel):
    success: bool = Field(..., description="Whether the call session was accepted successfully")
    callId: UUID = Field(..., description="The unique call session ID")
    callerId: str = Field(..., description="Anonymous identifier for the caller")
    calleeId: str = Field(..., description="Anonymous identifier for the callee")
    status: str = Field(..., description="New status of the call session (ACTIVE)")


class TerminateCallRequest(BaseModel):
    callId: UUID = Field(..., description="The unique call session ID to terminate")
    reason: str = Field(..., description="Reason for terminating the call (e.g., 'normal', 'declined', 'no-answer')")


class TerminateCallResponse(BaseModel):
    success: bool = Field(..., description="Whether the call session was terminated successfully")
    callId: UUID = Field(..., description="The unique call session ID")
    status: str = Field(..., description="Final status of the call session (ENDED)")


class CallStatusResponse(BaseModel):
    success: bool = Field(..., description="Whether the call session status was retrieved successfully")
    callId: UUID = Field(..., description="The unique call session ID")
    status: str = Field(..., description="Current status of the call session (RINGING, ACTIVE, ENDED, DECLINED, MISSED)")
    callerId: str = Field(..., description="Anonymous identifier for the caller")
    calleeId: str = Field(..., description="Anonymous identifier for the callee")
    createdAt: str = Field(..., description="Timestamp when call session was created")
    startedAt: Optional[str] = Field(..., description="Timestamp when call session started (null if not started)")
    endedAt: Optional[str] = Field(..., description="Timestamp when call session ended (null if not ended)")
    expiresAt: Optional[str] = Field(..., description="Timestamp when call session expires (null if not set)")