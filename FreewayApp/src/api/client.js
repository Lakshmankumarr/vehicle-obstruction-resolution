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
import { Platform, AppState } from "react-native";
import firestore from '@react-native-firebase/firestore';

export const LAN_HOST = process.env.EXPO_PUBLIC_API_URL || "http://192.168.29.87:8000";
export const EMULATOR_HOST = "http://10.0.2.2:8000";
export const LOCAL_HOST = "http://127.0.0.1:8000";

// Default to LOCAL_HOST for USB debugging (adb reverse maps device localhost to PC localhost)
// For Wi-Fi testing, set EXPO_PUBLIC_API_URL to your PC's LAN IP
const DEFAULT_HOST = (process.env.EXPO_PUBLIC_API_URL || LOCAL_HOST).replace(/\/+$/, "").replace(/\/api\/v1$/, "");
export const API_BASE_URL = `${DEFAULT_HOST}/api/v1`;

class ApiClient {
  constructor() {
    this.token = null;
    this.refreshToken = null;
    // Retry configuration
    this.maxRetries = 3;
    this.baseDelay = 1000; // 1 second base delay
    this.maxDelay = 10000; // 10 seconds max delay
  }

  setToken(token, refreshToken = null) {
    this.token = token;
    if (refreshToken) this.refreshToken = refreshToken;
  }

  clearToken() {
    this.token = null;
    this.refreshToken = null;
  }

  // Exponential backoff delay calculation
  calculateDelay(attempt) {
    const delay = Math.min(
      this.baseDelay * Math.pow(2, attempt) + Math.random() * 1000,
      this.maxDelay
    );
    return delay;
  }

  async request(endpoint, options = {}, retryOptions = {}) {
    const { retries = this.maxRetries, isRetryable = true } = retryOptions;
    const url = `${API_BASE_URL}${endpoint}`;
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    };

    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    let lastError;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await fetch(url, {
          ...options,
          headers,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          let errorMsg = `Request failed (${response.status})`;
          if (Array.isArray(data.detail)) {
            errorMsg = data.detail.map(d => d?.msg || JSON.stringify(d)).join(', ');
          } else if (typeof data.detail === 'string') {
            errorMsg = data.detail;
          } else if (data.detail && typeof data.detail === 'object') {
            errorMsg = data.detail.msg || JSON.stringify(data.detail);
          } else if (typeof data.message === 'string') {
            errorMsg = data.message;
          }
          const error = new Error(errorMsg);
          error.status = response.status;
          error.data = data;
          throw error;
        }

        return data;
      } catch (err) {
        lastError = err;

        // Don't retry on non-retryable errors (4xx except 429)
        if (!isRetryable || (err.status >= 400 && err.status < 500 && err.status !== 429)) {
          throw err;
        }

        // If this was the last attempt, throw the error
        if (attempt === retries) {
          throw err;
        }

        // Wait before retrying with exponential backoff
        const delay = this.calculateDelay(attempt);
        console.warn(`Request failed (attempt ${attempt + 1}/${retries + 1}), retrying in ${delay}ms:`, err.message);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw lastError;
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

  // --- In-App VoIP Call Session Endpoints (Agora RTC Free Tier) ---
  async createCallSession(requestId, responseType) {
    // Ensure snake_case response_type to match backend CallService.create_call_session()
    return this.request("/call/session", {
      method: "POST",
      body: JSON.stringify({ requestId, responseType: responseType || "ACKNOWLEDGED" }),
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
    let isActive = true;

    const cleanup = () => {
      isActive = false;
      if (unsubscribe) {
        try { unsubscribe(); } catch (e) { console.warn('Error unsubscribing:', e); }
        unsubscribe = null;
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
        fallbackInterval = null;
      }
    };

    const startListener = () => {
      if (!isActive) return;

      try {
        // Real-time Firestore listener (primary)
        const docRef = firestore().collection('callSessions').doc(String(callId));
        unsubscribe = docRef.onSnapshot((docSnapshot) => {
          if (!isActive) return;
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
          if (!isActive) return;
          console.warn('Firestore call session listener error:', err);
          // Fall back to REST polling if Firestore fails
          if (!fallbackInterval) {
            fallbackInterval = setInterval(async () => {
              if (!isActive) return;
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
        if (!isActive) return;
        console.warn('Failed to attach Firestore listener, falling back to polling:', err);
        fallbackInterval = setInterval(async () => {
          if (!isActive) return;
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
    };

    // Start the listener
    startListener();

    // Listen for app state changes to re-establish listener if needed
    const appStateListener = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isActive && !unsubscribe && !fallbackInterval) {
        console.log('App became active, re-establishing Firestore listener for call session');
        startListener();
      }
    });

    return () => {
      isActive = false;
      cleanup();
      appStateListener.remove();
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

  // --- Profile Management ---
  async updateProfile(name, phoneNumber) {
    const body = {};
    if (name !== undefined && name !== null) body.name = name;
    if (phoneNumber !== undefined && phoneNumber !== null) body.phoneNumber = phoneNumber;
    return this.request("/profile/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }, { retries: 1 });
  }

  async changePassword(currentPassword, newPassword) {
    return this.request("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }, { retries: 0 });
  }

  async getTermsOfService() {
    return this.request("/gdpr/terms", { method: "GET" });
  }

  // --- Device Token Unregister (logout) ---
  async unregisterDeviceToken(token) {
    return this.request(`/notification/device-token/${encodeURIComponent(token)}`, {
      method: "DELETE",
    }, { retries: 1 });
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

  // --- 24h Sender Mute / Unmute ---
  async muteSender24h(targetUserId, hours = 24) {
    return this.request("/profile/mute", {
      method: "POST",
      body: JSON.stringify({ targetUserId: String(targetUserId), hours }),
    });
  }

  async unmuteSender(targetUserId) {
    return this.request("/profile/unmute", {
      method: "POST",
      body: JSON.stringify({ targetUserId: String(targetUserId) }),
    });
  }

  async getMuteStatus(targetUserId) {
    return this.request(`/profile/mute-status/${encodeURIComponent(String(targetUserId))}`, {
      method: "GET",
    });
  }
}

export const api = new ApiClient();
