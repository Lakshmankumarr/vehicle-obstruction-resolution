/**
 * FreeWay Community - Notification Service
 * Handles FCM token registration, background full-screen incoming call alerts (Notifee),
 * and push notification listeners using React Native Firebase.
 */
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { api } from '../api/client';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import messaging from '@react-native-firebase/messaging';
import notifee, {
  AndroidImportance,
  AndroidCategory,
  AndroidVisibility,
  EventType,
} from '@notifee/react-native';

const DEVICE_TOKEN_KEY = '@freeway:device_token';
const PENDING_CALL_KEY = '@freeway:pending_incoming_call';
const INCOMING_CALL_CHANNEL_ID = 'freeway_incoming_calls_v1';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function ensureIncomingCallChannel() {
  if (Platform.OS !== 'android') return INCOMING_CALL_CHANNEL_ID;
  await notifee.createChannel({
    id: INCOMING_CALL_CHANNEL_ID,
    name: 'Incoming Voice Calls',
    importance: AndroidImportance.HIGH,
    sound: 'ringtone',
    vibration: true,
    vibrationPattern: [300, 800, 1000, 800],
    visibility: AndroidVisibility.PUBLIC,
    bypassDnd: true,
  });
  return INCOMING_CALL_CHANNEL_ID;
}

export async function displayIncomingCallNotification(data) {
  if (!data?.callId) return;
  const channelId = await ensureIncomingCallChannel();

  // Persist pending call so cold-start / full-screen launch opens CallScreen immediately
  await AsyncStorage.setItem(PENDING_CALL_KEY, JSON.stringify(data));

  await notifee.displayNotification({
    id: `call_${data.callId}`,
    title: data.title || '📞 Incoming Voice Call',
    body: data.body || `Call from ${data.callerId || 'FreeWay User'}`,
    data,
    android: {
      channelId,
      importance: AndroidImportance.HIGH,
      category: AndroidCategory.CALL,
      visibility: AndroidVisibility.PUBLIC,
      sound: 'ringtone',
      loopSound: true,
      ongoing: true,
      autoCancel: false,
      timeoutAfter: 30000,
      vibrationPattern: [300, 800, 1000, 800],
      pressAction: {
        id: 'default',
        launchActivity: 'default',
      },
      fullScreenAction: {
        id: 'incoming_call',
        launchActivity: 'default',
      },
      actions: [
        {
          title: '✅ Answer',
          pressAction: { id: 'accept_call', launchActivity: 'default' },
        },
        {
          title: '📵 Decline',
          pressAction: { id: 'decline_call' },
        },
      ],
    },
  });
}

export async function cancelIncomingCallNotification(callId) {
  try {
    await AsyncStorage.removeItem(PENDING_CALL_KEY);
    if (callId) {
      await notifee.cancelNotification(`call_${callId}`);
    } else {
      await notifee.cancelAllNotifications();
    }
  } catch (e) {
    console.warn('Failed to cancel incoming call notification:', e);
  }
}

export async function consumePendingIncomingCall() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_CALL_KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(PENDING_CALL_KEY);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Background FCM handler (runs when app is on home screen, backgrounded, or killed)
try {
  messaging().setBackgroundMessageHandler(async remoteMessage => {
    console.log('Firebase background message:', remoteMessage);
    const data = remoteMessage?.data;
    if (data?.type === 'INCOMING_CALL' && data?.callId) {
      await displayIncomingCallNotification(data);
    } else if (data?.type === 'CALL_TERMINATED' && data?.callId) {
      await cancelIncomingCallNotification(data.callId);
    }
  });
} catch (e) {
  console.warn('Background message handler registration skipped:', e);
}

// Background Notifee action handler (e.g., tapping Decline directly from notification shade)
try {
  notifee.onBackgroundEvent(async ({ type, detail }) => {
    const data = detail.notification?.data;
    if (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'decline_call' && data?.callId) {
      await cancelIncomingCallNotification(data.callId);
      try {
        await api.terminateCallSession(data.callId, 'declined');
      } catch (err) {
        console.warn('Background decline failed:', err);
      }
    }
  });
} catch (e) {
  console.warn('Notifee background event registration skipped:', e);
}

