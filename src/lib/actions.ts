import { track } from './analytics';
import { balanceShares } from './balance';
import type { SurplusChoice } from './balance';
import {
  buildGlobalRebalanceProposal,
  canPostponeReminderTo,
  contributionPlan,
  contributionsOfGesture,
  cyclesAfterPostpone,
  cyclesAfterReminderDayChange,
  goalPlannedMonthly,
  goalReminderHour,
  REMINDER_HOUR,
  goalActivationDelayDays,
  nextReminderAfter,
  nextRebalanceReviewAt,
  nextReminderFromCycles,
  normalizedReminderCycles,
  nudgeEnabled,
  remainingAmount,
  reopenCyclesSettledBy,
  savedTotal,
  settleReminderCycle,
} from './plan';
import { noteWithdrawal } from './gesture-note';
import { carriedContribution } from './goal-money';
import type { ContributionIntent, ContributionPlan } from './plan';
import type { GlobalRebalanceProposal } from './plan';
import {
  cancelGoalReminder,
  dismissPresentedCycle,
  hasNotificationPermission,
  notificationPermissionState,
  requestNotificationPermission,
  scheduleNudges,
} from './notifications';
import { renewReminders, syncGoalReminders } from './reminder-sync';
import { newGoalId, useStore } from './store';
import { Contribution, Goal, GoalCategory, NudgeRhythm, PlanFields, SavingsMode, SavingsRhythm } from './types';
import type { RebalanceReason } from './types';
import { normalizeMoney } from './currency';
import type { CurrencyCode } from './currency';

// Orchestration store + notifications + tracking, partagée entre les écrans.

export interface NewGoalInput {
  name: string;
  category: GoalCategory;
  targetAmount: number;
  alreadyAvailable: number;
  targetDate: Date;
  reminderDay: number;
  /** L'heure du rappel ; absente, celle d'origine. */
  reminderHour?: number;
  rhythm: SavingsRhythm;
  savingsMode: SavingsMode;
  startDate?: Date;
  /** Montant mensuel fixé par la personne, au lieu d'être déduit de la date. */
  plannedMonthly?: number;
}

/**
 * Chemin par lequel un geste a été noté. Il part dans la mesure d'usage, jamais
 * dans les données de la personne. `split` : un versement réparti entre
 * plusieurs projets ; `event` : un imprévu, une dépense prise sur l'épargne.
 * Les deux portent un `splitId` en métadonnée, pour qu'un geste compte une fois.
 */
export type ContributionSource =
  | 'one_tap'
  | 'custom_amount'
  | 'small_amount'
  | 'test_notification'
  | 'split'
  | 'event';

/** Change le pays/la devise, avec conversion explicite optionnelle des données locales. */
export async function changeLocale(
  country: string,
  currencyCode: CurrencyCode,
  conversionRate?: number
): Promise<void> {
  const state = useStore.getState();
  if (conversionRate && Number.isFinite(conversionRate) && conversionRate > 0) {
    state.convertLocale({ country, currencyCode, rate: conversionRate });
  } else {
    state.setLocale({ country, currencyCode });
  }
  for (const goal of useStore.getState().goals) await syncGoalReminders(goal.id);
  await scheduleNudges();
}

export async function createGoal(input: NewGoalInput): Promise<Goal> {
  const state = useStore.getState();
  const now = new Date();
  const startDate = input.startDate && input.startDate > now ? input.startDate : undefined;
  const scheduleReference = startDate ?? now;
  const reminderHour = goalReminderHour({ reminderHour: input.reminderHour });
  const goal: Goal = {
    id: newGoalId(),
    name: input.name,
    category: input.category,
    targetAmount: input.targetAmount,
    alreadyAvailable: input.alreadyAvailable,
    targetDate: input.targetDate.toISOString(),
    reminderDay: input.reminderDay,
    // Posée seulement quand elle diffère : un projet sans heure reste à celle d'origine.
    ...(reminderHour !== REMINDER_HOUR ? { reminderHour } : {}),
    rhythm: input.rhythm,
    savingsMode: input.savingsMode,
    plannedMonthly: input.plannedMonthly,
    startDate: startDate?.toISOString(),
    nextReminderAt: nextReminderAfter(scheduleReference, input.reminderDay, reminderHour).toISOString(),
    createdAt: now.toISOString(),
    contributions: [],
  };

  // Écrit avant la question : la personne peut quitter l'app devant la fenêtre du
  // téléphone, et tout son formulaire partait avec.
  state.addGoal(goal);

  // Dans le parcours normal, permission demandée uniquement ici, jamais à l'ouverture.
  // L'aperçu d'un petit point (versions de test) est l'autre geste explicite pouvant la demander.
  if (!state.notifPermissionAsked) {
    await requestNotificationPermission();
    state.setNotifPermissionAsked();
  }
  // Relu APRÈS la demande, et sans jamais la relancer : c'est le seul instant
  // où l'on sait si le plan qu'on vient de créer aura des rappels. On marquait
  // « déjà demandé » sans jamais noter la réponse — un projet créé sans
  // permission était indiscernable d'un projet dont le rappel a été ignoré.
  const notifPermission = await notificationPermissionState();

  await syncGoalReminders(goal.id);
  await scheduleNudges();

  track('goal_created', {
    goalId: goal.id,
    metadata: {
      goalId: goal.id,
      category: goal.category,
      rhythm: goal.rhythm,
      savingsMode: goal.savingsMode ?? 'guided',
      activationDelayDays: goalActivationDelayDays(goal),
      country: state.country ?? 'unknown',
      currencyCode: state.currencyCode,
      notifPermission,
    },
  });
  return goal;
}

