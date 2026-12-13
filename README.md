# FreeWay Community — Vehicle Obstruction Resolution Platform

A privacy-focused mobile platform that resolves vehicle blocking issues end-to-end: identify the blocking vehicle, notify its registered owner in real time, coordinate a response, and talk it through on a **free in-app VoIP voice call** — all without anyone exposing a phone number.

**Current status: fully working end-to-end** — obstruction requests, FCM data-only notifications, Notifee full-screen/lock-screen incoming call alerts with looping ringtone + vibration, and Agora RTC voice calling between two devices.

## 🎯 Overview

1. A **sender** whose way is blocked enters (or ALPR-scans) the blocking vehicle's plate.
2. The **FastAPI backend** looks up the registered owner, creates a request in SQLite/Firestore, and fires a **data-only FCM** notification.
3. The **owner's device** (foreground, backgrounded, or killed) shows a **full-screen incoming-call-style alert** via Notifee with looping ringtone and vibration.
4. The owner **accepts**, which unlocks a **free Agora RTC voice call** between both parties over an ephemeral channel (`callId`) — no phone numbers involved anywhere.
5. Either party marks the obstruction **resolved**; both receive completion notifications.

## ✨ What's Working

### Core Platform
- 🔐 **JWT authentication** — register/login by vehicle number + password, bcrypt hashing, token persistence across restarts
- 🚗 **Vehicle identification** — manual plate entry (ALPR provider pluggable: mock / Plate Recognizer / OpenALPR)
- 📨 **Obstruction requests** — create → notified → acknowledged → on-my-way → resolved/cancelled/expired, with 30-minute auto-expiry and cooldown-based duplicate prevention
- 📊 **Request history** — combined sent/received feed with live polling while requests are active
- 🚩 **Abuse reporting & moderation** — reports, strike counting, rate limiting (30/hr, 150/day), audit logging

### Real-Time Notifications (FCM + Notifee)
- 🔔 **Data-only FCM** payloads for `OBSTRUCTION_REQUEST`, `REQUEST_RESPONSE`, `INCOMING_CALL`, `CALL_TERMINATED`
- 📞 **Full-screen incoming call UI** — Notifee `freeway_incoming_calls_v1` channel, `CALL` category, full-screen intent that wakes the lock screen (`showWhenLocked` + `turnScreenOn`)
- 🔊 **Looping ringtone + vibration** — bundled `ringtone.wav` via Agora audio mixing, repeating vibration pattern
- ✅ **Answer / Decline actions** directly from the notification shade, including when the app was killed
- 🔁 **Cold-start recovery** — pending incoming call persisted in AsyncStorage so the CallScreen opens immediately after a full-screen launch

### Free VoIP Calling (Agora RTC)
- 📞 **In-app voice calls** — `createAgoraRtcEngine`, `ChannelProfileCommunication`, audio-only (video disabled)
- 🔑 **Secured-mode tokens** — backend `GET /api/v1/agora/token` returns short-lived `Role_Publisher` RTC tokens (3600s); the **App Certificate never leaves the server**
- 🎙️ **Call controls** — mute/unmute, end call, remote-user join/leave detection, clean `leaveChannel()` + `release()` teardown
- 💰 **Permanently free** — Agora free plan: 10,000 voice minutes/month, recurring, no credit card
- 🙈 **True privacy** — callers see only anonymous IDs (`FW-xxxxxxxx`); no `phoneNumber` is stored, transmitted, or dialed

### Infrastructure
- ⚡ **FastAPI + SQLite** (zero-config local dev; Postgres-ready via `DATABASE_URL`)
- 🔥 **Firebase Spark (free) plan only** — Firestore for request/call-state sync, FCM for push. **No paid Blaze Cloud Functions required** — call signaling is client-managed; FCM is sent from the Python backend
- 🧪 **22 passing backend tests** covering auth, requests, vehicles, e2e flow

## 🏗️ End-to-End Architecture

