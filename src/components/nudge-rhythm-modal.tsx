import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Modal } from '@/components/app-modal';

import { colors, fonts, radius, type } from '@/constants/theme';
import type { NudgeRhythm } from '@/lib/types';
import { Button } from './ui';

export const NUDGE_RHYTHM_LABELS: Record<NudgeRhythm, string> = {
  weekly: 'Chaque semaine',
  three_days: 'Tous les trois jours',
  monthly_only: 'Rappel du mois seulement',
};

const OPTIONS: { value: NudgeRhythm; detail: string }[] = [
  {
    value: 'weekly',
    detail: 'Et tous les trois jours pendant les deux premières semaines d’un projet.',
  },
  { value: 'three_days', detail: 'Pour garder ton projet en tête.' },
  { value: 'monthly_only', detail: 'Aucun message entre deux rappels.' },
];

/** Choix de la fréquence des petits points. Vaut pour tous les projets. */
export function NudgeRhythmModal({
  visible,
  current,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  current: NudgeRhythm;
  onConfirm: (rhythm: NudgeRhythm) => Promise<void> | void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(current);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setValue(current);
    setSaving(false);
  }, [visible, current]);

  const submit = async () => {
    // Rien de changé, rien à appliquer : sur un projet aux messages éteints, valider
    // « Rappel du mois seulement » couperait sinon ceux de tous les autres.
    if (value === current) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onConfirm(value);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
        <Pressable
          accessible={false}
          accessibilityViewIsModal
          style={styles.sheet}
          onPress={() => {}}>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <Text style={styles.eyebrow}>Petits points</Text>
            <Text style={styles.title}>On se retrouve quand ?</Text>
            <Text style={styles.body}>
              Un petit message, une petite chose à faire, et un mot aux fêtes, au Nouvel An et à la
              rentrée. Jamais juste après ta visite. Ce choix vaut pour tous tes projets.
            </Text>
            <View style={styles.options}>
              {OPTIONS.map((option) => {
                const selected = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`${NUDGE_RHYTHM_LABELS[option.value]}. ${option.detail}`}
                    onPress={() => setValue(option.value)}
                    style={[styles.option, selected && styles.optionSelected]}>
                    <View style={styles.optionCopy}>
                      <Text style={styles.optionLabel}>{NUDGE_RHYTHM_LABELS[option.value]}</Text>
                      <Text style={styles.optionDetail}>{option.detail}</Text>
                    </View>
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected ? <View style={styles.radioDot} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.buttons}>
              <Button
                label="Annuler"
                variant="secondary"
                onPress={onClose}
                disabled={saving}
                style={{ flex: 1 }}
              />
              <Button
                label="Valider"
                onPress={() => void submit()}
                loading={saving}
                loadingLabel="Mise à jour…"
                style={{ flex: 1 }}
              />
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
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
  sheet: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    maxHeight: '88%',
    overflow: 'hidden',
  },
  scroll: { flexGrow: 0 },
  content: { padding: 20 },
  eyebrow: { ...type.eyebrow, color: colors.accent, marginBottom: 6 },
  title: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 24, marginBottom: 8 },
  body: { ...type.label, color: colors.textSecondary },
  options: { gap: 8, marginVertical: 16 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionSelected: { borderColor: colors.accent, backgroundColor: colors.cardSoft },
  optionCopy: { flex: 1, minWidth: 0 },
  optionLabel: { ...type.bodyStrong, color: colors.text },
  optionDetail: { ...type.label, color: colors.textSecondary, marginTop: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  buttons: { flexDirection: 'row', gap: 10 },
});
