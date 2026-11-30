/**
 * FreeWay Community API Client.
 * Connects React Native app to the FastAPI backend.
 *
 * For USB debugging (adb reverse):
 *   - Backend runs on Windows: uvicorn main:app --host 0.0.0.0 --port 8000
 *   - adb reverse tcp:8000 tcp:8000 maps device localhost:8000 -> PC localhost:8000
 *   - Use EXPO_PUBLIC_API_URL=http://127.0.0.1:8000
 *
 * For Wi-Fi/Emulator:
 *   - LAN: EXPO_PUBLIC_API_URL=http://<PC_LAN_IP>:8000
 *   - Emulator: uses http://10.0.2.2:8000 automatically
 */
import { Platform } from "react-native";
import firestore from '@react-native-firebase/firestore';

export const LAN_HOST = process.env.EXPO_PUBLIC_API_URL || "http://192.168.29.87:8000";
export const EMULATOR_HOST = "http://10.0.2.2:8000";
export const LOCAL_HOST = "http://127.0.0.1:8000";

// Default to LOCAL_HOST for USB debugging (adb reverse maps device localhost to PC localhost)
// For Wi-Fi testing, set EXPO_PUBLIC_API_URL to your PC's LAN IP
const DEFAULT_HOST = process.env.EXPO_PUBLIC_API_URL || LOCAL_HOST;
export const API_BASE_URL = `${DEFAULT_HOST}/api/v1`;

class ApiClient {
  constructor() {
    this.token = null;
    this.refreshToken = null;
  }

  setToken(token, refreshToken = null) {
    this.token = token;
    if (refreshToken) this.refreshToken = refreshToken;
  }

  clearToken() {
    this.token = null;
    this.refreshToken = null;
  }

