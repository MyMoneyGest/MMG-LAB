import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from 'react-native';

import { Modal } from '@/components/app-modal';

import { colors, radius, type } from '@/constants/theme';
import { NOTE_LABEL, NOTE_MAX, NOTE_PLACEHOLDER } from '@/lib/gesture-note';
import { Button, Eyebrow, Field, KeyboardSafeScrollView, dismissKeyboard } from './ui';

/** Ajouter, changer ou retirer la note d'un imprévu déjà noté, depuis l'historique. */
export function NoteModal({
  visible,
  currentNote,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  currentNote?: string;
  onConfirm: (note: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(currentNote ?? '');

  // Rouvrir repart de la note enregistrée, pas d'une saisie abandonnée.
  useEffect(() => {
    if (!visible) return;
    setValue(currentNote ?? '');
  }, [visible, currentNote]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}>
        <KeyboardSafeScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
            <Pressable
              accessible={false}
              accessibilityViewIsModal
              onAccessibilityEscape={onClose}
              style={styles.sheet}
              onPress={dismissKeyboard}>
              <Eyebrow>Facultatif</Eyebrow>
              <Text style={styles.title}>{NOTE_LABEL}</Text>
              <Text style={styles.body}>
                Une petite note pour t'en souvenir. Elle n'est que pour toi.
              </Text>
              <Field
                accessibilityLabel={NOTE_LABEL}
                value={value}
                onChangeText={setValue}
                placeholder={NOTE_PLACEHOLDER}
                autoCapitalize="sentences"
                autoFocus
                maxLength={NOTE_MAX}
                returnKeyType="done"
                freeText
                onSubmitEditing={() => onConfirm(value)}
              />
              {currentNote ? (
                <Text style={styles.hint}>Laisse le champ vide pour retirer la note.</Text>
              ) : null}
              <View style={styles.buttons}>
                <Button label="Annuler" variant="secondary" onPress={onClose} style={styles.button} />
                <Button label="Enregistrer" onPress={() => onConfirm(value)} style={styles.button} />
              </View>
            </Pressable>
          </Pressable>
        </KeyboardSafeScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  keyboardAvoider: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
  },
  sheet: { backgroundColor: colors.card, borderRadius: radius.card, padding: 20, gap: 10 },
  title: { ...type.question, color: colors.text },
  body: { ...type.body, color: colors.textSecondary },
  hint: { ...type.label, color: colors.textSecondary },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1 },
});
