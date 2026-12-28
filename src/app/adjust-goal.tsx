import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { ActionLoadingOverlay } from '@/components/action-loading-overlay';
import { AppHeader } from '@/components/app-header';
import { CalendarModal } from '@/components/calendar-modal';
import { DeleteGoalDialog } from '@/components/delete-goal-dialog';
import { Button, Card, DatePickerField, Field, Screen } from '@/components/ui';
import { fonts, colors, radius } from '@/constants/theme';
import { changeReminderDay } from '@/lib/actions';
import { hapticSettingApplied } from '@/lib/haptics';
import { formatDate, formatReminderDay, parseAmountInput, tidyText } from '@/lib/format';
import {
  cyclesAfterReminderDayChange,
  goalActivationDate,
  goalSavingsMode,
  goalStartsInFuture,
  nextReminderFromCycles,
  peakScheduledAmount,
  savedTotal,
  suggestedAmount,
} from '@/lib/plan';
import { scheduleNudges } from '@/lib/notifications';
import { syncGoalReminders } from '@/lib/reminder-sync';
import { useStore } from '@/lib/store';
import { useGoalDeletion } from '@/lib/use-goal-deletion';
import { waitForMinimumLoading } from '@/lib/timing';
import {
  CATEGORY_EMOJI,
  CATEGORY_LABELS,
  MAX_GOAL_NAME_LENGTH,
  type Goal,
  type GoalCategory,
  type SavingsMode,
  type SavingsRhythm,
} from '@/lib/types';
import { useMoney } from '@/lib/use-money';

const RHYTHMS: { key: SavingsRhythm; label: string }[] = [
  { key: 'stable', label: 'Stable' },
  { key: 'progressive', label: 'Progressif' },
  { key: 'regressive', label: 'Régressif' },
];

const CATEGORIES = Object.keys(CATEGORY_LABELS) as GoalCategory[];