/**
 * Enregistre un versement avec rattachement dette/cycle ou surplus explicite.
 *
 * `splitId` relie cette part aux autres parts du même geste réparti : il est
 * posé sur la contribution et transmis à la mesure, où un geste compte une fois
 * quel que soit le nombre de projets servis.
 */
export async function confirmContribution(
  goal: Goal,
  amount: number,
  source: ContributionSource,
  intent: ContributionIntent = 'surplus',
  splitId?: string
): Promise<ContributionPlan> {
  const plan = recordDeposit(goal, amount, intent, splitId);
  await afterDeposit(goal.id, plan, source, splitId);
  await scheduleNudges();
  return plan;
}

/**
 * Écrit un versement et le mois qu'il solde, sans rien attendre entre les deux : le
 * stockage n'en fait qu'une écriture. Le mois se soldait après un aller-retour avec le
 * téléphone ; coupée à cet instant, l'app redemandait un versement déjà noté.
 */
function recordDeposit(
  goal: Goal,
  amount: number,
  intent: ContributionIntent,
  splitId?: string
): ContributionPlan {
  const state = useStore.getState();
  const normalizedAmount = normalizeMoney(amount, state.currencyCode);
  const now = new Date();
  const cycles = normalizedReminderCycles(goal, now);
  const plan = contributionPlan({ ...goal, reminderCycles: cycles }, intent, now);
  const contribution = state.logContribution(
    goal.id,
    'deposit',
    normalizedAmount,
    plan.allocation,
    plan.cycleId,
    splitId
  );
  const updatedCycles = plan.cycleId
    ? settleReminderCycle(cycles, plan.cycleId, contribution.id, now)
    : cycles;
  state.updateGoal(goal.id, {
    reminderCycles: updatedCycles,
    nextReminderAt: nextReminderFromCycles(updatedCycles).toISOString(),
    followingReminderAt: undefined,
    followingNotificationId: undefined,
    notificationId: undefined,
    skippedRegularReminderAt: undefined,
    canIgnoreCurrentReminder: false,
  });
  return plan;
}

/** Ce qui suit un versement déjà écrit : le rappel affiché, les suivants, la mesure. */
async function afterDeposit(
  goalId: string,
  plan: ContributionPlan,
  source: ContributionSource,
  splitId?: string
): Promise<void> {
  if (plan.cycleId) await dismissPresentedCycle(goalId, plan.cycleId);
  await syncGoalReminders(goalId);
  // Le test modifie bien le plan, mais n'alimente pas la mesure de rétention.
  if (source !== 'test_notification') {
    track('contribution_logged', {
      goalId,
      // Aucune donnée liée au montant n'est transmise (ni exact, ni tranche) :
      // seul le fait qu'un versement a eu lieu compte pour la mesure de rétention.
      metadata: { type: 'deposit', goalId, source, ...(splitId ? { splitId } : {}) },
    });
  }
}

export interface SplitPart {
  goalId: string;
  amount: number;
  intent: ContributionIntent;
}

