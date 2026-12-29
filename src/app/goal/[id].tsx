import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { AppDialog } from '@/components/app-dialog';
import { ActionTiles } from '@/components/action-tiles';
import type { ActionTile } from '@/components/action-tiles';
import { AmountModal } from '@/components/amount-modal';
import { AppHeader } from '@/components/app-header';
import { BalanceModal } from '@/components/balance-modal';
import { ConfirmationOverlay } from '@/components/confirmation-overlay';
import { ContributionChoiceSheet } from '@/components/contribution-choice-sheet';
import { FeedbackBanner } from '@/components/feedback-banner';
import type { FeedbackMessage } from '@/components/feedback-banner';
import { NudgeCard } from '@/components/nudge-card';
import { NUDGE_RHYTHM_LABELS, NudgeRhythmModal } from '@/components/nudge-rhythm-modal';
import { ReportModal } from '@/components/report-modal';
import { QuestionModal } from '@/components/question-modal';
import { RecentContributionSheet } from '@/components/recent-contribution-sheet';
import { RebalanceModal } from '@/components/rebalance-modal';
import { HelpDot } from '@/components/help-dot';
import { balanceChange } from '@/components/history-list';
import { ReminderDayModal } from '@/components/reminder-day-modal';
import { RemindersOffLine, useRemindersOff } from '@/components/reminders-off';
import { SavingsLocationModal } from '@/components/savings-location-modal';
import { ScreenTips, TipTarget } from '@/components/screen-tips';
import { SmallAmounts } from '@/components/small-amounts';
import { WithdrawNoticeDialog } from '@/components/withdraw-notice';
import {
  EyeIcon,
  BoltIcon,
  CalendarIcon,
  ClockIcon,
  HomeIcon,
  PlusIcon,
  PostponeIcon,
} from '@/components/tab-icons';
import { TabBar } from '@/components/tab-pager';
import { BarMenuContext } from '@/lib/bar-menu';
import { refreshEverything } from '@/lib/pull-refresh';
import type { TabDef } from '@/components/tab-pager';
import { useDailyRefill } from '@/components/ring-progress';
import { Button, Card, Eyebrow, ProgressRing, Screen } from '@/components/ui';
import { colors, radius, type } from '@/constants/theme';
import {
  applyGlobalRebalance,
  changeNudgeRhythm,
  changeReminderDay,
  clearGlobalRebalanceReview,
  confirmGoalBalance,
  confirmContribution,
  deferGlobalRebalance,
} from '@/lib/actions';
import type { ContributionSource } from '@/lib/actions';
import { balanceFeedback, sharedElsewhere } from '@/lib/balance';
import { fitFontSize, formatDate, formatDayMonth, formatReminderDay } from '@/lib/format';
import { createdMessage, renamedMessage } from '@/lib/goal-feedback';
import { deletionMessage } from '@/lib/goal-money';
import { hapticSettingApplied } from '@/lib/haptics';
import { TEST_TOOLS_ENABLED } from '@/lib/test-tools';
import {
  hasNotificationPermission,
  notificationsSupported,
  scheduleNudges,
  scheduleTestNudge,
} from '@/lib/notifications';
import {
  hasPendingAction,
  balanceCheckDue,
  buildGlobalRebalanceProposal,
  contributionPlan,
  currentUpcomingCycle,
  depositVerdict,
  goalSavingsMode,
  goalStartsInFuture,
  progressPct,
  progressText,
  rebalanceReviewDue,
  nudgeEnabled,
  recentDeposits,
  remainingAmount,
  goalReminderHour,
  projectedEndDate,
  reminderTimeLabel,
  savedTotal,
  suggestedAmount,
  upcomingSchedule,
} from '@/lib/plan';
import type { ContributionIntent, DepositVerdict } from '@/lib/plan';
import { allGestures, carriedTitle } from '@/lib/overview';
import type { GlobalRebalanceProposal } from '@/lib/plan';
import { useAppLock } from '@/lib/app-lock';
import { useStore } from '@/lib/store';
import {
  MIN_INLINE_LOADING_MS,
  waitForMinimumLoading,
} from '@/lib/timing';
import { CATEGORY_EMOJI } from '@/lib/types';
import type { Contribution, Goal, NudgeRhythm } from '@/lib/types';
import type { RebalanceReason } from '@/lib/types';
import { asksSmallAmount, smallAmountsFor } from '@/lib/small-amounts';
import { overBudgetText, rhythmHolds } from '@/lib/rebalance-text';
import { useMoney } from '@/lib/use-money';
import { useWithdrawNotice } from '@/lib/withdraw-notice';

/** Le temps que la page remonte sur l'anneau, en douceur. */
const SCROLL_UP_MS = 450;

type Tab = 'today' | 'schedule' | 'history';

const TABS: TabDef<Tab>[] = [
  { key: 'today', label: "Aujourd'hui", Icon: HomeIcon },
  { key: 'schedule', label: 'Échéancier', Icon: CalendarIcon },
  { key: 'history', label: 'Historique', Icon: ClockIcon },
];

const handledNotificationActions = new Set<string>();
const handledFeedbackMessages = new Set<string>();