```
┌──────────────────────┐         ┌──────────────────────────┐
│  FreewayApp (Expo)   │  HTTPS  │   FastAPI Backend :8000  │
│  React Native 0.88   │────────▶│   (uvicorn, SQLite)      │
└──────────┬───────────┘         └──────┬───────────┬───────┘
           │                            │           │
           │ FCM data-only push         │ write     │ RTC token
           ▼                            ▼           ▼
   ┌───────────────┐          ┌──────────────┐  ┌──────────────┐
   │ Firebase FCM  │          │   SQLite     │  │ Agora Token  │
   │ (free plan)   │          │ freeway.db   │  │  Builder     │
   └───────┬───────┘          └──────────────┘  └──────────────┘
           │ INCOMING_CALL data payload
           ▼
   ┌───────────────────────────────────────────┐
   │  Notifee full-screen notification         │
   │  (ringtone loop + vibration + lockscreen) │
   └───────────────────┬───────────────────────┘
                       │ Answer
                       ▼
        ┌──────────────────────────────┐
        │  Agora RTC voice channel     │
        │  (channelName = callId)      │◀──── both devices join with
        └──────────────────────────────┘      backend-issued tokens
```

### Notification & Call Flow (sequence)

```
Sender                Backend                    FCM            Receiver
  │ create request ────▶│                          │                │
  │                     │ insert request (SQLite)  │                │
  │                     │ sync doc (Firestore)     │                │
  │                     │── OBSTRUCTION_REQUEST ──▶│── data push ──▶│
  │                     │                          │      Notifee full-screen alert
  │                     │                          │      (ringtone loop + vibrate)
  │                     │◀──────────────────────────────── accept ──│
  │                     │ status=ACTIVE            │                │
  │ ◀── REQUEST_RESPONSE ────────────────────────│                │
  │                     │                          │                │
  │ "Call Owner" ──────▶│ create CallSession       │                │
  │                     │── INCOMING_CALL ────────▶│── data push ──▶│
  │ GET /agora/token ──▶│ (Role_Publisher, 3600s)  │                │
  │ ◀── {token,appId} ──│                          │                │
  │ joinChannel(callId) │                          │ joinChannel(callId)
  │ ═════════════ Agora RTC voice channel established ═══════════│
  │ end call ──────────▶│ terminate session ──────▶│─ CALL_TERMINATED ─▶
```

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Mobile | React Native 0.88, Expo SDK 58 (prebuild/dev-client), React Navigation 6 |
| Voice | Agora RTC (`react-native-agora` 4.x) — free plan, secured mode |
| Notifications | Firebase Cloud Messaging (data-only), Notifee 9.x full-screen alerts |
| Backend | Python 3.11, FastAPI, Uvicorn, SQLAlchemy 2 |
| Database | SQLite (`freeway.db`, dev) / PostgreSQL-ready |
| Sync | Firebase Firestore (free Spark plan, security rules included) |
| Auth | JWT (HS256), bcrypt |
| Caching | Redis (optional, graceful in-memory fallback) |
| Push infra | firebase-admin 6.x (token sends from Python — no Blaze needed) |

## 📁 Project Layout

```
FreewayApp/                 # React Native / Expo mobile app
  src/api/client.js         # API client (USB-debugging aware base URL)
  src/services/notificationService.js  # FCM + Notifee incoming-call engine
  src/screens/main/CallScreen.js       # Agora RTC voice call UI
  android/                  # Native Android project (permissions, ringtone.wav)
backend/                    # FastAPI backend
  app/api/v1/endpoints/     # auth, request, vehicle, call_session, agora, ...
  app/services/             # call_service, agora_service, notification_service, ...
  credentials/              # firebase service account (gitignored — local only)
  functions/                # OPTIONAL Blaze-plan Cloud Functions (reference only)
  firestore.rules           # Firestore security rules (Spark-plan compatible)
DEPLOYMENT.md               # Full deployment guide
```

## 🚀 Setup & Testing

### Backend
```bash
cd backend
python -m venv venv && venv\Scripts\activate   # Windows
pip install -r requirements.txt
copy .env.example .env    # then fill: AGORA_APP_ID, AGORA_APP_CERTIFICATE,
                          # FIREBASE_CREDENTIALS_PATH, SECRET_KEY
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```
Verify: `curl http://localhost:8000/api/v1/health`