/**
 * Note une somme répartie entre plusieurs projets : une contribution par
 * projet servi, toutes avec le même identifiant de geste, pour que l'historique
 * puisse les montrer ensemble, l'annulation les retirer ensemble et la mesure
 * compter un geste. Les parts à zéro ne laissent aucune trace. Rend
 * l'identifiant, pour « Annuler ».
 *
 * Toutes les parts s'écrivent d'abord, les rappels suivent : l'app coupée en route ne
 * laisse jamais une partie de la somme.
 */
export async function confirmSplitDeposit(parts: readonly SplitPart[]): Promise<string> {
  const splitId = `split-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const noted: { goalId: string; plan: ContributionPlan }[] = [];
  for (const part of parts) {
    if (!(part.amount > 0)) continue;
    const goal = useStore.getState().goals.find((g) => g.id === part.goalId);
    if (!goal) continue;
    noted.push({ goalId: goal.id, plan: recordDeposit(goal, part.amount, part.intent, splitId) });
  }
  for (const { goalId, plan } of noted) await afterDeposit(goalId, plan, 'split', splitId);
  await scheduleNudges();
  return splitId;
}

/**
 * Retire des versements d'un projet et défait ce qu'ils avaient changé : les
 * cycles qu'ils avaient soldés se rouvrent, puis les rappels sont reprogrammés
 * depuis cet état. C'est le seul chemin pour effacer un versement : passer par
 * le magasin directement laisserait un mois « fait » sans l'argent qui le
 * faisait. Rien n'est tracé : la mesure a compté le geste quand il a été noté,
 * et un geste défait reste un passage dans l'app.
 *
 * Tous les projets d'abord, les rappels ensuite : un geste s'annule en entier ou pas du tout.
 */
async function removeContributionsHonestly(
  byGoal: ReadonlyMap<string, readonly string[]>
): Promise<void> {
  const changed = [...byGoal].filter(([goalId, ids]) => eraseContributions(goalId, ids));
  for (const [goalId] of changed) await syncGoalReminders(goalId);
}

/** Vrai si quelque chose a été retiré de ce projet. */
function eraseContributions(goalId: string, contributionIds: readonly string[]): boolean {
  const goal = useStore.getState().goals.find((g) => g.id === goalId);
  if (!goal) return false;
  const ids = new Set(contributionIds);
  const contributions = goal.contributions.filter((c) => !ids.has(c.id));
  if (contributions.length === goal.contributions.length) return false;
  // Un imprévu qui avait changé le régime : le plan d'avant revient, si le
  // plan qu'il avait posé est encore celui du projet. Sinon, un réglage fait
  // depuis est le dernier mot, et on ne le défait pas.
  const change = goal.contributions.find((c) => ids.has(c.id) && c.planChange)?.planChange;
  const planStillHis =
    change !== undefined &&
    goal.targetDate === change.after.targetDate &&
    goal.plannedMonthly === change.after.plannedMonthly;
  useStore.getState().updateGoal(goalId, {
    contributions,
    // Les anciens projets sans cycles n'ont jamais rien soldé par identifiant :
    // on ne leur invente pas une liste vide, la migration paresseuse s'en charge.
    ...(goal.reminderCycles
      ? { reminderCycles: reopenCyclesSettledBy(goal.reminderCycles, contributionIds) }
      : {}),
    ...(change && planStillHis
      ? { targetDate: change.before.targetDate, plannedMonthly: change.before.plannedMonthly }
      : {}),
  });
  return true;
}

/**
 * Annule un versement ou un imprévu noté par erreur : l'historique n'en garde
 * rien, et le mois qu'il avait soldé redevient dû. Pour une part d'un geste
 * réparti, passer par `undoGesture` : une part seule ne s'annule pas.
 */
export async function undoContribution(goal: Goal, contributionId: string): Promise<void> {
  await removeContributionsHonestly(new Map([[goal.id, [contributionId]]]));
  await scheduleNudges();
}

/**
 * Annule un geste réparti en entier : toutes ses parts, sur tous les projets
 * qu'il a servis, d'un coup. Chaque projet retrouve ses cycles et ses rappels
 * d'avant le geste. Un identifiant inconnu ne fait rien.
 */
export async function undoGesture(splitId: string): Promise<void> {
  const parts = contributionsOfGesture(useStore.getState().goals, splitId);
  if (!parts.length) return;
  const byGoal = new Map<string, string[]>();
  for (const { goalId, contribution } of parts) {
    byGoal.set(goalId, [...(byGoal.get(goalId) ?? []), contribution.id]);
  }
  await removeContributionsHonestly(byGoal);
  await scheduleNudges();
}

/**
 * Annule un geste de l'historique par sa clé : le `splitId` d'un geste réparti
 * (toutes ses parts), l'identifiant d'une contribution seule, ou celui d'un solde
 * réel. Une clé inconnue ne fait rien.
 */
export async function undoByKey(key: string): Promise<void> {
  const goals = useStore.getState().goals;
  if (contributionsOfGesture(goals, key).length) {
    await undoGesture(key);
    return;
  }
  const goal = goals.find((g) => g.contributions.some((c) => c.id === key));
  if (goal) await undoContribution(goal, key);
  else await undoBalance(key);
}

/**
 * Écrit un imprévu sur un projet, sans rien attendre : l'appelant écrit toutes les
 * parts d'un même geste à la suite, puis s'occupe des rappels (`afterWithdrawals`).
 *
 * `plan` : le régime change avec l'imprévu (« Garder la date » sur un montant
 * fixé, « Garder la mensualité » ou un autre montant sur un classique). Le
 * plan d'avant et le plan posé voyagent avec la ligne, pour que l'annulation
 * rende l'ancien : l'instantané vit dans les données, pas dans l'écran.
 */
function recordWithdrawal(
  goal: Goal,
  amount: number,
  splitId?: string,
  plan?: PlanFields
): void {
  const state = useStore.getState();
  const contribution = state.logContribution(
    goal.id,
    'withdrawal',
    normalizeMoney(amount, state.currencyCode),
    undefined,
    undefined,
    splitId
  );
  if (plan) {
    const planChange = {
      before: {
        targetDate: goal.targetDate,
        ...(goal.plannedMonthly !== undefined ? { plannedMonthly: goal.plannedMonthly } : {}),
      },
      after: plan,
    };
    const current = useStore.getState().goals.find((g) => g.id === goal.id);
    state.updateGoal(goal.id, {
      targetDate: plan.targetDate,
      plannedMonthly: plan.plannedMonthly,
      contributions: (current?.contributions ?? []).map((c) =>
        c.id === contribution.id ? { ...c, planChange } : c
      ),
    });
  }
}

/**
 * Les rappels des projets qui viennent de servir : un projet atteint redevient actif dès
 * que le reste à atteindre est positif. Les petits points, communs à toute l'app, sont
 * replanifiés une fois par geste.
 */
async function afterWithdrawals(goalIds: readonly string[], splitId?: string): Promise<void> {
  for (const goalId of goalIds) {
    await syncGoalReminders(goalId);
    track('contribution_logged', {
      goalId,
      metadata: {
        type: 'withdrawal',
        goalId,
        source: 'event',
        ...(splitId ? { splitId } : {}),
      },
    });
  }
  await scheduleNudges();
}

/**
 * Note un imprévu : une dépense prise sur l'argent mis de côté pour ce projet.
 * Réparti entre plusieurs projets, chaque part porte le même `splitId`.
 */
export async function withdraw(goal: Goal, amount: number, splitId?: string): Promise<void> {
  recordWithdrawal(goal, amount, splitId);
  await afterWithdrawals([goal.id], splitId);
}

export interface WithdrawPart {
  goalId: string;
  amount: number;
  /** Le régime change avec l'imprévu : les champs du plan à poser. Absent = rien. */
  plan?: PlanFields;
}

/**
 * Note un imprévu pris sur plusieurs projets : une ligne négative par projet
 * servi, toutes avec le même identifiant de geste, pour que l'historique les
 * montre ensemble, l'annulation les retire ensemble (`undoGesture`) et la
 * mesure compte un geste. Les parts à zéro ne laissent aucune trace. Rend
 * l'identifiant, pour « Annuler ». `note` : la petite note de la personne.
 */
export async function confirmSplitWithdrawal(
  parts: readonly WithdrawPart[],
  note?: string
): Promise<string> {
  const splitId = `event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const served: string[] = [];
  for (const part of parts) {
    if (!(part.amount > 0)) continue;
    const goal = useStore.getState().goals.find((g) => g.id === part.goalId);
    if (!goal) continue;
    recordWithdrawal(goal, part.amount, splitId, part.plan);
    served.push(goal.id);
  }
  if (note) setWithdrawalNote(splitId, note);
  await afterWithdrawals(served, splitId);
  return splitId;
}

