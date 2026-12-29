import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Modal } from '@/components/app-modal';

import { fonts, colors, radius } from '@/constants/theme';
import type { GlobalRebalanceProposal } from '@/lib/plan';
import { rebalanceText } from '@/lib/rebalance-text';
import type { RebalanceWindowReason } from '@/lib/rebalance-text';
import { useMoney } from '@/lib/use-money';
import { Button, KeyboardSafeScrollView } from './ui';

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Les mots sont dans `rebalance-text.ts`, testés situation par situation.
export function RebalanceModal({
  proposal,
  reason,
  onApply,
  onKeep,
}: {
  proposal: GlobalRebalanceProposal | null;
  reason: RebalanceWindowReason;
  onApply: () => Promise<void> | void;
  onKeep: () => void;
}) {
  const { money } = useMoney();
  const [saving, setSaving] = useState(false);
  useEffect(() => setSaving(false), [proposal]);
  if (!proposal) return null;
  const text = rebalanceText(proposal, reason, money);

  const apply = async () => {
    setSaving(true);
    try {
      await onApply();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onKeep}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.sheet}>
          <KeyboardSafeScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            <Text style={styles.eyebrow}>{text.eyebrow}</Text>
            <Text style={styles.title}>{text.title}</Text>
            <Text style={styles.body}>{text.body}</Text>
            {text.rows.length ? (
              <View style={styles.list}>
                {text.rows.map((row) => (
                  <View key={row.id} accessible style={styles.row}>
                    <Text style={styles.goalName}>{row.name}</Text>
                    <Text style={styles.change}>{row.dates}</Text>
                    <Text style={styles.monthly}>{capitalized(row.monthly)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={styles.buttons}>
              <Button
                label="Garder mes plans"
                variant="secondary"
                onPress={onKeep}
                disabled={saving}
                style={{ flex: 1 }}
              />
              {text.canApply ? (
                <Button
                  label="Appliquer"
                  onPress={() => void apply()}
                  loading={saving}
                  loadingLabel="Application…"
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          </KeyboardSafeScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
  },
  sheet: { maxHeight: '84%', backgroundColor: colors.card, borderRadius: radius.card },
  content: { padding: 20, gap: 10 },
  eyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  title: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 23 },
  body: { color: colors.text, fontSize: 16, lineHeight: 23 },
  list: { gap: 8 },
  row: { backgroundColor: colors.cardSoft, borderRadius: radius.field, padding: 12 },
  goalName: { color: colors.text, fontSize: 15, fontWeight: '800' },
  change: { color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 4 },
  monthly: { color: colors.textSecondary, fontSize: 12, marginTop: 3 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
