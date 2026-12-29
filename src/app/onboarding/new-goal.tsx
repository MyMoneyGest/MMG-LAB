import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Modal } from '@/components/app-modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionLoadingOverlay } from '@/components/action-loading-overlay';
import { AppHeader } from '@/components/app-header';
import { CalendarModal } from '@/components/calendar-modal';
import { ErrorToast } from '@/components/error-toast';
import { FeedbackBanner } from '@/components/feedback-banner';
import { HelpDot } from '@/components/help-dot';
import { PlanSummaryDark } from '@/components/plan-summary';
import { Button, Card, DatePickerField, Field, Screen, StepIndicator } from '@/components/ui';
import { colors, radius, type } from '@/constants/theme';
import { createGoal } from '@/lib/actions';
import { trackOnboardingStep } from '@/lib/analytics';
import { maxAmountFor, roundProposal } from '@/lib/currency';
import {
  formatDate,
  formatReminderDay,
  parseAmountInput,
  tidyText,
} from '@/lib/format';
import {
  addMonths,
  diagnostic,
  goalSavingsMode,
  nextReminderAfter,
  peakScheduledAmount,
  plannedAmounts,
  prudentCapacity,
  remainingAmount,
  REMINDER_HOUR,
  REMINDER_HOURS,
  reminderTimeLabel,
  fixedMonthlyAmounts,
  monthsForMonthly,
  scheduledMonths,
  suggestedAmount,
} from '@/lib/plan';
import { usePendingFeedbackStore } from '@/lib/pending-feedback';
import { typeForName } from '@/lib/project-type';
import { useStore } from '@/lib/store';
import { waitForMinimumLoading } from '@/lib/timing';
import {
  CATEGORY_DESCRIPTIONS,
  CATEGORY_EMOJI,
  CATEGORY_LABELS,
  GoalCategory,
  MAX_GOAL_NAME_LENGTH,
  SavingsMode,
  SavingsRhythm,
} from '@/lib/types';
import { newPlanText } from '@/lib/rebalance-text';
import { useMoney } from '@/lib/use-money';

const CATEGORIES: GoalCategory[] = [
  'emergency',
  'car',
  'moving',
  'travel',
  'housing',
  'wedding',
  'birthday',
  'school',
  'other',
];
type StartMode = 'now' | 'later';
/**
 * Sens du calcul. `date` : la personne pose une échéance, l'app en déduit la
 * mensualité (le seul sens disponible jusqu'au 11/11). `amount` : elle pose sa
 * mensualité, l'app en déduit l'échéance. Motif le plus récurrent du journal —
 * demandé par Patrick le 13/08 puis par David le 01/11, sans qu'ils se
 * connaissent.
 */
type PlanMode = 'date' | 'amount';
type DurationKey = '3m' | '6m' | '1y' | '2y' | 'custom';
const DURATIONS: { key: DurationKey; label: string; months?: number }[] = [
  { key: '3m', label: 'En 3 mois', months: 3 },
  { key: '6m', label: 'En 6 mois', months: 6 },
  { key: '1y', label: 'En 1 an', months: 12 },
  { key: '2y', label: 'En 2 ans', months: 24 },
  { key: 'custom', label: 'Date précise' },
];
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const RHYTHMS: {
  key: SavingsRhythm;
  title: string;
  description: string;
}[] = [
  { key: 'stable', title: 'Stable', description: 'Le même effort chaque mois, facile à suivre.' },
  { key: 'progressive', title: 'Progressif', description: 'Tu commences plus doucement, puis tu augmentes.' },
  { key: 'regressive', title: 'Régressif', description: 'Tu commences plus fort, puis tu allèges l’effort.' },
];

/**
 * Idées venues d'un mot de saison (cf. nudge-card.tsx) : le type, le nom et une date
 * déjà posés. Quelques jours avant l'événement, sinon l'argent arriverait trop tard.
 */
const IDEAS: Record<string, { category: GoalCategory; name: string; month: number; day: number }> = {
  holidays: { category: 'other', name: "Cadeaux de fin d'année", month: 11, day: 15 },
  back_to_school: { category: 'school', name: CATEGORY_LABELS.school, month: 7, day: 20 },
};

/** Prochaine fois que ce jour revient, jamais à moins de six mois. */
function nextOccurrence(month: number, day: number): Date {
  const now = new Date();
  const soonest = new Date(now.getFullYear(), now.getMonth() + 6, now.getDate());
  const date = new Date(now.getFullYear(), month, day);
  while (date < soonest) date.setFullYear(date.getFullYear() + 1);
  return date;
}

