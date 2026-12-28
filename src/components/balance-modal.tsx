import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { fonts, colors, radius, type } from '@/constants/theme';
import {
  reviewBalance,
  reviewMessage,
  splitBalance,
  surplusMessage,
  surplusOptions,
} from '@/lib/balance';
import type { BalanceReview, SurplusChoice } from '@/lib/balance';
import { formatDate, parseAmountInput } from '@/lib/format';
import { savedTotal } from '@/lib/plan';
import type { Goal } from '@/lib/types';
import { useMoney } from '@/lib/use-money';
import { RadioOption } from './radio-option';
import { Button, Field, KeyboardSafeScrollView, dismissKeyboard } from './ui';

// Le solde réel. Un nouveau solde s'enregistre d'un geste ; la fenêtre ne demande
// quelque chose que dans deux cas (Patrick, 28/12/2026) : un écart énorme, qui
// ressemble à une faute de frappe, ou de l'argent en plus qui pourrait servir à un
// autre projet. Dépasser son objectif n'en est pas un : c'est une information, et la
// fiche la donne. L'objectif, lui, ne change jamais ici.

/** La saisie s'efface, puis la question arrive : la fenêtre ne change pas de taille d'un coup. */
const FADE_OUT_MS = 180;
const FADE_IN_MS = 300;

const SURPLUS_CHOICES: readonly SurplusChoice[] = ['keep', 'share'];