/**
 * Pose, change ou retire (texte vide) la note d'un imprévu, sur toutes ses
 * parts. Volontairement sans mesure : ni le texte, ni même le fait d'en écrire
 * une ne quitte le téléphone.
 */
export function setWithdrawalNote(key: string, text: string | undefined): void {
  const state = useStore.getState();
  for (const goal of state.goals) {
    if (!goal.contributions.some((c) => (c.splitId ?? c.id) === key)) continue;
    state.updateGoal(goal.id, { contributions: noteWithdrawal(goal, key, text).contributions });
  }
}

/**
 * Confirme le solde réel d'un projet : il prend exactement ce montant. Les autres ne
 * bougent pas, sauf ceux à qui la personne donne ce qui dépasse.
 */
export async function confirmGoalBalance(
  goalId: string,
  amount: number,
  surplus: SurplusChoice = 'keep'
): Promise<GlobalRebalanceProposal | null> {
  const state = useStore.getState();
  const now = new Date();
  const allocations = balanceShares(state.goals, goalId, amount, surplus, state.currencyCode);
  const snapshot = {
    id: `balance-${Date.now()}`,
    amount: normalizeMoney(
      Object.values(allocations).reduce((total, value) => total + value, 0),
      state.currencyCode
    ),
    date: now.toISOString(),
    allocations,
    unallocatedAmount: 0,
  };
  for (const [id, confirmedBalance] of Object.entries(allocations)) {
    state.updateGoal(id, { confirmedBalance, balanceConfirmedAt: snapshot.date });
  }
  state.addBalanceSnapshot(snapshot);
  track('balance_confirmed');
  for (const id of Object.keys(allocations)) await syncGoalReminders(id);
  await scheduleNudges();
  const updatedGoals = useStore.getState().goals;
  const { budget, currencyCode } = useStore.getState();
  return budget ? buildGlobalRebalanceProposal(updatedGoals, budget, now, currencyCode) : null;
}