export default function NewGoalScreen() {
  const { currency, currencyCode, money, amountInput } = useMoney();
  const router = useRouter();
  const { idea: ideaKey } = useLocalSearchParams<{ idea?: string }>();
  const [idea] = useState(() => (ideaKey ? IDEAS[ideaKey] : undefined));
  const budget = useStore((s) => s.budget);
  const goals = useStore((s) => s.goals);
  // Signal transitoire (cf. pending-feedback.ts) : ce champ est le point
  // d'entrée « nouveau projet » de l'app depuis le retrait de l'écran de
  // choix du mode, il porte donc la bannière de suppression à sa place.
  const feedbackMessage = usePendingFeedbackStore((s) => s.message);
  const clearFeedback = useCallback(() => usePendingFeedbackStore.getState().take(), []);

  const insets = useSafeAreaInsets();
  // Chaque étape s'ouvre en haut : sans cela l'étape 2 gardait le défilement de la 1,
  // et son début (le jour du rappel) restait caché.
  const pageScroll = useRef<ScrollView | null>(null);
  const [savingsMode, setSavingsMode] = useState<SavingsMode>('guided');
  // « Autre projet » tant que la personne n'a rien choisi. Le défaut était « Fonds
  // d'urgence » : un nom tapé à la main sans ouvrir la liste donnait une bouée et
  // une phrase sur la « réserve de sécurité » à n'importe quel projet.
  const [pickedCategory, setPickedCategory] = useState<GoalCategory>(idea?.category ?? 'other');
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [name, setName] = useState(idea?.name ?? '');
  // Type choisi pour un nom que la personne avait déjà écrit (cf. project-type.ts).
  const [typePinned, setTypePinned] = useState(false);
  const category = typeForName(name, pickedCategory, typePinned);
  const [target, setTarget] = useState('');
  const [available, setAvailable] = useState('');
  const [durationKey, setDurationKey] = useState<DurationKey>(idea ? 'custom' : '6m');
  const [customDate, setCustomDate] = useState<Date | null>(() =>
    idea ? nextOccurrence(idea.month, idea.day) : null
  );
  const [calendar, setCalendar] = useState<'target' | 'start' | null>(null);
  const [startMode, setStartMode] = useState<StartMode>('now');
  const [planMode, setPlanMode] = useState<PlanMode>('date');
  const [monthlyInput, setMonthlyInput] = useState('');
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [reminderDayText, setReminderDayText] = useState(
    String(Math.min(28, new Date().getDate()))
  );
  const [rhythm, setRhythm] = useState<SavingsRhythm>('stable');
  // `errorKey` change à chaque signalement : il sert de `key` au toast, pour
  // rejouer l'animation même quand l'utilisateur retombe sur la même erreur.
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const showError = (text: string) => setError({ key: String(Date.now()), text });
  const clearError = useCallback(() => setError(null), []);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  useEffect(() => {
    pageScroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  // Les deux étapes du formulaire. Le franchissement de la seconde est le signal
  // qui manquait le plus : quelqu'un qui a rempli son objectif et son montant a
  // fait l'effort d'y réfléchir, et il n'y a plus qu'un bouton entre lui et un
  // projet. Perdre les gens là ne veut pas dire la même chose que les perdre
  // devant un formulaire vide, et c'est pourtant le même silence aujourd'hui.
  useEffect(() => {
    trackOnboardingStep(step === 1 ? 'goal_form' : 'goal_plan');
  }, [step]);

  const parsedTarget = parseAmountInput(target, currencyCode);
  const parsedAvailable = parseAmountInput(available, currencyCode) ?? 0;
  const parsedStartDate = startDate;
  const reminderDay = Math.min(28, Math.max(1, Number(reminderDayText) || 1));
  // L'heure se choisit avec le jour, dès la création (Patrick, 29/12/2026) : c'est la même décision.
  const [reminderHour, setReminderHour] = useState<number>(REMINDER_HOUR);

  // Choisir un type propose son nom, et remplace celui d'un choix précédent. Un nom
  // que la personne a écrit reste : l'écraser l'obligeait à le retaper, et le retaper
  // annulait le type. « Autre projet » n'a pas de nom à proposer, donc vide.
  const selectCategory = (nextCategory: GoalCategory) => {
    const written = tidyText(name);
    const ownName =
      written !== '' && written !== CATEGORY_LABELS[pickedCategory] && written !== idea?.name;
    setPickedCategory(nextCategory);
    setTypePinned(ownName);
    if (!ownName) setName(nextCategory === 'other' ? '' : CATEGORY_LABELS[nextCategory]);
    setError(null);
  };

  // Aperçu du plan dès que les champs clés sont remplis.
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Le calendrier n'offre que des dates que `validate` accepterait : demain au
  // plus tôt, et pour la cible, après le démarrage quand il est différé.
  const nextDay = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const minStartDate = nextDay(today);
  const minTargetDate =
    startMode === 'later' && parsedStartDate ? nextDay(parsedStartDate) : nextDay(today);
  const deferredStartValid =
    startMode === 'now' || Boolean(parsedStartDate && parsedStartDate > today);
  const scheduleReference =
    startMode === 'later' && parsedStartDate ? parsedStartDate : now;
  // La date cible dérive de la durée choisie (par rapport au démarrage) sauf
  // en mode « Date précise », où elle reste saisie librement.
  const selectedDuration = DURATIONS.find((d) => d.key === durationKey);
  const parsedMonthly = parseAmountInput(monthlyInput, currencyCode);
  const remainingToPlan = Math.max(0, (parsedTarget ?? 0) - parsedAvailable);
  /**
   * Sens « je fixe mon montant » : la durée découle du montant, et la date
   * cible de la durée. Elle n'est qu'une estimation d'affichage — dans ce
   * régime, c'est le montant qui borne l'échéancier, pas elle.
   */
  const monthsFromMonthly =
    parsedMonthly !== null && parsedMonthly > 0 && remainingToPlan > 0
      ? monthsForMonthly(remainingToPlan, parsedMonthly)
      : null;
  // Versements pleins d'un côté, reliquat de l'autre : c'est ce que la personne
  // vivra, et c'est ce qu'il faut lui annoncer sans l'additionner de travers.
  const monthlyParts =
    monthsFromMonthly !== null && parsedMonthly
      ? fixedMonthlyAmounts(remainingToPlan, parsedMonthly, monthsFromMonthly)
      : null;
  const lastMonthlyPart =
    monthlyParts && parsedMonthly && monthlyParts.at(-1)! < parsedMonthly
      ? monthlyParts.at(-1)!
      : null;
  const fullMonthlyCount = monthlyParts
    ? monthlyParts.length - (lastMonthlyPart !== null ? 1 : 0)
    : 0;
  /**
   * La date d'arrivée se compte sur les VRAIS jours de rappel, pas en ajoutant
   * des mois à aujourd'hui : sinon l'écran de création annonce mai et la fiche
   * du projet affiche avril, un mois d'écart dès le premier regard.
   */
  const dateAfterMonthlyPayments = (count: number): Date => {
    let date = nextReminderAfter(scheduleReference, reminderDay, reminderHour);
    for (let index = 1; index < count; index += 1) {
      date = nextReminderAfter(date, reminderDay, reminderHour);
    }
    return date;
  };
  const parsedDate =
    planMode === 'amount'
      ? monthsFromMonthly !== null
        ? dateAfterMonthlyPayments(monthsFromMonthly)
        : null
      : durationKey === 'custom'
        ? customDate
        : selectedDuration?.months
          ? addMonths(scheduleReference, selectedDuration.months)
          : null;
  const firstReminder = nextReminderAfter(scheduleReference, reminderDay, reminderHour);
  const previewValid =
    parsedTarget !== null &&
    parsedTarget > 0 &&
    parsedDate !== null &&
    parsedDate > now &&
    deferredStartValid &&
    (startMode === 'now' || (parsedDate > scheduleReference && firstReminder <= parsedDate));
  const planMonths = previewValid ? scheduledMonths(firstReminder, parsedDate!) : 0;
  let preview: {
    average: number;
    first: number;
    last: number;
    peak: number;
    months: number;
  } | null = null;
  if (previewValid && savingsMode === 'guided') {
    const remaining = Math.max(0, parsedTarget! - parsedAvailable);
    // À montant fixé, la durée vient du montant et non du nombre d'échéances
    // qui tiennent avant la date : c'est tout l'objet de ce sens de calcul.
    const months =
      planMode === 'amount' && monthsFromMonthly !== null ? monthsFromMonthly : planMonths;
    const amounts =
      planMode === 'amount' && parsedMonthly
        ? fixedMonthlyAmounts(remaining, parsedMonthly, months)
        : plannedAmounts(remaining, months, rhythm, currencyCode);
    preview = {
      average: roundProposal(remaining / months, currencyCode, 'nearest'),
      first: amounts[0],
      last: amounts[amounts.length - 1],
      peak: Math.max(...amounts),
      months,
    };
  }
  const previewRemaining = previewValid ? Math.max(0, parsedTarget! - parsedAvailable) : 0;
  const activeExistingGoals = goals.filter(
    (goal) => remainingAmount(goal) > 0 && goalSavingsMode(goal) === 'guided'
  );
  const existingEffort = activeExistingGoals
    .reduce((sum, goal) => sum + peakScheduledAmount(goal, undefined, currencyCode), 0);
  const globalPeak = preview ? existingEffort + preview.peak : existingEffort;
  // Le cumul des mensualités (lot G, repris de la V02) : ce que les projets
  // demandent dès le prochain rappel, nouveau plan compris. Le diagnostic,
  // lui, reste sur le mois le plus haut : c'est lui qui doit passer.
  const existingMonthly = activeExistingGoals.reduce((sum, goal) => sum + suggestedAmount(goal, undefined, currencyCode), 0);
  const globalMonthly = preview ? existingMonthly + preview.first : existingMonthly;
  const previewDiagnostic = preview ? diagnostic(globalPeak, budget) : null;
  // « Juste » ne dit rien de plus que son étiquette : l'avis parle quand ça tient, ou pas.
  const planAdvice =
    budget && (previewDiagnostic === 'Confortable' || previewDiagnostic === 'Trop serré')
      ? newPlanText(
          {
            monthly: globalMonthly,
            peak: globalPeak,
            capacity: prudentCapacity(budget),
            others: activeExistingGoals.length,
            fits: previewDiagnostic === 'Confortable',
          },
          money
        )
      : null;
  const remainingAfterExistingGoals = budget
    ? Math.round(
        (budget.income - budget.fixedCharges - budget.variableExpenses - existingEffort) * 100
      ) / 100
    : 0;
  const availablePrudentCapacity = budget
    ? Math.max(0, Math.round((prudentCapacity(budget) - existingEffort) * 100) / 100)
    : 0;

  const validate = (): string | null => {
    if (!tidyText(name)) return 'Donne un nom à ton projet.';
    if (parsedTarget === null || parsedTarget <= 0) return 'Indique un montant cible valide.';
    if (parsedTarget > maxAmountFor(currencyCode)) {
      return `Montant trop élevé : reste sous ${money(maxAmountFor(currencyCode))}.`;
    }
    if (parsedAvailable > parsedTarget) return 'Le déjà disponible dépasse le montant cible.';
    if (planMode === 'amount') {
      if (parsedMonthly === null || parsedMonthly <= 0) {
        return 'Indique le montant que tu veux mettre de côté chaque mois.';
      }
      if (parsedMonthly > maxAmountFor(currencyCode)) {
        return `Montant trop élevé : reste sous ${money(maxAmountFor(currencyCode))}.`;
      }
      if (!parsedDate) return 'Indique un montant mensuel valide.';
    }
    if (!parsedDate) return 'Choisis une date cible dans le calendrier.';
    if (parsedDate <= now) return 'Choisis une date cible à venir.';
    if (startMode === 'later') {
      if (!parsedStartDate) return 'Choisis une date de démarrage dans le calendrier.';
      if (parsedStartDate <= today) return 'Choisis une date de démarrage après aujourd’hui.';
      if (parsedDate <= parsedStartDate) {
        return 'La date cible doit être postérieure au démarrage du projet.';
      }
      if (firstReminder > parsedDate) {
        return `La date cible doit permettre le premier rappel prévu le ${formatDate(firstReminder)}.`;
      }
    }
    return null;
  };

  const save = async () => {
    const problem = validate();
    if (problem) {
      showError(problem);
      return;
    }
    const loadingStartedAt = Date.now();
    setSaving(true);
    try {
      const goal = await createGoal({
        name: tidyText(name),
        category,
        targetAmount: parsedTarget!,
        alreadyAvailable: parsedAvailable,
        targetDate: parsedDate!,
        reminderDay,
        reminderHour,
        rhythm,
        savingsMode,
        // Le rythme est ignoré quand le montant est fixé : « 200 € par mois »
        // ne veut rien dire d'autre que 200 € chaque mois.
        plannedMonthly:
          planMode === 'amount' && savingsMode === 'guided' ? parsedMonthly! : undefined,
        startDate: startMode === 'later' ? parsedStartDate! : undefined,
      });
      await waitForMinimumLoading(loadingStartedAt);
      const created = {
        pathname: '/goal/[id]' as const,
        params: { id: goal.id, feedback: 'created', feedbackId: String(Date.now()) },
      };
      // Dès le deuxième projet, l'accueil est la page de tous les projets (Patrick, 29/12/2026) :
      // on la pose sous la nouvelle fiche. Sans cela, « retour » ramenait à l'ancien projet,
      // puis fermait l'app.
      if (useStore.getState().goals.length >= 2) {
        if (router.canDismiss()) router.dismissAll();
        router.replace('/projects');
        router.push(created);
      } else {
        router.replace(created);
      }
    } finally {
      await waitForMinimumLoading(loadingStartedAt);
      setSaving(false);
    }
  };

  const continueToRhythm = () => {
    const problem = validate();
    if (problem) {
      showError(problem);
      return;
    }
    setError(null);
    setStep(2);
  };

  return (
    <Screen
      scrollRef={pageScroll}
      contentContainerStyle={step === 1 ? styles.heroScrollContent : undefined}>
      <AppHeader
        showBack
        title={savingsMode === 'free' ? 'Créer mon projet' : 'Créer mon plan'}
        subtitle={`Étape ${step} sur 2`}
        fallbackHref={goals.length === 0 ? '/onboarding/country' : '/'}
        onBack={step === 2 ? () => setStep(1) : undefined}
      />
      <StepIndicator
        current={step}
        labels={
          savingsMode === 'free' || planMode === 'amount'
            ? ['Projet', 'Rappel']
            : ['Projet', 'Rythme']
        }
      />
      {feedbackMessage ? (
        <FeedbackBanner
          key={feedbackMessage.key}
          message={feedbackMessage}
          onFinished={clearFeedback}
        />
      ) : null}

      {step === 1 ? (
        <Card style={styles.heroCard}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={styles.title}>
            Quel projet veux-tu préparer ?
          </Text>

          <View style={styles.heroSpacer} />

          <Text style={styles.fieldLabel}>Nom du projet</Text>
          <View style={styles.nameRow}>
            <TextInput
              value={name}
              onChangeText={(t) => {
                setName(t);
                // Tout effacer annule le type choisi, l'icône avec.
                if (!t.trim()) setTypePinned(false);
                setError(null);
              }}
              placeholder={
                category === 'other' ? 'Donne-lui un nom' : `Ex : ${CATEGORY_LABELS[category]}`
              }
              placeholderTextColor={colors.textSecondary}
              selectionColor={colors.accent}
              maxLength={MAX_GOAL_NAME_LENGTH}
              style={styles.nameRowInput}
            />
            <View style={styles.nameRowDivider} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Type de projet : ${CATEGORY_LABELS[category]}. Modifier`}
              onPress={() => setCategoryPickerOpen(true)}
              style={styles.nameRowCategory}>
              {/* L'icône que portera le projet : sans elle, un type choisi par erreur
                  ne se voyait qu'une fois le projet créé. */}
              <Text style={styles.nameRowEmoji}>{CATEGORY_EMOJI[category]}</Text>
              <Text style={styles.nameRowChevron}>⌄</Text>
            </Pressable>
          </View>

          <Field
            label="Montant cible"
            value={target}
            onChangeText={(t) => {
              setTarget(amountInput(t));
              setError(null);
            }}
            keyboardType="decimal-pad"
            // Pour des cadeaux ou une rentrée, « 3 500 » découragerait un petit budget.
            // Et en FCFA, « 3 500 » ne dirait rien : c'est environ 5 €.
            placeholder={
              idea
                ? amountInput(String(currency.smallAmounts[2] * 15))
                : currency.decimals === 0
                  ? amountInput('150000')
                  : '3 500'
            }
            suffix={currency.symbol}
          />
          <Field
            label="Déjà disponible"
            labelAccessory={
              <HelpDot
                label="Expliquer le champ Déjà disponible"
                eyebrow="Déjà disponible"
                title="Ce que tu as déjà pour CE projet"
                message="Indique seulement la somme déjà mise de côté pour ce projet précis, pas tout ton argent. MMG la déduit de l'objectif : elle réduit ce qu'il te reste à financer, donc le montant mensuel. Si tu n'as encore rien mis de côté, laisse 0."
              />
            }
            value={available}
            onChangeText={(t) => {
              setAvailable(amountInput(t));
              setError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="0"
            suffix={currency.symbol}
          />
          {/* Les deux sens du calcul. Demandé par Patrick le 13/08 puis par
              David le 01/11 sans qu'ils se connaissent : « en plus de lui
              proposer, il faut lui permettre de mettre lui-même son montant ».
              Le sens par date reste le défaut — c'est celui qui aide quelqu'un
              qui ne sait pas combien il peut mettre. */}
          <Text style={styles.fieldLabel}>Comment veux-tu t'y prendre ?</Text>
          <View style={styles.planModeChoices}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: planMode === 'date' }}
              onPress={() => {
                setPlanMode('date');
                setError(null);
              }}
              style={[styles.planModeChoice, planMode === 'date' && styles.planModeChoiceSelected]}>
              <Text style={styles.planModeTitle}>Je fixe la date</Text>
              <Text style={styles.planModeBody}>MMG calcule le montant mensuel.</Text>
            </Pressable>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: planMode === 'amount' }}
              onPress={() => {
                setPlanMode('amount');
                setError(null);
              }}
              style={[
                styles.planModeChoice,
                planMode === 'amount' && styles.planModeChoiceSelected,
              ]}>
              <Text style={styles.planModeTitle}>Je fixe mon montant</Text>
              <Text style={styles.planModeBody}>MMG calcule la date d'arrivée.</Text>
            </Pressable>
          </View>
          {planMode === 'amount' ? (
            <>
              <Field
                label="Montant mensuel"
                value={monthlyInput}
                onChangeText={(t) => {
                  setMonthlyInput(amountInput(t));
                  setError(null);
                }}
                keyboardType="decimal-pad"
                placeholder={currency.decimals === 0 ? amountInput('15000') : '200'}
                suffix={currency.symbol}
              />
              {monthsFromMonthly !== null && parsedDate && parsedMonthly ? (
                <Text style={styles.durationHint}>
                  {/* Compter les versements pleins séparément du reliquat :
                      « 18 versements de 200 €, le dernier de 100 € » se lit
                      comme dix-neuf versements. */}
                  {fullMonthlyCount} versement{fullMonthlyCount > 1 ? 's' : ''} de{' '}
                  {money(parsedMonthly)}
                  {lastMonthlyPart !== null ? `, puis ${money(lastMonthlyPart)}` : ''} · objectif
                  atteint vers le {formatDate(parsedDate)}.
                </Text>
              ) : (
                <Text style={styles.durationHint}>
                  Ton montant ne bougera pas. Un mois plus creux allonge le plan, il
                  n'augmente jamais le versement suivant.
                </Text>
              )}
            </>
          ) : (
          <>
          <Text style={styles.fieldLabel}>Horizon de temps</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.durationChoices}>
            {DURATIONS.map((d) => {
              const selected = d.key === durationKey;
              return (
                <Pressable
                  key={d.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    setDurationKey(d.key);
                    setError(null);
                  }}
                  style={[styles.durationChip, selected && styles.durationChipSelected]}>
                  <Text
                    style={[
                      styles.durationChipLabel,
                      selected && styles.durationChipLabelSelected,
                    ]}>
                    {d.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {durationKey === 'custom' ? (
            <DatePickerField
              label="Date cible"
              value={customDate}
              onPress={() => setCalendar('target')}
            />
          ) : parsedDate ? (
            <Text style={styles.durationHint}>Objectif visé pour le {formatDate(parsedDate)}.</Text>
          ) : null}
          </>
          )}

          {/* Le démarrage n'est PAS un réglage d'expert : replié par défaut, le choix
              était invisible et « Dès maintenant » s'appliquait sans que l'utilisateur
              sache qu'il avait choisi. Il fait partie de la décision, il reste donc à
              l'écran. */}
          <Text style={styles.fieldLabel}>Quand veux-tu commencer ?</Text>
          <View style={styles.startChoices}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: startMode === 'now' }}
              onPress={() => {
                setStartMode('now');
                setError(null);
              }}
              style={[styles.startChoice, startMode === 'now' && styles.startChoiceSelected]}>
              <Text style={styles.startChoiceTitle}>Dès maintenant</Text>
              <Text style={styles.startChoiceBody}>Le plan commence ce mois-ci.</Text>
            </Pressable>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: startMode === 'later' }}
              onPress={() => {
                setStartMode('later');
                setError(null);
              }}
              style={[styles.startChoice, startMode === 'later' && styles.startChoiceSelected]}>
              <Text style={styles.startChoiceTitle}>Plus tard</Text>
              <Text style={styles.startChoiceBody}>Choisis une date future.</Text>
            </Pressable>
          </View>
          {startMode === 'later' ? (
            <>
              <DatePickerField
                label="Date de démarrage"
                value={startDate}
                onPress={() => setCalendar('start')}
              />
              <Text style={styles.startHint}>Aucun rappel ne partira avant cette date.</Text>
            </>
          ) : null}

          <Button
            label={
              savingsMode === 'free' || planMode === 'amount'
                ? 'Continuer vers le rappel'
                : 'Continuer vers le rythme'
            }
            onPress={continueToRhythm}
            style={styles.primaryAction}
          />
        </Card>
      ) : null}
      {/* Porte de sortie vers l'explication, sous le formulaire et non devant lui.
          L'écran d'exemple existait déjà mais n'était accessible que par le menu :
          un développeur l'a réclamé pendant 18 min sans soupçonner qu'il existait.
          Un lien discret le remet sur le chemin sans rallonger le parcours — la
          décision du 13/08 (aller droit à la création) reste intacte. */}
      {step === 1 ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/example', params: { from: 'new-goal' } })}
          style={styles.exampleLink}>
          <Text style={styles.exampleLinkLabel}>Pas sûr ? Voir un exemple de plan</Text>
        </Pressable>
      ) : null}
      {step === 1 ? null : (
        <>
          <Card>
            <Text style={styles.title}>
              Choisis ton jour de rappel
            </Text>
            <Text style={styles.body}>
              {savingsMode === 'free'
                ? "MMG garde ton rituel mensuel, sans t'imposer de montant."
                : 'Le total ne change pas, seulement la façon d’avancer.'}
            </Text>
            <Text style={styles.fieldLabel}>Jour du rappel dans le mois</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.dayPicker}>
              {DAYS.map((day) => {
                const selected = day === reminderDay;
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => {
                      setReminderDayText(String(day));
                      setError(null);
                    }}
                    style={[styles.dayChip, selected && styles.dayChipSelected]}>
                    <Text style={[styles.dayChipLabel, selected && styles.dayChipLabelSelected]}>
                      {day}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={styles.fieldLabel}>Heure du rappel</Text>
            <View style={styles.hourPicker}>
              {REMINDER_HOURS.map((hour) => {
                const selected = hour === reminderHour;
                return (
                  <Pressable
                    key={hour}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`Rappel à ${reminderTimeLabel(hour)}`}
                    onPress={() => setReminderHour(hour)}
                    style={[styles.hourChip, selected && styles.dayChipSelected]}>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={[styles.dayChipLabel, selected && styles.dayChipLabelSelected]}>
                      {reminderTimeLabel(hour)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.dayHint}>
              Rappel le <Text style={styles.dayHintAccent}>{formatReminderDay(reminderDay)}</Text> de
              chaque mois, à {reminderTimeLabel(reminderHour)}
            </Text>

            <View style={styles.freeModeToggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.freeModeToggleTitle}>Épargne libre</Text>
                <Text style={styles.freeModeToggleBody}>
                  Pas de montant mensuel imposé · Épargne à ton rythme
                </Text>
              </View>
              <Switch
                accessibilityLabel="Activer l'épargne libre"
                value={savingsMode === 'free'}
                onValueChange={(value) => {
                  setSavingsMode(value ? 'free' : 'guided');
                  setError(null);
                }}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={colors.card}
              />
            </View>

            {savingsMode === 'free' ? (
              <View style={styles.freeModeCard}>
                <Text style={styles.freeModeTitle}>Épargne libre</Text>
                <Text style={styles.freeModeBody}>
                  Aucun budget ni montant mensuel ne sera imposé. Ton objectif avance avec les
                  sommes que tu choisis de mettre de côté.
                </Text>
              </View>
            ) : budget ? (
              <View style={styles.budgetSummary}>
                <View style={styles.budgetSummaryHeader}>
                  <Text style={styles.budgetSummaryTitle}>Ton budget mensuel</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ajuster le budget"
                    hitSlop={8}
                    onPress={() =>
                      router.push({
                        pathname: '/onboarding/budget',
                        params: { returnToGoal: '1' },
                      })
                    }>
                    <Text style={styles.budgetAdjust}>Ajuster</Text>
                  </Pressable>
                </View>
                <View style={styles.budgetRow}>
                  <Text style={styles.budgetLabel}>Revenus</Text>
                  <Text style={styles.budgetValue}>{money(budget.income)}</Text>
                </View>
                <View style={styles.budgetRow}>
                  <Text style={styles.budgetLabel}>Charges fixes</Text>
                  <Text style={styles.budgetValue}>− {money(budget.fixedCharges)}</Text>
                </View>
                <View style={styles.budgetRow}>
                  <Text style={styles.budgetLabel}>Dépenses</Text>
                  <Text style={styles.budgetValue}>− {money(budget.variableExpenses)}</Text>
                </View>
                {activeExistingGoals.length ? (
                  <View style={styles.budgetRow}>
                    <Text style={styles.budgetLabel}>
                      Projets en cours ({activeExistingGoals.length})
                    </Text>
                    <Text style={styles.budgetValue}>− {money(existingEffort)}</Text>
                  </View>
                ) : null}
                <View style={[styles.budgetRow, styles.budgetResult]}>
                  <Text style={styles.budgetResultLabel}>Reste réellement disponible</Text>
                  <Text
                    style={[
                      styles.budgetResultValue,
                      remainingAfterExistingGoals < 0 && styles.budgetResultWarning,
                    ]}>
                    {money(remainingAfterExistingGoals)}
                  </Text>
                </View>
                <Text style={styles.capacityChipMain}>
                  {/* Insécable : « / mois » ne part pas seul à la ligne. */}
                  Possible sans te serrer : {`${money(availablePrudentCapacity)}\u00A0/\u00A0mois`}
                </Text>
                {preview && activeExistingGoals.length ? (
                  <Text style={styles.capacityChipDetail}>
                    Avec tes autres projets : {money(globalMonthly)} de mensualités cumulées,{' '}
                    {money(globalPeak)} au mois le plus élevé
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text style={styles.capacityHint}>
                Remplis d'abord « Mon budget », dans le menu, pour savoir si ce plan tient.
              </Text>
            )}

            {savingsMode === 'guided' && planMode === 'amount' ? (
              /* Le rythme n'a plus de sens quand le montant est fixé : « 200 €
                 par mois » deviendrait ambigu — premier versement, moyenne, ou
                 plus gros ? On le dit plutôt que de laisser un vide. */
              <Text style={styles.rhythmOrigin}>
                Tu as fixé ton montant, il est donc le même chaque mois. Pour choisir un
                rythme progressif ou dégressif, reviens en arrière et fixe une date.
              </Text>
            ) : null}
            {savingsMode === 'guided' && planMode === 'date' ? (
          <>
            {/* Replié, le rythme faisait tomber le montant mensuel du ciel : on voyait
                une somme sans savoir d'où elle venait ni qu'on pouvait en changer la
                forme. La phrase ci-dessous répond au « pourquoi ce montant ? ». */}
            <Text style={styles.fieldLabel}>Rythme des versements</Text>
            <Text style={styles.rhythmOrigin}>
              Les montants proposés se calculent sur ton objectif, le délai choisi et ce qu'il
              te reste une fois tes charges et tes autres projets déduits.
            </Text>
              <View style={styles.rhythmChoices}>
                {RHYTHMS.map((option) => {
                  const selected = rhythm === option.key;
                  const optionAmounts = preview
                    ? plannedAmounts(previewRemaining, preview.months, option.key, currencyCode)
                    : [];
                  const optionPeak = optionAmounts.length ? Math.max(...optionAmounts) : 0;
                  return (
                    <Pressable
                      key={option.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setRhythm(option.key);
                        setError(null);
                      }}
                      style={[styles.rhythmCard, selected && styles.rhythmCardSelected]}>
                      <View style={styles.rhythmHeader}>
                        <Text style={[styles.rhythmTitle, selected && styles.rhythmTextSelected]}>
                          {option.title}
                        </Text>
                        {selected ? <Text style={styles.rhythmSelected}>Choisi</Text> : null}
                      </View>
                      {preview ? (
                        <Text style={[styles.rhythmAmount, selected && styles.rhythmTextSelected]}>
                          {/* « Le même effort chaque mois » : un seul chiffre, celui du résumé. */}
                          {option.key === 'stable'
                            ? `${money(optionPeak)} / mois`
                            : `${money(preview.average)} moy. · pic ${money(optionPeak)}`}
                        </Text>
                      ) : null}
                      <Text style={[styles.rhythmBody, selected && styles.rhythmBodySelected]}>
                        {option.description}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
          </>
        ) : (
          <View style={styles.freeReminderNote}>
            <Text style={styles.freeReminderTitle}>Montant libre à chaque rappel</Text>
            <Text style={styles.freeReminderBody}>
              Le jour venu, tu indiqueras simplement ce que tu as réellement mis de côté.
            </Text>
          </View>
        )}
          </Card>

          {previewValid ? (
            <>
              <PlanSummaryDark
                description={CATEGORY_DESCRIPTIONS[category]}
                monthly={
                  savingsMode === 'free'
                    ? 'Montant libre'
                    : // Montant fixé : on affiche CE QUE LA PERSONNE A TAPÉ.
                      // Le récap est le dernier écran avant de s'engager — y
                      // glisser une moyenne recalculée (194,44 € au lieu de
                      // 200 €) ruinerait la promesse au moment précis où elle
                      // est faite.
                      planMode === 'amount' && parsedMonthly
                      ? `${money(parsedMonthly)} / mois`
                      : // Régulier : le montant du premier rappel, celui que la
                        // fiche affichera juste après.
                        rhythm === 'stable' && preview
                        ? `${money(preview.first)} / mois`
                        : preview
                          ? `${money(preview.first)} → ${money(preview.last)}`
                          : 'À calculer'
                }
                targetDate={formatDate(parsedDate!)}
                months={`${planMode === 'amount' && monthsFromMonthly !== null ? monthsFromMonthly : planMonths} mois`}
                remaining={money(previewRemaining)}
                diagnostic={savingsMode === 'free' ? null : previewDiagnostic}
                reminderDay={reminderDay}
                startDate={
                  startMode === 'later' && parsedStartDate
                    ? formatDate(parsedStartDate)
                    : 'Dès maintenant'
                }
                rhythm={
                  savingsMode === 'free'
                    ? 'Épargne libre'
                    : // Pas de ligne « Rythme : Stable » quand le montant est
                      // fixé : il n'y a pas eu de choix de rythme, et en
                      // afficher un donnerait l'impression d'un réglage subi.
                      planMode === 'amount'
                      ? 'Montant fixe'
                      : RHYTHMS.find((option) => option.key === rhythm)!.title
                }
              />
              {planAdvice ? (
                <View style={styles.compatCard}>
                  <Text style={styles.compatTitle}>{planAdvice.title}</Text>
                  <Text style={styles.compatBody}>{planAdvice.body}</Text>
                </View>
              ) : null}
            </>
          ) : null}

          <View style={styles.finalActions}>
            {/* Quand ça dépasse, le bouton le dit : la liberté reste, en
                connaissance de cause (« Créer malgré l'écart », repris de la V02). */}
            <Button
              label={
                savingsMode === 'free'
                  ? 'Créer le projet'
                  : previewDiagnostic === 'Trop serré'
                    ? "Créer malgré l'écart"
                    : 'Créer le plan'
              }
              onPress={save}
              loading={saving}
              loadingLabel="Création…"
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setStep(1)}
              style={styles.backLink}>
              <Text style={styles.backLinkLabel}>← Retour</Text>
            </Pressable>
          </View>
        </>
      )}
      <CalendarModal
        visible={calendar !== null}
        value={calendar === 'start' ? startDate : customDate}
        title={calendar === 'start' ? 'Date de démarrage' : 'Date cible'}
        minDate={calendar === 'start' ? minStartDate : minTargetDate}
        onSelect={(date) => {
          if (calendar === 'start') setStartDate(date);
          else setCustomDate(date);
          setError(null);
          setCalendar(null);
        }}
        onClose={() => setCalendar(null)}
      />
      {error ? <ErrorToast key={error.key} message={error.text} onFinished={clearError} /> : null}
      <ActionLoadingOverlay
        visible={saving}
        title={savingsMode === 'free' ? 'Création de ton projet…' : 'Création de ton plan…'}
        detail={
          savingsMode === 'free'
            ? 'Préparation de ton objectif.'
            : 'Calcul de l’échéancier.'
        }
      />
      <Modal
        visible={categoryPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryPickerOpen(false)}>
        <Pressable
          accessible={false}
          style={styles.pickerBackdrop}
          onPress={() => setCategoryPickerOpen(false)}>
          <Pressable
            accessible={false}
            accessibilityViewIsModal
            onAccessibilityEscape={() => setCategoryPickerOpen(false)}
            style={[styles.pickerSheet, { paddingBottom: Math.max(insets.bottom + 8, 20) }]}
            onPress={() => {}}>
            <View style={styles.pickerGrabber} />
            <Text style={styles.pickerTitle}>Type de projet</Text>
            {/* Neuf types : la liste défile quand l'écran est petit ou le texte agrandi. */}
            <ScrollView
              style={styles.pickerList}
              showsVerticalScrollIndicator={false}
              bounces={false}>
              {CATEGORIES.map((c) => {
                const selected = c === category;
                return (
                  <Pressable
                    key={c}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => {
                      selectCategory(c);
                      setCategoryPickerOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.pickerRow,
                      selected && styles.pickerRowSelected,
                      pressed && styles.pickerRowPressed,
                    ]}>
                    <View style={[styles.chipDot, { backgroundColor: colors.category[c] }]} />
                    <Text style={styles.pickerRowLabel}>{CATEGORY_LABELS[c]}</Text>
                    <View style={[styles.pickerRadio, selected && styles.pickerRadioSelected]}>
                      {selected ? <View style={styles.pickerRadioDot} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Le pas « question » vaut 20/26, précisément pour que « Quel projet veux-tu
  // préparer ? » tienne sur une seule ligne, y compris sur les écrans étroits.
  title: { ...type.question, color: colors.text, marginBottom: 4 },
  body: { ...type.body, color: colors.textSecondary, marginBottom: 16 },
  fieldLabel: { ...type.eyebrow, color: colors.textSecondary,
    marginBottom: 8 },
  startChoices: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  startChoice: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    padding: 12,
    backgroundColor: colors.card,
  },
  startChoiceSelected: { borderColor: colors.accent, backgroundColor: colors.cardSoft },
  startChoiceTitle: { ...type.bodyStrong, color: colors.text },
  startChoiceBody: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  startHint: { ...type.label, color: colors.textSecondary, marginTop: -5, marginBottom: 12 },
  // Mêmes formes que le choix du démarrage : c'est la même nature de décision,
  // deux voies également valables, et rien ne justifie un traitement différent.
  planModeChoices: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  planModeChoice: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    padding: 12,
    backgroundColor: colors.card,
  },
  planModeChoiceSelected: { borderColor: colors.accent, backgroundColor: colors.cardSoft },
  planModeTitle: { ...type.bodyStrong, color: colors.text },
  planModeBody: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  durationChoices: { flexDirection: 'row', gap: 8, marginBottom: 8, paddingRight: 4 },
  durationChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
  },
  durationChipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  durationChipLabel: { ...type.bodyStrong, color: colors.text },
  durationChipLabelSelected: { color: colors.textOnDark },
  durationHint: { ...type.label, color: colors.textSecondary, marginBottom: 12 },
  rhythmOrigin: { ...type.label, color: colors.textSecondary,
    marginTop: -3,
    marginBottom: 12 },
  dayPicker: { flexDirection: 'row', gap: 8, marginBottom: 8, paddingRight: 4 },
  dayChip: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Les cinq heures tiennent sur une ligne, même sur un petit écran : elles se partagent la
  // largeur au lieu de passer à la ligne (Patrick, 29/12/2026).
  hourPicker: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  hourChip: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayChipLabel: { ...type.bodyStrong, color: colors.text },
  dayChipLabelSelected: { color: colors.textOnDark },
  dayHint: { ...type.label, color: colors.textSecondary, marginBottom: 16 },
  // Variante accentuée de `dayHint` : elle prend le pas correspondant de
  // l'échelle, pas un fontWeight isolé — Inter n'a pas de 800, et un poids
  // orphelin ferait retomber Android sur la police système.
  dayHintAccent: { ...type.labelStrong, color: colors.accent },
  freeModeToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    padding: 12,
    marginBottom: 12,
  },
  freeModeToggleTitle: { ...type.bodyStrong, color: colors.text },
  freeModeToggleBody: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.field,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    paddingRight: 12,
    marginBottom: 12,
  },
  nameRowCategory: {
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  nameRowEmoji: { fontSize: 19 },
  nameRowChevron: { fontSize: 16, color: colors.textSecondary },
  nameRowDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.border, marginRight: 12 },
  nameRowInput: { ...type.bodyStrong, flex: 1,
    color: colors.text,
    paddingVertical: 12,
    paddingHorizontal: 12 },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(30, 22, 16, 0.45)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '88%',
  },
  pickerGrabber: {
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  pickerTitle: { ...type.heading, color: colors.text, marginBottom: 12 },
  pickerList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    overflow: 'hidden',
    marginBottom: 8,
    // Se limite à la hauteur de ses lignes, et se laisse réduire par la feuille.
    flexGrow: 0,
  },
  pickerRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pickerRowSelected: { backgroundColor: colors.cardSoft },
  pickerRowPressed: { opacity: 0.72 },
  pickerRowLabel: { ...type.bodyStrong, flex: 1, color: colors.text },
  pickerRadio: {
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerRadioSelected: { borderColor: colors.accent },
  pickerRadioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  budgetSummary: {
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    padding: 12,
    overflow: 'hidden',
  },
  freeModeCard: {
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    padding: 16,
    marginTop: 4,
  },
  freeModeTitle: { ...type.bodyStrong, color: colors.text },
  freeModeBody: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  budgetSummaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  budgetSummaryTitle: { ...type.bodyStrong, color: colors.text },
  budgetAdjust: { ...type.labelStrong, color: colors.accent },
  budgetRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  budgetLabel: { ...type.label, color: colors.textSecondary },
  budgetValue: { ...type.labelStrong, color: colors.text },
  budgetResult: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.cardSoftBorder,
    marginTop: 4,
    paddingTop: 8,
  },
  budgetResultLabel: { ...type.labelStrong, color: colors.text },
  budgetResultValue: { ...type.labelStrong, color: colors.text },
  budgetResultWarning: { color: colors.accent },
  capacityChipMain: { ...type.bodyStrong, color: colors.accent, marginTop: 8 },
  capacityChipDetail: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  capacityHint: { ...type.label, color: colors.textSecondary },
  rhythmChoices: { gap: 12, marginTop: 4 },
  rhythmCard: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 12,
  },
  rhythmCardSelected: { backgroundColor: colors.cardSoft, borderColor: colors.accent },
  rhythmHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rhythmTitle: { ...type.bodyStrong, color: colors.text },
  rhythmAmount: { ...type.bodyStrong, color: colors.accent, marginTop: 8 },
  rhythmSelected: { ...type.labelStrong, color: colors.accent },
  rhythmTextSelected: { color: colors.text },
  rhythmBody: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  rhythmBodySelected: { color: colors.textSecondary },
  freeReminderNote: {
    backgroundColor: colors.cardSoft,
    borderRadius: radius.field,
    padding: 16,
    marginTop: 4,
  },
  freeReminderTitle: { ...type.bodyStrong, color: colors.text },
  freeReminderBody: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  compatCard: {
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.card,
    padding: 16,
    marginBottom: 12,
  },
  compatTitle: { ...type.bodyStrong, color: colors.accent, marginBottom: 4 },
  compatBody: { ...type.label, color: colors.textSecondary },
  error: { ...type.bodyStrong, color: colors.accent, marginBottom: 12, paddingHorizontal: 4 },
  primaryAction: { marginTop: 16 },
  exampleLink: { alignSelf: 'center', paddingVertical: 16, paddingHorizontal: 12 },
  exampleLinkLabel: { ...type.labelStrong, color: colors.textSecondary,
    textDecorationLine: 'underline' },
  finalActions: { gap: 4, marginBottom: 8, alignItems: 'stretch' },
  backLink: { alignSelf: 'center', paddingVertical: 12 },
  backLinkLabel: { ...type.labelStrong, color: colors.textSecondary },
  heroScrollContent: { flexGrow: 1 },
  heroCard: { flex: 1 },
  heroSpacer: { flex: 1, minHeight: 40 },
});