### Mobile (physical Android device, USB debugging — recommended)
```bash
cd FreewayApp
npm install
# .env: EXPO_PUBLIC_API_URL=http://127.0.0.1:8000
#       EXPO_PUBLIC_AGORA_APP_ID=<your agora app id>
npm run start:usb       # adb reverse 8081 + 8000, Metro on localhost
npx expo run:android    # build & install dev client
```
`adb reverse` routes device `localhost:8000` → PC `localhost:8000` over USB, bypassing Wi-Fi/firewall issues entirely.

### Firebase & Agora configuration
1. **Agora** (console.agora.io): create *Voice Call* project in **Secured Mode (App ID + Primary Certificate)**. App ID → `FreewayApp/.env`, App ID + Certificate → `backend/.env`.
2. **Firebase** (console.firebase.google.com/project/free-community-ea18c): enable Firestore + Cloud Messaging, download `google-services.json` into `FreewayApp/`, deploy rules: `firebase deploy --only firestore:rules,firestore:indexes`.
3. Service account JSON goes in `backend/credentials/` (gitignored).

### Two-device test flow
1. Register **User A** (vehicle `MH12AB1234`) and **User B** (vehicle `MH12CD5678`) on separate devices.
2. As A: send an obstruction request for `MH12CD5678` → B gets a full-screen ringing alert even with the app killed.
3. B taps **Answer** → request status syncs to `ACKNOWLEDGED` on A's screen within seconds.
4. As A: tap **📞 Call Owner (VoIP)** → both phones join the Agora channel and can talk; mute/end work on either side.
5. Either party taps **Mark as Resolved** → completion notification on the other device.

### Run backend tests
```bash
cd backend && python -m pytest tests/ -v
```

## 📡 Key API Endpoints

| Endpoint | Purpose |
|----------|---------|
| `POST /api/v1/auth/register` / `login` | JWT auth |
| `POST /api/v1/request/` | Create obstruction request (+ FCM to owner) |
| `POST /api/v1/request/respond` | Owner responds (ACKNOWLEDGED / MOVING / CANNOT_MOVE) |
| `POST /api/v1/request/{id}/resolve` / `cancel` | Close a request |
| `GET  /api/v1/request/history` | Sent + received requests |
| `POST /api/v1/call/session` | Create VoIP call session (accepted requests only) |
| `POST /api/v1/call/session/accept` / `terminate` | Call lifecycle |
| `GET  /api/v1/agora/token?channelName=&uid=` | Short-lived RTC token (auth required) |
| `POST /api/v1/notification/device-token` | Register FCM token |

## 🌍 Free Public Deployment (Zero Cost, No ADB Required)

### Prerequisites (one-time, 5 min)
- GitHub account
- Render account (free web service + PostgreSQL + Redis)
- Neon.tech account (free PostgreSQL) OR use Render's built-in Postgres
- Expo account (for EAS Build)
- Agora.io account (free 10k min/mo)

---

### 1. Backend on Render (Free Web Service)

1. Push this repo to GitHub (already done: `git push origin main`)
2. **Neon PostgreSQL** (free 0.5 GB):
   - Sign up at https://neon.tech → Create project → Copy connection string
   - Or use Render's built-in Postgres (see `render.yaml`)
3. **Render Web Service**:
   - New Web Service → Connect GitHub repo
   - Runtime: Docker (uses `backend/Dockerfile`)
   - Region: Oregon (US West) — lowest latency for India users
   - Environment variables (set in Render dashboard → Environment):
     ```
     DATABASE_URL=<Neon connection string>
     AGORA_APP_ID=<your agora app id>
     AGORA_APP_CERTIFICATE=<your agora primary certificate>
     AGORA_TOKEN_EXPIRY_SECONDS=3600
     FIREBASE_CREDENTIALS_JSON=<base64 of service account JSON>
     SECRET_KEY=<openssl rand -base64 32>
     NOTIFICATION_PROVIDER=firebase
     DEBUG=false
     ```
   - Health check: `/health` (already in Dockerfile)
   - Render auto-deploys on push to `main`

