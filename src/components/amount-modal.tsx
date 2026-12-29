import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Modal } from '@/components/app-modal';

import { colors, radius } from '@/constants/theme';
import { parseAmountInput } from '@/lib/format';
import { useMoney } from '@/lib/use-money';
import { SmallAmounts } from './small-amounts';
import { Button, Field, KeyboardSafeScrollView, dismissKeyboard } from './ui';

export function AmountModal({
  visible,
  title,
  subtitle,
  confirmLabel,
  maxAmount,
  initialAmount,
  quickAmounts,
  onQuickPick,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  confirmLabel: string;
  /** Plafond (ex : retrait limité à ce qui est déjà de côté) */
  maxAmount?: number;
  /** Une somme déjà choisie : elle est écrite, et le clavier attend qu'on veuille la changer. */
  initialAmount?: number;
  /** Des petites sommes à la mesure du projet, à toucher au lieu de taper. */
  quickAmounts?: readonly number[];
  onQuickPick?: (amount: number) => void;
  onConfirm: (amount: number) => void;
  onClose: () => void;
}) {
  const { currency, currencyCode, money, amountInput } = useMoney();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setValue(initialAmount === undefined ? '' : amountInput(String(initialAmount)));
      setError(null);
    }
  }, [visible]);

  const submit = () => {
    const amount = parseAmountInput(value, currencyCode);
    if (amount === null || amount <= 0) {
      setError('Entre un montant valide.');
      return;
    }
    if (maxAmount !== undefined && amount > maxAmount) {
      setError(`Maximum possible : ${money(maxAmount)}.`);
      return;
    }
    onConfirm(amount);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}>
        <KeyboardSafeScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardDismissMode={process.env.EXPO_OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled">
          <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
            <Pressable
              accessible={false}
              accessibilityViewIsModal
              style={styles.sheet}
              onPress={dismissKeyboard}>
              <Text style={styles.title}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
              <Field
                value={value}
                onChangeText={(t) => {
                  setValue(amountInput(t));
                  setError(null);
                }}
                keyboardType="decimal-pad"
                placeholder="0"
                suffix={currency.symbol}
                autoFocus={initialAmount === undefined}
                error={error}
              />
              {quickAmounts?.length ? (
                <View style={styles.quick}>
                  <SmallAmounts
                    amounts={quickAmounts}
                    onPick={(amount) => {
                      setValue(amountInput(String(amount)));
                      setError(null);
                      onQuickPick?.(amount);
                      dismissKeyboard();
                    }}
                  />
                </View>
              ) : null}
              <View style={styles.buttons}>
                <Button label="Annuler" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
                <Button label={confirmLabel} onPress={submit} style={{ flex: 1 }} />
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
  quick: { marginTop: -4, marginBottom: 14 },
  scrollContent: { flexGrow: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: { backgroundColor: colors.card, borderRadius: radius.card, padding: 20 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text, marginBottom: 5 },
  subtitle: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: 12 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
