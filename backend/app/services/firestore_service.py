"""
Firestore service for real-time data synchronization.
Provides real-time updates for obstruction requests, call sessions, and notifications.
"""
import json
import logging
from typing import Dict, Any, Optional, List
from datetime import datetime
from uuid import UUID

try:
    import firebase_admin
    from firebase_admin import firestore
    FIREBASE_AVAILABLE = True
except ImportError:
    FIREBASE_AVAILABLE = False

from app.core.config import settings
from app.services.firebase_service import firebase_service

logger = logging.getLogger(__name__)


class FirestoreService:
    """Manages real-time data synchronization via Cloud Firestore."""

    _instance: Optional['FirestoreService'] = None
    _initialized: bool = False
    _db: Optional[Any] = None

    def __new__(cls):
        """Singleton pattern to ensure only one Firestore instance"""
        if cls._instance is None:
            cls._instance = super(FirestoreService, cls).__new__(cls)
        return cls._instance

    def initialize(self):
        """Initialize Firestore client (lazy initialization)"""
        if FirestoreService._initialized:
            logger.info("Firestore already initialized, skipping")
            return

        if not FIREBASE_AVAILABLE:
            logger.warning("firebase-admin not installed. Firestore will not be available.")
            return

        try:
            # Ensure Firebase Admin SDK is initialized
            if not firebase_service.is_initialized():
                firebase_service.initialize()

            if firebase_service.is_initialized():
                self._db = firestore.client()
                FirestoreService._initialized = True
                logger.info("Firestore client initialized successfully")
            else:
                logger.warning("Firebase not initialized, Firestore unavailable")
        except Exception as e:
            logger.error(f"Failed to initialize Firestore: {e}")

    def is_initialized(self) -> bool:
        """Check if Firestore is initialized"""
        return FirestoreService._initialized and self._db is not None

    def _get_collection(self, collection_name: str):
        """Get a Firestore collection reference"""
        if not self.is_initialized():
            return None
        return self._db.collection(collection_name)

    # --- Request Synchronization ---

    def sync_request(self, request_data: Dict[str, Any]):
        """Sync a request to Firestore for real-time updates"""
        if not self.is_initialized():
            return

        try:
            # Add server timestamp
            request_data['updatedAt'] = firestore.SERVER_TIMESTAMP
            request_data['syncedAt'] = datetime.utcnow().isoformat()

            doc_ref = self._get_collection('obstructionRequests').document(str(request_data.get('id')))
            doc_ref.set(request_data, merge=True)
            logger.debug(f"Synced request {request_data.get('id')} to Firestore")
        except Exception as e:
            logger.error(f"Failed to sync request to Firestore: {e}")

    def delete_request(self, request_id: str):
        """Delete a request from Firestore"""
        if not self.is_initialized():
            return

        try:
            doc_ref = self._get_collection('obstructionRequests').document(request_id)
            doc_ref.delete()
            logger.debug(f"Deleted request {request_id} from Firestore")
        except Exception as e:
            logger.error(f"Failed to delete request from Firestore: {e}")

    def get_request(self, request_id: str) -> Optional[Dict[str, Any]]:
        """Get a request from Firestore"""
        if not self.is_initialized():
            return None

        try:
            doc_ref = self._get_collection('obstructionRequests').document(request_id)
            doc = doc_ref.get()
            if doc.exists:
                return doc.to_dict()
        except Exception as e:
            logger.error(f"Failed to get request from Firestore: {e}")
        return None

    # --- Call Session Synchronization ---

    def sync_call_session(self, call_data: Dict[str, Any]):
        """Sync a call session to Firestore for real-time updates"""
        if not self.is_initialized():
            return

        try:
            call_data['updatedAt'] = firestore.SERVER_TIMESTAMP
            call_data['syncedAt'] = datetime.utcnow().isoformat()

            doc_ref = self._get_collection('callSessions').document(str(call_data.get('id')))
            doc_ref.set(call_data, merge=True)
            logger.debug(f"Synced call session {call_data.get('id')} to Firestore")
        except Exception as e:
            logger.error(f"Failed to sync call session to Firestore: {e}")

    def delete_call_session(self, call_id: str):
        """Delete a call session from Firestore"""
        if not self.is_initialized():
            return

        try:
            doc_ref = self._get_collection('callSessions').document(call_id)
            doc_ref.delete()
            logger.debug(f"Deleted call session {call_id} from Firestore")
        except Exception as e:
            logger.error(f"Failed to delete call session from Firestore: {e}")

    # --- Notification Synchronization ---

    def sync_notification(self, notification_data: Dict[str, Any]):
        """Sync a notification to Firestore"""
        if not self.is_initialized():
            return

        try:
            notification_data['createdAt'] = firestore.SERVER_TIMESTAMP
            notification_data['syncedAt'] = datetime.utcnow().isoformat()

            doc_ref = self._get_collection('notifications').document()
            doc_ref.set(notification_data)
            logger.debug(f"Synced notification to Firestore")
        except Exception as e:
            logger.error(f"Failed to sync notification to Firestore: {e}")

    # --- User Synchronization ---

    def sync_user(self, user_data: Dict[str, Any]):
        """Sync user data to Firestore"""
        if not self.is_initialized():
            return

        try:
            user_data['updatedAt'] = firestore.SERVER_TIMESTAMP
            user_data['syncedAt'] = datetime.utcnow().isoformat()

            doc_ref = self._get_collection('users').document(str(user_data.get('id')))
            doc_ref.set(user_data, merge=True)
            logger.debug(f"Synced user {user_data.get('id')} to Firestore")
        except Exception as e:
            logger.error(f"Failed to sync user to Firestore: {e}")

    # --- Real-time Listeners ---

    def watch_requests(self, user_id: str, callback):
        """Watch for real-time request updates for a user"""
        if not self.is_initialized():
            return None

        try:
            query = self._get_collection('obstructionRequests').where(
                'targetUserId', '==', user_id
            ).order_by('createdAt', direction=firestore.Query.DESCENDING)

            return query.on_snapshot(callback)
        except Exception as e:
            logger.error(f"Failed to watch requests: {e}")
        return None

    def watch_call_sessions(self, user_id: str, callback):
        """Watch for real-time call session updates for a user"""
        if not self.is_initialized():
            return None

        try:
            query = self._get_collection('callSessions').where(
                'calleeId', '==', user_id
            ).order_by('createdAt', direction=firestore.Query.DESCENDING)

            return query.on_snapshot(callback)
        except Exception as e:
            logger.error(f"Failed to watch call sessions: {e}")
        return None


# Global Firestore service instance
firestore_service = FirestoreService()