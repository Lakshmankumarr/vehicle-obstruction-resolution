import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { api } from '../../api/client';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { colors, spacing, radius } from '../../theme';

const REASONS = [
  { key: 'SPAM', label: '🚫 Spam / Fake Requests', desc: 'Sending repeated or false obstruction alerts' },
  { key: 'HARASSMENT', label: '😠 Harassment', desc: 'Abusive or threatening messages or calls' },
  { key: 'IMPERSONATION', label: '🎭 Impersonation', desc: 'Pretending to be someone else or false plate' },
  { key: 'ABUSE', label: '⚠️ Platform Abuse', desc: 'Misusing FreeWay for non-obstruction purposes' },
  { key: 'OTHER', label: '📋 Other', desc: 'Other policy or safety violations' },
];

export default function ReportUserScreen({ route, navigation }) {
  const { targetUserId = null, requestId = null } = route.params || {};
  const [selectedReason, setSelectedReason] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (loading) return;
    if (!selectedReason) {
      Alert.alert('Select a Reason', 'Please select a reason for your report.');
      return;
    }
    if (!targetUserId && !requestId && !description.trim()) {
      Alert.alert('Add Details', 'Please describe the issue briefly so our team can investigate.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.submitReport(targetUserId || null, selectedReason, description.trim() || null, requestId || null);
      Alert.alert('Report Submitted ✅', res?.message || 'Thank you. Our moderation team will review this within 24 hours.', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (err) {
      Alert.alert('Report Failed', err?.message || 'Could not submit report. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backWrap}>
        <Text style={styles.back}>← Back</Text>
      </TouchableOpacity>
      <Text style={styles.title}>Report Abuse</Text>
      <Text style={styles.subtitle}>
        {requestId ? 'Reporting misconduct linked to an active obstruction request.' : 'Help keep FreeWay safe. Reports are confidential and reviewed by our moderation team.'}
      </Text>
      <Text style={styles.sectionLabel}>Select Reason</Text>
      {REASONS.map((r) => (
        <TouchableOpacity key={r.key} style={[styles.reasonCard, selectedReason === r.key && styles.reasonCardActive]} onPress={() => setSelectedReason(r.key)} activeOpacity={0.8}>
          <View style={styles.reasonRow}>
            <View style={[styles.radioOuter, selectedReason === r.key && styles.radioActive]}>
              {selectedReason === r.key && <View style={styles.radioInner} />}
            </View>
            <View style={styles.reasonText}>
              <Text style={styles.reasonLabel}>{r.label}</Text>
              <Text style={styles.reasonDesc}>{r.desc}</Text>
            </View>
          </View>
        </TouchableOpacity>
      ))}
      <Input label={targetUserId || requestId ? 'Additional Details (Optional)' : 'Incident Details (Required)'} value={description} onChangeText={setDescription} placeholder="Describe what happened..." autoCapitalize="sentences" style={styles.descInput} />
      <View style={styles.notice}>
        <Text style={styles.noticeText}>🔒 Reports are confidential. Verified violations lower the offender&apos;s Reputation Score and trigger account strikes.</Text>
      </View>
      <Button title="Submit Report" onPress={handleSubmit} loading={loading} variant="danger" size="lg" disabled={!selectedReason || loading} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl },
  backWrap: { marginBottom: spacing.md },
  back: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '800', color: colors.textPrimary },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginTop: 6, lineHeight: 20, marginBottom: spacing.lg },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', marginBottom: spacing.sm },
  reasonCard: { backgroundColor: colors.card, borderRadius: radius.md, padding: spacing.md, borderWidth: 1.5, borderColor: colors.cardBorder, marginBottom: spacing.sm },
  reasonCardActive: { borderColor: colors.danger, backgroundColor: colors.dangerBg },
  reasonRow: { flexDirection: 'row', alignItems: 'center' },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  radioActive: { borderColor: colors.danger },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  reasonText: { flex: 1 },
  reasonLabel: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  reasonDesc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  descInput: { marginTop: spacing.md },
  notice: { backgroundColor: colors.warningBg, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.lg },
  noticeText: { fontSize: 12, color: colors.warning, lineHeight: 18 },
});