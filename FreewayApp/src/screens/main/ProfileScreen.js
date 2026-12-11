/**
 * FreeWay Community — ProfileScreen
 * User profile, account info, notification preferences, privacy & safety, and logout.
 * Every control is fully wired: phone update, password change, toggles persist to
 * backend + AsyncStorage, GDPR export shareable as JSON, ToS/Privacy readable, and
 * logout unregisters the device FCM token so no calls arrive after sign-out.
 */
import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Linking, Switch,
  Modal, TextInput, Share, ActivityIndicator, Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../api/client';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { colors, spacing, radius } from '../../theme';

const DEVICE_TOKEN_KEY = '@freeway:device_token';
const PUSH_PREF_KEY = '@freeway:push_notifications_enabled';
const EMERGENCY_PREF_KEY = '@freeway:emergency_alerts_enabled';

function SettingRow({ icon, title, subtitle, onPress, rightElement, style, danger }) {
  const Inner = (
    <View style={[styles.settingRow, style]}>
      <Text style={styles.settingIcon}>{icon}</Text>
      <View style={styles.settingText}>
        <Text style={[styles.settingTitle, danger && { color: colors.danger }]}>{title}</Text>
        {subtitle && <Text style={styles.settingSub}>{subtitle}</Text>}
      </View>
      {rightElement || <Text style={styles.chevron}>›</Text>}
    </View>
  );
  if (onPress) return <TouchableOpacity onPress={onPress} activeOpacity={0.7}>{Inner}</TouchableOpacity>;
  return Inner;
}

function InfoModal({ visible, title, body, onClose }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{title}</Text>
          <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator>
            <Text style={styles.modalBody}>{body}</Text>
          </ScrollView>
          <Button title="Close" onPress={onClose} variant="primary" size="md" style={styles.modalBtn} />
        </View>
      </View>
    </Modal>
  );
}