export default function AdjustGoalScreen() {
  const { currency, currencyCode, money, amountInput } = useMoney();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const goals = useStore((state) => state.goals);
  const goal = goals.find((candidate) => candidate.id === id);
  const updateGoal = useStore((state) => state.updateGoal);

  const [name, setName] = useState(goal?.name ?? '');
  const [category, setCategory] = useState<GoalCategory>(goal?.category ?? 'other');
  const scrollRef = useRef<ScrollView | null>(null);
  const [target, setTarget] = useState(goal ? amountInput(String(goal.targetAmount)) : '');
  const [targetDate, setTargetDate] = useState<Date | null>(
    goal ? new Date(goal.targetDate) : null
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [reminderDayText, setReminderDayText] = useState(goal ? String(goal.reminderDay) : '');
  const [rhythm, setRhythm] = useState<SavingsRhythm>(goal?.rhythm ?? 'stable');
  // On peut changer d'avis après la création (Patrick, 29/12/2026) : passer d'un plan MMG à
  // l'épargne libre, et revenir. Rien d'autre ne change : ni la cible, ni ce qui est de côté.
  const [mode, setMode] = useState<SavingsMode>(goal ? goalSavingsMode(goal) : 'guided');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { goalToDelete, deletePending, deleteError, askDelete, closeDelete, confirmDelete } =
    useGoalDeletion({ navigate: 'dismissTo' });

  if (!goal) return <Redirect href="/" />;

  const wasFree = goalSavingsMode(goal) === 'free';
  const freeMode = mode === 'free';
  const modeChanged = freeMode !== wasFree;
  const waitingToStart = goalStartsInFuture(goal);
  const activationDate = goalActivationDate(goal);
  const now = new Date();
  const saved = savedTotal(goal);
  // Le calendrier n'offre que des dates que `validate` accepterait : après
  // aujourd'hui, et après le démarrage quand le projet n'a pas encore commencé.
  const minTargetDate = (() => {
    const floor = waitingToStart && activationDate > now ? activationDate : now;
    return new Date(floor.getFullYear(), floor.getMonth(), floor.getDate() + 1);
  })();
  const parsedTarget = parseAmountInput(target, currencyCode);
  const parsedDate = targetDate;
  const reminderDay = Number(reminderDayText);
  const reminderDayValid = Number.isInteger(reminderDay) && reminderDay >= 1 && reminderDay <= 28;
  const previewValid = Boolean(
    parsedTarget !== null &&
      parsedTarget >= saved &&
      parsedDate &&
      parsedDate > now &&
      (!waitingToStart || parsedDate > activationDate) &&
      reminderDayValid
  );

  let previewGoal: Goal | null = null;
  if (previewValid && parsedDate) {
    const reminderCycles =
      reminderDay === goal.reminderDay
        ? goal.reminderCycles
        : cyclesAfterReminderDayChange(goal, reminderDay, now);
    previewGoal = {
      ...goal,
      targetAmount: parsedTarget!,
      targetDate: parsedDate.toISOString(),
      reminderDay,
      rhythm,
      savingsMode: mode,
      reminderCycles,
      ...(reminderCycles?.length
        ? { nextReminderAt: nextReminderFromCycles(reminderCycles).toISOString() }
        : {}),
    };
  }

  const currentSuggested = suggestedAmount(goal, now, currencyCode);
  const currentPeak = peakScheduledAmount(goal, now, currencyCode);
  const nextSuggested = previewGoal ? suggestedAmount(previewGoal, now, currencyCode) : null;
  const nextPeak = previewGoal ? peakScheduledAmount(previewGoal, now, currencyCode) : null;
  const cleanName = tidyText(name);
  const nameChanged = cleanName !== goal.name;
  const categoryChanged = category !== goal.category;
  const planChanged =
    parsedTarget !== goal.targetAmount ||
    (parsedDate ? parsedDate.toISOString() !== goal.targetDate : true) ||
    reminderDayText !== String(goal.reminderDay) ||
    modeChanged ||
    (!freeMode && rhythm !== (goal.rhythm ?? 'stable'));
  const hasChanges = nameChanged || categoryChanged || planChanged;
  /** Un nom d'origine (« Déménagement ») suit le type ; un nom choisi reste. */
  const chooseCategory = (next: GoalCategory) => {
    if (next !== 'other' && (!cleanName || cleanName === CATEGORY_LABELS[category])) {
      setName(CATEGORY_LABELS[next]);
      setError(null);
    }
    setCategory(next);
  };
  const comparisons = [
    ...(nameChanged
      ? [{ label: 'Nom du projet', before: goal.name, after: cleanName || 'À compléter' }]
      : []),
    ...(categoryChanged
      ? [
          {
            label: 'Type de projet',
            before: `${CATEGORY_EMOJI[goal.category] ?? CATEGORY_EMOJI.other} ${CATEGORY_LABELS[goal.category] ?? CATEGORY_LABELS.other}`,
            after: `${CATEGORY_EMOJI[category]} ${CATEGORY_LABELS[category]}`,
          },
        ]
      : []),
    {
      label: 'Montant cible',
      before: money(goal.targetAmount),
      after: parsedTarget === null ? 'À compléter' : money(parsedTarget),
    },
    {
      label: 'Date cible',
      before: formatDate(goal.targetDate),
      after: parsedDate ? formatDate(parsedDate) : 'À compléter',
    },
    {
      label: 'Jour de rappel',
      before: `Le ${formatReminderDay(goal.reminderDay)}`,
      after: reminderDayValid ? `Le ${formatReminderDay(reminderDay)}` : 'À compléter',
    },
    ...(modeChanged
      ? [
          {
            label: 'Façon de mettre de côté',
            before: wasFree ? 'Épargne libre' : 'Plan MMG',
            after: freeMode ? 'Épargne libre' : 'Plan MMG',
          },
        ]
      : []),
    ...(!freeMode
      ? [
          {
            label: 'Versement conseillé',
            before: wasFree ? 'Aucun' : money(currentSuggested),
            after: nextSuggested === null ? 'À calculer' : money(nextSuggested),
          },
          {
            label: 'Mois le plus élevé',
            before: wasFree ? 'Aucun' : money(currentPeak),
            after: nextPeak === null ? 'À calculer' : money(nextPeak),
          },
        ]
      : []),
  ];

  const validate = (): string | null => {
    if (!cleanName) return 'Donne un nom à ton projet.';
    if (parsedTarget === null || parsedTarget <= 0) return 'Indique un montant cible valide.';
    if (parsedTarget < saved) {
      return `La cible ne peut pas être inférieure aux ${money(saved)} déjà mis de côté.`;
    }
    if (!parsedDate) return 'Choisis une date cible dans le calendrier.';
    if (parsedDate <= now) return 'Choisis une date cible à venir.';
    if (waitingToStart && parsedDate <= activationDate) {
      return 'La date cible doit être postérieure au démarrage du projet.';
    }
    if (!reminderDayValid) return 'Choisis un jour de rappel compris entre 1 et 28.';
    return null;
  };

  const save = async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    const loadingStartedAt = Date.now();
    setSaving(true);
    try {
      updateGoal(goal.id, {
        name: cleanName,
        category,
        targetAmount: parsedTarget!,
        targetDate: parsedDate!.toISOString(),
        rhythm,
        savingsMode: mode,
      });
      const updated = useStore.getState().goals.find((candidate) => candidate.id === goal.id);
      if (!updated) return;
      if (reminderDay !== goal.reminderDay) {
        await changeReminderDay(updated, reminderDay);
      } else {
        await syncGoalReminders(goal.id);
        // Le nom est écrit DANS les notifications déjà posées. Les rappels
        // viennent d'être refaits ; sans cette ligne, les petits points
        // continueraient d'appeler le projet par son ancien nom.
        if (nameChanged) await scheduleNudges();
      }
      // UNE seule fois pour le geste, même si l'enregistrement a enchaîné deux
      // actions instrumentées en interne (changement de jour de rappel compris).
      hapticSettingApplied();
      await waitForMinimumLoading(loadingStartedAt);
      router.dismissTo({
        pathname: '/goal/[id]',
        params: {
          id: goal.id,
          // « Les montants ont été recalculés » serait faux après un simple
          // changement de nom ou de type.
          feedback: planChanged ? 'adjusted' : nameChanged ? 'renamed' : 'retyped',
          feedbackId: String(Date.now()),
        },
      });
    } finally {
      await waitForMinimumLoading(loadingStartedAt);
      setSaving(false);
    }
  };

  return (
    <Screen scrollRef={scrollRef}>
      <AppHeader
        showBack
        currentGoalId={goal.id}
        title={freeMode ? 'Ajuster le projet' : 'Ajuster le plan'}
        subtitle={goal.name}
      />

      <Card>
        <Text style={styles.title}>Les paramètres utiles, en un seul écran</Text>
        <Text style={styles.body}>
          {freeMode
            ? "Change le nom, l'objectif ou le rappel. Ce que tu as déjà mis de côté ne bouge pas."
            : "Change le nom, l'objectif ou l'échéancier. Ce que tu as déjà mis de côté ne bouge pas."}
        </Text>
        <View style={styles.savedRow}>
          <Text style={styles.savedLabel}>Déjà mis de côté</Text>
          <Text style={styles.savedValue}>{money(saved)}</Text>
        </View>

        <Field
          label="Nom du projet"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError(null);
          }}
          placeholder="Choisis un nom pour ton projet"
          maxLength={MAX_GOAL_NAME_LENGTH}
          error={error?.startsWith('Donne un nom') ? error : null}
        />
        {/* Le nom seul ne suffisait pas pour changer de projet : l'icône et la
            couleur viennent du type, qui ne se modifiait nulle part. */}
        <Text style={styles.fieldLabel}>
          Type de projet : <Text style={styles.categoryName}>{CATEGORY_LABELS[category]}</Text>
        </Text>
        <View accessibilityRole="radiogroup" style={styles.categories}>
          {CATEGORIES.map((option) => {
            const selected = category === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityLabel={CATEGORY_LABELS[option]}
                accessibilityState={{ checked: selected }}
                onPress={() => chooseCategory(option)}
                style={[styles.category, selected && styles.rhythmSelected]}>
                <Text style={styles.categoryEmoji}>{CATEGORY_EMOJI[option]}</Text>
              </Pressable>
            );
          })}
        </View>
        <Field
          label="Nouveau montant cible"
          value={target}
          onChangeText={(value) => {
            setTarget(amountInput(value));
            setError(null);
          }}
          keyboardType="decimal-pad"
          suffix={currency.symbol}
          error={error?.startsWith('Indique un montant') || error?.startsWith('La cible') ? error : null}
        />
        <DatePickerField
          label="Nouvelle date cible"
          value={parsedDate}
          onPress={() => setCalendarOpen(true)}
          error={error?.startsWith('Date cible') || error?.startsWith('Choisis une date') ? error : null}
        />
        <Field
          label="Jour de rappel (1 à 28)"
          value={reminderDayText}
          onChangeText={(value) => {
            setReminderDayText(value.replace(/\D/g, '').slice(0, 2));
            setError(null);
          }}
          keyboardType="number-pad"
          maxLength={2}
          error={error?.startsWith('Choisis un jour') ? error : null}
        />

        <View style={styles.modeRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.freeModeTitle}>Épargne libre</Text>
            <Text style={styles.freeModeBody}>
              {freeMode
                ? "Aucun montant mensuel imposé. Tu gardes ta cible et ton rappel."
                : 'MMG te propose un montant chaque mois. Active pour mettre de côté à ton rythme.'}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Activer l'épargne libre"
            value={freeMode}
            onValueChange={(value) => {
              setMode(value ? 'free' : 'guided');
              setError(null);
            }}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor={colors.card}
          />
        </View>
        {freeMode ? null : (
          <>
            <Text style={styles.fieldLabel}>Rythme des versements</Text>
            <View style={styles.rhythms}>
              {RHYTHMS.map((option) => {
                const selected = rhythm === option.key;
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setRhythm(option.key)}
                    style={[styles.rhythm, selected && styles.rhythmSelected]}>
                    <Text style={[styles.rhythmText, selected && styles.rhythmTextSelected]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.title}>Avant → après</Text>
        <Text style={styles.body}>
          {freeMode
            ? 'Visualise les changements avant de les enregistrer.'
            : 'Le conseil se recalcule pendant que tu ajustes le plan.'}
        </Text>
        {comparisons.map((item) => (
          <View key={item.label} style={styles.comparisonRow}>
            <Text style={styles.comparisonLabel}>{item.label}</Text>
            <View style={styles.comparisonValues}>
              <Text style={styles.beforeValue}>{item.before}</Text>
              <Text style={styles.arrow}>→</Text>
              <Text style={styles.afterValue}>{item.after}</Text>
            </View>
          </View>
        ))}
      </Card>

      {/* Le champ fautif peut être loin au-dessus du bouton : sans cette ligne,
          appuyer sur « Enregistrer » semblait ne rien faire. */}
      {error ? (
        <Text accessibilityRole="alert" style={styles.saveError}>
          {error}
        </Text>
      ) : null}
      <Button
        label="Enregistrer les ajustements"
        onPress={() => void save()}
        loading={saving}
        loadingLabel="Mise à jour…"
        disabled={!hasChanges}
        style={styles.saveButton}
      />

      <Card style={styles.dangerCard}>
        <Text style={styles.dangerTitle}>Zone sensible</Text>
        <Text style={styles.dangerBody}>
          Supprimer ce projet efface aussi son historique de versements, sur ce téléphone. Cette
          action est définitive.{saved > 0 ? " Tu diras d'abord ce que devient l'argent mis de côté." : ''}
        </Text>
        <Button
          label="Supprimer ce projet"
          variant="secondary"
          onPress={() => askDelete(goal)}
          style={styles.dangerButton}
        />
      </Card>

      <ActionLoadingOverlay
        visible={saving}
        title="Mise à jour du plan…"
        detail={
          freeMode
            ? 'Mise à jour de la cible et reprogrammation du rappel.'
            : 'Recalcul des montants et reprogrammation des rappels.'
        }
      />
      <CalendarModal
        visible={calendarOpen}
        value={parsedDate}
        title="Nouvelle date cible"
        minDate={minTargetDate}
        onSelect={(date) => {
          setTargetDate(date);
          setError(null);
          setCalendarOpen(false);
        }}
        onClose={() => setCalendarOpen(false)}
      />
      <DeleteGoalDialog
        goal={goalToDelete}
        pending={deletePending}
        error={deleteError}
        onClose={closeDelete}
        onConfirm={(choice) => void confirmDelete(choice)}
        // On est déjà sur l'écran qui modifie : le nom est en haut.
        onEdit={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.serifBold, fontSize: 21, color: colors.text, lineHeight: 26, marginBottom: 5 },
  body: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: 14 },
  savedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.cardSoft,
    borderRadius: radius.field,
    padding: 12,
    marginBottom: 14,
  },
  savedLabel: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  savedValue: { fontSize: 16, fontWeight: '800', color: colors.text },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 7 },
  categoryName: { color: colors.accent },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  category: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    backgroundColor: colors.card,
  },
  categoryEmoji: { fontSize: 20 },
  rhythms: { flexDirection: 'row', gap: 7 },
  rhythm: {
    flex: 1,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: 6,
    backgroundColor: colors.card,
  },
  rhythmSelected: { backgroundColor: colors.cardSoft, borderColor: colors.accent },
  rhythmText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  rhythmTextSelected: { color: colors.accent },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
    marginBottom: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  freeModeCard: {
    backgroundColor: colors.cardSoft,
    borderRadius: radius.field,
    padding: 13,
    marginTop: 14,
  },
  freeModeTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  freeModeBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 3 },
  comparisonRow: {
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 4,
  },
  comparisonLabel: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  comparisonValues: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  beforeValue: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.textSecondary },
  arrow: { fontSize: 15, fontWeight: '800', color: colors.accent },
  afterValue: { flex: 1, fontSize: 14, fontWeight: '800', color: colors.text, textAlign: 'right' },
  saveError: { fontSize: 14, fontWeight: '700', color: colors.accent, marginBottom: 8 },
  saveButton: { marginBottom: 8 },
  dangerCard: { borderWidth: 1, borderColor: colors.border },
  dangerTitle: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 4 },
  dangerBody: { fontSize: 13, color: colors.textSecondary, lineHeight: 19, marginBottom: 12 },
  dangerButton: { borderColor: colors.accent },
});
