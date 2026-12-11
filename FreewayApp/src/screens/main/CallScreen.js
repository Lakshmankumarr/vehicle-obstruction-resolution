/**
 * FreeWay Community — VoiceCallScreen (Agora RTC Free Plan)
 * In-app VoIP voice calling with 10,000 free minutes/month (recurring, no expiration).
 * No PSTN phone numbers required - identity via anonymous ID + callId.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, Alert, TouchableOpacity,
  Platform, PermissionsAndroid, Vibration, Image,
  Animated, Easing,
} from 'react-native';
import { api } from '../../api/client';
import { Button } from '../../components/Button';
import { colors, spacing } from '../../theme';
import {
  createAgoraRtcEngine,
  ChannelProfileType,
  ClientRoleType,
  ConnectionStateType,
} from 'react-native-agora';

const CALL_STATUS_RINGING = 'RINGING';
const CALL_STATUS_ACTIVE = 'ACTIVE';
const CALL_STATUS_ENDED = 'ENDED';
const CALL_STATUS_DECLINED = 'DECLINED';
const CALL_STATUS_MISSED = 'MISSED';

const AGORA_APP_ID = process.env.EXPO_PUBLIC_AGORA_APP_ID || '';
const RINGTONE_ASSET = require('../../../assets/ringtone.wav');

const formatErrorMessage = (err, fallback = 'Something went wrong.') => {
  const detail = err?.response?.data?.detail ?? err?.detail ?? err?.message;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => item?.msg || JSON.stringify(item)).join('\n');
  }
  return fallback;
};

const formatDuration = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export default function VoiceCallScreen({ route, navigation }) {
  const { callId, callerId, calleeId, requestId = null, isCaller = false, autoAccept = false } = route.params || {};
  const [callStatus, setCallStatus] = useState(CALL_STATUS_RINGING);
  const [isIncoming, setIsIncoming] = useState(!isCaller);
  const [loading, setLoading] = useState(false);
  const [callActive, setCallActive] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [callDuration, setCallDuration] = useState(0);
  const [connectionState, setConnectionState] = useState('connecting');
  const engineRef = useRef(null);
  const ringerEngineRef = useRef(null);
  const statusUnsubscribe = useRef(null);
  const isMounted = useRef(true);
  const endedRef = useRef(false);
  const autoAcceptTriggeredRef = useRef(false);
  const durationTimerRef = useRef(null);
  const engineInitialized = useRef(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;

  const stopRinging = useCallback(() => {
    try {
      Vibration.cancel();
    } catch (e) {
      console.warn('Vibration cancel error:', e);
    }
    const ringer = ringerEngineRef.current;
    if (ringer) {
      try {
        ringer.stopAudioMixing();
        ringer.release();
      } catch (e) {
        console.warn('Ringer engine release error:', e);
      } finally {
        ringerEngineRef.current = null;
      }
    }
  }, []);

  const startRinging = useCallback(() => {
    try {
      // Repeating vibration pattern: wait 0ms, vibrate 800ms, pause 1000ms
      Vibration.vibrate([0, 800, 1000], true);
    } catch (e) {
      console.warn('Vibration start error:', e);
    }

    if (!AGORA_APP_ID || ringerEngineRef.current) return;
    try {
      const resolved = Image.resolveAssetSource(RINGTONE_ASSET);
      if (!resolved?.uri) return;

      const ringer = createAgoraRtcEngine();
      ringer.initialize({
        appId: AGORA_APP_ID,
        channelProfile: ChannelProfileType.ChannelProfileCommunication,
      });
      ringer.setEnableSpeakerphone(true);
      ringer.adjustAudioMixingPlayoutVolume(100);
      // loopback = true (play locally only), cycle = -1 (infinite loop)
      ringer.startAudioMixing(resolved.uri, true, -1, 0);
      ringerEngineRef.current = ringer;
    } catch (e) {
      console.warn('Ringtone playback error:', e);
    }
  }, []);

  const requestMicPermission = useCallback(async () => {
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission',
          message: 'FreeWay needs microphone access for voice calls',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        }
      );
      return granted === PermissionsAndroid.RESULTS.GRANTED;
    }
    return true;
  }, []);

  const leaveAndDestroyEngine = useCallback(async () => {
    stopRinging();
    const eng = engineRef.current;
    if (!eng) return;
    try {
      // Only call leaveChannel if engine was actually initialized and joined
      if (engineInitialized.current) {
        try {
          await eng.leaveChannel();
        } catch (leaveError) {
          console.warn('Error leaving Agora channel:', leaveError);
        }
      }
      await eng.release();
    } catch (error) {
      console.warn('Error releasing Agora engine:', error);
    } finally {
      engineRef.current = null;
      engineInitialized.current = false;
    }
  }, [stopRinging]);

  const handleCallEnded = useCallback(async (reason = 'normal', notifyBackend = true) => {
    if (endedRef.current) return;
    endedRef.current = true;

    stopRinging();
    setCallActive(false);
    // Fade out the duration/connection UI
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
    await leaveAndDestroyEngine();
    if (isMounted.current) {
      setCallStatus(reason === 'declined' ? CALL_STATUS_DECLINED : CALL_STATUS_ENDED);
    }

    if (notifyBackend && callId) {
      try {
        await api.terminateCallSession(callId, reason);
      } catch (err) {
        console.warn('Failed to notify backend of call end:', err);
      }
    }

    setTimeout(() => {
      if (isMounted.current) navigation.goBack();
    }, 1200);
  }, [stopRinging, leaveAndDestroyEngine, callId, navigation]);

  const joinChannel = useCallback(async () => {
    if (engineRef.current && engineInitialized.current) return true;

    try {
      if (!AGORA_APP_ID) {
        Alert.alert('Error', 'Agora App ID not configured. Set EXPO_PUBLIC_AGORA_APP_ID in .env');
        return false;
      }

      const hasPermission = await requestMicPermission();
      if (!hasPermission) {
        Alert.alert('Permission Required', 'Microphone access is required for voice calls.');
        return false;
      }

      const agoraEngine = createAgoraRtcEngine();
      try {
        await agoraEngine.initialize({
          appId: AGORA_APP_ID,
          channelProfile: ChannelProfileType.ChannelProfileCommunication,
        });
      } catch (initError) {
        console.error('Failed to initialize Agora engine:', initError);
        try { await agoraEngine.release(); } catch (_) {}
        Alert.alert('Error', formatErrorMessage(initError, 'Failed to initialize voice engine.'));
        return false;
      }

      agoraEngine.registerEventHandler({
        onJoinChannelSuccess: () => {
          if (!isMounted.current) return;
          setCallActive(true);
          setConnectionState('connected');
          // Start duration timer
          if (durationTimerRef.current) clearInterval(durationTimerRef.current);
          durationTimerRef.current = setInterval(() => {
            if (isMounted.current) {
              setCallDuration((prev) => prev + 1);
            }
          }, 1000);
        },
        onUserJoined: (_connection, remoteUid) => {
          if (!isMounted.current) return;
          console.log('Remote user joined Agora channel:', remoteUid);
          setCallStatus(CALL_STATUS_ACTIVE);
          setConnectionState('connected');
        },
        onUserOffline: (_connection, remoteUid) => {
          if (!isMounted.current) return;
          console.log('Remote user left Agora channel:', remoteUid);
          handleCallEnded('remote_left', false);
        },
        onError: (err, msg) => {
          console.warn('Agora RTC error:', err, msg);
        },
        onConnectionStateChanged: (_connection, state, reason) => {
          if (!isMounted.current) return;
          console.log('Agora connection state:', state, reason);
          const stateMap = {
            [ConnectionStateType.ConnectionStateDisconnected]: 'disconnected',
            [ConnectionStateType.ConnectionStateConnecting]: 'connecting',
            [ConnectionStateType.ConnectionStateConnected]: 'connected',
            [ConnectionStateType.ConnectionStateReconnecting]: 'reconnecting',
            [ConnectionStateType.ConnectionStateFailed]: 'failed',
          };
          setConnectionState(stateMap[state] || 'unknown');
        },
      });

      try {
        await agoraEngine.enableAudio();
        await agoraEngine.disableVideo();
        await agoraEngine.muteLocalAudioStream(false);
      } catch (audioError) {
        console.error('Failed to configure audio:', audioError);
      }

      // Validate channelName, token, and integer uid
      const channelName = String(callId || '');
      if (!channelName) {
        Alert.alert('Error', 'Invalid call ID');
        return false;
      }

      let token = '';
      try {
        const tokenResponse = await api.getAgoraToken(channelName, 0, { retries: 3 });
        if (tokenResponse?.token) {
          token = tokenResponse.token;
        } else {
          throw new Error('Failed to obtain Agora token');
        }
      } catch (tokenErr) {
        console.error('Failed to fetch Agora token:', tokenErr);
        Alert.alert('Error', 'Failed to obtain call token. Please check your connection and try again.');
        try { await agoraEngine.release(); } catch (_) {}
        return false;
      }

      try {
        // uid = 0 (integer) lets Agora auto-assign
        await agoraEngine.joinChannel(token, channelName, 0, {
          clientRoleType: ClientRoleType.ClientRoleBroadcaster,
          publishMicrophoneTrack: true,
          autoSubscribeAudio: true,
        });
      } catch (joinError) {
        console.error('Failed to join Agora channel:', joinError);
        Alert.alert('Error', formatErrorMessage(joinError, 'Failed to join voice call channel.'));
        try { await agoraEngine.release(); } catch (_) {}
        return false;
      }

      engineRef.current = agoraEngine;
      engineInitialized.current = true;
      setCallActive(true);
      // Fade in the duration/connection UI
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
      return true;
    } catch (error) {
      console.error('Failed to join Agora channel:', error);
      Alert.alert('Error', formatErrorMessage(error, 'Failed to join voice call channel.'));
      return false;
    }
  }, [stopRinging, requestMicPermission, callId, handleCallEnded]);

  // Callee accepts incoming call
  const handleAcceptCall = useCallback(async () => {
    stopRinging();
    setLoading(true);
    try {
      const response = await api.acceptCallSession(callId, { retries: 2 });
      if (!response?.success) {
        throw new Error('Failed to accept call on server');
      }

      const joined = await joinChannel();
      if (!joined) {
        throw new Error('Failed to join voice channel');
      }

      setCallStatus(CALL_STATUS_ACTIVE);
      setIsIncoming(false);
      // Fade in the duration/connection UI
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
    } catch (err) {
      Alert.alert('Error', formatErrorMessage(err, 'Could not accept call.'));
    } finally {
      setLoading(false);
    }
  }, [callId, joinChannel]);

  // Report spammer directly from incoming call and hang up
  const handleReportAndDecline = useCallback(async () => {
    stopRinging();
    try {
      await handleCallEnded('declined', true);
    } catch (_) {}
    navigation.navigate('ReportUser', {
      targetUserId: callerId || null,
      requestId: requestId || null,
    });
  }, [stopRinging, handleCallEnded, navigation, callerId, requestId]);

  // Callee declines incoming call
  const handleDeclineCall = useCallback(async () => {
    stopRinging();
    setLoading(true);
    try {
      await handleCallEnded('declined', true);
    } catch (err) {
      console.warn('Error declining call:', err);
    } finally {
      // Ensure engine and ringer are properly cleaned up
      await leaveAndDestroyEngine();
      setLoading(false);
    }
  }, [stopRinging, handleCallEnded, leaveAndDestroyEngine]);

  // End active or outgoing call
  const handleEndCall = useCallback(async () => {
    await handleCallEnded('normal', true);
  }, [handleCallEnded]);

  // Toggle microphone
  const handleToggleMic = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const nextMicEnabled = !micEnabled;
    try {
      eng.muteLocalAudioStream(!nextMicEnabled);
      setMicEnabled(nextMicEnabled);
    } catch (err) {
      console.warn('Failed to toggle microphone:', err);
    }
  }, [micEnabled]);

  // Control ringing sound and vibration for incoming calls
  useEffect(() => {
    if (isIncoming && callStatus === CALL_STATUS_RINGING) {
      startRinging();
    } else {
      stopRinging();
    }
    return () => stopRinging();
  }, [isIncoming, callStatus, startRinging, stopRinging]);

  // Pulse animation for active call indicator
  useEffect(() => {
    if (callStatus === CALL_STATUS_ACTIVE) {
      Animated.loop(
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        })
      ).start();
    } else {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
    }
    return () => {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
    };
  }, [callStatus]);

  // Listen to Firestore call session status updates
  useEffect(() => {
    isMounted.current = true;
    if (!callId || !api.subscribeToCallSession) return;

    statusUnsubscribe.current = api.subscribeToCallSession(callId, (data) => {
      if (!isMounted.current || !data?.status) return;

      const status = data.status;
      setCallStatus(status);
      if (status === CALL_STATUS_ACTIVE && !engineRef.current && !isIncoming) {
        joinChannel();
      } else if (
        status === CALL_STATUS_ENDED ||
        status === CALL_STATUS_DECLINED ||
        status === CALL_STATUS_MISSED
      ) {
        handleCallEnded('remote_ended', false);
      }
    });

    return () => {
      isMounted.current = false;
      if (statusUnsubscribe.current) {
        statusUnsubscribe.current();
      }
    };
  }, [callId, isIncoming, joinChannel, handleCallEnded]);

  // Caller joins Agora channel immediately on mount
  useEffect(() => {
    if (isCaller) {
      joinChannel();
    } else {
      setIsIncoming(true);
    }
  }, [isCaller, joinChannel]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isMounted.current = false;
      leaveAndDestroyEngine();
    };
  }, [leaveAndDestroyEngine]);

  const getStatusText = () => {
    switch (callStatus) {
      case CALL_STATUS_RINGING:
        return isIncoming ? 'Incoming Call...' : 'Ringing...';
      case CALL_STATUS_ACTIVE:
        return micEnabled ? 'Connected (Mic On)' : 'Connected (Muted)';
      case CALL_STATUS_ENDED:
        return 'Call Ended';
      case CALL_STATUS_DECLINED:
        return 'Call Declined';
      case CALL_STATUS_MISSED:
        return 'Call Missed';
      default:
        return callStatus;
    }
  };

  const getStatusIcon = () => {
    switch (callStatus) {
      case CALL_STATUS_RINGING:
        return isIncoming ? '🔔' : '📞';
      case CALL_STATUS_ACTIVE:
        return micEnabled ? '🎙️' : '🔇';
      case CALL_STATUS_ENDED:
      case CALL_STATUS_DECLINED:
      case CALL_STATUS_MISSED:
        return '📵';
      default:
        return '📞';
    }
  };

  const displayPeerId = isIncoming ? callerId : calleeId;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity onPress={isIncoming ? handleDeclineCall : handleEndCall}>
          <Text style={styles.back}>{isIncoming ? 'Decline' : '← Back'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <View style={styles.callIconWrap}>
          <Text style={styles.callIcon}>{getStatusIcon()}</Text>
        </View>

        <Text style={styles.statusText}>{getStatusText()}</Text>

        <Text style={styles.maskedId}>
          {displayPeerId
            ? `${isIncoming ? 'From' : 'Calling'}: ${displayPeerId}`
            : 'In-App Voice Call'}
        </Text>

        {callStatus === CALL_STATUS_ACTIVE && (
          <Animated.View style={[styles.durationWrap, { opacity: fadeAnim }]}>
            <Animated.View style={[
              styles.pulseDot,
              { opacity: pulseAnim }
            ]} />
            <Text style={styles.durationText}>
              {formatDuration(callDuration)}
            </Text>
            <Text style={styles.connectionText}>
              {connectionState.charAt(0).toUpperCase() + connectionState.slice(1)}
            </Text>
          </Animated.View>
        )}

        <Text style={styles.protectedNote}>
          🔒 100% Free In-App VoIP via Agora RTC • No phone numbers shared
        </Text>

        <View style={styles.actions}>
          {callStatus === CALL_STATUS_RINGING && isIncoming && (
            <>
              <Button
                title="✅ Accept Call"
                onPress={handleAcceptCall}
                loading={loading}
                variant="primary"
                size="lg"
                style={styles.actionBtn}
              />
              <Button
                title="📵 Decline"
                onPress={handleDeclineCall}
                loading={loading}
                variant="danger"
                size="lg"
                style={styles.actionBtn}
              />              <TouchableOpacity
                onPress={handleReportAndDecline}
                style={{ alignItems: 'center', paddingVertical: 10, marginTop: 4 }}
              >
                <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '700' }}>
                  🚩 Report Spammer & End Call
                </Text>
              </TouchableOpacity>
            </>
          )}

          {((callStatus === CALL_STATUS_RINGING && !isIncoming) ||
            callStatus === CALL_STATUS_ACTIVE) && (
            <>
              <Button
                title={micEnabled ? '🔇 Mute' : '🎙️ Unmute'}
                onPress={handleToggleMic}
                loading={loading}
                variant="secondary"
                size="lg"
                style={styles.actionBtn}
              />
              <Button
                title="📵 End Call"
                onPress={handleEndCall}
                loading={loading}
                variant="danger"
                size="lg"
                style={styles.actionBtn}
              />
            </>
          )}

          {(callStatus === CALL_STATUS_ENDED ||
            callStatus === CALL_STATUS_DECLINED ||
            callStatus === CALL_STATUS_MISSED) && (
            <Button
              title="Close"
              onPress={() => navigation.goBack()}
              variant="ghost"
              size="lg"
              style={styles.actionBtn}
            />
          )}
        </View>

        {callActive && (
          <Text style={styles.connectedHint}>
            Voice channel ready via Agora RTC. Tap End Call to disconnect.
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { padding: spacing.lg, paddingTop: spacing.xl },
  back: { color: colors.primary, fontSize: 15, fontWeight: '600' },

  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },

  callIconWrap: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.primary + '22',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  callIcon: { fontSize: 48 },

  statusText: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  maskedId: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
    marginBottom: spacing.md,
    letterSpacing: 1,
  },
  protectedNote: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: spacing.xl,
    maxWidth: 300,
  },

  actions: { width: '100%', maxWidth: 300 },
  actionBtn: { marginBottom: spacing.md },

  connectedHint: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
    maxWidth: 280,
    lineHeight: 16,
  },

  durationWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  durationText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'monospace',
  },
  connectionText: {
    fontSize: 12,
    color: colors.textSecondary,
    textTransform: 'capitalize',
  },
});