export default function GoalScreen() {
  const router = useRouter();
  // Pas de `money` ici : sur cet écran, TOUT montant s'affiche sans qu'on ait
  // rien touché, donc tout passe par `glance`. Masquer l'anneau en laissant
  // « Objectif mensuel 583,34 € » en gros juste dessous ne protégerait de rien.
  const { currency, currencyCode, glance, hideAmounts } = useMoney();
  const setHideAmounts = useStore((s) => s.setHideAmounts);
  const {
    id,
    notificationAction,
    notificationIsTest,
    responseKey,
    feedback: routeFeedback,
    feedbackId,
    feedbackName,
    feedbackAnswer,
    from,
  } = useLocalSearchParams<{
    id: string;
    /** Présent quand un rappel a ouvert la fiche. */
    from?: string;
    notificationAction?: 'done' | 'edit' | 'postpone';
    notificationIsTest?: string;
    responseKey?: string;
    feedback?: 'created' | 'adjusted' | 'renamed' | 'retyped' | 'deleted';
    feedbackId?: string;
    feedbackName?: string;
    /** Ce que la personne a dit de l'argent du projet supprimé. */
    feedbackAnswer?: string;
  }>();
  const goal = useStore((s) => s.goals.find((g) => g.id === id));
  const goals = useStore((s) => s.goals);
  const budget = useStore((s) => s.budget);
  const balanceSnapshots = useStore((s) => s.balanceSnapshots ?? []);
  const rebalanceReview = useStore((s) => s.rebalanceReview);
  const nudgeRhythm = useStore((s) => s.nudgeRhythm);
  const openNudge = useStore((s) => s.openNudge);
  const setOpenNudge = useStore((s) => s.setOpenNudge);
  const setLastViewed = useStore((s) => s.setLastViewed);
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());

  const [tab, setTab] = useState<Tab>('today');
  // Le bouton retour d'Android : depuis « Échéancier » ou « Historique », il ramène d'abord à
  // « Aujourd'hui ». Avec un seul projet, cette fiche est l'accueil : sans cela, il fermait l'app.
  // Glisser de côté change d'onglet. Un vrai geste reconnu par le téléphone, et plus deux
  // touchers comparés : sur Android, la page qui défile prenait le doigt au premier écart
  // vertical, et le geste n'aboutissait jamais (vu par Patrick le 29/12/2026). Il ne se
  // déclenche que franchement de côté ; un défilement vertical le fait renoncer.
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-24, 24])
    .failOffsetY([-18, 18])
    .onEnd((event) => {
      if (Math.abs(event.translationX) < 50) return;
      const index = TABS.findIndex((item) => item.key === tab);
      const next = TABS[index + (event.translationX < 0 ? 1 : -1)];
      if (next) setTab(next.key);
    });
  const tabFocused = useIsFocused();
  useEffect(() => {
    if (!tabFocused || tab === 'today') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('today');
      return true;
    });
    return () => subscription.remove();
  }, [tabFocused, tab]);
  const [amountModal, setAmountModal] = useState<'deposit' | null>(null);
  /** La petite somme touchée, déjà écrite dans la fenêtre. Absente : la fenêtre s'ouvre vide. */
  const [pickedAmount, setPickedAmount] = useState<number | undefined>(undefined);
  const openAmount = ({ picked, test = false }: { picked?: number; test?: boolean } = {}) => {
    setModalFromTest(test);
    setPickedAmount(picked);
    setAmountModal('deposit');
  };
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [rebalanceProposal, setRebalanceProposal] =
    useState<GlobalRebalanceProposal | null>(null);
  const [rebalanceReason, setRebalanceReason] =
    useState<RebalanceReason | 'review'>('balance');
  const [reportOpen, setReportOpen] = useState(false);
  const [reminderDayOpen, setReminderDayOpen] = useState(false);
  const [savingsLocationOpen, setSavingsLocationOpen] = useState(false);
  const [modalFromTest, setModalFromTest] = useState(false);
  const [notifBlocked, setNotifBlocked] = useRemindersOff();
  const [actionLoading, setActionLoading] = useState(false);
  const [nudgeRhythmOpen, setNudgeRhythmOpen] = useState(false);
  const [nudgeTestPending, setNudgeTestPending] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<FeedbackMessage | null>(null);
  const [confirmation, setConfirmation] = useState<{
    amount: number;
    nextReminderAt?: string;
    nextAmount?: number;
    done: boolean;
    cycleAnchorAt?: string;
    verdict: DepositVerdict;
  } | null>(null);
  const [pendingContribution, setPendingContribution] = useState<{
    amount: number;
    source: ContributionSource;
    recent: Contribution[];
    stage: 'recent' | 'choice';
    choiceAnchorAt?: string;
    intent: ContributionIntent;
  } | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  // « C'est noté » recouvre la fiche : l'anneau y garde son niveau d'avant, puis
  // avance quand la personne revient (Patrick, 28/12/2026 : « sinon c'est comme si
  // tu n'avais rien fait »).
  const [ringBefore, setRingBefore] = useState<{ pct: number; text: string; saved: number } | null>(
    null
  );
  const [gain, setGain] = useState<{ amount: number; from: number } | null>(null);
  useEffect(() => {
    if (gain === null) return;
    const timer = ringBefore
      ? setTimeout(() => setRingBefore(null), 180)
      : setTimeout(() => setGain(null), 3_200);
    return () => clearTimeout(timer);
  }, [gain, ringBefore]);
  // Changer d'onglet se voit (Patrick, 29/12/2026) : sur un petit écran, l'échéancier et
  // l'historique sont sous la carte du projet, et rien ne bougeait à l'œil. La page descend
  // donc jusqu'à eux, et remonte en revenant sur « Aujourd'hui ».
  const tabTop = useRef(0);
  const tabSeen = useRef(tab);
  useEffect(() => {
    if (tabSeen.current === tab) return;
    tabSeen.current = tab;
    const y = tab === 'today' ? 0 : Math.max(0, tabTop.current - 8);
    // Le repère se mesure dans la page, qui commence déjà sous l'en-tête : pas d'autre marge.
    // Après le rendu du nouvel onglet, pour que la page ait sa nouvelle hauteur.
    const timer = setTimeout(() => scrollRef.current?.scrollTo({ y, animated: true }), 60);
    return () => clearTimeout(timer);
  }, [tab]);
  /** « C'est noté » couvre encore tout : la page remonte sans que ça se voie. */
  const showRing = () => scrollRef.current?.scrollTo({ y: 0, animated: false });
  // Un imprévu vient d'être noté : même chose, l'écran de l'imprévu couvre encore la fiche.
  const withdrawNotice = useWithdrawNotice((state) => state.notice);
  useEffect(() => {
    if (withdrawNotice?.rings[id]) showRing();
  }, [withdrawNotice, id]);
  const closeConfirmation = () => {
    if (confirmation && ringBefore) setGain({ amount: confirmation.amount, from: ringBefore.pct });
    else setRingBefore(null);
    setConfirmation(null);
  };
  /** L'anneau tel qu'il est, à garder pendant que quelque chose change dessous. */
  const heldLevel = useRef<{ pct: number; saved: number } | null>(null);
  const holdRing = (current: Goal) => {
    const level = {
      pct: progressPct(current),
      text: progressText(current),
      saved: savedTotal(current),
    };
    heldLevel.current = level;
    setGain(null);
    setRingBefore(level);
  };
  /**
   * Un nouveau solde réel se voit comme un versement ou un imprévu : la page remonte en
   * douceur sur l'anneau, qui passe de l'ancien au nouveau niveau.
   */
  const playNewBalance = () => {
    // Lu dans une référence : le niveau vient d'être retenu par ce même geste, l'état
    // de ce rendu-ci ne le connaît pas encore.
    const before = heldLevel.current;
    const current = useStore.getState().goals.find((candidate) => candidate.id === id);
    const change = current && before ? savedTotal(current) - before.saved : 0;
    if (!before || Math.abs(change) < 0.005) {
      setRingBefore(null);
      return;
    }
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    setTimeout(() => setGain({ amount: change, from: before.pct }), SCROLL_UP_MS);
  };
  // « Revoir les explications » est une demande : elle passe même quand un rappel
  // a ouvert la fiche, et elle ramène sur l'onglet où sont les boutons présentés.
  const replaying = useStore((s) => s.seenTips?.length === 0);
  const [tipsAsked, setTipsAsked] = useState(false);
  useEffect(() => {
    if (!replaying) return;
    setTipsAsked(true);
    setTab('today');
  }, [replaying]);
  // Un message est attendu à l'arrivée (« Ton projet est prêt ») : il pousse la
  // page vers le bas puis la laisse remonter. Les étiquettes attendent qu'il parte.
  const [arriving, setArriving] = useState(() =>
    Boolean(feedbackId && routeFeedback && !handledFeedbackMessages.has(feedbackId))
  );
  const clearFeedback = useCallback(() => {
    setFeedbackMessage(null);
    setArriving(false);
  }, []);
  const showFeedback = useCallback((title: string, detail: string, tone?: 'info') => {
    setFeedbackMessage({ key: String(Date.now()), title, detail, tone });
  }, []);

  useEffect(() => {
    if (hydrated) return;
    if (useStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return useStore.persist.onFinishHydration(() => setHydrated(true));
  }, [hydrated]);

  useEffect(() => {
    if (goal) setLastViewed(goal.id);
  }, [goal?.id]);

  useEffect(() => {
    if (!feedbackId || !routeFeedback || handledFeedbackMessages.has(feedbackId)) return;
    handledFeedbackMessages.add(feedbackId);
    if (routeFeedback === 'created' || routeFeedback === 'renamed') {
      // Ces deux phrases parlent de rappels : on lit d'abord si le téléphone peut
      // en envoyer. Dans le doute, celle qui ne promet rien.
      const startsOn =
        goal && goalStartsInFuture(goal) ? formatDate(goal.startDate!) : undefined;
      void hasNotificationPermission()
        .catch(() => false)
        .then((remindersOn) =>
          setFeedbackMessage({
            key: feedbackId,
            ...(routeFeedback === 'created'
              ? createdMessage(remindersOn, startsOn)
              : renamedMessage(remindersOn)),
          })
        );
      return;
    }
    setFeedbackMessage(
      routeFeedback === 'adjusted'
        ? {
            key: feedbackId,
            title: 'Plan mis à jour',
            detail: 'Les montants et les prochains rappels ont été recalculés.',
          }
        : routeFeedback === 'retyped'
        ? {
            key: feedbackId,
            title: 'Type de projet modifié',
            detail: "Son icône et sa couleur changent partout dans l'app.",
          }
        : {
            key: feedbackId,
            ...deletionMessage(feedbackName ?? 'Le projet', feedbackAnswer, goal?.name),
          }
    );
  }, [feedbackAnswer, feedbackId, feedbackName, goal?.name, goal?.startDate, routeFeedback]);

  const performConfirm = async (
    amount: number,
    source: ContributionSource,
    intent: ContributionIntent = 'surplus'
  ) => {
    if (!goal) return;
    const currentGoal = useStore.getState().goals.find((candidate) => candidate.id === goal.id);
    if (!currentGoal) return;
    setAmountModal(null);
    const loadingStartedAt = Date.now();
    let noted = false;
    holdRing(currentGoal);
    setActionLoading(true);
    try {
      // Une petite somme ne solde jamais un mois en attente : son rappel reste dû.
      const counted =
        source === 'small_amount' && contributionPlan(currentGoal).forcedDebt
          ? 'keep_surplus'
          : intent;
      const expected = suggestedAmount(currentGoal, undefined, currencyCode);
      const plan = await confirmContribution(currentGoal, amount, source, counted);
      // La carte du petit point demandait cette somme : c'est fait.
      const nudge = useStore.getState().openNudge;
      if (source === 'small_amount' && nudge?.goalId === goal.id && asksSmallAmount(nudge.step)) {
        setOpenNudge(undefined);
      }
      const updated = useStore.getState().goals.find((g) => g.id === goal.id);
      await waitForMinimumLoading(loadingStartedAt);
      setActionLoading(false);
      setConfirmation({
        amount,
        nextReminderAt: updated?.nextReminderAt,
        nextAmount: updated ? suggestedAmount(updated, undefined, currencyCode) : undefined,
        done: updated ? remainingAmount(updated) <= 0 : false,
        cycleAnchorAt: plan.cycleAnchorAt,
        verdict: depositVerdict(amount, expected, plan.allocation),
      });
      noted = true;
    } finally {
      if (!noted) setRingBefore(null);
      await waitForMinimumLoading(loadingStartedAt);
      setActionLoading(false);
    }
  };

  const confirm = (amount: number, source: ContributionSource) => {
    if (!goal) return;
    const currentGoal = useStore.getState().goals.find((candidate) => candidate.id === goal.id);
    if (!currentGoal) return;
    const recent = recentDeposits(currentGoal);
    const defaultPlan = contributionPlan(currentGoal);
    const current = defaultPlan.forcedDebt ? null : currentUpcomingCycle(currentGoal);
    if (recent.length) {
      setAmountModal(null);
      setPendingContribution({
        amount,
        source,
        recent,
        stage: 'recent',
        choiceAnchorAt: current?.anchorAt,
        intent: 'surplus',
      });
      return;
    }
    if (current) {
      setAmountModal(null);
      setPendingContribution({
        amount,
        source,
        recent: [],
        stage: 'choice',
        choiceAnchorAt: current.anchorAt,
        intent: 'surplus',
      });
      return;
    }
    void performConfirm(amount, source);
  };

  const doorClosed = useAppLock((lock) => lock.state === 'locked' || lock.state === 'unknown');

  useEffect(() => {
    if (!goal || !notificationAction) return;
    // Porte fermée : un rappel touché ne note rien et n'ouvre aucune fenêtre par-dessus
    // le verrou. L'action reprend dès que l'app est ouverte.
    if (doorClosed) return;
    const actionKey = responseKey ?? `${goal.id}:${notificationAction}:${notificationIsTest ?? '0'}`;
    if (handledNotificationActions.has(actionKey)) return;
    handledNotificationActions.add(actionKey);
    setTab('today');

    if (notificationAction === 'edit') {
      openAmount({ test: notificationIsTest === '1' });
    } else if (notificationAction === 'postpone') {
      setModalFromTest(notificationIsTest === '1');
      setReportOpen(true);
    } else {
      if (goalSavingsMode(goal) === 'free') {
        openAmount({ test: notificationIsTest === '1' });
      } else {
        const amount = suggestedAmount(goal, undefined, currencyCode);
        confirm(amount, notificationIsTest === '1' ? 'test_notification' : 'one_tap');
      }
    }
  }, [goal?.id, notificationAction, notificationIsTest, responseKey, doorClosed]);

  /** Rien ne recouvre la fiche : ni fenêtre, ni message, ni enregistrement. */
  const calm =
    !arriving &&
    !feedbackMessage &&
    !actionLoading &&
    !confirmation &&
    !pendingContribution &&
    !amountModal &&
    !reportOpen &&
    !balanceOpen &&
    !rebalanceProposal &&
    !reminderDayOpen &&
    !nudgeRhythmOpen &&
    !savingsLocationOpen &&
    !ringBefore &&
    !withdrawNotice &&
    gain === null;
  const focused = useIsFocused();
  // Avec un seul projet, la fiche est l'accueil : c'est elle qui se remplit chaque jour.
  const refill = useDailyRefill(hydrated && focused && calm && goals.length === 1);

  if (!hydrated) return null;
  if (!goal) return <Redirect href="/" />;

  const freeMode = goalSavingsMode(goal) === 'free';
  const waitingToStart = goalStartsInFuture(goal);
  const saved = savedTotal(goal);
  const remaining = remainingAmount(goal);
  const pct = progressPct(goal);
  /** Le niveau d'avant, gardé tant que quelque chose recouvre l'anneau. */
  const heldRing = ringBefore ?? withdrawNotice?.rings[goal.id];
  const suggested = suggestedAmount(goal, undefined, currencyCode);
  const reached = remaining <= 0;
  /** Au-delà de l'objectif : l'objectif ne bouge pas, la fiche dit les deux chiffres. */
  const extra = Math.max(0, Math.round((saved - goal.targetAmount) * 100) / 100);
  const pending = hasPendingAction(goal);
  const checkBalance = balanceCheckDue(goal);
  const globalPlan = budget ? buildGlobalRebalanceProposal(goals, budget, undefined, currencyCode) : null;
  const capacityExceeded = Boolean(
    globalPlan && globalPlan.currentEffort > globalPlan.capacity
  );
  const reviewDue = Boolean(
    rebalanceReviewDue(rebalanceReview) &&
      globalPlan &&
      (globalPlan.goals.length > 0 || !globalPlan.possible) &&
      !rhythmHolds(globalPlan)
  );
  const now = new Date();
  const schedule = upcomingSchedule(goal, now, undefined, currencyCode);
  // L'échéance du jour reste en tête tant qu'elle n'est pas notée : elle n'est
  // alors plus « prochaine », c'est la ligne suivante qui l'est.
  const nextRow = schedule.find((row) => row.date > now);
  // Un projet dont les messages ont été éteints à la main n'en reçoit aucun, quel
  // que soit le rythme choisi ailleurs : l'écran doit dire ce qui arrive vraiment.
  const effectiveRhythm: NudgeRhythm = nudgeEnabled(goal) ? nudgeRhythm : 'monthly_only';
  const applyNudgeRhythm = async (rhythm: NudgeRhythm) => {
    const currentGoal = useStore.getState().goals.find((candidate) => candidate.id === goal.id);
    if (!currentGoal) return;
    const result = await changeNudgeRhythm(currentGoal, rhythm);
    setNudgeRhythmOpen(false);
    if (!result.ok) {
      setNotifBlocked(true);
      showFeedback(
        'Notifications désactivées',
        'Autorise les notifications pour MMG avant de choisir un rendez-vous.',
        'info'
      );
      return;
    }
    if (rhythm !== 'monthly_only') setNotifBlocked(false);
    showFeedback(
      'Petits points réglés',
      rhythm === 'monthly_only'
        ? 'Seuls les rappels du mois restent actifs, pour tous tes projets.'
        : 'Le prochain message se compte à partir de ta dernière visite.'
    );
  };
  // La carte ne reste qu'un jour, et jamais pour une chose déjà faite.
  const nudgeStep =
    openNudge &&
    openNudge.goalId === goal.id &&
    openNudge.step !== 'progress' &&
    now.getTime() - new Date(openNudge.at).getTime() < 24 * 60 * 60 * 1000 &&
    !reached &&
    !waitingToStart &&
    !(openNudge.step === 'where' && goal.savingsLocation) &&
    !(openNudge.step === 'budget' && budget)
      ? openNudge.step
      : null;
  const smallAmounts = smallAmountsFor(goal, now, currencyCode);
  const smallAmountCard = nudgeStep !== null && asksSmallAmount(nudgeStep);
  // Tout près du but, plus aucune pastille ne convient : la carte n'aurait rien à toucher.
  const emptyCard = smallAmountCard && !smallAmounts.length;
  // Aperçu d'un petit point : sans effet (aucune action, jamais dans la mesure), pour voir en
  // quelques secondes ce que la personne recevra.
  const previewMidCycleNudge = async () => {
    if (nudgeTestPending) return;
    setNudgeTestPending(true);
    try {
      const result = await scheduleTestNudge(goal);
      if (result.ok) {
        showFeedback(
          'Aperçu envoyé',
          'Le petit point arrivera dans 5 secondes, tel qu’il apparaîtra vraiment.'
        );
      } else if (result.reason === 'unsupported') {
        showFeedback(
          'Aperçu indisponible ici',
          'Les notifications ne sont pas disponibles sur le web ni dans Expo Go Android.',
          'info'
        );
      } else if (result.reason === 'permission') {
        showFeedback(
          'Notifications désactivées',
          'Autorise les notifications pour MMG avant de tester un petit point.',
          'info'
        );
      } else {
        showFeedback('Aperçu non envoyé', 'Une erreur est survenue. Réessaie dans un instant.', 'info');
      }
    } finally {
      setNudgeTestPending(false);
    }
  };
  // Noter un imprévu dès un seul projet (D6, lot F) : l'écran s'ouvre sur ce
  // projet, et laisse prendre aussi sur les autres.
  const canWithdraw = savedTotal(goal) > 0;
  const openWithdraw = () => router.push({ pathname: '/withdraw', params: { goalId: goal.id } });
  // Ce qu'on fait quand le bouton principal ne convient pas ce mois-ci : trois gestes de
  // même rang. En épargne libre, « J'ai mis de côté » demande déjà la somme.
  const otherActions: ActionTile[] = [
    ...(freeMode
      ? []
      : [
          {
            key: 'amount',
            label: 'Autre montant',
            spoken: 'Noter un autre montant',
            Icon: PlusIcon,
            onPress: () => {
              openAmount();
            },
          },
        ]),
    {
      key: 'postpone',
      label: 'Reporter',
      spoken: 'Reporter le rappel',
      Icon: PostponeIcon,
      onPress: () => {
        setModalFromTest(false);
        setReportOpen(true);
      },
    },
    ...(canWithdraw
      ? [
          {
            key: 'unexpected',
            label: 'Imprévu',
            spoken: "Noter un imprévu : une dépense prise sur l'argent de ce projet",
            Icon: BoltIcon,
            onPress: openWithdraw,
          },
        ]
      : []),
  ];
  // Projet atteint : il ne reste que ce geste-là.
  const withdrawLink =
    canWithdraw ? (
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Note une dépense prise sur l'argent mis de côté pour ce projet"
        onPress={openWithdraw}
        style={styles.secondaryLink}>
        <Text style={styles.secondaryLinkText}>Noter un imprévu</Text>
      </Pressable>
    ) : null;
  const nudgeSetting = !reached ? (
    <View style={styles.nudgeSetting}>
      <Text style={styles.nudgeTitle}>Petits points entre deux rappels</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Petits points : ${NUDGE_RHYTHM_LABELS[effectiveRhythm]}. Modifier`}
        hitSlop={8}
        onPress={() => setNudgeRhythmOpen(true)}
        style={styles.nudgeLink}>
        <Text style={styles.reminderDayLinkText}>
          {NUDGE_RHYTHM_LABELS[effectiveRhythm]} · Modifier
        </Text>
      </Pressable>
      {TEST_TOOLS_ENABLED && nudgeEnabled(goal) && notificationsSupported ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Voir un aperçu d’un petit point"
          disabled={nudgeTestPending}
          hitSlop={8}
          onPress={() => void previewMidCycleNudge()}
          style={({ pressed }) => [styles.nudgePreview, pressed && styles.nudgePreviewPressed]}>
          <Text style={styles.nudgePreviewLabel}>
            {nudgeTestPending ? 'Aperçu en cours…' : 'Voir un aperçu (5 s)'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  ) : null;
  // Les opérations de ce projet, et les soldes réels qui l'ont changé.
  const history = [
    ...goal.contributions.map((contribution) => ({
      key: contribution.id,
      date: contribution.date,
      contribution,
    })),
    ...allGestures(goals, goal.id, balanceSnapshots).flatMap((gesture) => {
      const part = gesture.parts.find((candidate) => candidate.goalId === goal.id);
      return gesture.kind === 'balance' && part
        ? [{ key: gesture.key, date: gesture.date, change: balanceChange(part, glance) }]
        : [];
    }),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  /** Le mot d'après un nouveau solde : ce qu'on a, ce qu'on avait prévu, le nouveau rythme. */
  const sayNewBalance = () => {
    const state = useStore.getState();
    const current = state.goals.find((candidate) => candidate.id === goal.id);
    if (!current) return;
    showFeedback(
      'Solde réel confirmé',
      balanceFeedback(current, freeMode ? 0 : suggestedAmount(current, undefined, currencyCode), glance) +
        sharedElsewhere(state.goals, state.balanceSnapshots ?? [], goal.id, glance)
    );
    playNewBalance();
  };
  // La barre d'onglets est celle de l'écran d'ensemble, partagée. Ici les
  // onglets sont trois lectures du même projet sous son anneau : la fiche
  // reste un seul écran, il n'y a pas de pages à faire glisser.
  const tabBar = <TabBar tabs={TABS} activeKey={tab} onSelect={setTab} menu={{ currentGoalId: goal.id }} />;

  // Qui vient d'un rappel a quelque chose à faire : on ne l'arrête pas pour lui
  // présenter l'écran. Ce sera pour la prochaine ouverture.
  const tipsReady = calm && (!from || tipsAsked);

  const page = (
    <BarMenuContext.Provider value>
    <Screen
      footer={tabBar}
      floatingFooter
      notice={
        feedbackMessage ? (
          <FeedbackBanner
            key={feedbackMessage.key}
            floating
            message={feedbackMessage}
            onFinished={clearFeedback}
          />
        ) : null
      }
      onPullRefresh={refreshEverything}
      scrollRef={scrollRef}>
      {/* Dès deux projets, l'accueil est l'écran d'ensemble et la fiche
          devient un détail : un retour y ramène. Avec un seul projet, la
          fiche est l'accueil, avec la salutation (Patrick, 26/12/2026). */}
      {goals.length >= 2 ? (
        <AppHeader showBack fallbackHref="/projects" currentGoalId={goal.id} />
      ) : (
        <AppHeader greeting currentGoalId={goal.id} title={goal.name} />
      )}

      {/* Glisser le doigt de côté change d'onglet, comme sur l'accueil (Patrick, 29/12/2026). */}
      <GestureDetector gesture={swipe}>
      <View collapsable={false}>

      {notifBlocked ? <RemindersOffLine /> : null}

      {reviewDue && globalPlan && rebalanceReview ? (
        <View style={styles.reviewBanner}>
          <Text style={styles.reviewTitle}>On refait le point ?</Text>
          <Text style={styles.reviewText}>
            {globalPlan.projectCount === 1
              ? 'La dernière fois, tu as gardé ton plan.'
              : 'La dernière fois, tu as gardé tes plans.'}{' '}
            Si ta situation a bougé, tu peux revoir la proposition.
          </Text>
          <View style={styles.reviewButtons}>
            <Button
              label="Revoir"
              onPress={() => {
                setRebalanceReason('review');
                setRebalanceProposal(globalPlan);
              }}
              style={{ flex: 1 }}
            />
            <Button
              label="Dans 14 jours"
              variant="secondary"
              onPress={() => deferGlobalRebalance(rebalanceReview.reason, 'deferred')}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : capacityExceeded && globalPlan && !rebalanceReview ? (
        <View style={styles.capacityWarning}>
          <Text style={styles.capacityWarningText}>{overBudgetText(globalPlan, glance)}</Text>
        </View>
      ) : null}

      {nudgeStep && !emptyCard ? (
        <NudgeCard
          amounts={smallAmounts}
          step={nudgeStep}
          onAction={() => {
            if (nudgeStep === 'where') setSavingsLocationOpen(true);
            else if (nudgeStep === 'budget') {
              router.push({ pathname: '/onboarding/budget', params: { standalone: '1' } });
            } else {
              // Rien ne dira que c'est « fait » : la carte s'efface dès qu'on y va.
              setOpenNudge(undefined);
              router.push({ pathname: '/onboarding/new-goal', params: { idea: nudgeStep } });
            }
          }}
          onPick={(picked) => openAmount({ picked })}
          onDismiss={() => setOpenNudge(undefined)}
        />
      ) : null}

      <Card>
        <View style={styles.projectHead}>
          <Text style={styles.projectEyebrow}>Projet actif</Text>
          <Text style={styles.statusPill}>
            {reached ? 'Atteint' : waitingToStart ? 'À venir' : freeMode ? 'Libre' : 'En cours'}
          </Text>
        </View>
        <Text numberOfLines={2} style={styles.projectName}>
          {goal.name}
        </Text>

        {/* L'anneau affiche le montant mis de côté et le pourcentage en son centre
            (fitFontSize interne gère les gros montants FCFA sans déborder). Les
            trois repères chiffrés sont regroupés en dessous. */}
        <ProgressRing
          pct={heldRing?.pct ?? pct}
          pctText={heldRing?.text ?? progressText(goal)}
          amount={glance(heldRing?.saved ?? saved)}
          gain={
            gain
              ? {
                  from: gain.from,
                  text:
                    heldRing || hideAmounts
                      ? undefined
                      : `${gain.amount < 0 ? '−' : '+'} ${glance(Math.abs(gain.amount))}`,
                }
              : undefined
          }
          refill={refill}
          paused={!focused}
        />

        {/* L'œil est le seul endroit d'où l'on commande le masquage. Il est posé
            sous l'anneau, contre les chiffres qu'il protège, plutôt qu'enfoui
            dans le menu : la personne à qui on vient de tendre son téléphone
            doit pouvoir remasquer d'un geste, sans chercher. */}
        <TipTarget tip="amounts" style={styles.revealTarget}>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: hideAmounts }}
            accessibilityLabel={
              hideAmounts ? 'Afficher les montants' : 'Masquer les montants'
            }
            hitSlop={10}
            onPress={() => setHideAmounts(!hideAmounts)}
            style={styles.revealToggle}>
            <EyeIcon color={colors.textSecondary} crossed={!hideAmounts} size={18} />
            <Text style={styles.revealToggleLabel}>
              {hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
            </Text>
          </Pressable>
        </TipTarget>

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.statLabel}>Objectif</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.statValue}>
              {glance(goal.targetAmount)}
            </Text>
          </View>
          <View style={[styles.stat, styles.statMiddle]}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.statLabel}>
              {extra > 0 ? 'En plus' : 'Restant'}
            </Text>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.statValue}>
              {glance(extra > 0 ? extra : remaining)}
            </Text>
          </View>
          <View style={styles.stat}>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.statLabel}>Échéance</Text>
            {/* Date PRÉVUE, pas date promise : sur un plan à montant fixé elle
                recule d'un cran à chaque mois creux, puisque c'est le montant
                qui est l'engagement. L'afficher figée à sa valeur de création
                promettrait une arrivée que l'échéancier ne tient plus. */}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.statValueDate}>
              {formatDate(projectedEndDate(goal))}
            </Text>
          </View>
        </View>

        <TipTarget tip="where" style={styles.whereTarget}>
          <Pressable
            accessibilityRole="button"
            hitSlop={5}
            accessibilityLabel={
              goal.savingsLocation
                ? `Lieu de l'épargne : ${goal.savingsLocation}. Modifier`
                : "Indiquer où l'épargne de ce projet est conservée"
            }
            onPress={() => setSavingsLocationOpen(true)}
            style={({ pressed }) => [
              styles.savingsLocation,
              pressed && styles.savingsLocationPressed,
            ]}>
            <Text style={styles.savingsLocationLabel}>Où ?</Text>
            <Text numberOfLines={1} style={styles.savingsLocationValue}>
              {goal.savingsLocation ?? 'Ajouter'}
            </Text>
            <Text style={styles.savingsLocationArrow}>›</Text>
          </Pressable>
        </TipTarget>

        {/* Dès le deuxième projet, le chemin vers les panneaux part de la fiche
            elle-même, pas seulement du menu (Patrick, 26/12/2026). */}
        {goals.length >= 2 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voir tous mes projets"
            hitSlop={6}
            onPress={() => router.dismissTo('/projects')}
            style={({ pressed }) => [styles.allProjects, pressed && styles.allProjectsPressed]}>
            <Text style={styles.allProjectsLabel}>Voir tous mes projets ›</Text>
          </Pressable>
        ) : null}
      </Card>

      {/* Repère : là où commence le contenu de l'onglet, sous la carte du projet. */}
      <View onLayout={(event) => (tabTop.current = event.nativeEvent.layout.y)} />

      {tab === 'today' ? (
        <Card>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Ce mois-ci</Text>
            {!reached ? (
              <Text style={styles.reminderPill}>
                Rappel · {formatDayMonth(waitingToStart ? goal.startDate! : goal.nextReminderAt)}
              </Text>
            ) : null}
          </View>
          {reached ? (
            <>
              <Text style={styles.reachedTitle}>Objectif atteint 🎉</Text>
              {extra > 0 ? (
                <Text style={styles.reachedBody}>
                  Tu avais prévu {glance(goal.targetAmount)}, tu as {glance(saved)}. Ton objectif ne
                  change pas.
                </Text>
              ) : null}
              <Text style={styles.reachedBody}>
                « {goal.name} » est financé. Tu peux créer un nouveau projet depuis le menu.
              </Text>
              {withdrawLink}
            </>
          ) : waitingToStart ? (
            <View style={styles.plannedCard}>
              <Text style={styles.plannedTitle}>
                Tout est prêt pour le {formatDate(goal.startDate!)}
              </Text>
              <Text style={styles.plannedBody}>
                Le plan et ses rappels commenceront à cette date. Ton premier rappel régulier
                reste prévu le {formatDate(goal.nextReminderAt)}.
              </Text>
              <Text style={styles.plannedNote}>Aucune action n’est attendue avant le démarrage.</Text>
              {nudgeSetting}
            </View>
          ) : (
            <>
              <View style={styles.adviceCard}>
                <View style={styles.adviceHead}>
                  <View style={styles.adviceCopy}>
                    <Text style={styles.adviceLabel}>
                      {freeMode ? 'Ton rythme libre' : 'Objectif mensuel'}
                    </Text>
                    {freeMode ? (
                      <Text style={styles.adviceFreeAmount}>Aucun montant imposé</Text>
                    ) : (
                      <Text
                        style={[styles.adviceAmount, { fontSize: fitFontSize(glance(suggested), 38) }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.4}>
                        {glance(suggested)}
                      </Text>
                    )}
                  </View>
                  {/* Repli : une sauvegarde venue d'une version plus récente peut
                      porter un type que celle-ci ne connaît pas encore. */}
                  <Text style={styles.categoryTile}>
                    {CATEGORY_EMOJI[goal.category] ?? CATEGORY_EMOJI.other}
                  </Text>
                </View>
                {/* L'accueil dit où j'en suis et quoi faire. La date du rappel est déjà dans la
                    pastille du titre ; ses réglages sont dans l'onglet « Échéancier »
                    (Patrick, 29/12/2026 : l'accueil était surchargé). */}
                {pending ? (
                  <Text style={styles.adviceReminder}>
                    Rappel en cours : {formatDate(goal.nextReminderAt)}
                  </Text>
                ) : null}
              </View>
              {freeMode ? (
                <TipTarget tip="deposit">
                  <Button
                    label="J'ai mis de côté ✓"
                    onPress={() => {
                      openAmount();
                    }}
                    loading={actionLoading}
                    loadingLabel="Enregistrement…"
                  />
                </TipTarget>
              ) : (
                <TipTarget tip="deposit">
                  <Button
                    label={`J'ai mis de côté ✓ (${glance(suggested)})`}
                    onPress={() => confirm(suggested, 'one_tap')}
                    loading={actionLoading}
                    loadingLabel="Enregistrement…"
                  />
                </TipTarget>
              )}
              <ActionTiles actions={otherActions} />
              {checkBalance ? (
                <View style={styles.balanceCheckCard}>
                  <Text style={styles.balanceCheckTitle}>Vérification trimestrielle</Text>
                  <Text style={styles.balanceCheckText}>
                    Confirme ton solde réel pour éviter qu’un mouvement oublié décale tes plans.
                  </Text>
                  <Button
                    label="Confirmer mon solde"
                    variant="secondary"
                    onPress={() => setBalanceOpen(true)}
                  />
                </View>
              ) : null}
            </>
          )}
        </Card>
      ) : null}

      {tab === 'schedule' ? (
        <Card>
          <Eyebrow>Échéancier</Eyebrow>
          {!reached ? (
            <View style={styles.reminderSettings}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setReminderDayOpen(true)}
                style={styles.reminderDayLink}>
                <Text style={styles.reminderDayLinkText}>
                  Jour de rappel : le {formatReminderDay(goal.reminderDay)} à{' '}
                  {reminderTimeLabel(goalReminderHour(goal))} · Modifier
                </Text>
              </Pressable>
              {waitingToStart ? null : nudgeSetting}
            </View>
          ) : null}
          {reached ? (
            <Text style={styles.reachedBody}>Aucune échéance à venir : objectif atteint.</Text>
          ) : (
            schedule.map((row, index) => (
              <View key={row.date.toISOString()} style={styles.scheduleRow}>
                <View>
                  <Text style={styles.scheduleDate}>{formatDate(row.date)}</Text>
                  {row.date <= now ? (
                    <Text style={styles.scheduleNext}>Rappel en cours</Text>
                  ) : row === nextRow ? (
                    <Text style={styles.scheduleNext}>Prochain rappel</Text>
                  ) : null}
                </View>
                <Text style={styles.scheduleAmount}>
                  {freeMode ? 'Montant libre' : glance(row.amount)}
                </Text>
              </View>
            ))
          )}
        </Card>
      ) : null}

      {tab === 'history' ? (
        <Card>
          <Eyebrow>Historique</Eyebrow>
          {history.length === 0 ? (
            <Text style={styles.reachedBody}>
              Aucun geste pour l'instant. Le premier versement lancera l'historique.
            </Text>
          ) : (
            history.map((line) => {
              // Un solde réel : ce que CE projet avait, ce qu'il a.
              if ('change' in line) {
                return (
                  <View key={line.key} style={styles.scheduleRow}>
                    <View style={styles.historyCopy}>
                      <Text style={styles.scheduleDate}>Solde réel</Text>
                      {line.change.line ? (
                        <Text style={styles.historyNote}>{line.change.line}</Text>
                      ) : null}
                      <Text style={styles.scheduleNext}>{formatDate(line.date)}</Text>
                    </View>
                    <Text style={styles.scheduleAmount}>{line.change.amount}</Text>
                  </View>
                );
              }
              const c = line.contribution;
              return (
                <View key={c.id} style={styles.scheduleRow}>
                  <View style={styles.historyCopy}>
                    <Text style={styles.scheduleDate}>
                      {c.carriedFrom !== undefined
                        ? carriedTitle(c.carriedFrom)
                        : c.type === 'deposit'
                          ? 'Versement'
                          : 'Imprévu'}
                    </Text>
                    {c.type === 'withdrawal' && c.note ? (
                      <Text style={styles.historyNote}>{c.note}</Text>
                    ) : null}
                    <Text style={styles.scheduleNext}>{formatDate(c.date)}</Text>
                  </View>
                  <Text
                    style={[
                      styles.scheduleAmount,
                      { color: c.type === 'deposit' ? colors.success : colors.accent },
                    ]}>
                    {c.type === 'deposit' ? '+' : '−'}
                    {glance(c.amount)}
                  </Text>
                </View>
              );
            })
          )}
          {history.length ? (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Ouvre l'historique, où une opération peut être annulée"
              onPress={() => router.push({ pathname: '/history', params: { goalId: goal.id } })}
              style={styles.secondaryLink}>
              <Text style={styles.secondaryLinkText}>Tout l'historique ›</Text>
            </Pressable>
          ) : null}
          <View style={styles.balanceActionRow}>
            <Button
              label="Mettre à jour le solde réel"
              variant="secondary"
              onPress={() => setBalanceOpen(true)}
              style={{ flex: 1 }}
            />
            {/* Même composant que la bulle de l'écran de création : un seul
                motif d'aide dans l'app, pas deux qui se ressemblent. */}
            <View style={styles.infoButton}>
              <HelpDot
                label="Expliquer le solde réel"
                eyebrow="Solde réel"
                title="À quoi sert le solde réel ?"
                message="C’est ce que tu as réellement de côté pour ce projet. Le cercle affiche ce montant, et MMG recalcule ton rythme. Ton objectif et tes autres projets ne changent pas. Rien n’est connecté à ta banque : c’est toi qui indiques ce montant."
              />
            </View>
          </View>
        </Card>
      ) : null}

      <AmountModal
        visible={amountModal === 'deposit'}
        title={
          freeMode || pickedAmount !== undefined ? 'Combien as-tu mis de côté ?' : 'Montant différent'
        }
        initialAmount={pickedAmount}
        quickAmounts={smallAmounts}
        onQuickPick={setPickedAmount}
        subtitle={
          freeMode
            ? 'Chaque montant compte. Ton objectif avance sans mensualité imposée.'
            : "N'importe quel montant compte : le plan s'ajustera."
        }
        confirmLabel="Valider"
        onConfirm={(amount) => {
          // Changée dans la fenêtre, la petite somme devient un autre montant.
          const source = modalFromTest
            ? 'test_notification'
            : amount === pickedAmount
              ? 'small_amount'
              : 'custom_amount';
          setModalFromTest(false);
          confirm(amount, source);
        }}
        onClose={() => {
          setModalFromTest(false);
          setAmountModal(null);
        }}
      />
      <BalanceModal
        visible={balanceOpen}
        goals={goals}
        goalId={goal.id}
        onClose={() => setBalanceOpen(false)}
        onConfirm={async (amount, surplus) => {
          const loadingStartedAt = Date.now();
          holdRing(goal);
          const proposal = await confirmGoalBalance(goal.id, amount, surplus);
          hapticSettingApplied();
          await waitForMinimumLoading(loadingStartedAt, MIN_INLINE_LOADING_MS);
          setBalanceOpen(false);
          if (proposal && (proposal.goals.length || !proposal.possible)) {
            setRebalanceReason('balance');
            setRebalanceProposal(proposal);
          } else {
            clearGlobalRebalanceReview();
            sayNewBalance();
          }
        }}
      />
      <RebalanceModal
        proposal={rebalanceProposal}
        reason={rebalanceReason}
        onKeep={() => {
          if (rebalanceProposal && rhythmHolds(rebalanceProposal)) clearGlobalRebalanceReview();
          else
            deferGlobalRebalance(
              rebalanceReason === 'review' ? rebalanceReview?.reason ?? 'balance' : rebalanceReason,
              rebalanceReason === 'review' ? 'deferred' : 'kept'
            );
          setRebalanceProposal(null);
          if (rebalanceReason === 'balance') sayNewBalance();
        }}
        onApply={async () => {
          if (!rebalanceProposal) return;
          const loadingStartedAt = Date.now();
          await applyGlobalRebalance(
            rebalanceProposal,
            rebalanceReason === 'review' ? rebalanceReview?.reason : rebalanceReason
          );
          hapticSettingApplied();
          await waitForMinimumLoading(loadingStartedAt, MIN_INLINE_LOADING_MS);
          setRebalanceProposal(null);
          if (rebalanceReason === 'balance') sayNewBalance();
          else
            showFeedback(
              'Échéancier mis à jour',
              'Les prochaines dates ont été adaptées à ta situation.'
            );
        }}
      />
      <ReminderDayModal
        visible={reminderDayOpen}
        currentDay={goal.reminderDay}
        currentHour={goalReminderHour(goal)}
        onClose={() => setReminderDayOpen(false)}
        onConfirm={async (day, hour) => {
          const loadingStartedAt = Date.now();
          const currentGoal = useStore
            .getState()
            .goals.find((candidate) => candidate.id === goal.id);
          if (!currentGoal) return;
          await changeReminderDay(currentGoal, day, hour);
          hapticSettingApplied();
          await waitForMinimumLoading(loadingStartedAt, MIN_INLINE_LOADING_MS);
          setReminderDayOpen(false);
          showFeedback(
            'Rappel modifié',
            `Le rappel mensuel est maintenant prévu le ${formatReminderDay(day)} à ${reminderTimeLabel(hour)}.`
          );
        }}
      />
      <NudgeRhythmModal
        visible={nudgeRhythmOpen}
        current={effectiveRhythm}
        onClose={() => setNudgeRhythmOpen(false)}
        onConfirm={applyNudgeRhythm}
      />
      <SavingsLocationModal
        visible={savingsLocationOpen}
        currentLocation={goal.savingsLocation}
        onClose={() => setSavingsLocationOpen(false)}
        onConfirm={(location) => {
          useStore.getState().updateGoal(goal.id, { savingsLocation: location });
          // Sans quoi un message déjà posé redemanderait l'endroit à quelqu'un qui
          // vient de l'indiquer et ne rouvre pas l'app d'ici là.
          void scheduleNudges();
          setSavingsLocationOpen(false);
          showFeedback(
            location ? 'Repère enregistré' : 'Repère retiré',
            location
              ? `Tu retrouveras « ${location} » sur la fiche de ce projet.`
              : "Ce projet n'affiche plus de lieu d'épargne."
          );
        }}
      />
      <ReportModal
        visible={reportOpen}
        goal={goal}
        isTestAction={modalFromTest}
        onClose={() => {
          setModalFromTest(false);
          setReportOpen(false);
        }}
        onDone={() => {
          setModalFromTest(false);
          setReportOpen(false);
        }}
      />
      <WithdrawNoticeDialog
        onRead={(notice) => {
          const before = notice.rings[goal.id];
          if (before) setGain({ amount: -before.part, from: before.pct });
        }}
      />
      <ConfirmationOverlay
        saving={actionLoading}
        visible={confirmation !== null}
        amount={confirmation?.amount ?? 0}
        goalName={goal.name}
        nextReminderAt={confirmation?.nextReminderAt}
        nextAmount={confirmation?.nextAmount}
        done={confirmation?.done}
        cycleAnchorAt={confirmation?.cycleAnchorAt}
        verdict={confirmation?.verdict}
        freeMode={freeMode}
        onLeave={showRing}
        onClose={closeConfirmation}
      />
      <QuestionModal
        visible={pendingContribution !== null}
        step={pendingContribution?.stage}
        onClose={() => setPendingContribution(null)}>
        {pendingContribution?.stage === 'recent' ? (
          <RecentContributionSheet
            amount={pendingContribution?.amount ?? 0}
            contributions={pendingContribution?.recent ?? []}
            onClose={() => setPendingContribution(null)}
            onConfirm={() => {
              const pendingDeposit = pendingContribution;
              if (!pendingDeposit) return;
              if (pendingDeposit.choiceAnchorAt) {
                setPendingContribution({ ...pendingDeposit, stage: 'choice' });
              } else {
                setPendingContribution(null);
                void performConfirm(pendingDeposit.amount, pendingDeposit.source);
              }
            }}
          />
        ) : pendingContribution?.stage === 'choice' ? (
          <ContributionChoiceSheet
            anchorAt={pendingContribution?.choiceAnchorAt}
            value={pendingContribution?.intent ?? 'surplus'}
            onChange={(intent) =>
              setPendingContribution((current) => (current ? { ...current, intent } : current))
            }
            onClose={() => setPendingContribution(null)}
            onConfirm={() => {
              const pendingDeposit = pendingContribution;
              setPendingContribution(null);
              if (pendingDeposit) {
                void performConfirm(
                  pendingDeposit.amount,
                  pendingDeposit.source,
                  pendingDeposit.intent
                );
              }
            }}
          />
        ) : null}
      </QuestionModal>
      </View>
      </GestureDetector>
    </Screen>
    </BarMenuContext.Provider>
  );

  return (
    <ScreenTips
      screen="goal"
      ready={tipsReady}
      available={{
        amounts: hideAmounts,
        where: !goal.savingsLocation,
        deposit: tab === 'today' && !reached && !waitingToStart,
        menu: true,
      }}
      onTarget={{
        amounts: () => setHideAmounts(false),
        where: () => setSavingsLocationOpen(true),
      }}
      scrollRef={scrollRef}>
      {page}
    </ScreenTips>
  );
}

