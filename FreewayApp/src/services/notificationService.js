async function isSenderMuted24h(data) {
  try {
    const senderId = data?.requesterId || data?.requester_id || data?.callerId || data?.caller_id || data?.senderId || data?.sender_id;
    if (!senderId) return false;
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    const raw = await AsyncStorage.getItem('@freeway_muted_senders');
    if (!raw) return false;
    const map = JSON.parse(raw);
    const expiry = map[String(senderId)];
    if (expiry && expiry > Date.now()) return true;
    if (expiry) {
      delete map[String(senderId)];
      await AsyncStorage.setItem('@freeway_muted_senders', JSON.stringify(map));
    }
  } catch (_) {}
  return false;
}
/**
 * FreeWay Community - Notification Service
 * Handles FCM token registration, background full-screen incoming call alerts (Notifee),
 * and push notification listeners using React Native Firebase.
 */
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { api } from '../api/client';
import { Platform, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import messaging from '@react-native-firebase/messaging';
import notifee, {
  AndroidImportance,
  AndroidCategory,
  AndroidVisibility,
  EventType,
  AndroidAudioUsage,
  AndroidAudioContentType,
} from '@notifee/react-native';

const DEVICE_TOKEN_KEY = '@freeway:device_token';
const PENDING_CALL_KEY = '@freeway:pending_incoming_call';
const INCOMING_CALL_CHANNEL_ID = 'freeway_incoming_calls_v1';
const EMERGENCY_ALARM_CHANNEL_ID = 'freeway_emergency_alarm_v2';
const OBSTRUCTION_REQUEST_CHANNEL_ID = 'freeway_requests_high_v1';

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

export async function ensureEmergencyAlarmChannel() {
  if (Platform.OS !== 'android') return 'freeway_emergency_popup_v5';
  for (const oldId of ['freeway_emergency_alarm_v1', 'freeway_emergency_alarm_v2', 'freeway_emergency_alarm_v3', 'freeway_emergency_banner_v4']) {
    try { await notifee.deleteChannel(oldId); } catch (_) {}
  }
  await notifee.createChannel({
    id: 'freeway_emergency_popup_v5',
    name: 'Emergency Move Requests',
    importance: AndroidImportance.HIGH,
    bypassDnd: true,
    sound: 'default',
    vibration: true,
    vibrationPattern: [300, 800, 1000, 800],
    visibility: AndroidVisibility.PUBLIC,
  });
  return 'freeway_emergency_popup_v5';
}

export async function ensureObstructionRequestChannel() {
  if (Platform.OS !== 'android') return OBSTRUCTION_REQUEST_CHANNEL_ID;
  await notifee.createChannel({
    id: OBSTRUCTION_REQUEST_CHANNEL_ID,
    name: 'Obstruction Requests',
    importance: AndroidImportance.HIGH,
    sound: 'ringtone',
    vibration: true,
    vibrationPattern: [300, 800, 1000, 800],
    visibility: AndroidVisibility.PUBLIC,
    bypassDnd: true,
  });
  return OBSTRUCTION_REQUEST_CHANNEL_ID;
}

export async function displayIncomingCallNotification(data) {
  if (!data?.callId || (data?.type !== 'INCOMING_CALL' && data?.type !== 'CALL_INCOMING')) return;
  try { const rawUser = await AsyncStorage.getItem('@freeway:user'); const uid = rawUser ? JSON.parse(rawUser).id : null; if (uid && (data.callerId === uid || data.caller === uid)) return; } catch (_) {}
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

export async function displayEmergencyNotification(data) {
  if (!data) return;
  const reqId = String(data.requestId || data.request_id || Date.now());
  try {
    const mod = require('react-native').NativeModules?.EmergencyAlarm;
    console.log('Triggering EmergencyAlarm native module (2.5s):', Boolean(mod));
    mod?.playAlarm?.(2500);
  } catch (err) {
    console.warn('EmergencyAlarm.playAlarm error:', err);
  }

  try {
    const channelId = await ensureEmergencyAlarmChannel();
    const plateLabel = data.vehicle || data.targetVehicle || data.vehicleNumber || '';
    const defaultBody = plateLabel
      ? `Urgent: Your vehicle (${plateLabel}) is blocking someone. Please move it immediately.`
      : 'Urgent: Your vehicle is blocking someone. Please move it immediately.';

    await notifee.displayNotification({
      id: `emergency_${reqId}`,
      title: data.title || 'Emergency Vehicle Move Request',
      body: data.body || defaultBody,
      data: {
        ...data,
        requestId: reqId,
        type: data.type || 'OBSTRUCTION_REQUEST',
        isEmergency: 'true',
      },
      android: {
        channelId,
        smallIcon: 'ic_launcher',
        importance: AndroidImportance.HIGH,
        category: AndroidCategory.ALARM,
        visibility: AndroidVisibility.PUBLIC,
        sound: 'default',
        ongoing: false,
        autoCancel: true,
        vibrationPattern: [300, 800, 1000, 800],
        pressAction: {
          id: 'default',
          launchActivity: 'default',
        },
        actions: [
          {
            title: 'Acknowledge',
            pressAction: { id: 'acknowledge_emergency', launchActivity: 'default' },
          },
          {
            title: 'Open Request',
            pressAction: { id: 'default', launchActivity: 'default' },
          },
        ],
      },
    });
    console.log('Emergency Notifee notification displayed:', `emergency_${reqId}`);
  } catch (e) {
    console.error('Failed to display emergency notification:', e);
  }
}

export async function displayObstructionRequestNotification(data) {
  if (!data?.requestId) return;
  const channelId = await ensureObstructionRequestChannel();

  try {
    await notifee.displayNotification({
      id: `request_${data.requestId}`,
      title: data.title || '🚗 Vehicle Move Request',
      body: data.body || `Your vehicle ${data.vehicle || 'is blocking someone'}. Please move it.`,
      data,
      android: {
        channelId,
        importance: AndroidImportance.HIGH,
        category: AndroidCategory.TRANSPORT,
        visibility: AndroidVisibility.PUBLIC,
        sound: 'ringtone',
        ongoing: false,
        autoCancel: true,
        vibrationPattern: [300, 800, 1000, 800],
        pressAction: {
          id: 'default',
          launchActivity: 'default',
        },
        // Heads-up banner settings
        headsUp: true,
        timeoutAfter: 0, // No timeout for standard requests
      },
    });
  } catch (e) {
    console.warn('Failed to display obstruction request notification:', e);
  }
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
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Background FCM handler (runs when app is on home screen, backgrounded, or killed)
try {
  messaging().setBackgroundMessageHandler(async remoteMessage => {
    console.log('Firebase background message:', remoteMessage);
    const data = remoteMessage?.data;
    if (await isSenderMuted24h(data)) { console.log('Suppressed notification from 24h-muted sender'); return; }
    const isEmergency = data?.isEmergency === 'true' || data?.isEmergency === true || data?.priority === 'emergency' || data?.type === 'EMERGENCY_ALERT';
    try {
      if (isEmergency) {
        await displayEmergencyNotification(data);
      } else if (data?.callId) {
        await displayIncomingCallNotification(data);
      } else if (data?.type === 'OBSTRUCTION_REQUEST' && data?.requestId) {
        // Display heads-up notification for standard obstruction requests
        await displayObstructionRequestNotification(data);
      } else if (data?.type === 'CALL_TERMINATED' && data?.callId) {
        await cancelIncomingCallNotification(data.callId);
      }
    } catch (e) {
      console.warn('Background message handler error:', e);
    }
  });
} catch (e) {
  console.warn('Background message handler registration skipped:', e);
}

// Background Notifee action handler (e.g., tapping Decline directly from notification shade)
try {
  notifee.onBackgroundEvent(async ({ type, detail }) => {
    const data = detail.notification?.data;
    if ((type === EventType.ACTION_PRESS || type === EventType.PRESS) && data?.callId && detail.pressAction?.id !== 'decline_call') { const autoAccept = detail.pressAction?.id === 'accept_call'; await AsyncStorage.setItem(PENDING_CALL_KEY, JSON.stringify({ ...data, autoAccept })); if (autoAccept) { notifee.cancelNotification('call_' + data.callId).catch(() => {}); } } else if (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'decline_call' && data?.callId) {
      await cancelIncomingCallNotification(data.callId);
      try {
        await api.terminateCallSession(data.callId, 'declined');
      } catch (err) {
        console.warn('Background decline failed:', err);
      }
    } else if (type === EventType.ACTION_PRESS && detail.pressAction?.id === 'acknowledge_emergency' && data?.requestId) {
      try {
        try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {}
        try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {} await api.acknowledgeEmergency(data.requestId);
      } catch (err) {
        console.warn('Background emergency acknowledge failed:', err);
      }
    }
  });
} catch (e) {
  console.warn('Notifee background event registration skipped:', e);
}

export async function registerForPushNotificationsAsync(userId) {
  let token;

  await ensureIncomingCallChannel();
  await ensureEmergencyAlarmChannel();
  await ensureObstructionRequestChannel();
  if (Platform.OS === 'android') {
    await notifee.createChannel({
      id: 'freeway_notifications',
      name: 'FreeWay Alerts',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibration: true,
      vibrationPattern: [300, 600, 300, 600],
      visibility: AndroidVisibility.PUBLIC,
    });
  }

  try {
    await notifee.requestPermission();
    const authStatus = await messaging().requestPermission();
    const enabled =
      authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
      authStatus === messaging.AuthorizationStatus.PROVISIONAL;

    if (enabled) {
      // Register device for remote messages before getting token
      try {
        await messaging().registerDeviceForRemoteMessages();
      } catch (regErr) {
        console.warn('registerDeviceForRemoteMessages failed:', regErr);
      }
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
  const checkAndOpenPendingCall = async () => {
    const pending = await consumePendingIncomingCall();
    if (pending?.callId) {
      await AsyncStorage.removeItem(PENDING_CALL_KEY);
      cancelIncomingCallNotification(pending.callId);
      handleNotificationNavigation(navigation, pending);
    }
  };

  const appStateSub = AppState.addEventListener('change', nextState => {
    if (nextState === 'active') {
      checkAndOpenPendingCall();
    }
  });
  // Check if app was opened from a full-screen incoming call intent
  consumePendingIncomingCall().then(pending => {
    if (pending?.callId) {
      cancelIncomingCallNotification(pending.callId);
      handleNotificationNavigation(navigation, pending);
    }
  });

  notifee.getInitialNotification().then(initial => {
    let data = initial?.notification?.data;
    if ((data?.type === 'INCOMING_CALL' || data?.type === 'CALL_INCOMING') && data?.callId) { if (initial?.pressAction?.id === 'accept_call') data = { ...data, autoAccept: true };
      notifee.cancelNotification('call_' + data.callId).catch(() => {});
      handleNotificationNavigation(navigation, data);
    } else if ((data?.type === 'EMERGENCY_ALERT' || data?.isEmergency === 'true' || data?.isEmergency === true || data?.priority === 'emergency') && data?.requestId) {
      handleNotificationNavigation(navigation, data);
    }
  });

  const foregroundNotifeeUnsub = notifee.onForegroundEvent(({ type, detail }) => {
    const data = detail.notification?.data;
    if ((type === EventType.PRESS || type === EventType.ACTION_PRESS) && (detail.pressAction?.id === 'acknowledge_emergency' || data?.type === 'EMERGENCY_ALERT' || data?.isEmergency === 'true' || data?.isEmergency === true || data?.priority === 'emergency')) { try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {} if (detail.pressAction?.id === 'acknowledge_emergency' && data?.requestId) { api.acknowledgeEmergency(data.requestId).catch(() => {}); } else if (data?.requestId) { handleNotificationNavigation(navigation, data); } return; }
    if ((type === EventType.PRESS || type === EventType.ACTION_PRESS) && data?.callId) {
      cancelIncomingCallNotification(data.callId);
      if (detail.pressAction?.id === 'decline_call') {
        api.terminateCallSession(data.callId, 'declined').catch(() => {});
      } else if (detail.pressAction?.id === 'acknowledge_emergency') {
        try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {}
        try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {} api.acknowledgeEmergency(data.requestId).catch(() => {});
      } else {
        const navData = detail.pressAction?.id === 'accept_call' ? { ...data, autoAccept: true } : data;
        handleNotificationNavigation(navigation, navData);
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
    if (await isSenderMuted24h(data)) { console.log('Suppressed notification from 24h-muted sender'); return; }
    const isEmergency = data?.isEmergency === 'true' || data?.isEmergency === true || data?.priority === 'emergency' || data?.type === 'EMERGENCY_ALERT';
    try {
      if (isEmergency) {
        await displayEmergencyNotification(data);
      } else if (data?.type === 'OBSTRUCTION_REQUEST' && data?.requestId) {
        // Display heads-up notification for obstruction requests in foreground
        await displayObstructionRequestNotification(data);
      } else if (data?.type === 'CALL_TERMINATED' && data?.callId) {
        await cancelIncomingCallNotification(data.callId);
      }
    } catch (e) {
      console.warn('Foreground message handler error:', e);
    }
    if (data?.callId) {
      await displayIncomingCallNotification(data);
    }
  });

  return () => {
    appStateSub?.remove?.();
    foregroundNotifeeUnsub?.();
    foregroundSubscription?.remove?.();
    responseSubscription?.remove?.();
    if (typeof onMessageListener === 'function') onMessageListener();
  };
}

async function handleNotificationNavigation(navOrRef, data) { let navigation = navOrRef?.current ?? navOrRef; for (let i = 0; i < 25 && (!navigation || (typeof navigation.isReady === 'function' && !navigation.isReady())); i++) { await new Promise(r => setTimeout(r, 120)); navigation = navOrRef?.current ?? navOrRef; }
  if (!data || !navigation) return;

  // Get current user ID from AsyncStorage to filter notifications
  // This is called asynchronously, so we'll check the user ID when available
  const filterAndNavigate = async () => {
    try {
      const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
      const userData = await AsyncStorage.getItem('@freeway:user');
      const currentUserId = userData ? JSON.parse(userData).id : null;

      // For incoming request/call notifications, ONLY navigate if current user is the RECEIVER
      // and NOT the sender (receiverId === currentUser.id && senderId !== currentUser.id)
      if (data.type === 'OBSTRUCTION_REQUEST' && data.requestId) {
        // Check if current user is the sender - if so, DON'T navigate to receiver view
        if (data.senderId && data.senderId === currentUserId) {
          console.log('Ignoring OBSTRUCTION_REQUEST notification - current user is the sender');
          return;
        }
        // Only navigate if we're the receiver (receiverId matches current user)
        if (data.receiverId && data.receiverId !== currentUserId) {
          console.log('Ignoring OBSTRUCTION_REQUEST notification - not for current user');
          return;
        }
        navigation.navigate('RequestDetail', { requestId: data.requestId });
      } else if (data.type === 'REQUEST_RESPONSE' && data.requestId) {
        // Check if current user is the receiver - if so, DON'T navigate to sender view
        if (data.receiverId && data.receiverId === currentUserId) {
          console.log('Ignoring REQUEST_RESPONSE notification - current user is the receiver');
          return;
        }
        navigation.navigate('RequestDetail', { requestId: data.requestId });
      } else if (
        (data.type === 'INCOMING_CALL' || data.type === 'CALL_INCOMING') && data.callId
      ) {
        const maskedSelf = currentUserId ? ('FW-' + String(currentUserId).replace(/-/g, '').slice(0, 8).toUpperCase()) : null;
        if (data.callerId && (data.callerId === currentUserId || (maskedSelf && data.callerId === maskedSelf))) {
          console.log('Ignoring INCOMING_CALL notification - current user is the caller');
          return;
        }
        if (data.calleeId && data.calleeId !== currentUserId && (!maskedSelf || data.calleeId !== maskedSelf)) {
          console.log('Ignoring INCOMING_CALL notification - not for current user', { calleeId: data.calleeId, maskedSelf });
          return;
        }
        cancelIncomingCallNotification(data.callId);
        navigation.navigate('CallScreen', {
          callId: data.callId,
          callerId: data.callerId || data.maskedCaller,
          calleeId: data.calleeId || data.maskedCallee,
          isCaller: false,
          autoAccept: Boolean(data.autoAccept),
        });
      } else if (data.type === 'CALL_TERMINATED' && data.callId) {
        console.log('Call terminated:', data.reason);
      } else if (data.type === 'EMERGENCY_ALERT' && data.requestId) { try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {}
        try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {}
        // Emergency alerts are broadcast to all nearby - allow navigation
        navigation.navigate('RequestDetail', { requestId: data.requestId });
      }
    } catch (err) {
      console.warn('Error filtering notification navigation:', err);
      // Fallback: navigate without filtering if we can't get user ID
      if (data.type === 'OBSTRUCTION_REQUEST' && data.requestId) {
        navigation.navigate('RequestDetail', { requestId: data.requestId });
      } else if (data.type === 'REQUEST_RESPONSE' && data.requestId) {
        navigation.navigate('RequestDetail', { requestId: data.requestId });
      } else if (
        (data.type === 'INCOMING_CALL' || data.type === 'CALL_INCOMING') && data.callId
      ) {
        cancelIncomingCallNotification(data.callId);
        navigation.navigate('CallScreen', {
          callId: data.callId,
          callerId: data.callerId || data.maskedCaller,
          calleeId: data.calleeId || data.maskedCallee,
          isCaller: false,
          autoAccept: Boolean(data.autoAccept),
        });
      } else if (data.type === 'EMERGENCY_ALERT' && data.requestId) { try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {}
        try { require('react-native').NativeModules?.EmergencyAlarm?.stopAlarm?.(); } catch (_) {}
        navigation.navigate('RequestDetail', { requestId: data.requestId });
      }
    }
  };

  filterAndNavigate();
}