export async function registerForPushNotificationsAsync(userId) {
  let token;

  await ensureIncomingCallChannel();

  try {
    await notifee.requestPermission();
    const authStatus = await messaging().requestPermission();
    const enabled =
      authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
      authStatus === messaging.AuthorizationStatus.PROVISIONAL;

    if (enabled) {
      token = await messaging().getToken();
      console.log('Firebase FCM token:', token);
    }
  } catch (error) {
    console.warn('Firebase messaging token failed, falling back to Expo:', error);
  }

  if (!token) {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('freeway_notifications', {
        name: 'Freeway Notifications',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#3B82F6',
        sound: 'default',
        enableVibrate: true,
      });
    }

    if (Device.isDevice) {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.warn('Failed to get push token for push notification!');
        return;
      }
      token = (await Notifications.getExpoPushTokenAsync({
        projectId: '1bc530e3-7920-4593-b6ac-1cfba6738bfd',
      })).data;
    } else {
      console.warn('Must use physical device for Push Notifications');
    }
  }

  if (token) {
    try {
      await api.registerDeviceToken(token, 'ANDROID');
      await AsyncStorage.setItem(DEVICE_TOKEN_KEY, token);
      console.log('FCM token registered with backend:', token);
    } catch (error) {
      console.error('Failed to register device token:', error);
    }
  }

  return token;
}

export function setupTokenRefreshListener() {
  const unsubscribe = messaging().onTokenRefresh(token => {
    console.log('FCM token refreshed:', token);
    api.registerDeviceToken(token, 'ANDROID');
    AsyncStorage.setItem(DEVICE_TOKEN_KEY, token);
  });
  return () => {
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}

export function setupNotificationListeners(navigation) {
  // Check if app was opened from a full-screen incoming call intent
  consumePendingIncomingCall().then(pending => {
    if (pending?.callId) {
      cancelIncomingCallNotification(pending.callId);
      handleNotificationNavigation(navigation, pending);
    }
  });

  notifee.getInitialNotification().then(initial => {
    const data = initial?.notification?.data;
    if (data?.type === 'INCOMING_CALL' && data?.callId) {
      cancelIncomingCallNotification(data.callId);
      handleNotificationNavigation(navigation, data);
    }
  });

  const foregroundNotifeeUnsub = notifee.onForegroundEvent(({ type, detail }) => {
    const data = detail.notification?.data;
    if ((type === EventType.PRESS || type === EventType.ACTION_PRESS) && data?.callId) {
      cancelIncomingCallNotification(data.callId);
      if (detail.pressAction?.id === 'decline_call') {
        api.terminateCallSession(data.callId, 'declined').catch(() => {});
      } else {
        handleNotificationNavigation(navigation, data);
      }
    }
  });

  const foregroundSubscription = Notifications.addNotificationReceivedListener(notification => {
    console.log('Expo notification received:', notification);
  });

  const responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
    const data = response.notification.request.content.data;
    console.log('Expo notification response:', response);
    handleNotificationNavigation(navigation, data);
  });

  const onMessageListener = messaging().onMessage(async remoteMessage => {
    console.log('Firebase foreground message:', remoteMessage);
    const data = remoteMessage?.data;
    if (data?.type === 'CALL_TERMINATED' && data?.callId) {
      await cancelIncomingCallNotification(data.callId);
    }
    handleNotificationNavigation(navigation, data);
  });

  return () => {
    foregroundNotifeeUnsub?.();
    foregroundSubscription?.remove?.();
    responseSubscription?.remove?.();
    if (typeof onMessageListener === 'function') onMessageListener();
  };
}

function handleNotificationNavigation(navigation, data) {
  if (!data || !navigation) return;

  if (data.type === 'OBSTRUCTION_REQUEST' && data.requestId) {
    navigation.navigate('RequestDetail', { requestId: data.requestId });
  } else if (data.type === 'REQUEST_RESPONSE' && data.requestId) {
    navigation.navigate('RequestDetail', { requestId: data.requestId });
  } else if (
    (data.type === 'INCOMING_CALL' || data.type === 'CALL_INCOMING') &&
    data.callId
  ) {
    cancelIncomingCallNotification(data.callId);
    navigation.navigate('CallScreen', {
      callId: data.callId,
      callerId: data.callerId || data.maskedCaller,
      calleeId: data.calleeId || data.maskedCallee,
      isCaller: false,
    });
  } else if (data.type === 'CALL_TERMINATED' && data.callId) {
    console.log('Call terminated:', data.reason);
  }
}
