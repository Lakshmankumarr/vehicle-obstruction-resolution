# FreeWay Community - Deployment Guide

This guide covers the complete deployment process for the FreeWay Community application, including:
- Backend (FastAPI + Firebase)
- Frontend (React Native / Expo)
- Firebase Cloud Functions
- Firestore Security Rules

## Prerequisites

1. **Firebase Project**: `free-community-ea18c` (already created)
2. **Google Cloud Project**: Linked to Firebase project
3. **Firebase CLI**: `npm install -g firebase-tools`
4. **Node.js**: v20+
5. **Python**: 3.11+
6. **Docker**: For containerized deployment (optional)

## 1. Backend Deployment (FastAPI)

### Local Development
```bash
cd backend
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your configuration
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### Docker Deployment
```bash
cd backend
docker build -t freeway-backend .
docker run -d \
  --name freeway-backend \
  -p 8000:8000 \
  -v $(pwd)/credentials:/app/credentials:ro \
  --env-file .env \
  freeway-backend
```

### Production Deployment (Cloud Run)
```bash
cd backend
gcloud run deploy freeway-backend \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars="FIREBASE_CREDENTIALS_PATH=credentials/firebase_service_account.json" \
  --memory 1Gi \
  --cpu 1
```

## 2. Firebase Configuration

### Enable Required Services
1. Go to Firebase Console: https://console.firebase.google.com/project/free-community-ea18c
2. Enable the following services:
   - **Authentication** (Phone/Email)
   - **Cloud Firestore** (Native mode)
   - **Cloud Messaging** (FCM)
   - **Cloud Functions** (Node.js 20)
   - **App Check** (optional but recommended)

### Configure Firestore Security Rules
```bash
cd backend
firebase deploy --only firestore:rules
```

### Deploy Firestore Indexes
```bash
cd backend
firebase deploy --only firestore:indexes
```

### Configure Android App
1. In Firebase Console > Project Settings > General
2. Add Android app with package name: `com.freewaycommunity.app`
3. Download `google-services.json` and place in `FreewayApp/`
4. Ensure SHA-1 fingerprint is added for App Check

## 3. Cloud Functions Deployment (OPTIONAL - Requires Firebase Blaze Plan)

> **IMPORTANT**: Firebase Cloud Functions require the paid Blaze plan to deploy.
> This project is designed to run 100% on the **FREE Firebase Spark Plan**.
> Call signaling is handled CLIENT-SIDE via Firestore real-time listeners.
> FCM push notifications for requests/responses are sent from the Python backend (FastAPI).
> These Cloud Functions are KEPT FOR REFERENCE ONLY - cannot be deployed on Spark plan.

### Setup Functions Environment (for local emulator testing only)
```bash
cd backend/functions
npm install
```

### Local Emulator Testing (Free - No Blaze Required)
```bash
cd backend/functions
npm run serve
# Functions run locally, connect to Firestore emulator
```

### Deploy Functions (ONLY if you upgrade to Blaze Plan)
```bash
cd backend/functions
npm run build
cd ..
firebase deploy --only functions
```

### Verify Function Deployment
```bash
firebase functions:log --follow
```

**NOTE**: The Cloud Functions in this repo are optional fallbacks for:
- `onRequestCreated`: FCM for new obstruction requests (handled by Python backend)
- `onRequestUpdated`: FCM for request responses (handled by Python backend)
- `onCallSessionCreated`: FCM fallback for incoming calls when app is backgrounded (primary: Firestore listeners)

## 4. Frontend Deployment (React Native / Expo)

### Local Development (Wi-Fi / LAN)
```bash
cd FreewayApp
npm install
npx expo start
```

### Local Development (USB Debugging - Recommended for Physical Devices)
```bash
cd FreewayApp
npm run start:usb
```
This runs `adb reverse tcp:8081 tcp:8081 && adb reverse tcp:8000 tcp:8000 && expo start --dev-client --localhost`
which routes device `localhost:8000` → PC `localhost:8000` and device `localhost:8081` → PC `localhost:8081`
over USB, bypassing Wi-Fi/Firewall issues.

### Android Build
```bash
cd FreewayApp
npx expo run:android --variant release
```

### EAS Build (Production)
```bash
cd FreewayApp
npm install -g eas-cli
eas login
eas build --platform android --profile production
```

### Generate APK
```bash
cd FreewayApp
eas build --platform android --profile preview
# APK will be available at the provided URL
```

## 5. Agora RTC Free Plan Setup (Replaces Twilio - Permanently Free)

### Get Free Agora Credentials (3 Steps)
1. **Sign up**: Go to https://console.agora.io/ and create a free account (no credit card required)
2. **Create Project**: In Agora Console, create a new project → select "Voice Call" → choose **Secured Mode (App ID + Primary Certificate)** → get your **App ID** and **Primary Certificate**
3. **Add to Environment**: Add to your `.env` files (see below)

> **Important**: Select **Secured Mode (App ID + Primary Certificate)**. The Primary Certificate stays on the backend only - clients fetch short-lived RTC tokens from the backend endpoint `GET /api/v1/agora/token`. This provides 10,000 free minutes/month recurring with secured token authentication.

### Free Tier Limits
- **10,000 free RTC voice minutes per month** (recurring monthly, no expiration, no credit card required)
- Works on Firebase Free Spark Plan (no Blaze required)
- No PSTN phone numbers needed - pure in-app VoIP
- Secured Mode: App ID + Primary Certificate, token server via backend endpoint

### Environment Variables
Add to `FreewayApp/.env`:
```env
EXPO_PUBLIC_AGORA_APP_ID=your_agora_app_id_here
```

Add to `backend/.env`:
```env
AGORA_APP_ID=your_agora_app_id_here
AGORA_APP_CERTIFICATE=your_agora_primary_certificate_here
AGORA_TOKEN_EXPIRY_SECONDS=3600
```

The backend provides `GET /api/v1/agora/token?channelName=<callId>&uid=0` which returns `{ token, uid, appId }` with 3600-second expiry and Role_Publisher. The App Certificate never leaves the server.

## 5. Environment Variables

### Backend (.env)
```env
# Application
PROJECT_NAME=FreeWay Community API
VERSION=1.0.0
DEBUG=false