export function BalanceModal({
  visible,
  goals: currentGoals,
  estimatedBalance,
  lastConfirmedAt,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  goals: readonly Goal[];
  estimatedBalance: number;
  lastConfirmedAt?: string;
  onConfirm: (amount: number, surplus: SurplusChoice) => Promise<void> | void;
  onClose: () => void;
}) {
  const { currency, currencyCode, money, amountInput } = useMoney();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState<BalanceReview | null>(null);
  const [choice, setChoice] = useState<SurplusChoice | null>(null);
  // Les projets et l'estimation tels qu'à l'ouverture : relus pendant l'enregistrement,
  // « avant » deviendrait « après » sous les yeux de la personne.
  const [opened, setOpened] = useState({ goals: currentGoals, estimatedBalance, lastConfirmedAt });
  const { goals } = opened;
  const cardOpacity = useSharedValue(1);
  const cardStyle = useAnimatedStyle(() => ({ opacity: cardOpacity.get() }));

  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setOpened({ goals: currentGoals, estimatedBalance, lastConfirmedAt });
  }

  useEffect(() => {
    if (!visible) return;
    cardOpacity.set(1);
    setValue('');
    setError(null);
    setSaving(false);
    setReview(null);
    setChoice(null);
  }, [cardOpacity, visible]);

  /** Passe de la saisie à la question, ou l'inverse, en fondu. */
  const goTo = async (next: BalanceReview | null) => {
    dismissKeyboard();
    cardOpacity.set(withTiming(0, { duration: FADE_OUT_MS, reduceMotion: ReduceMotion.Never }));
    await new Promise((resolve) => setTimeout(resolve, FADE_OUT_MS));
    setChoice(null);
    setReview(next);
    cardOpacity.set(withTiming(1, { duration: FADE_IN_MS, reduceMotion: ReduceMotion.Never }));
  };

  const save = async (amount: number, surplus: SurplusChoice) => {
    setSaving(true);
    try {
      await onConfirm(amount, surplus);
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    const amount = parseAmountInput(value, currencyCode);
    if (amount === null || amount < 0) {
      setError(`Entre un solde valide, même s’il est de ${money(0)}.`);
      return;
    }
    const toAsk = reviewBalance(goals, opened.estimatedBalance, amount, currencyCode);
    if (toAsk) await goTo(toAsk);
    else await save(amount, 'keep');
  };

  const dismiss = () => {
    if (!saving) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={dismiss}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}>
        <KeyboardSafeScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <Pressable accessible={false} style={styles.backdrop} onPress={dismiss}>
            <Animated.View style={cardStyle}>
              <Pressable
                accessible={false}
                accessibilityViewIsModal
                style={styles.sheet}
                onPress={dismissKeyboard}>
                <Text style={styles.eyebrow}>Solde réel</Text>
                {review ? (
                  <Check
                    review={review}
                    goals={goals}
                    choice={choice}
                    saving={saving}
                    onChoose={setChoice}
                    onBack={() => void goTo(null)}
                    onConfirm={() => void save(review.amount, choice ?? 'keep')}
                  />
                ) : (
                  <>
                    <Text style={styles.title}>Combien as-tu réellement de côté ?</Text>
                    <Text style={styles.body}>
                      {goals.length > 1
                        ? 'Indique le total, tous projets confondus. Tes objectifs ne changent pas : MMG recale ta progression et ton rythme.'
                        : 'Ton objectif ne change pas : MMG recale ta progression et ton rythme.'}
                    </Text>
                    <View style={styles.estimateCard}>
                      <Text style={styles.estimateLabel}>Estimation actuelle</Text>
                      <Text style={styles.estimateValue}>{money(opened.estimatedBalance)}</Text>
                      {opened.lastConfirmedAt ? (
                        <Text style={styles.estimateDate}>
                          Dernière confirmation : {formatDate(opened.lastConfirmedAt)}
                        </Text>
                      ) : null}
                    </View>
                    <Field
                      label="Solde réel global"
                      value={value}
                      onChangeText={(text) => {
                        setValue(amountInput(text));
                        setError(null);
                      }}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      suffix={currency.symbol}
                      autoFocus
                      error={error}
                    />
                    <View style={styles.buttons}>
                      <Button
                        label="Annuler"
                        variant="secondary"
                        onPress={onClose}
                        disabled={saving}
                        style={{ flex: 1 }}
                      />
                      <Button
                        label="Confirmer le solde"
                        onPress={() => void submit()}
                        loading={saving}
                        loadingLabel="Recalcul…"
                        style={{ flex: 1 }}
                      />
                    </View>
                  </>
                )}
              </Pressable>
            </Animated.View>
          </Pressable>
        </KeyboardSafeScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** La question, et ce que chaque projet aurait. */
function Check({
  review,
  goals,
  choice,
  saving,
  onChoose,
  onBack,
  onConfirm,
}: {
  review: BalanceReview;
  goals: readonly Goal[];
  choice: SurplusChoice | null;
  saving: boolean;
  onChoose: (choice: SurplusChoice) => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const { currencyCode, money } = useMoney();
  const { gap, surplus, amount } = review;
  const options = surplus ? surplusOptions(surplus, money) : null;
  const waiting = options !== null && choice === null;
  const shares = splitBalance(goals, amount, choice ?? 'keep', currencyCode);
  const only = goals.length === 1 ? goals[0] : null;

  return (
    <>
      <Text style={styles.title}>{gap ? 'On vérifie ensemble ?' : "Où va l'argent en plus ?"}</Text>
      <Text style={styles.message}>{reviewMessage(review, money)}</Text>
      {only ? (
        <Text style={styles.body}>
          Pour « {only.name} », tu avais prévu {money(only.targetAmount)}. Cet objectif ne change pas.
        </Text>
      ) : null}

      {options ? (
        <View accessibilityRole="radiogroup" style={styles.question}>
          {gap ? (
            <Text style={styles.questionTitle}>
              {surplusMessage(surplus!, money)} Où les mettre ?
            </Text>
          ) : null}
          {SURPLUS_CHOICES.map((value) => (
            <RadioOption
              key={value}
              title={options[value].title}
              body={options[value].body}
              checked={choice === value}
              disabled={saving}
              onPress={() => onChoose(value)}
            />
          ))}
        </View>
      ) : null}

      {/* Projet par projet, une fois la réponse donnée : ce qu'on avait, ce qu'on aura,
          et l'objectif, qui n'a pas bougé. */}
      {!only && !waiting ? (
        <View accessibilityLiveRegion="polite" style={styles.rows}>
          {goals.map((goal) => (
            <View key={goal.id} accessible style={styles.row}>
              <Text numberOfLines={2} style={styles.rowName}>
                {goal.name}
              </Text>
              <View style={styles.rowFigures}>
                <Text style={styles.rowAmount}>
                  {money(savedTotal(goal))} → {money(shares[goal.id])}
                </Text>
                <Text style={styles.rowTarget}>Objectif : {money(goal.targetAmount)}</Text>
              </View>
            </View>
          ))}
          {choice === 'share' ? null : (
            <Text style={styles.basis}>
              {goals.some((goal) => savedTotal(goal) > 0)
                ? 'Réparti selon ce que chaque projet avait déjà.'
                : "Réparti selon l'objectif de chaque projet."}
            </Text>
          )}
        </View>
      ) : null}

      <View style={styles.buttons}>
        <Button
          label="Corriger"
          variant="secondary"
          onPress={onBack}
          disabled={saving}
          style={{ flex: 0.8 }}
        />
        <Button
          label={gap ? "Oui, c'est bien ça" : 'Confirmer'}
          onPress={onConfirm}
          disabled={waiting}
          loading={saving}
          loadingLabel="Recalcul…"
          style={{ flex: 1.2 }}
        />
      </View>
    </>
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
  eyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  title: { fontFamily: fonts.serifBold, color: colors.text, fontSize: 23 },
  body: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  message: { color: colors.text, fontSize: 16, lineHeight: 23 },
  estimateCard: { backgroundColor: colors.cardSoft, borderRadius: radius.field, padding: 12 },
  estimateLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '800' },
  estimateValue: { color: colors.text, fontSize: 23, fontWeight: '800', marginTop: 2 },
  estimateDate: { color: colors.textSecondary, fontSize: 12, marginTop: 3 },
  question: { gap: 8 },
  questionTitle: { ...type.bodyStrong, color: colors.text },
  rows: { gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowName: { ...type.bodyStrong, color: colors.text, flex: 1 },
  rowFigures: { alignItems: 'flex-end' },
  rowAmount: { ...type.labelStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  rowTarget: { ...type.label, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  basis: { ...type.label, color: colors.textSecondary },
  buttons: { flexDirection: 'row', gap: 10 },
});
