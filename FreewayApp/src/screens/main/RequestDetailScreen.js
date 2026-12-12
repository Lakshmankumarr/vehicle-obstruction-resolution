import AsyncStorage from '@react-native-async-storage/async-storage';
/**
 * FreeWay Community � RequestDetailScreen
 * Live view of a single request with action buttons for both parties.
 * Auto-refreshes every 4 seconds while the request is active.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Alert, RefreshControl, TextInput,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { StatusBadge } from '../../components/StatusBadge';
import { PlateDisplay } from '../../components/PlateDisplay';
import { colors, spacing, radius } from '../../theme';

const ACTIVE_STATUSES = ['PENDING', 'NOTIFIED', 'ACKNOWLEDGED', 'MOVING', 'ON_MY_WAY', 'CANNOT_MOVE'];

const RESPONSE_STATUSES = ['ACKNOWLEDGED', 'ON_MY_WAY', 'MOVING', 'CANNOT_MOVE'];

// ETA status options for quick-reply chips
const ETA_STATUSES = [
  { key: 'COMING_DOWN_NOW', label: 'Coming down now (2 min)', etaMinutes: 2 },
  { key: 'ON_MY_WAY', label: 'On my way (5 mins)', etaMinutes: 5 },
  { key: 'STUCK_BRIEFLY', label: 'Stuck briefly (10 mins)', etaMinutes: 10 },
  { key: 'NOT_MY_VEHICLE', label: 'Not my vehicle / Moved already', etaMinutes: 0 },
];

const formatErrorMessage = (err, fallback = 'Something went wrong.') => {
  const detail = err?.response?.data?.detail ?? err?.detail ?? err?.message;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === 'string') return item;
        const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : null;
        return field ? `${field}: ${item.msg}` : item?.msg || JSON.stringify(item);
      })
      .join('\n');
  }
  if (detail && typeof detail === 'object') {
    return detail.msg || JSON.stringify(detail);
  }
  return detail || fallback;
};

export default function RequestDetailScreen({ route, navigation }) {
  const { requestId, request: initialRequest, isRequester: paramIsRequester } = route.params;
  const { user } = useAuth();
  const [request, setRequest] = useState(initialRequest);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [responseMsg, setResponseMsg] = useState('');
  const [etaMinutes, setEtaMinutes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [callLoading, setCallLoading] = useState(false);
  const [activeCall, setActiveCall] = useState(null);
  const pollRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await api.getRequestStatus(requestId);
      setRequest(data);
      return data;
    } catch (err) {
      console.warn('Load request error:', err);
    }
  }, [requestId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  // Auto-poll while active (every 4 seconds)
  useEffect(() => {
    if (request && ACTIVE_STATUSES.includes(request.status)) {
      pollRef.current = setInterval(load, 4000);
    }
    return () => clearInterval(pollRef.current);
  }, [request?.status, load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const handleInitiateCall = async () => {
    if (!request) return;
    setCallLoading(true);
    try {
      const response = await api.createCallSession(
        request.id,
        request.response || 'ACKNOWLEDGED',
      );
      if (response.success && response.callId) {
        setActiveCall(response.callId);
        navigation.navigate('CallScreen', {
          callId: response.callId,
          callerId: response.callerId || response.maskedCallerId,
          calleeId: response.calleeId || response.maskedCalleeId,
          isCaller: true,
        });
      }
    } catch (err) {
      Alert.alert('Error', formatErrorMessage(err, 'Could not initiate call session.'));
    } finally {
      setCallLoading(false);
    }
  };

  const handleEscalate = async () => {
    try {
      await api.escalateRequest(requestId);
      await load();
    } catch (err) {
      console.warn('Escalation error:', err);
    }
  };

  const isRequester = Boolean(paramIsRequester) || (user?.id === (request?.requesterId || request?.requester_id)) || Boolean(request?.isRequester);
  const isBlocked = ACTIVE_STATUSES.includes(request?.status);

  // --- Actions ---
  const handleRespond = async (response) => {
    setActionLoading(true);
    try {
      await api.respondRequest(
        requestId,
        response,
        responseMsg || null,
        etaMinutes ? parseInt(etaMinutes, 10) : null,
      );
      await load();
    } catch (err) {
      Alert.alert('Error', formatErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleResolve = () => {
    Alert.alert('Mark as Resolved?', 'Confirm that the vehicle has moved.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Resolved', onPress: async () => {
          setActionLoading(true);
          try { await api.resolveRequest(requestId); await load(); }
          catch (err) { Alert.alert('Error', formatErrorMessage(err)); }
          finally { setActionLoading(false); }
        },
      },
    ]);
  };

  const handleCancel = () => {
    Alert.alert('Cancel Request?', 'This will cancel your notification.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Request', style: 'destructive', onPress: async () => {
          setActionLoading(true);
          try { await api.cancelRequest(requestId); await load(); }
          catch (err) { Alert.alert('Error', formatErrorMessage(err)); }
          finally { setActionLoading(false); }
        },
      },
    ]);
  };

  const [isMuted24h, setIsMuted24h] = React.useState(false);

  const getOtherParticipantId = () => {
    const reqTarget = request?.targetUserId || request?.target_user_id || null;
    const reqSender = request?.requesterId || request?.requester_id || null;
    const myId = user?.id || user?.userId || null;
    if (myId && reqSender && String(myId) === String(reqSender)) return reqTarget;
    return reqSender || reqTarget;
  };

  React.useEffect(() => {
    const otherId = getOtherParticipantId();
    if (!otherId) return;
    AsyncStorage.getItem('@freeway_muted_senders').then((raw) => {
      const map = raw ? JSON.parse(raw) : {};
      setIsMuted24h(Boolean(map[String(otherId)] && map[String(otherId)] > Date.now()));
    }).catch(() => {});
    api.getMuteStatus(otherId).then(async (res) => {
      const muted = Boolean(res?.muted);
      setIsMuted24h(muted);
      const raw = await AsyncStorage.getItem('@freeway_muted_senders');
      const map = raw ? JSON.parse(raw) : {};
      if (muted && res?.expiresAt) {
        map[String(otherId)] = new Date(res.expiresAt).getTime();
      } else if (!muted) {
        delete map[String(otherId)];
      }
      await AsyncStorage.setItem('@freeway_muted_senders', JSON.stringify(map));
    }).catch(() => {});
  }, [request, user]);

  const handleToggleMute24h = async () => {
    const otherId = getOtherParticipantId();
    if (!otherId) {
      Alert.alert('Unavailable', 'Sender ID is not attached to this request.');
      return;
    }
    try {
      const raw = await AsyncStorage.getItem('@freeway_muted_senders');
      const map = raw ? JSON.parse(raw) : {};
      if (isMuted24h) {
        await api.unmuteSender(otherId);
        delete map[String(otherId)];
        await AsyncStorage.setItem('@freeway_muted_senders', JSON.stringify(map));
        setIsMuted24h(false);
        Alert.alert('Unmuted', 'Notifications, requests, and calls from this sender are re-enabled.');
      } else {
        await api.muteSender24h(otherId, 24);
        map[String(otherId)] = Date.now() + 24 * 60 * 60 * 1000;
        await AsyncStorage.setItem('@freeway_muted_senders', JSON.stringify(map));
        setIsMuted24h(true);
        Alert.alert('Muted for 24 Hours', 'This sender is blocked from sending you requests, alerts, or calls for 24 hours.');
      }
    } catch (e) {
      Alert.alert('Error', e?.message || 'Could not update mute setting.');
    }
  };

  const handleReport = () => {
    const otherUserId = getOtherParticipantId();
    navigation.navigate('ReportUser', { targetUserId: otherUserId, requestId });
  };

  if (!request) {
    return (
      <View style={styles.center}>
        <Text style={styles.loadingText}>{loading ? 'Loading...' : 'Request not found.'}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
        />
      }
    >
      {/* Back */}
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backWrap}>
        <Text style={styles.back}>← Back</Text>
      </TouchableOpacity>

      {/* Status Hero */}
      <Card style={[styles.heroCard, request.is_emergency && styles.heroEmergency]}>
        <View style={styles.heroTop}><View style={styles.heroTitleRow}><Text style={styles.heroEmoji}>{request.is_emergency ? "🚨" : "🚗"}</Text><Text style={styles.heroTitle}>{isRequester ? "Your Request" : "Incoming Alert"}</Text></View><StatusBadge status={request.is_emergency ? "EMERGENCY" : request.status} /></View>
        )}

        <Text style={styles.timestamp}>
          Sent {request.formattedCreatedIST || (request.createdAt || request.created_at ? new Date(request.createdAt || request.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '')}
        </Text>
      </Card>

      {/* Response Info */}
      {request.response && (
        <Card style={styles.responseCard}>
          <Text style={styles.responseTitle}>Response</Text>
          <Text style={styles.responseValue}>{request.response}</Text>
          {(request.responseMessage || request.response_message) && (
            <Text style={styles.responseMsg}>"{(request.responseMessage || request.response_message)}"</Text>
          )}
          {(request.etaMinutes || request.eta_minutes) && (
            <Text style={styles.eta}>ETA: {(request.etaMinutes || request.eta_minutes)} minutes</Text>
          )}
        </Card>
      )}

      {/* Actions for the RECEIVER (blocked vehicle owner) */}
      {!isRequester && isBlocked && (
        <Card style={styles.actionCard}>
          <Text style={styles.actionTitle}>Your Response</Text>
          <Text style={styles.actionSub}>You have received an obstruction request</Text>

          {/* Symmetrical 2x2 Quick Response Grid */}
          <View style={styles.buttonRow}>
            <Button title="Acknowledge" onPress={() => handleRespond('ACKNOWLEDGED')} variant="secondary" loading={actionLoading} style={styles.halfBtn} fullWidth={false} />
            <Button title="Moving in 2 min" onPress={() => { setResponseMsg('Moving in 2 minutes'); setEtaMinutes('2'); handleRespond('MOVING'); }} variant="secondary" loading={actionLoading} style={styles.halfBtn} fullWidth={false} />
          </View>
          <View style={[styles.buttonRow, { marginTop: spacing.sm, marginBottom: spacing.md }]}>
            <Button title="On my way" onPress={() => { setResponseMsg('On my way'); setEtaMinutes('5'); handleRespond('ON_MY_WAY'); }} variant="primary" loading={actionLoading} style={styles.halfBtn} fullWidth={false} />
            <Button title="I'm Moving" onPress={() => handleRespond('MOVING')} variant="primary" loading={actionLoading} style={styles.halfBtn} fullWidth={false} />
          </View>
          <TextInput style={styles.responseInput} value={responseMsg} onChangeText={setResponseMsg} placeholder="Optional message..." placeholderTextColor={colors.textMuted} multiline />
          <TextInput style={[styles.responseInput, { marginTop: spacing.sm }]} value={etaMinutes} onChangeText={setEtaMinutes} placeholder="ETA in minutes (optional)" placeholderTextColor={colors.textMuted} keyboardType="number-pad" />
          <Button title="Cannot Move Right Now" onPress={() => handleRespond('CANNOT_MOVE')} variant="secondary" loading={actionLoading} style={styles.cannotMoveBtn} />
        </Card>
      )}

      {/* Actions for the REQUESTER */}
      {isRequester && isBlocked && (
        <Card style={styles.actionCard}>
          <Text style={styles.actionTitle}>Manage Request</Text>
          <Button
            title="Request In-App Call"
            onPress={handleInitiateCall}
            variant="primary"
            loading={callLoading}
            style={{ marginBottom: spacing.sm }}
          />
          <Button
            title="Mark as Resolved"
            onPress={handleResolve}
            loading={actionLoading}
            style={{ marginBottom: spacing.sm }}
          />
          <Button
            title="Cancel Request"
            onPress={handleCancel}
            variant="danger"
            loading={actionLoading}
          />
        </Card>
      )}

      {/* Call Actions for the REQUESTER when request is accepted */}
      {isRequester && RESPONSE_STATUSES.includes(request?.status) && !callLoading && (
        <Card style={styles.actionCard}>
          <Text style={styles.actionTitle}>Secure Communication</Text>
          <Text style={styles.actionSub}>Request accepted. Start a free in-app voice call.</Text>
          <Button
            title="Call Owner (VoIP)"
            onPress={handleInitiateCall}
            variant="primary"
            loading={callLoading}
            style={{ marginBottom: spacing.sm }}
          />
        </Card>
      )}

      {/* Safety Actions: Available to BOTH Receiver & Requester */}
      <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
        {!isRequester && (
          <TouchableOpacity style={styles.reportLink} onPress={handleToggleMute24h}>
            <Text style={[styles.reportText, { color: isMuted24h ? colors.success : colors.warning }]}>
              {isMuted24h ? '🔔 Unmute Sender (Currently Muted 24h)' : '🔇 Mute Sender for 24 Hours'}
            </Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.reportLink} onPress={handleReport}>
          <Text style={styles.reportText}>🚩 Report Abuse / Spammer</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  loadingText: { color: colors.textMuted },

  backWrap: { marginBottom: spacing.md },
  back: { color: colors.primary, fontSize: 15, fontWeight: '600' },

  heroCard: { marginBottom: spacing.md },
  heroEmergency: { borderColor: colors.danger, borderWidth: 1.5 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  heroTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }, heroEmoji: { fontSize: 24 },
  heroTitle: { fontSize: 19, fontWeight: '800', color: colors.textPrimary },
  plateRow: { marginBottom: spacing.md },
  plateBlock: {},
  plateLabel: { fontSize: 11, color: colors.textMuted, fontWeight: '600', textTransform: 'uppercase', marginBottom: 6 },
  msgBox: { backgroundColor: colors.backgroundSecondary, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  msgText: { color: colors.textSecondary, fontSize: 14, fontStyle: 'italic', lineHeight: 20 },
  timestamp: { fontSize: 11, color: colors.textMuted, marginTop: 4 },

  responseCard: { marginBottom: spacing.md, borderColor: colors.successBg },
  responseTitle: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', marginBottom: 6 },
  responseValue: { fontSize: 16, fontWeight: '700', color: colors.success },
  responseMsg: { fontSize: 13, color: colors.textMuted, marginTop: 4, fontStyle: 'italic' },
  eta: { fontSize: 13, color: colors.warning, marginTop: 4 },

  actionCard: { marginBottom: spacing.md },
  actionTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs },
  actionSub: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.md },
  responseInput: {
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    color: colors.textPrimary,
    padding: spacing.md,
    fontSize: 14,
    minHeight: 48,
  },
  buttonRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.md, gap: spacing.sm },
  halfBtn: { flex: 1, minHeight: 46 }, cannotMoveBtn: { marginTop: spacing.md, borderColor: colors.danger, borderWidth: 1 },

  quickReplyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  quickReplyBtn: { flex: 1, minWidth: 100 },

  reportLink: { alignItems: 'center', paddingVertical: spacing.md },
  reportText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
});