# Security
SECRET_KEY=your-32-char-minimum-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
REFRESH_TOKEN_EXPIRE_DAYS=30

# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/freeway_db
# Or for Cloud SQL: postgresql://user:pass@/freeway_db?host=/cloudsql/PROJECT:REGION:INSTANCE

# Redis
REDIS_URL=redis://localhost:6379/0

# Firebase
NOTIFICATION_PROVIDER=firebase
FIREBASE_CREDENTIALS_PATH=credentials/firebase_service_account.json

# ALPR (optional)
ALPR_PROVIDER=plate_recognizer
PLATE_RECOGNIZER_API_KEY=your-api-key
OPENALPR_SECRET_KEY=your-secret-key

# Rate Limiting
RATE_LIMIT_HOURLY=30
RATE_LIMIT_DAILY=150
REQUEST_COOLDOWN_SECONDS=120

# Request Settings
REQUEST_EXPIRY_MINUTES=30

# CORS
ALLOWED_ORIGINS=["https://your-frontend-domain.com","exp://*"]

# Logging
LOG_LEVEL=INFO
```

### Frontend (.env)
```env
EXPO_PUBLIC_API_URL=https://your-backend-url.run.app
EXPO_PUBLIC_FIREBASE_PROJECT_ID=free-community-ea18c
EXPO_PUBLIC_AGORA_APP_ID=your_agora_app_id
```

> **Note**: No Firebase Functions config needed - Agora runs entirely client-side with App ID only (Testing Mode). No token server or Cloud Functions required.


## 7. Firebase App Check (Recommended)

### Backend Setup
```python
# In backend/app/main.py or startup
from firebase_admin import app_check
# Initialize App Check with custom provider or reCAPTCHA
```

### Frontend Setup
```javascript
// In FreewayApp/App.js
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

const appCheck = initializeAppCheck(app, {
  provider: new ReCaptchaV3Provider('YOUR_RECAPTCHA_SITE_KEY'),
  isTokenAutoRefreshEnabled: true,
});
```

## 8. Monitoring & Alerting

### Cloud Logging
```bash
# View backend logs
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=freeway-backend" --limit 50

# View function logs
firebase functions:log --follow
```

### Health Checks
```bash
# Backend health
curl https://your-backend-url.run.app/api/v1/health

# Firestore
firebase firestore:indexes --project free-community-ea18c
```

## 9. CI/CD Pipeline (GitHub Actions)

The project includes workflows in `.github/workflows/`:
- `android-build.yml`: Builds Android APK on push to main
- Automatic deployment can be added

## 10. Rollback Procedures

### Backend (Cloud Run)
```bash
gcloud run services update-traffic freeway-backend --to-revisions=REVISION_ID=100 --region us-central1
```

### Functions
```bash
firebase functions:delete FUNCTION_NAME
# Then redeploy previous version
```

### Frontend (EAS)
```bash
eas build --platform android --profile production --auto-submit
# Or rollback via Expo dashboard
```

## 11. Troubleshooting

### Common Issues

| Issue | Solution |
|-------|----------|
| FCM not working | Verify `google-services.json` package name matches `com.freewaycommunity.app` |
| Firestore permission denied | Check security rules deployment |
| Agora call fails | Verify `EXPO_PUBLIC_AGORA_APP_ID` is set in .env |
| Android build fails | Clear gradle cache: `cd android && ./gradlew clean` |
| Database connection | Verify Cloud SQL proxy or connection string |
| Voice call audio not working | Check microphone permission, Agora App ID, and network |

### Debug Commands
```bash
# Test FCM
curl -X POST https://fcm.googleapis.com/fcm/send \
  -H "Authorization: key=YOUR_SERVER_KEY" \
  -H "Content-Type: application/json" \
  -d '{"to": "DEVICE_TOKEN", "notification": {"title": "Test", "body": "Test"}}'

# Test Firestore
firebase firestore:query --project free-community-ea18c "obstructionRequests" --limit 5
```

## 12. Security Checklist

- [ ] Firebase Admin SDK credentials stored securely (not in repo)
- [ ] `.env` files in `.gitignore`
- [ ] Firestore rules deployed and tested
- [ ] App Check enabled
- [ ] Rate limiting configured
- [ ] HTTPS enforced everywhere
- [ ] JWT secrets rotated periodically
- [ ] Agora App ID in frontend .env (not code)
- [ ] Audit logging enabled

## Support

For deployment issues, check:
1. Firebase Console > Functions > Logs
2. Cloud Run > Logs
3. Expo Dashboard > Build logs
4. GitHub Actions > Workflow runs