const styles = StyleSheet.create({
  allProjects: { alignSelf: 'flex-start', marginTop: 16, paddingVertical: 4 },
  allProjectsPressed: { opacity: 0.6 },
  allProjectsLabel: { ...type.bodyStrong, color: colors.accent },
  reminderSettings: {
    paddingBottom: 12,
    marginBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  secondaryLink: { alignSelf: 'center', paddingVertical: 12 },
  secondaryLinkText: { ...type.labelStrong, color: colors.textSecondary },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  sectionTitle: { ...type.heading, color: colors.text },
  reminderPill: { ...type.caption, color: colors.textSecondary,
    backgroundColor: colors.field,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    overflow: 'hidden' },
  adviceHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  adviceCopy: { flex: 1, minWidth: 0 },
  categoryTile: {
    fontSize: 26,
    lineHeight: 34,
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.card,
    textAlign: 'center',
    paddingTop: 8,
    overflow: 'hidden',
  },
  projectHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  projectEyebrow: { ...type.eyebrow, color: colors.textSecondary },
  statusPill: { ...type.caption, color: colors.accent,
    backgroundColor: colors.cardSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    overflow: 'hidden' },
  projectName: { ...type.title, color: colors.text,
    marginTop: 4 },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 16,
    marginTop: 4,
    marginBottom: 12,
  },
  stat: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  statMiddle: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  statLabel: { ...type.eyebrow, color: colors.textSecondary },
  revealTarget: { alignSelf: 'center' },
  revealToggle: { paddingVertical: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  revealToggleLabel: { ...type.labelStrong, color: colors.textSecondary },
  // Un point d'air au-dessus de la hauteur de ligne, sur chaque texte à la fois
  // `adjustsFontSizeToFit` et à hauteur de ligne fixe. Sans lui, un décalage de la
  // page (le bandeau « C'est noté ») fait arrondir la case un rien trop bas ;
  // réduire le texte n'y change rien, puisque sa hauteur est fixe, et iOS descend
  // jusqu'à 4 points. « Restant » devenait illisible après chaque versement.
  statValue: { ...type.figure, color: colors.text, minHeight: type.figure.lineHeight + 1 },
  // Une date n'est pas un montant qu'on compare d'une ligne à l'autre : au pas
  // « figure » elle déborde de son tiers de rangée et se fait couper.
  statValueDate: {
    ...type.bodyStrong,
    color: colors.text,
    minHeight: type.bodyStrong.lineHeight + 1,
  },
  whereTarget: { alignSelf: 'flex-start', maxWidth: '100%', marginBottom: 8 },
  savingsLocation: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: 17,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  savingsLocationPressed: { opacity: 0.72 },
  savingsLocationLabel: { ...type.label, color: colors.textSecondary },
  savingsLocationValue: { ...type.labelStrong, color: colors.accent,
    flexShrink: 1 },
  savingsLocationArrow: { color: colors.accent, fontSize: 18, lineHeight: 18, fontWeight: '700' },
  capacityWarning: {
    backgroundColor: colors.banner,
    borderRadius: radius.field,
    padding: 16,
    marginBottom: 16,
  },
  capacityWarningText: { ...type.body, color: colors.text },
  reviewBanner: {
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    padding: 16,
    gap: 8,
    marginBottom: 16,
  },
  reviewTitle: { ...type.bodyStrong, color: colors.text },
  reviewText: { ...type.label, color: colors.textSecondary },
  reviewButtons: { flexDirection: 'row', gap: 12, marginTop: 4 },
  balanceCheckCard: {
    backgroundColor: colors.cardSoft,
    borderRadius: radius.field,
    padding: 16,
    gap: 8,
    marginTop: 16,
  },
  balanceCheckTitle: { ...type.bodyStrong, color: colors.text },
  balanceCheckText: { ...type.label, color: colors.textSecondary },
  plannedCard: {
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    padding: 16,
  },
  plannedTitle: { ...type.heading, color: colors.text },
  plannedBody: { ...type.label, color: colors.textSecondary, marginTop: 8 },
  plannedNote: { ...type.labelStrong, color: colors.accent, marginTop: 12 },
  balanceActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  // Simple zone de centrage : la pastille apporte sa propre bordure, et en
  // garder une ici dessinait un anneau dans un anneau. La taille reste à 44
  // pour que la cible tactile ne rétrécisse pas avec le dessin.
  infoButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  adviceCard: {
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
  },
  adviceLabel: { ...type.eyebrow, color: colors.text },
  adviceAmount: {
    ...type.display,
    color: colors.text,
    marginVertical: 4,
    minHeight: type.display.lineHeight + 1,
  },
  adviceFreeAmount: { ...type.heading, color: colors.text,
    marginVertical: 8 },
  adviceReminder: { ...type.label, color: colors.text },
  reminderDayLink: { alignSelf: 'flex-start', paddingTop: 12, paddingVertical: 4 },
  reminderDayLinkText: { ...type.labelStrong, color: colors.accent },
  nudgeSetting: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.cardSoftBorder,
    marginTop: 12,
    paddingTop: 12,
  },
  nudgeTitle: { ...type.bodyStrong, color: colors.text },
  nudgeLink: { alignSelf: 'flex-start', paddingVertical: 4 },
  nudgePreview: { alignSelf: 'flex-start', marginTop: 12 },
  nudgePreviewPressed: { opacity: 0.6 },
  nudgePreviewLabel: { ...type.labelStrong, color: colors.accent },
  previewSchedule: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: 20,
    paddingTop: 16,
  },
  previewTitle: { ...type.eyebrow, color: colors.text, marginBottom: 4 },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  previewDate: { ...type.bodyStrong, color: colors.text },
  previewMeta: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  previewAmount: { ...type.figure, color: colors.text },
  reachedTitle: { ...type.heading, color: colors.text, marginBottom: 8 },
  reachedBody: { ...type.body, color: colors.textSecondary },
  scheduleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  historyCopy: { flex: 1, paddingRight: 12 },
  historyNote: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  scheduleDate: { ...type.bodyStrong, color: colors.text },
  scheduleNext: { ...type.label, color: colors.accent, marginTop: 4 },
  scheduleAmount: { ...type.figure, color: colors.text },
});