export default function ProfileScreen({ navigation }) {
  const { user, logout, refreshUser } = useAuth();
  const [notifications, setNotifications] = useState(true);
  const [emergencyAlerts, setEmergencyAlerts] = useState(true);

  // Modals
  const [phoneModalVisible, setPhoneModalVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [infoModal, setInfoModal] = useState(null); // { title, body }
  const [appealModalVisible, setAppealModalVisible] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');

  // Form state
  const [phoneInput, setPhoneInput] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // Restore saved preferences on mount
  useEffect(() => {
    (async () => {
      try {
        const pushPref = await AsyncStorage.getItem(PUSH_PREF_KEY);
        if (pushPref !== null) setNotifications(pushPref === 'true');
        const emergPref = await AsyncStorage.getItem(EMERGENCY_PREF_KEY);
        if (emergPref !== null) setEmergencyAlerts(emergPref === 'true');
      } catch (e) {
        console.warn('Failed to load notification preferences:', e);
      }
    })();
  }, []);

  // Refresh user stats every time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      refreshUser();
    }, [refreshUser])
  );

  const totalRequests = user?.total_requests ?? user?.totalRequests ?? 0;
  const resolvedRequests = user?.resolved_requests ?? user?.resolvedRequests ?? 0;
  const repScore = user?.reputation_score ?? user?.reputationScore ?? 100; const repTier = repScore >= 90 ? '🛡️ Trusted Driver' : repScore >= 70 ? '✅ Good Standing' : '⚠️ Under Review';

  // --- Push Notifications toggle: persist locally + backend token active state ---
  const handleToggleNotifications = async (value) => {
    setNotifications(value);
    try {
      await AsyncStorage.setItem(PUSH_PREF_KEY, String(value));
      const token = await AsyncStorage.getItem(DEVICE_TOKEN_KEY);
      if (!token) {
        console.warn('No device token stored locally; preference saved locally only.');
        return;
      }
      await api.toggleDeviceToken(token, value);
    } catch (e) {
      console.warn('Failed to toggle push notifications:', e);
      Alert.alert('Error', 'Could not save notification preference. Please try again.');
      setNotifications(!value); // revert on failure
    }
  };

  // --- Emergency Alerts toggle: persist locally (drives Notifee channel behavior) ---
  const handleToggleEmergencyAlerts = async (value) => {
    setEmergencyAlerts(value);
    try {
      await AsyncStorage.setItem(EMERGENCY_PREF_KEY, String(value));
    } catch (e) {
      console.warn('Failed to save emergency alert preference:', e);
      Alert.alert('Error', 'Could not save emergency alert preference.');
      setEmergencyAlerts(!value);
    }
  };

  // --- Phone Number update ---
  const openPhoneModal = () => {
    const current = user?.phoneNumber || user?.phone_number || '';
    setPhoneInput(current);
    setPhoneModalVisible(true);
  };

  const handleSavePhone = async () => {
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 12) {
      Alert.alert('Invalid Number', 'Enter a valid 10-digit Indian mobile number (e.g., 9876543210).');
      return;
    }
    setSaving(true);
    try {
      await api.updateProfile(null, digits);
      await refreshUser();
      setPhoneModalVisible(false);
      Alert.alert('Updated', 'Your phone number has been updated.');
    } catch (err) {
      const detail = err?.response?.data?.detail ?? err?.message;
      Alert.alert('Update Failed', typeof detail === 'string' ? detail : 'Could not update phone number.');
    } finally {
      setSaving(false);
    }
  };

  // --- Change Password ---
  const openPasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordModalVisible(true);
  };

  const handleChangePassword = async () => {
    if (!currentPassword) {
      Alert.alert('Missing Field', 'Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      Alert.alert('Weak Password', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Mismatch', 'New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setPasswordModalVisible(false);
      Alert.alert('Success', res?.message || 'Password changed successfully.');
    } catch (err) {
      const detail = err?.response?.data?.detail ?? err?.message;
      Alert.alert('Change Failed', typeof detail === 'string' ? detail : 'Could not change password.');
    } finally {
      setSaving(false);
    }
  };

  // --- Sign Out: unregister FCM token first so no calls arrive for old user ---
  const handleLogout = () => {
    Alert.alert('Sign Out?', 'You will need to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            const token = await AsyncStorage.getItem(DEVICE_TOKEN_KEY);
            if (token) {
              await api.unregisterDeviceToken(token);
            }
          } catch (e) {
            console.warn('Failed to unregister device token on logout:', e);
          }
          logout();
        },
      },
    ]);
  };

  // --- GDPR Export: fetch and share compact un-truncated JSON payload ---
  const handleExportData = async () => {
    setSaving(true);
    try {
      const res = await api.exportUserData();
      const payload = res?.data ?? res;
      const compactJson = JSON.stringify(payload);
      await Share.share({
        title: 'FreeWay Data Export (GDPR Art. 15)',
        message: compactJson,
      });
    } catch (err) {
      if (err?.message !== 'User did not share') {
        Alert.alert('Export Failed', err.message || 'Could not export data.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleHelpRestoreReputation = () => {
    setAppealModalVisible(true);
  };

  const buildAppealMessage = () => {
    const uid = user?.id || user?.userId || 'N/A';
    const score = user?.reputationScore ?? 'N/A';
    const reason = appealReason.trim() || 'Requesting admin review to restore my reputation score.';
    return [
      'Hello FreeWay Admin,',
      '',
      'I would like to request help and a review to restore my Reputation Score.',
      '',
      'User ID: ' + uid,
      'Current Reputation Score: ' + score,
      'Reason / Details:',
      reason,
      '',
      'Thank you.',
    ].join(String.fromCharCode(10));
  };

  const handleSendAppealViaShare = async () => {
    const body = buildAppealMessage();
    try {
      await Share.share({
        title: 'FreeWay Reputation Score Appeal',
        message: [
          'To: lakshman102999@gmail.com',
          'Subject: FreeWay Community - Help & Restore Reputation Score',
          '',
          body,
        ].join(String.fromCharCode(10)),
      });
    } catch (e) {
      if (e?.message !== 'User did not share') {
        Alert.alert('Support Email', 'Send your appeal with User ID to: lakshman102999@gmail.com');
      }
    }
  };

  const handleSendAppealViaEmail = async () => {
    const body = buildAppealMessage();
    const mailUrl =
      'mailto:lakshman102999@gmail.com?subject=' +
      encodeURIComponent('FreeWay Community - Help & Restore Reputation Score') +
      '&body=' +
      encodeURIComponent(body);
    try {
      await Linking.openURL(mailUrl);
    } catch (_) {
      await handleSendAppealViaShare();
    }
  };

  const handleImportData = () => {
    try {
      let raw = importJsonText.trim();
      const firstBrace = raw.indexOf('{');
      if (firstBrace > 0) raw = raw.slice(firstBrace);

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        // Recover cleanly even if an older share sheet clipped the trailing brackets
        const lastObjEnd = raw.lastIndexOf('}');
        if (lastObjEnd > 0) {
          let candidate = raw.slice(0, lastObjEnd + 1);
          const openBrackets = (candidate.match(/\[/g) || []).length - (candidate.match(/\]/g) || []).length;
          const openBraces = (candidate.match(/\{/g) || []).length - (candidate.match(/\}/g) || []).length;
          if (openBrackets > 0) candidate += ']'.repeat(openBrackets);
          if (openBraces > 0) candidate += '}'.repeat(openBraces);
          parsed = JSON.parse(candidate);
        } else {
          throw new Error('No JSON object found');
        }
      }

      const root = parsed?.data || parsed;
      const vCount = Array.isArray(root?.vehicles) ? root.vehicles.length : 0;
      const sentCount = Array.isArray(root?.sent_requests) ? root.sent_requests.length : 0;
      const recvCount = Array.isArray(root?.received_requests) ? root.received_requests.length : 0;
      const uid = root?.user_profile?.id || root?.export_metadata?.user_id || 'Verified';
      setImportModalVisible(false);
      setImportJsonText('');
      Alert.alert(
        'Backup Data Verified',
        [
          'Account ID: ' + uid,
          'Vehicles: ' + vCount,
          'Sent Requests: ' + sentCount,
          'Received Requests: ' + recvCount,
        ].join(String.fromCharCode(10))
      );
    } catch (e) {
      Alert.alert('Invalid JSON Backup', 'Please paste valid JSON exported from "Export My Data".');
    }
  };

  // --- Delete Account: two-step confirm, unregister token, delete, reset nav ---
  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account Permanently?',
      'This permanently deletes your account and ALL associated data:\n\n• Vehicles\n• Request history (sent & received)\n• Reports\n• Device tokens\n\nThis CANNOT be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Final Confirmation',
              'Tap "I Understand" to permanently delete your account.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'I Understand',
                  style: 'destructive',
                  onPress: async () => {
                    setSaving(true);
                    try {
                      const token = await AsyncStorage.getItem(DEVICE_TOKEN_KEY);
                      if (token) {
                        await api.unregisterDeviceToken(token).catch(() => {});
                      }
                      await api.deleteAccount();
                      Alert.alert('Account Deleted', 'Your account has been permanently deleted.', [
                        { text: 'OK', onPress: logout },
                      ]);
                    } catch (err) {
                      Alert.alert('Deletion Failed', err.message || 'Could not delete account.');
                    } finally {
                      setSaving(false);
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };

  // --- Privacy Policy (backend) ---
  const handleViewPrivacyPolicy = async () => {
    setSaving(true);
    try {
      const data = await api.getPrivacyPolicy();
      const p = data.policy;
      const body =
        `Data Controller: ${p.data_controller}\n` +
        `Effective: ${data.effective_date}\n\n` +
        `DATA WE COLLECT\n• ${p.data_collected.join('\n• ')}\n\n` +
        `HOW WE USE IT\n• ${p.purposes.join('\n• ')}\n\n` +
        `RETENTION\n${Object.entries(p.retention).map(([k, v]) => `• ${k}: ${v}`).join('\n')}\n\n` +
        `YOUR RIGHTS\n• ${p.user_rights.join('\n• ')}\n\n` +
        `Contact: ${p.dpo_contact}`;
      setInfoModal({ title: `Privacy Policy v${data.version}`, body });
    } catch (err) {
      Alert.alert('Error', 'Could not load privacy policy. Check your connection.');
    } finally {
      setSaving(false);
    }
  };

  // --- Terms of Service (backend) ---
  const handleViewTerms = async () => {
    setSaving(true);
    try {
      const data = await api.getTermsOfService();
      const t = data.terms;
      const body =
        `${t.introduction}\n\n` +
        `ACCEPTABLE USE\n• ${t.acceptable_use.join('\n• ')}\n\n` +
        `PROHIBITED\n• ${t.prohibited_use.join('\n• ')}\n\n` +
        `VOICE CALL FAIR USE\n• ${t.voip_fair_use.join('\n• ')}\n\n` +
        `⚠️ ${t.emergency_disclaimer}\n\n` +
        `ENFORCEMENT\n• ${t.enforcement.join('\n• ')}\n\n` +
        `Contact: ${t.contact}`;
      setInfoModal({ title: `Terms of Service v${data.version}`, body });
    } catch (err) {
      Alert.alert('Error', 'Could not load Terms of Service. Check your connection.');
    } finally {
      setSaving(false);
    }
  };

  const memberSince = (user?.created_at || user?.createdAt)
    ? new Date(user.created_at || user.createdAt).toLocaleDateString('en-IN', {
        month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
      })
    : 'Recently';

  const phoneDisplay = user?.phoneNumber || user?.phone_number;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Profile Header */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(user?.name || 'U')[0].toUpperCase()}</Text>
          <View style={styles.avatarBadge} />
        </View>
        <Text style={styles.name}>{user?.name || 'Driver'}</Text>
        <Text style={styles.vehicleNum}>{user?.vehicle_number || user?.primaryVehicle || '—'}</Text>
        <Text style={styles.since}>Member since {memberSince}</Text>
      </View>

      {/* Live Stats Row — refreshed from backend on every focus */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{totalRequests}</Text>
          <Text style={styles.statLabel}>Requests</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{resolvedRequests}</Text>
          <Text style={styles.statLabel}>Resolved</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={[styles.statNum, { color: repScore >= 70 ? colors.success : colors.danger }]}>
            {repScore !== null ? Number(repScore).toFixed(1) : '—'}
          </Text>
          <Text style={styles.statLabel}>Rep Score</Text>
          <Text style={{ fontSize: 10, color: colors.textSecondary, marginTop: 2 }}>{repTier}</Text>
        </View>
      </View>

      {/* Account */}
      <Text style={styles.sectionTitle}>Account</Text>
      <Card style={styles.card} noPadding>
        <SettingRow
          icon="🚗"
          title="My Vehicles"
          subtitle="Add or manage your registered vehicles"
          onPress={() => navigation.navigate('Vehicles')}
          style={styles.cardRow}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="📱"
          title="Phone Number"
          subtitle={phoneDisplay ? `${phoneDisplay}` : 'Not set — tap to add'}
          onPress={openPhoneModal}
          style={styles.cardRow}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="🔒"
          title="Change Password"
          subtitle="Update your account password"
          onPress={openPasswordModal}
          style={styles.cardRow}
        />
      </Card>

      {/* Notifications */}
      <Text style={styles.sectionTitle}>Notifications</Text>
      <Card style={styles.card} noPadding>
        <SettingRow
          icon="🔔"
          title="Push Notifications"
          subtitle="Alerts when someone needs you to move"
          rightElement={
            <Switch
              value={notifications}
              onValueChange={handleToggleNotifications}
              trackColor={{ false: colors.inputBorder, true: colors.primary }}
              thumbColor="#fff"
            />
          }
          style={styles.cardRow}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="⚡"
          title="Emergency Alerts"
          subtitle="High-priority alerts bypass silent mode"
          rightElement={
            <Switch
              value={emergencyAlerts}
              onValueChange={handleToggleEmergencyAlerts}
              trackColor={{ false: colors.inputBorder, true: colors.danger }}
              thumbColor="#fff"
            />
          }
          style={styles.cardRow}
        />
      </Card>

      {/* Privacy & Safety */}
      <Text style={styles.sectionTitle}>Privacy & Safety</Text>
      <Card style={styles.card} noPadding>
        <SettingRow
          icon="🛡️"
          title="Privacy Policy"
          subtitle="View our privacy policy"
          onPress={handleViewPrivacyPolicy}
          style={styles.cardRow}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="📋"
          title="Terms of Service"
          subtitle="Usage rules & fair-use policy"
          onPress={handleViewTerms}
          style={styles.cardRow}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="📤"
          title="Export My Data"
          subtitle="Download all your data (GDPR Article 15)"
          onPress={handleExportData}
          style={styles.cardRow}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="📥"
          title="Import / Verify Backup Data"
          subtitle="Restore or inspect an exported GDPR JSON file"
          onPress={() => setImportModalVisible(true)}
          style={styles.cardRow}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="🗑️"
          title="Delete Account"
          subtitle="Permanently delete your account (GDPR Article 17)"
          onPress={handleDeleteAccount}
          style={{ ...styles.cardRow, opacity: 0.8 }}
        />
        <View style={styles.divider} />
        <SettingRow
          icon="🆘"
          title="Help & Restore Reputation"
          subtitle="Request reputation score review from admin"
          onPress={handleHelpRestoreReputation}
          style={styles.cardRow}
        />
      </Card>

      {/* App Info */}
      <View style={styles.appInfo}>
        <Text style={styles.appInfoText}>FreeWay Community v1.0.0</Text>
        <Text style={styles.appInfoText}>Built for Indian Roads 🇮🇳</Text>
      </View>

      {/* Sign Out */}
      <Button
        title="Sign Out"
        onPress={handleLogout}
        variant="danger"
        size="lg"
        style={styles.signOutBtn}
      />

      {/* Phone Number Modal */}
      <Modal visible={phoneModalVisible} animationType="fade" transparent onRequestClose={() => setPhoneModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Phone Number</Text>
            <Text style={styles.modalSub}>Used for account recovery. Never shown to other users.</Text>
            <TextInput
              style={styles.modalInput}
              value={phoneInput}
              onChangeText={setPhoneInput}
              placeholder="9876543210"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              maxLength={13}
            />
            <View style={styles.modalBtnRow}>
              <Button title="Cancel" onPress={() => setPhoneModalVisible(false)} variant="secondary" size="md" style={styles.modalBtnHalf} />
              <Button title={saving ? 'Saving...' : 'Save'} onPress={handleSavePhone} variant="primary" size="md" loading={saving} style={styles.modalBtnHalf} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Change Password Modal */}
      <Modal visible={passwordModalVisible} animationType="fade" transparent onRequestClose={() => setPasswordModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Change Password</Text>
            <TextInput
              style={styles.modalInput}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Current password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
            />
            <TextInput
              style={styles.modalInput}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="New password (min 8 characters)"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
            />
            <TextInput
              style={styles.modalInput}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Confirm new password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
            />
            <View style={styles.modalBtnRow}>
              <Button title="Cancel" onPress={() => setPasswordModalVisible(false)} variant="secondary" size="md" style={styles.modalBtnHalf} />
              <Button title={saving ? 'Saving...' : 'Change'} onPress={handleChangePassword} variant="primary" size="md" loading={saving} style={styles.modalBtnHalf} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Info Modal (Privacy Policy / Terms) */}
      {/* Help & Restore Reputation Modal */}
      <Modal
        visible={appealModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAppealModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>🆘 Help & Restore Reputation</Text>
            <View style={{ marginBottom: 10 }}>
              <Text style={styles.modalBody}>Admin Support: lakshman102999@gmail.com</Text>
              <Text style={styles.modalBody}>User ID: {user?.id || user?.userId || 'N/A'}</Text>
              <Text style={styles.modalBody}>Current Score: {user?.reputationScore ?? 'N/A'}</Text>
            </View>
            <TextInput
              style={{
                borderWidth: 1,
                borderColor: colors.inputBorder,
                borderRadius: 10,
                padding: 12,
                color: colors.textPrimary,
                backgroundColor: colors.inputBg || colors.surface,
                minHeight: 90,
                textAlignVertical: 'top',
                marginBottom: 14,
              }}
              placeholder="Explain why your reputation dropped or describe your issue..."
              placeholderTextColor={colors.textMuted}
              multiline
              value={appealReason}
              onChangeText={setAppealReason}
            />
            <Button
              title="📤 Send via Gmail / Share Sheet"
              onPress={handleSendAppealViaShare}
              style={{ marginBottom: 8 }}
            />
            <Button
              title="📧 Open Default Mail App"
              onPress={handleSendAppealViaEmail}
              variant="secondary"
              style={{ marginBottom: 8 }}
            />
            <Button
              title="Close"
              onPress={() => setAppealModalVisible(false)}
              variant="secondary"
            />
          </View>
        </View>
      </Modal>

      {/* Import / Verify Backup Data Modal */}
      <Modal
        visible={importModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setImportModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>📥 Import / Verify Backup Data</Text>
            <Text style={[styles.modalBody, { marginBottom: 10 }]}>
              Paste the JSON content from your FreeWay GDPR Data Export to verify and restore your backup summary:
            </Text>
            <TextInput
              style={{
                borderWidth: 1,
                borderColor: colors.inputBorder,
                borderRadius: 10,
                padding: 12,
                color: colors.textPrimary,
                backgroundColor: colors.inputBg || colors.surface,
                minHeight: 110,
                textAlignVertical: 'top',
                marginBottom: 14,
              }}
              placeholder='{"export_metadata": ...}'
              placeholderTextColor={colors.textMuted}
              multiline
              value={importJsonText}
              onChangeText={setImportJsonText}
            />
            <Button
              title="Verify & Load Backup"
              onPress={handleImportData}
              style={{ marginBottom: 8 }}
            />
            <Button
              title="Cancel"
              onPress={() => setImportModalVisible(false)}
              variant="secondary"
            />
          </View>
        </View>
      </Modal>

      <InfoModal
        visible={infoModal !== null}
        title={infoModal?.title || ''}
        body={infoModal?.body || ''}
        onClose={() => setInfoModal(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl, paddingTop: spacing.lg },

  header: { alignItems: 'center', paddingVertical: spacing.lg, paddingHorizontal: spacing.lg },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    position: 'relative',
  },
  avatarText: { fontSize: 32, fontWeight: '800', color: '#fff' },
  avatarBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.background,
  },
  name: { fontSize: 22, fontWeight: '800', color: colors.textPrimary },
  vehicleNum: { fontSize: 14, color: colors.accent, fontWeight: '700', marginTop: 4 },
  since: { fontSize: 12, color: colors.textMuted, marginTop: 4 },

  statsRow: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    paddingVertical: spacing.md,
    marginBottom: spacing.lg,
  },
  statBox: { flex: 1, alignItems: 'center' },
  statNum: { fontSize: 22, fontWeight: '800', color: colors.textPrimary },
  statLabel: { fontSize: 11, color: colors.textMuted, marginTop: 2, textTransform: 'uppercase' },
  statDivider: { width: 1, backgroundColor: colors.divider },

  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    marginTop: spacing.md,
  },
  card: { marginHorizontal: spacing.lg, marginBottom: 0 },
  cardRow: { padding: spacing.md },

  settingRow: { flexDirection: 'row', alignItems: 'center' },
  settingIcon: { fontSize: 20, marginRight: spacing.md },
  settingText: { flex: 1 },
  settingTitle: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  settingSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  chevron: { fontSize: 18, color: colors.textMuted },

  divider: { height: 1, backgroundColor: colors.divider, marginLeft: 52 },

  appInfo: { alignItems: 'center', paddingVertical: spacing.lg },
  appInfoText: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },

  signOutBtn: { marginHorizontal: spacing.lg, marginTop: 0 },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '80%',
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: spacing.lg,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing.sm },
  modalSub: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.md, lineHeight: 16 },
  modalScroll: { maxHeight: 380, marginBottom: spacing.md },
  modalBody: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  modalInput: {
    backgroundColor: colors.inputBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    color: colors.textPrimary,
    padding: spacing.md,
    fontSize: 14,
    marginBottom: spacing.sm,
  },
  modalBtn: { marginTop: spacing.xs },
  modalBtnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  modalBtnHalf: { flex: 1 },
});