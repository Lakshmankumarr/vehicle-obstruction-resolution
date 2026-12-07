/**
 * FreeWay Community Cloud Functions (OPTIONAL - Requires Firebase Blaze Plan)
 *
 * IMPORTANT: Firebase Cloud Functions require the paid Blaze plan to deploy.
 * This project is designed to run on the FREE Firebase Spark Plan.
 *
 * For the free tier, all call signaling is handled CLIENT-SIDE via:
 *   - Firestore real-time listeners (onSnapshot) for callSessions
 *   - FCM push notifications sent from Python backend (FastAPI) for:
 *     - New obstruction requests (OBSTRUCTION_REQUEST)
 *     - Request responses (REQUEST_RESPONSE)
 *     - Incoming call fallback when app is backgrounded/killed (INCOMING_CALL)
 *
 * The ZEGOCLOUD VoIP SDK handles all voice calling client-side with
 * 10,000 free minutes/month - no PSTN, no Twilio, no paid services needed.
 *
 * KEEP THESE FUNCTIONS FOR REFERENCE ONLY - They cannot be deployed on Spark plan.
 * If you upgrade to Blaze plan, you can deploy these for server-side FCM triggers.
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";

admin.initializeApp();

// Firestore database instance
const db = admin.firestore();

/**
 * Triggered when a request is created - sends FCM notification (OPTIONAL - requires Blaze)
 * RECOMMENDED: Move this logic to Python backend (FastAPI) for free tier compatibility
 */
export const onRequestCreated = functions.firestore
  .document("obstructionRequests/{requestId}")
  .onCreate(async (snap) => {
    const requestData = snap.data();

    // Get target user's device tokens
    const tokensSnapshot = await db.collection("deviceTokens")
      .where("userId", "==", requestData.targetUserId)
      .where("isActive", "==", true)
      .get();

    const tokens: string[] = [];
    tokensSnapshot.forEach((doc) => {
      tokens.push(doc.data().token);
    });

    if (tokens.length === 0) {
      functions.logger.info(`No device tokens for user ${requestData.targetUserId}`);
      return;
    }

    // Send FCM notification
    const message: admin.messaging.MulticastMessage = {
      tokens,
      notification: {
        title: "🚗 Vehicle Move Request",
        body: `Your vehicle ${requestData.targetVehicle} is blocking someone. Please move it.`,
      },
      data: {
        type: "OBSTRUCTION_REQUEST",
        requestId: snap.id,
        vehicle: String(requestData.targetVehicle || ""),
        message: String(requestData.message || ""),
      },
      android: {
        priority: "high",
        notification: {
          channelId: "freeway_notifications",
          priority: "high",
          defaultSound: true,
          defaultVibrateTimings: true,
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
            badge: 1,
            contentAvailable: true,
          },
        },
      },
    };

    try {
      const response = await admin.messaging().sendEachForMulticast(message);
      functions.logger.info(`Sent notification for ${snap.id}: ${response.successCount} success, ${response.failureCount} failures`);
    } catch (error) {
      functions.logger.error(`FCM send failed for ${snap.id}:`, error);
    }
  });

/**
 * Triggered when a request is updated - sends response notification to requester (OPTIONAL - requires Blaze)
 * RECOMMENDED: Move this logic to Python backend (FastAPI) for free tier compatibility
 */
export const onRequestUpdated = functions.firestore
  .document("obstructionRequests/{requestId}")
  .onUpdate(async (change, context) => {
    const before = change.before.data();
    const after = change.after.data();

    // Only send notification on status change to accepted states
    if (before.status === after.status) return;

    const acceptedStatuses = ["ACKNOWLEDGED", "ON_MY_WAY", "MOVING", "CANNOT_MOVE"];
    if (!acceptedStatuses.includes(after.status)) return;

    // Get requester's device tokens
    const tokensSnapshot = await db.collection("deviceTokens")
      .where("userId", "==", after.requesterId)
      .where("isActive", "==", true)
      .get();

    const tokens: string[] = [];
    tokensSnapshot.forEach((doc) => {
      tokens.push(doc.data().token);
    });

    if (tokens.length === 0) {
      functions.logger.info(`No device tokens for user ${after.requesterId}`);
      return;
    }

    // Prepare notification based on response type
    let title = "⚡ Vehicle Owner Responded";
    let body = "";
    if (after.status === "ON_MY_WAY" || after.status === "MOVING") {
      body = `Owner is on the way! Estimated time: ${after.etaMinutes || 5} mins.`;
    } else if (after.status === "CANNOT_MOVE") {
      body = `Owner cannot move the vehicle right now: ${after.responseMessage || "See details in app"}`;
    } else {
      body = after.responseMessage || "Owner sent an update regarding your request.";
    }

    const message: admin.messaging.MulticastMessage = {
      tokens,
      notification: { title, body },
      data: {
        type: "REQUEST_RESPONSE",
        requestId: context.params.requestId,
        response: String(after.status || ""),
        eta: String(after.etaMinutes || 0),
      },
      android: {
        priority: "high",
        notification: {
          channelId: "freeway_notifications",
          priority: "high",
          defaultSound: true,
          defaultVibrateTimings: true,
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
            badge: 1,
            contentAvailable: true,
          },
        },
      },
    };

    try {
      const response = await admin.messaging().sendEachForMulticast(message);
      functions.logger.info(`Sent response notification for ${context.params.requestId}: ${response.successCount} success`);
    } catch (error) {
      functions.logger.error(`FCM send failed for response ${context.params.requestId}:`, error);
    }
  });

/**
 * Triggered when a call session is created - sends INCOMING_CALL FCM as fallback (OPTIONAL - requires Blaze)
 * RECOMMENDED: Use Firestore real-time listeners for call signaling on free tier.
 * This FCM is only a fallback when app is backgrounded/killed.
 */
export const onCallSessionCreated = functions.firestore
  .document("callSessions/{callId}")
  .onCreate(async (snap, context) => {
    const callData = snap.data();
    const callId = context.params.callId;

    // Get callee's device tokens for incoming call fallback notification
    const tokensSnapshot = await db.collection("deviceTokens")
      .where("userId", "==", callData.calleeId)
      .where("isActive", "==", true)
      .get();

    const tokens: string[] = [];
    tokensSnapshot.forEach((doc) => {
      tokens.push(doc.data().token);
    });

    if (tokens.length === 0) {
      functions.logger.info(`No device tokens for incoming call to user ${callData.calleeId}`);
      return;
    }

    // Send INCOMING_CALL FCM as fallback for backgrounded/killed app
    const message: admin.messaging.MulticastMessage = {
      tokens,
      notification: {
        title: "📞 Incoming Voice Call",
        body: "Someone is calling you about a vehicle obstruction. Tap to answer.",
      },
      data: {
        type: "INCOMING_CALL",
        callId: callId,
        callerId: String(callData.callerId || ""),
        requestId: String(callData.requestId || ""),
      },
      android: {
        priority: "high",
        notification: {
          channelId: "freeway_notifications",
          priority: "high",
          defaultSound: true,
          defaultVibrateTimings: true,
        },
      },
      apns: {
        payload: {
          aps: {
            sound: "default",
            badge: 1,
            contentAvailable: true,
          },
        },
      },
    };

    try {
      const response = await admin.messaging().sendEachForMulticast(message);
      functions.logger.info(`Sent INCOMING_CALL notification for ${callId}: ${response.successCount} success`);
    } catch (error) {
      functions.logger.error(`FCM send failed for INCOMING_CALL ${callId}:`, error);
    }
  });