/**
 * Annule un solde réel : chaque projet concerné retrouve son montant d'avant, et ce qui
 * a été noté depuis compte toujours. Rien n'est tracé, comme pour un geste défait.
 */
export async function undoBalance(id: string): Promise<void> {
  const state = useStore.getState();
  const before = state.balanceSnapshots;
  state.removeBalanceSnapshot(id);
  if (useStore.getState().balanceSnapshots === before) return;
  if (useStore.getState().rebalanceReview?.reason === 'balance') clearGlobalRebalanceReview();
  for (const goal of useStore.getState().goals) await syncGoalReminders(goal.id);
  await scheduleNudges();
}

export function deferGlobalRebalance(
  reason: RebalanceReason,
  choice: 'kept' | 'deferred' = 'kept',
  now: Date = new Date()
): void {
  useStore.getState().setRebalanceReview({
    reason,
    deferredAt: now.toISOString(),
    nextReviewAt: nextRebalanceReviewAt(now).toISOString(),
  });
  track('rebalance_decided', { metadata: { choice } });
}

export function clearGlobalRebalanceReview(): void {
  useStore.getState().setRebalanceReview(undefined);
}

/** Applique uniquement une proposition explicitement acceptée. */
export async function applyGlobalRebalance(
  proposal: GlobalRebalanceProposal,
  reason?: RebalanceReason
): Promise<void> {
  const state = useStore.getState();
  const plans: Record<string, { before: PlanFields; after: PlanFields }> = {};
  for (const item of proposal.goals) {
    // Sur un projet à montant fixé, écrire la seule date cible ne ferait rien :
    // c'est le montant qui borne son échéancier. Le réajustement doit donc
    // déplacer le montant, sinon il paraîtrait accepté sans rien changer.
    const goal = state.goals.find((candidate) => candidate.id === item.goalId);
    const keepsFixedMonthly = goal ? goalPlannedMonthly(goal) !== null : false;
    const after = {
      targetDate: item.proposedTargetDate,
      plannedMonthly: keepsFixedMonthly ? item.proposedMonthly : goal?.plannedMonthly,
    };
    if (goal) {
      plans[goal.id] = {
        before: { targetDate: goal.targetDate, plannedMonthly: goal.plannedMonthly },
        after,
      };
    }
    state.updateGoal(item.goalId, after);
  }
  // Changés à cause d'un solde réel : annuler ce solde les rendra.
  if (reason === 'balance') state.setBalancePlans(plans);
  for (const item of proposal.goals) await syncGoalReminders(item.goalId);
  await scheduleNudges();
  clearGlobalRebalanceReview();
  track('rebalance_decided', { metadata: { choice: 'applied' } });
}