---

### 2. Firebase (Spark Plan — Forever Free)

1. Console → Project `free-community-ea18c` → **Firestore Database** → Create (Native mode)
2. **Cloud Messaging** → Enable → Copy Server key (not needed; server uses Admin SDK)
4. **App Check** → Optional: enforce App Check tokens
4. Deploy rules:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
5. Download `google-services.json` → place in `FreewayApp/`

---

### 3. Agora RTC (Free — 10k min/mo forever)

1. https://console.agora.io → New Project → **Voice Call** → choose **Secured Mode (App ID + Primary Certificate)**
2. Copy **App ID** → `FreewayApp/.env` as `EXPO_PUBLIC_AGORA_APP_ID`
3. Copy **Primary Certificate** → `backend/.env` as `AGORA_APP_CERTIFICATE`
4. App ID also in Render env var `AGORA_APP_ID`

---

### 4. Android Build & Distribution (EAS Build)

```bash
cd FreewayApp
npm install -g eas-cli
eas login
eas build:configure   # creates eas.json (already done)
eas build --platform android --profile preview   # free internal APK
# or
eas build --platform android --profile production  # signed AAB/APK
```

Outputs:
- `preview` → `expo.dev` download link (shareable, installable on any Android)
- `production` → signed `.apk` / `.aab` for Play Store or direct install

> **No ADB, no USB, no `adb reverse`** — the APK works on any Android device over mobile data/Wi-Fi.

---

### 5. Secrets Management (Never Commit Secrets)

| Secret | Where | Notes |
|--------|-------|-------|
| `AGORA_APP_CERTIFICATE` | Render Env Var, `backend/.env` | **Never in client** |
| `FIREBASE_CREDENTIALS_JSON` | Render Env Var (base64 of `service-account.json`) | **Never in client** |
| `SECRET_KEY` | Render Env Var (auto-generated if omitted) | Auto-generated if omitted |
| `AGORA_APP_ID` | Render + `FreewayApp/.env` | Safe in client |
| `SECRET_KEY` | `openssl rand -base64 32` | Rotate yearly |

> `.env`, `credentials/`, `*.key`, `*.pem` are in `.gitignore` — never committed.

---

### 6. Verification Checklist (Post-Deploy)

```bash
# Backend health
curl https://your-app.onrender.com/api/v1/health
# → {"status": "ok"}

# Agora token endpoint (auth required)
curl -H "Authorization: Bearer <jwt>" \
  "https://your-app.onrender.com/api/v1/agora/token?channelName=test&uid=0"
# → {"token": "...", "uid": 0, "appId": "..."}

# Firestore rules deployed
firebase deploy --only firestore:rules,firestore:indexes

# EAS build
eas build --platform android --profile preview
# → shareable .apk link
```

### 🔧 Troubleshooting

| Symptom | Fix |
|---------|-----|
| "Agora call fails" | Verify `EXPO_PUBLIC_AGORA_APP_ID` matches Render `AGORA_APP_ID`; check certificate matches |
| "FCM not arriving" | Verify `google-services.json` package name = `com.freewaycommunity.app` |
| "Voice call audio not working" | Check microphone permission, Agora App ID, and network |
| "Android build fails" | Clear gradle cache: `cd android && ./gradlew clean` |
| "Database connection" | Verify Cloud SQL proxy or connection string |

---

## 📋 Remaining Items

- [ ] Replace REST polling in `subscribeToCallSession` with native Firestore `onSnapshot` listeners for sub-second call-state sync
- [ ] Firestore security-rule hardening pass with integration tests against the emulator
- [ ] iOS build parity (Notifee + Agora config for iOS)
- [ ] Release keystore for signed production APKs (EAS build profile)
- [ ] Optional: App Check enforcement on Firestore + backend

---

## 🤝 Contributing / Support

See [DEPLOYMENT.md](DEPLOYMENT.md) for the full deployment guide, and `.kiro/specs/freeway-community/` for the requirements and design documents.

---

**Built with ❤️ for solving real-world parking problems — 100% free-tier infrastructure.**