  async request(endpoint, options = {}) {
    const url = `${API_BASE_URL}${endpoint}`;
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    };

    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const errorMsg = data.detail || data.message || `Request failed (${response.status})`;
        throw new Error(errorMsg);
      }

      return data;
    } catch (err) {
      throw err;
    }
  }

  // --- Auth Endpoints ---
  async register(vehicleNumber, password, phoneNumber = null, name = null) {
    return this.request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ vehicleNumber, password, phoneNumber, name }),
    });
  }

  async login(vehicleNumber, password) {
    return this.request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ vehicleNumber, password }),
    });
  }

  async getMe() {
    return this.request("/auth/me", { method: "GET" });
  }

  // --- Vehicle Endpoints ---
  async identifyVehicle(vehicleNumber = null, imageBase64 = null) {
    return this.request("/vehicle/identify", {
      method: "POST",
      body: JSON.stringify({ vehicleNumber, image: imageBase64 }),
    });
  }

  async listVehicles() {
    return this.request("/vehicle/", { method: "GET" });
  }

  async addVehicle(vehicleNumber, nickname = null, vehicleType = "CAR") {
    return this.request("/vehicle/", {
      method: "POST",
      body: JSON.stringify({ vehicleNumber, nickname, vehicleType }),
    });
  }

  async deleteVehicle(vehicleId) {
    return this.request(`/vehicle/${vehicleId}`, { method: "DELETE" });
  }

  // --- In-App VoIP Call Session Endpoints (ZEGOCLOUD Free Tier) ---
  async createCallSession(requestId, responseType) {
    return this.request("/call/session", {
      method: "POST",
      body: JSON.stringify({ requestId, responseType }),
    });
  }

  async acceptCallSession(callId) {
    return this.request("/call/session/accept", {
      method: "POST",
      body: JSON.stringify({ callId }),
    });
  }

  async terminateCallSession(callId, reason) {
    return this.request("/call/session/terminate", {
      method: "POST",
      body: JSON.stringify({ callId, reason }),
    });
  }

  async getCallSessionStatus(callId) {
    return this.request(`/call/session/${callId}`, { method: "GET" });
  }

  // Subscribe to real-time call session updates via Firestore
  subscribeToCallSession(callId, callback) {
    let unsubscribe = null;
    let fallbackInterval = null;

    try {
      // Real-time Firestore listener (primary)
      const docRef = firestore().collection('callSessions').doc(String(callId));
      unsubscribe = docRef.onSnapshot((docSnapshot) => {
        if (!docSnapshot.exists) return;
        const data = docSnapshot.data();
        if (data && callback) {
          // Map Firestore data to the same shape as REST API
          callback({
            success: true,
            callId,
            status: data.status,
            channelName: data.channelName,
            callerId: data.callerId,
            calleeId: data.calleeId,
            requestId: data.requestId,
            createdAt: data.createdAt?.toDate?.()?.toISOString() ?? data.createdAt,
            startedAt: data.startedAt?.toDate?.()?.toISOString() ?? data.startedAt,
            endedAt: data.endedAt?.toDate?.()?.toISOString() ?? data.endedAt,
            expiresAt: data.expiresAt?.toDate?.()?.toISOString() ?? data.expiresAt,
          });
        }
      }, (err) => {
        console.warn('Firestore call session listener error:', err);
        // Fall back to REST polling if Firestore fails
        if (!fallbackInterval) {
          fallbackInterval = setInterval(async () => {
            try {
              const response = await this.getCallSessionStatus(callId);
              if (response.success && callback) {
                callback(response);
              }
            } catch (err) {
              console.warn('Call session polling fallback error:', err);
            }
          }, 3000);
        }
      });
    } catch (err) {
      console.warn('Failed to attach Firestore listener, falling back to polling:', err);
      fallbackInterval = setInterval(async () => {
        try {
          const response = await this.getCallSessionStatus(callId);
          if (response.success && callback) {
            callback(response);
          }
        } catch (err) {
          console.warn('Call session polling fallback error:', err);
        }
      }, 3000);
    }

    return () => {
      if (unsubscribe) {
        try { unsubscribe(); } catch (e) { console.warn('Error unsubscribing:', e); }
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
      }
    };
  }

  // --- Agora RTC Token ---
  async getAgoraToken(channelName, uid = 0) {
    return this.request(`/agora/token?channelName=${encodeURIComponent(channelName)}&uid=${uid}`, {
      method: "GET",
    });
  }

  // --- Obstruction Request Endpoints ---
  async createRequest(targetVehicle, message = null, isEmergency = false) {
    return this.request("/request/", {
      method: "POST",
      body: JSON.stringify({ targetVehicle, message, isEmergency }),
    });
  }

  async respondRequest(requestId, response, responseMessage = null, etaMinutes = null) {
    return this.request("/request/respond", {
      method: "POST",
      body: JSON.stringify({ requestId, response, responseMessage, etaMinutes }),
    });
  }

  async resolveRequest(requestId) {
    return this.request(`/request/${requestId}/resolve`, { method: "POST" });
  }

  async cancelRequest(requestId) {
    return this.request(`/request/${requestId}/cancel`, { method: "POST" });
  }

  async getRequestStatus(requestId) {
    return this.request(`/request/${requestId}`, { method: "GET" });
  }

  async getHistory() {
    return this.request("/request/history", { method: "GET" });
  }

  // --- ALPR Scan ---
  async scanPlate(base64Image) {
    return this.request("/alpr/scan", {
      method: "POST",
      body: JSON.stringify({ image: base64Image }),
    });
  }

  // --- Report Abuse ---
  async submitReport(targetUserId, reason, description = null, requestId = null) {
    return this.request("/report/", {
      method: "POST",
      body: JSON.stringify({ targetUserId, reason, description, requestId }),
    });
  }

  async getHealth() {
    return this.request("/health", { method: "GET" });
  }

  // --- GDPR Compliance ---
  async exportUserData() {
    return this.request("/gdpr/export", { method: "GET" });
  }

  async deleteAccount() {
    return this.request("/gdpr/account", { method: "DELETE" });
  }

  async getPrivacyPolicy() {
    return this.request("/gdpr/privacy-policy", { method: "GET" });
  }

  // --- Device Token Registration ---
  async registerDeviceToken(token, deviceType = 'ANDROID') {
    return this.request("/notification/device-token", {
      method: "POST",
      body: JSON.stringify({ token, deviceType }),
    });
  }

  async toggleDeviceToken(token, enabled) {
    return this.request("/notification/toggle-device-token", {
      method: "POST",
      body: JSON.stringify({ token, enabled, deviceType: "ANDROID" }),
    });
  }
}

export const api = new ApiClient();