/** Reporte le rappel. Échoue si la permission de notification manque. */
export async function postponeReminder(
  goal: Goal,
  date: Date,
  options: { source?: 'app' | 'test_notification' } = {}
): Promise<{ ok: true } | { ok: false; reason: 'permission' | 'date' }> {
  if (!canPostponeReminderTo(goal, date)) return { ok: false, reason: 'date' };
  if (!(await hasNotificationPermission())) {
    const granted = await requestNotificationPermission();
    if (!granted) return { ok: false, reason: 'permission' };
  }
  const cycles = cyclesAfterPostpone(goal, date);
  useStore.getState().updateGoal(goal.id, {
    reminderCycles: cycles,
    nextReminderAt: nextReminderFromCycles(cycles).toISOString(),
    followingReminderAt: undefined,
    followingNotificationId: undefined,
    notificationId: undefined,
    canIgnoreCurrentReminder: false,
    skippedRegularReminderAt: undefined,
  });
  await syncGoalReminders(goal.id);
  await scheduleNudges();
  if (options.source !== 'test_notification') {
    track('reminder_postponed', { goalId: goal.id, metadata: { goalId: goal.id } });
  }
  return { ok: true };
}

/** Change l'ancre sans altérer les dettes ni les cycles déjà échus. */
/**
 * Change le jour et/ou l'heure du rappel.
 *
 * Les deux passent par le même chemin parce qu'ils ont la même conséquence :
 * reconstruire les ancres à venir puis reprogrammer. Écrire `reminderHour` sans
 * reconstruire ferait mentir l'app — l'écran annoncerait 20 h et la
 * notification partirait à 9 h.
 */
export async function changeReminderDay(
  goal: Goal,
  reminderDay: number,
  reminderHour: number = goalReminderHour(goal)
): Promise<void> {
  await cancelGoalReminder(goal);
  const cycles = cyclesAfterReminderDayChange(goal, reminderDay, new Date(), reminderHour);
  useStore.getState().updateGoal(goal.id, {
    reminderDay,
    reminderHour,
    reminderCycles: cycles,
    nextReminderAt: nextReminderFromCycles(cycles).toISOString(),
    followingReminderAt: undefined,
    followingNotificationId: undefined,
    notificationId: undefined,
    canIgnoreCurrentReminder: false,
    skippedRegularReminderAt: undefined,
  });
  await syncGoalReminders(goal.id);
  await scheduleNudges();
}

/**
 * Choisit la fréquence des petits points, pour tous les projets, sans produire
 * d'événement analytics. Demander des messages depuis un projet où ils avaient
 * été éteints les y rallume : c'est la même personne, sur ce même projet. Les
 * autres projets éteints le restent.
 */
export async function changeNudgeRhythm(
  goal: Goal,
  rhythm: NudgeRhythm
): Promise<{ ok: true } | { ok: false; reason: 'permission' }> {
  if (rhythm !== 'monthly_only') {
    if (!(await hasNotificationPermission()) && !(await requestNotificationPermission())) {
      return { ok: false, reason: 'permission' };
    }
    if (!nudgeEnabled(goal)) {
      useStore.getState().updateGoal(goal.id, { midCycleNudgeEnabled: true });
    }
  }
  useStore.getState().setNudgeRhythm(rhythm);
  // La permission vient peut-être d'être donnée : les rappels du mois suivent.
  await renewReminders();
  await scheduleNudges();
  return { ok: true };
}

/**
 * Supprime un projet et son historique. `keepOnGoalId` : la personne garde
 * l'argent pour cet autre projet, qui reprend la somme entière dans le même
 * temps ; sans lui, la somme sort du total. La réponse donnée n'est pas
 * transmise à la mesure, qui ne sait que la suppression.
 */
export async function removeGoal(goal: Goal, keepOnGoalId?: string): Promise<void> {
  await cancelGoalReminder(goal);
  const state = useStore.getState();
  const current = state.goals.find((g) => g.id === goal.id) ?? goal;
  const amount = normalizeMoney(savedTotal(current), state.currencyCode);
  const carry =
    keepOnGoalId && amount > 0
      ? { goalId: keepOnGoalId, contribution: carriedContribution(current, amount) }
      : undefined;
  state.deleteGoal(goal.id, carry);
  // Le projet qui reprend la somme a un plan plus léger : ses rappels suivent.
  if (carry) await syncGoalReminders(carry.goalId);
  await scheduleNudges();
  track('goal_deleted', { goalId: goal.id, metadata: { goalId: goal.id } });
}
