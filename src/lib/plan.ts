// Logique de plan, 100% pure (pas d'accès store/IO) pour rester testable.
//
// Principe non-punitif : n'importe quel montant rattaché à un cycle le solde ;
// un surplus reste volontairement hors cycle. Tout écart avec le conseil est
// absorbé par le recalcul, jamais par une pénalité ou un blocage.

import { proposalStep, roundProposal } from './currency';
import type { CurrencyCode } from './currency';
import {
  Budget,
  BalanceSnapshot,
  Contribution,
  ContributionAllocation,
  Goal,
  RebalanceReview,
  ReminderCycle,
  SavingsMode,
  SavingsRhythm,
} from './types';

/**
 * Heure à laquelle part un rappel, la même pour tous les projets.
 *
 * Elle était écrite en dur à six endroits et n'était affichée nulle part : un
 * testeur a demandé « à quelle heure ? » sans pouvoir le deviner. La nommer ici
 * sert deux choses — les textes de l'interface peuvent l'annoncer sans risque
 * de diverger du calcul, et le jour où elle devient réglable par projet, il n'y
 * a qu'un seul endroit à ouvrir.
 */
export const REMINDER_HOUR = 9;

/** Libellé prêt à afficher d'une heure (format fr-FR, sans Intl). */
export function reminderTimeLabel(hour: number = REMINDER_HOUR): string {
  return `${hour} h`;
}

/** Libellé de l'heure par défaut, pour les écrans où aucun projet n'existe encore. */
export const REMINDER_TIME_LABEL = reminderTimeLabel(REMINDER_HOUR);

/**
 * Heures proposées au réglage. Liste courte et assumée plutôt qu'un champ
 * libre : MMG demande un geste par mois, pas de choisir entre 24 valeurs dont
 * 20 n'ont aucun sens pour un rappel d'épargne. Couvre le lever, la matinée,
 * la pause de midi et deux moments de soirée.
 */
export const REMINDER_HOURS = [7, 9, 12, 18, 20] as const;

/**
 * Heure effective d'un projet. Borne volontairement large (0..23) : la liste
 * ci-dessus guide le choix, elle ne doit pas invalider un projet dont l'heure
 * viendrait d'ailleurs (restauration, version future).
 */
export function goalReminderHour(goal: Pick<Goal, 'reminderHour'>): number {
  const hour = goal.reminderHour;
  if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    return REMINDER_HOUR;
  }
  return hour;
}

/** Part du reste à vivre gardée en réserve pour éviter un plan trop serré. */
export const SAFETY_MARGIN = 0.2;
export const CLOSE_REMINDER_DAYS = 3;
export const CLOSE_CONTRIBUTION_DAYS = 3;
export const BALANCE_CHECK_DAYS = 90;
export const REBALANCE_REVIEW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Compatibilité : tout projet créé avant la V2 reste un plan guidé. */
export function goalSavingsMode(goal: Goal): SavingsMode {
  return goal.savingsMode ?? 'guided';
}

function calendarDayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

/** Les anciens projets, sans startDate, sont actifs depuis leur création. */
export function goalActivationDate(goal: Goal): Date {
  const activation = new Date(goal.startDate ?? goal.createdAt);
  return Number.isNaN(activation.getTime()) ? new Date(goal.createdAt) : activation;
}

/** Le jour choisi devient actif dès minuit local, sans attendre l'heure de création. */
export function goalStartsInFuture(goal: Goal, now: Date = new Date()): boolean {
  return calendarDayNumber(goalActivationDate(goal)) > calendarDayNumber(now);
}

/** Délai non financier envoyé à l'analytics, plutôt que la date personnelle exacte. */
export function goalActivationDelayDays(goal: Goal): number {
  return Math.max(
    0,
    calendarDayNumber(goalActivationDate(goal)) - calendarDayNumber(new Date(goal.createdAt))
  );
}

/** Point de départ des calculs : aujourd'hui si le plan est actif, sinon sa date future. */
export function goalScheduleReference(goal: Goal, now: Date = new Date()): Date {
  return goalStartsInFuture(goal, now) ? goalActivationDate(goal) : now;
}

export function resteAVivre(b: Budget): number {
  return Math.max(0, b.income - b.fixedCharges - b.variableExpenses);
}

export function prudentCapacity(b: Budget): number {
  return Math.floor(resteAVivre(b) * (1 - SAFETY_MARGIN));
}

/** Total mis de côté : déjà disponible + versements − retraits. */
export function savedTotal(goal: Goal): number {
  const confirmedAt = goal.balanceConfirmedAt
    ? new Date(goal.balanceConfirmedAt).getTime()
    : null;
  const moves = goal.contributions.reduce(
    (sum, c) => {
      if (confirmedAt !== null && new Date(c.date).getTime() <= confirmedAt) return sum;
      return sum + (c.type === 'deposit' ? c.amount : -c.amount);
    },
    0
  );
  return Math.max(0, (goal.confirmedBalance ?? goal.alreadyAvailable) + moves);
}

/**
 * Les petits points entre deux rappels sont-ils actifs sur ce projet ?
 * (Leur fréquence, elle, se règle pour toute l'app : `nudgeRhythm` du store.)
 *
 * **Actif par défaut depuis la 2.3.0**, décision de Patrick du 19/12. Le relevé
 * du jour a montré pourquoi : le coup de pouce d'inactivité est le seul levier
 * de MMG contre l'abandon de la première semaine, il fonctionne — 5 affichages,
 * tous `inactivity` — et **deux personnes sur vingt-trois créateurs de projet
 * l'avaient trouvé.** Un levier derrière une porte que personne ne pousse ne
 * sert à rien.
 *
 * `undefined` vaut donc OUI. C'est le seul endroit de l'app qui le sait : lire
 * `goal.midCycleNudgeEnabled` ailleurs retomberait silencieusement sur l'ancien
 * défaut, puisque `undefined` est faux en JavaScript. Un test l'interdit.
 *
 * ⚠️ `false` reste `false`. Quelqu'un qui a explicitement éteint le coup de
 * pouce ne le voit pas se rallumer parce qu'on a changé d'avis — basculer un
 * défaut n'autorise pas à écraser un refus.
 */
export function nudgeEnabled(goal: Goal): boolean {
  return goal.midCycleNudgeEnabled !== false;
}

export function remainingAmount(goal: Goal): number {
  return Math.max(0, Math.round((goal.targetAmount - savedTotal(goal)) * 100) / 100);
}

/**
 * Pourcentage atteint, entier 0..100.
 *
 * 100 % veut dire « plus rien à mettre de côté », et rien d'autre : la réponse
 * vient de `remainingAmount`, la même que celle d'« Objectif atteint ». Sinon un
 * projet payé en entier restait à 99 %, parce que des versements au centime
 * s'additionnent à 499,99999 € et que l'arrondi va vers le bas.
 *
 * Le calcul se fait en centimes entiers et multiplie AVANT de diviser :
 * 0,29 × 100 vaut 28,999… en virgule flottante, donc 290 € sur 1 000 €
 * s'affichaient à 28 %.
 */
export function progressPct(goal: Goal): number {
  if (goal.targetAmount <= 0 || remainingAmount(goal) <= 0) return 100;
  const savedCents = Math.round(savedTotal(goal) * 100);
  const targetCents = Math.round(goal.targetAmount * 100);
  return Math.min(99, Math.floor((savedCents * 100) / targetCents));
}

/**
 * Le pourcentage tel qu'on l'écrit. « 0 » veut dire « rien de noté », et rien
 * d'autre : après une première petite somme, un 0 effacerait le geste qui vient
 * d'être fait. On ne l'arrondit pas à 1 pour autant, ce serait annoncer trop.
 */
export function progressText(goal: Goal): string {
  const pct = progressPct(goal);
  return pct === 0 && savedTotal(goal) > 0 ? '< 1' : String(pct);
}

/** Nombre de mois calendaires restants jusqu'à la date cible (minimum 1). */
export function monthsLeft(goal: Goal, now: Date = new Date()): number {
  const target = new Date(goal.targetDate);
  const diff =
    (target.getFullYear() - now.getFullYear()) * 12 + (target.getMonth() - now.getMonth());
  return Math.max(1, diff);
}

/**
 * Nombre de rappels du premier jusqu'à la date cible, borné à 1 : ce que le
 * formulaire annonce avant que le projet existe.
 *
 * On compte les rappels qui TOMBENT avant la cible, comme `upcomingSchedule`, et
 * non les mois du calendrier. Un projet visé pour le 10 juin avec un rappel le 28
 * n'aura pas de versement en juin : le compter annonçait un montant trop bas, et
 * la fiche en demandait un autre dès la création (constaté le 28/12/2026).
 */
export function scheduledMonths(firstReminder: Date, target: Date): number {
  let count = 0;
  // Le jour de rappel s'arrête au 28 : ajouter un mois ne change jamais de jour.
  const date = new Date(firstReminder);
  while (date <= target && count < 600) {
    count += 1;
    date.setMonth(date.getMonth() + 1);
  }
  return Math.max(1, count);
}

/**
 * Répartit un montant en mensualités dont la somme reste exacte au centime.
 * Progressif : poids linéaires de 0,7 à 1,3 ; régressif : ordre inverse.
 * La moyenne des poids vaut toujours 1, donc seul le profil change.
 *
 * En francs CFA, chaque mensualité est ronde (`roundSteps`) : 150 000 en onze
 * mois, c'est 14 000 trois fois puis 13 500, pas 13 636. Les plus hautes d'abord,
 * si bien que le recalcul d'après un versement redonne la suite annoncée. Le
 * dernier versement est ce qui reste vraiment : lui seul peut ne pas être rond.
 */
export function plannedAmounts(
  total: number,
  months: number,
  rhythm: SavingsRhythm = 'stable',
  currencyCode: CurrencyCode | undefined
): number[] {
  const count = Math.max(1, Math.round(months));
  const totalCents = Math.max(0, Math.round(total * 100));
  const weights = Array.from({ length: count }, (_, index) => {
    if (rhythm === 'stable' || count === 1) return 1;
    const progressiveWeight = 0.7 + (0.6 * index) / (count - 1);
    return rhythm === 'progressive' ? progressiveWeight : 2 - progressiveWeight;
  });
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const unitCents = currencyCode
    ? Math.round(proposalStep(totalCents / 100 / count, currencyCode) * 100)
    : 1;
  const totalUnits = Math.ceil(totalCents / unitCents);
  const rawUnits = weights.map((weight) => (totalUnits * weight) / weightSum);
  const allocatedUnits = rawUnits.map(Math.floor);
  const unitsToAllocate = totalUnits - allocatedUnits.reduce((sum, units) => sum + units, 0);
  const remainderOrder = rawUnits
    .map((raw, index) => ({ index, fraction: raw - Math.floor(raw) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

  for (let i = 0; i < unitsToAllocate; i++) {
    allocatedUnits[remainderOrder[i % remainderOrder.length].index] += 1;
  }
  const allocatedCents = allocatedUnits.map((units) => units * unitCents);
  allocatedCents[count - 1] -= totalUnits * unitCents - totalCents;
  return allocatedCents.map((cents) => cents / 100);
}

/**
 * Montant mensuel fixé par la personne, ou `null` si le plan se déduit de la
 * date cible comme avant. Le mode libre n'a jamais de montant imposé.
 */
export function goalPlannedMonthly(goal: Goal): number | null {
  if (goalSavingsMode(goal) === 'free') return null;
  const monthly = goal.plannedMonthly;
  if (typeof monthly !== 'number' || !Number.isFinite(monthly) || monthly <= 0) return null;
  return monthly;
}

/** Nombre de versements nécessaires pour couvrir `total` à `monthly` par mois. */
export function monthsForMonthly(total: number, monthly: number): number {
  const totalCents = Math.max(0, Math.round(total * 100));
  const monthlyCents = Math.max(1, Math.round(monthly * 100));
  return Math.max(1, Math.ceil(totalCents / monthlyCents));
}

/**
 * Répartition à montant fixe : le montant choisi chaque mois, et le reste au
 * dernier versement.
 *
 * C'est l'inverse de `plannedAmounts`, qui lisse un total sur une durée. Ici la
 * durée est la conséquence, pas la donnée — et le nombre que la personne a tapé
 * doit rester à l'écran tel qu'elle l'a tapé. Un plan de 3 500 € à 200 € par
 * mois, c'est 17 fois 200 € puis 100 €, jamais 18 fois 194,44 €.
 *
 * Tout en centimes : à 200 € sur 18 mois, les flottants dérivent assez pour
 * faire apparaître un dernier versement de 99,999999 €.
 */
export function fixedMonthlyAmounts(total: number, monthly: number, months?: number): number[] {
  const totalCents = Math.max(0, Math.round(total * 100));
  const monthlyCents = Math.max(1, Math.round(monthly * 100));
  const count = Math.max(1, Math.round(months ?? monthsForMonthly(total, monthly)));
  const amounts: number[] = [];
  let leftCents = totalCents;
  for (let index = 0; index < count; index += 1) {
    const part = Math.max(0, Math.min(monthlyCents, leftCents));
    amounts.push(part / 100);
    leftCents -= part;
  }
  return amounts;
}

export type Diagnostic = 'Confortable' | 'Juste' | 'Trop serré';

export function diagnostic(monthly: number, budget: Budget | undefined): Diagnostic | null {
  if (!budget) return null;
  if (monthly <= prudentCapacity(budget)) return 'Confortable';
  if (monthly <= resteAVivre(budget)) return 'Juste';
  return 'Trop serré';
}

/** Une action est en attente si l'échéance du rappel est passée (due ou en retard). */
export function hasPendingAction(goal: Goal, now: Date = new Date()): boolean {
  return (
    remainingAmount(goal) > 0 &&
    normalizedReminderCycles(goal, now).some(
      (cycle) => !cycle.settledAt && reminderAtForCycle(cycle) <= now
    )
  );
}

/** Première occurrence du jour de rappel strictement après `from`, à l'heure du projet. */
export function nextReminderAfter(
  from: Date,
  reminderDay: number,
  hour: number = REMINDER_HOUR
): Date {
  const day = Math.min(28, Math.max(1, Math.round(reminderDay)));
  const d = new Date(from.getFullYear(), from.getMonth(), day, hour, 0, 0, 0);
  if (d <= from) d.setMonth(d.getMonth() + 1);
  return d;
}

function cycleId(anchorAt: Date): string {
  const year = anchorAt.getFullYear();
  const month = String(anchorAt.getMonth() + 1).padStart(2, '0');
  const day = String(anchorAt.getDate()).padStart(2, '0');
  return `cycle-${year}-${month}-${day}`;
}

function cycleFromAnchor(anchorAt: Date): ReminderCycle {
  return { id: cycleId(anchorAt), anchorAt: anchorAt.toISOString() };
}

function previousAnchorOnOrBefore(
  date: Date,
  reminderDay: number,
  hour: number = REMINDER_HOUR
): Date {
  const day = Math.min(28, Math.max(1, Math.round(reminderDay)));
  const anchor = new Date(date.getFullYear(), date.getMonth(), day, hour, 0, 0, 0);
  if (anchor > date) anchor.setMonth(anchor.getMonth() - 1);
  return anchor;
}

/** Date réellement présentée pour un cycle : report ponctuel ou ancre. */
export function reminderAtForCycle(cycle: ReminderCycle): Date {
  return new Date(cycle.postponedTo ?? cycle.anchorAt);
}

/**
 * Rappels du mois posés d'avance pour un projet. Six et non plus trois (Patrick,
 * 28/12/2026) : c'est le temps pendant lequel MMG écrit encore à quelqu'un qui
 * n'ouvre plus du tout l'app.
 */
export const REMINDERS_AHEAD = 6;

/**
 * Migration paresseuse des anciens projets puis ajout des ancres d'avance.
 * Les anciens champs ne sont lus qu'ici ; les cycles deviennent ensuite la source de vérité.
 */
export function normalizedReminderCycles(
  goal: Goal,
  now: Date = new Date(),
  futureCount: number = REMINDERS_AHEAD
): ReminderCycle[] {
  let cycles = (goal.reminderCycles ?? []).map((cycle) => ({ ...cycle }));
  if (!cycles.length) {
    const primary = new Date(goal.nextReminderAt);
    const isAnchor = primary.getDate() === goal.reminderDay;
    const anchor = isAnchor
      ? primary
      : previousAnchorOnOrBefore(primary, goal.reminderDay, goalReminderHour(goal));
    cycles.push({
      ...cycleFromAnchor(anchor),
      ...(isAnchor ? {} : { postponedTo: primary.toISOString() }),
      anchorNotificationId: goal.notificationId,
    });
    if (goal.followingReminderAt) {
      const following = new Date(goal.followingReminderAt);
      cycles.push({
        ...cycleFromAnchor(following),
        anchorNotificationId: goal.followingNotificationId,
      });
    }
  }

  const byId = new Map(cycles.map((cycle) => [cycle.id, cycle]));
  cycles = [...byId.values()].sort(
    (a, b) => new Date(a.anchorAt).getTime() - new Date(b.anchorAt).getTime()
  );

  const lastKnown = cycles.at(-1);
  let cursor = lastKnown ? new Date(lastKnown.anchorAt) : nextReminderAfter(now, goal.reminderDay, goalReminderHour(goal));
  if (!lastKnown) cycles.push(cycleFromAnchor(cursor));
  let future = cycles.filter((cycle) => new Date(cycle.anchorAt) > now).length;
  while (future < futureCount) {
    cursor = nextReminderAfter(cursor, goal.reminderDay, goalReminderHour(goal));
    const next = cycleFromAnchor(cursor);
    if (!cycles.some((cycle) => cycle.id === next.id)) cycles.push(next);
    // Seul un mois à venir compte. Au retour d'une longue absence, les mois passés
    // étaient comptés comme « d'avance » : il ne restait plus aucun rappel à poser.
    // Écrit à l'envers pour qu'une date illisible fasse avancer la boucle.
    if (!(cursor <= now)) future += 1;
  }
  return cycles.sort(
    (a, b) => new Date(a.anchorAt).getTime() - new Date(b.anchorAt).getTime()
  );
}

/**
 * Combien de rappels poser d'avance par projet, selon le nombre de projets en cours.
 *
 * iOS ne garde que 64 notifications programmées par app et jette les autres sans
 * le dire. On en réserve neuf aux petits points et à l'aperçu de test : jusqu'à
 * neuf projets, chacun a ses six rappels ; au-delà, on les partage.
 */
export function remindersAhead(goals: readonly Goal[]): number {
  const active = goals.filter((goal) => remainingAmount(goal) > 0).length;
  return Math.max(1, Math.min(REMINDERS_AHEAD, Math.floor((64 - 9) / Math.max(1, active))));
}

/** Les rappels que le téléphone doit avoir pour ce projet, du plus proche au plus lointain. */
export function cyclesToSchedule(
  goal: Goal,
  now: Date = new Date(),
  ahead: number = REMINDERS_AHEAD
): ReminderCycle[] {
  if (remainingAmount(goal) <= 0) return [];
  return normalizedReminderCycles(goal, now)
    .filter((cycle) => !cycle.settledAt && reminderAtForCycle(cycle) > now)
    .sort((a, b) => reminderAtForCycle(a).getTime() - reminderAtForCycle(b).getTime())
    .slice(0, ahead);
}

/** Identifiant natif du rappel d'un cycle, report compris. */
export function reminderIdOfCycle(cycle: ReminderCycle): string | undefined {
  return cycle.postponedTo ? cycle.postponedNotificationId : cycle.anchorNotificationId;
}

export function nextReminderFromCycles(cycles: ReminderCycle[]): Date {
  const open = cycles.filter((cycle) => !cycle.settledAt).sort((a, b) => {
    const aAt = reminderAtForCycle(a).getTime();
    const bAt = reminderAtForCycle(b).getTime();
    return aAt - bAt;
  });
  return reminderAtForCycle(open[0]);
}

/** Dette la plus ancienne : cycle non soldé dont l'ancre est arrivée. */
export function oldestUnsettledDebt(goal: Goal, now: Date = new Date()): ReminderCycle | null {
  return (
    normalizedReminderCycles(goal, now).find(
      (cycle) => !cycle.settledAt && new Date(cycle.anchorAt) <= now
    ) ?? null
  );
}

/** Cycle courant pouvant être explicitement soldé avant son ancre. */
export function currentUpcomingCycle(goal: Goal, now: Date = new Date()): ReminderCycle | null {
  return (
    normalizedReminderCycles(goal, now).find(
      (cycle) => !cycle.settledAt && new Date(cycle.anchorAt) > now
    ) ?? null
  );
}

/**
 * `surplus` : la dette d'abord, sinon un extra. `settle_current` : la dette
 * d'abord, sinon le cycle à venir. `keep_surplus` : un extra quoi qu'il arrive,
 * même avec une dette. C'est la règle D1 du versement réparti (26/12/2026) :
 * une part plus petite que ce que l'échéance attend ne note pas le mois, le
 * rappel reste. Le principe non punitif de la fiche (« n'importe quel montant
 * rattaché à un cycle le solde ») vaut pour un geste sur un seul projet, où la
 * personne a choisi ce projet ; une part calculée n'est pas ce choix.
 */
export type ContributionIntent = 'surplus' | 'settle_current' | 'keep_surplus';

export interface ContributionPlan {
  allocation: ContributionAllocation;
  cycleId?: string;
  cycleAnchorAt?: string;
  forcedDebt: boolean;
}

/** Rattachement déterministe : dette d'abord, sinon extra par défaut. */
export function contributionPlan(
  goal: Goal,
  intent: ContributionIntent = 'surplus',
  now: Date = new Date()
): ContributionPlan {
  if (intent === 'keep_surplus') return { allocation: 'surplus', forcedDebt: false };
  const debt = oldestUnsettledDebt(goal, now);
  if (debt) {
    return {
      allocation: 'cycle',
      cycleId: debt.id,
      cycleAnchorAt: debt.anchorAt,
      forcedDebt: true,
    };
  }
  const current = currentUpcomingCycle(goal, now);
  if (intent === 'settle_current' && current) {
    return {
      allocation: 'cycle',
      cycleId: current.id,
      cycleAnchorAt: current.anchorAt,
      forcedDebt: false,
    };
  }
  return { allocation: 'surplus', forcedDebt: false };
}

/** Ce qu'un versement représente par rapport à ce que le plan attendait. */
export type DepositVerdict = 'less' | 'planned' | 'more' | 'extra';

/**
 * `expected` se lit AVANT d'enregistrer le versement : après, le plan est déjà
 * recalculé et la somme prévue a disparu.
 *
 * Un extra ne se compare à rien : il s'ajoute au mois au lieu d'en tenir lieu.
 * Moins d'une unité d'écart compte comme la somme prévue : mettre 90 € quand
 * le plan dit 90,33 €, c'est avoir fait ce qui était prévu.
 */
export function depositVerdict(
  amount: number,
  expected: number,
  allocation: ContributionAllocation
): DepositVerdict {
  if (allocation === 'surplus') return 'extra';
  if (Math.abs(amount - expected) < 1) return 'planned';
  return amount < expected ? 'less' : 'more';
}

export function settleReminderCycle(
  cycles: ReminderCycle[],
  cycleIdToSettle: string,
  contributionId: string,
  settledAt: Date
): ReminderCycle[] {
  return cycles.map((cycle) =>
    cycle.id === cycleIdToSettle
      ? {
          ...cycle,
          settledAt: settledAt.toISOString(),
          settledByContributionId: contributionId,
        }
      : cycle
  );
}

/**
 * L'inverse de `settleReminderCycle` : rouvre les cycles qu'avaient soldés les
 * versements dont on donne les identifiants.
 *
 * Retirer un versement sans rouvrir son cycle est une annulation qui ment :
 * l'argent disparaît de l'historique, mais le mois reste noté « fait » et aucun
 * rappel ne revient. Ici le cycle redevient ce qu'il était avant le geste, report
 * compris ; si son ancre est passée, il redevient la dette la plus ancienne et le
 * prochain versement ira d'abord là. Les cycles que ces versements n'avaient pas
 * soldés ne bougent pas.
 */
export function reopenCyclesSettledBy(
  cycles: ReminderCycle[],
  contributionIds: readonly string[]
): ReminderCycle[] {
  const ids = new Set(contributionIds);
  return cycles.map((cycle) => {
    if (!cycle.settledByContributionId || !ids.has(cycle.settledByContributionId)) return cycle;
    const { settledAt: _settledAt, settledByContributionId: _by, ...reopened } = cycle;
    return reopened;
  });
}

/**
 * Toutes les parts d'un geste réparti, projet par projet, dans l'ordre des
 * projets. Un geste se défait en entier ou pas du tout : annuler une seule part
 * laisserait croire que le reste de la somme a été réparti autrement.
 */
export function contributionsOfGesture(
  goals: readonly Goal[],
  splitId: string
): Array<{ goalId: string; contribution: Contribution }> {
  return goals.flatMap((goal) =>
    goal.contributions
      .filter((contribution) => contribution.splitId === splitId)
      .map((contribution) => ({ goalId: goal.id, contribution }))
  );
}

/** Surplus saisis entre l'ancre précédente et l'ancre de ce cycle. */
export function surplusForCycle(goal: Goal, cycle: ReminderCycle): number {
  const anchor = new Date(cycle.anchorAt);
  const previous = new Date(anchor);
  previous.setMonth(previous.getMonth() - 1);
  return goal.contributions.reduce((sum, contribution) => {
    if (contribution.type !== 'deposit' || contribution.allocation !== 'surplus') return sum;
    // Une somme reprise d'un projet supprimé n'est pas un versement d'avance.
    if (contribution.carriedFrom !== undefined) return sum;
    const at = new Date(contribution.date);
    return at > previous && at <= anchor ? sum + contribution.amount : sum;
  }, 0);
}

function cycleToPostpone(goal: Goal, now: Date): ReminderCycle {
  const cycles = normalizedReminderCycles(goal, now);
  return cycles.find((cycle) => !cycle.settledAt)!;
}

/** Occurrence mensuelle suivant le cycle reporté, selon l'ancre du plan. */
export function nextRegularReminderAfterCurrent(goal: Goal, now: Date = new Date()): Date {
  return nextReminderAfter(
    new Date(cycleToPostpone(goal, now).anchorAt),
    goal.reminderDay,
    goalReminderHour(goal)
  );
}

/**
 * Un report va au plus tard à la veille de l'ancre suivante : un cycle ne
 * déborde jamais sur le suivant.
 *
 * La borne ne dépend plus de l'arrivée de l'ancre. Avant, tant que le jour du
 * rappel n'était pas arrivé, on ne pouvait pas le dépasser — autrement dit
 * l'app imposait de garder l'échéance jusqu'au jour J. Décision de Patrick
 * (11/11) : « on ne peut pas forcer quelqu'un à garder une échéance s'il ne
 * souhaite pas la maintenir ». Quelqu'un qui sait le 12 qu'il sera absent le 28
 * doit pouvoir décaler tout de suite. C'est la même logique non-punitive que le
 * reste du plan.
 */
export function postponeDateLimit(goal: Goal, now: Date = new Date()): Date {
  const limit = nextRegularReminderAfterCurrent(goal, now);
  limit.setDate(limit.getDate() - 1);
  return limit;
}

/** Nombre de jours calendaires entre le report choisi et le rappel mensuel conservable. */
export function daysBeforeRegularReminder(goal: Goal, date: Date, now: Date = new Date()): number {
  const regular = nextRegularReminderAfterCurrent(goal, now);
  return calendarDayNumber(regular) - calendarDayNumber(date);
}

/** À trois jours ou moins, l'interface affiche une information non bloquante. */
export function postponeIsNearNextAnchor(
  goal: Goal,
  date: Date,
  now: Date = new Date()
): boolean {
  const gap = daysBeforeRegularReminder(goal, date, now);
  return gap >= 1 && gap <= CLOSE_REMINDER_DAYS;
}

/**
 * Plancher d'un report : la date à laquelle le rappel est DÉJÀ prévu.
 *
 * Sans ce plancher, « Reporter » pouvait ramener un rappel en arrière. Le cas
 * se produisait dès qu'on soldait un cycle en avance : « Reporter » visait
 * alors le cycle suivant, dont l'ancre était à un mois, et les raccourcis du
 * modal (demain, dans 3 jours, dans 7 jours) tombaient tous avant cette ancre.
 * Le rappel de décembre se retrouvait au 8 novembre et l'écran se remettait à
 * parler du mois précédent.
 */
export function postponeDateFloor(goal: Goal, now: Date = new Date()): Date {
  return reminderAtForCycle(cycleToPostpone(goal, now));
}

/**
 * Un report doit être futur, ne jamais avancer le rappel, et respecter la borne
 * dépendant de l'arrivée de l'ancre.
 */
export function canPostponeReminderTo(goal: Goal, date: Date, now: Date = new Date()): boolean {
  const at = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    goalReminderHour(goal),
    0,
    0,
    0
  );
  return at > now && at >= postponeDateFloor(goal, now) && at <= postponeDateLimit(goal, now);
}

/** Applique un report au seul cycle ciblé, sans jamais toucher à l'ancre suivante. */
export function cyclesAfterPostpone(
  goal: Goal,
  date: Date,
  now: Date = new Date()
): ReminderCycle[] {
  const target = cycleToPostpone(goal, now);
  const at = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    goalReminderHour(goal),
    0,
    0,
    0
  );
  return normalizedReminderCycles(goal, now).map((cycle) =>
    cycle.id === target.id
      ? {
          ...cycle,
          postponedTo: at.toISOString(),
        }
      : cycle
  );
}

/** Versements effectués dans les trois derniers jours calendaires, du plus récent au plus ancien. */
export function recentDeposits(
  goal: Goal,
  at: Date = new Date(),
  withinDays: number = CLOSE_CONTRIBUTION_DAYS
): Contribution[] {
  const currentDay = calendarDayNumber(at);
  return goal.contributions
    .filter((contribution) => {
      if (contribution.type !== 'deposit' || contribution.carriedFrom !== undefined) return false;
      const difference = currentDay - calendarDayNumber(new Date(contribution.date));
      return difference >= 0 && difference <= withinDays;
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/**
 * Reconstruit les ancres à venir pour un nouveau jour ET/OU une nouvelle heure.
 *
 * L'heure n'est pas qu'un champ d'affichage : elle est gravée dans chaque
 * `anchorAt`. La changer sans repasser ici laisserait les rappels partir à
 * l'ancienne heure tout en affichant la nouvelle — le pire des deux.
 *
 * Le cycle courant n'est déplacé que si la nouvelle date reste à venir : on ne
 * ressuscite jamais un rappel déjà passé, pas plus pour l'heure que pour le jour.
 */
export function cyclesAfterReminderDayChange(
  goal: Goal,
  newReminderDay: number,
  now: Date = new Date(),
  newReminderHour: number = goalReminderHour(goal)
): ReminderCycle[] {
  const day = Math.min(28, Math.max(1, Math.round(newReminderDay)));
  const hour = goalReminderHour({ reminderHour: newReminderHour });
  const cycles = normalizedReminderCycles(goal, now);
  const pastOrDue = cycles.filter((cycle) => new Date(cycle.anchorAt) <= now);
  const current = cycles.find((cycle) => new Date(cycle.anchorAt) > now);
  if (!current) return pastOrDue;

  const oldAnchor = new Date(current.anchorAt);
  const candidate = new Date(oldAnchor.getFullYear(), oldAnchor.getMonth(), day, hour, 0, 0, 0);
  const scheduleReference = goalScheduleReference(goal, now);

  /**
   * Quand le nouveau JOUR est déjà passé ce mois-ci, le cycle courant reste où
   * il est — on ne ressuscite pas un rappel. Mais la nouvelle HEURE, elle, peut
   * encore s'appliquer à cette date : sans ça, quelqu'un qui règle « le 5 à
   * 7 h » un 12 verrait son prochain rappel sonner à 9 h, et croirait à un bug.
   * Un report explicite l'emporte et suit la même heure.
   */
  const keptAnchor = new Date(oldAnchor);
  keptAnchor.setHours(hour, 0, 0, 0);
  const kept: ReminderCycle = { ...current };
  if (keptAnchor > scheduleReference) kept.anchorAt = keptAnchor.toISOString();
  if (kept.postponedTo) {
    const postponed = new Date(kept.postponedTo);
    postponed.setHours(hour, 0, 0, 0);
    if (postponed > now) kept.postponedTo = postponed.toISOString();
  }

  const first = candidate > scheduleReference ? cycleFromAnchor(candidate) : kept;
  const rebuilt = [...pastOrDue, first];
  let cursor = new Date(first.anchorAt);
  for (let index = 1; index < REMINDERS_AHEAD; index += 1) {
    cursor = nextReminderAfter(cursor, day, hour);
    rebuilt.push(cycleFromAnchor(cursor));
  }
  return rebuilt;
}

/**
 * Échéancier prévisionnel : occurrences mensuelles jusqu'à la date cible.
 *
 * Une échéance due et pas encore notée compte tant que le jour du rappel suivant
 * n'est pas arrivé. Elle sortait du compte à l'heure pile du rappel : la
 * notification disait 90 €, et l'app ouverte juste après en demandait 101,25.
 * Le relais se fait au changement de JOUR, pas d'heure, pour que le montant ne
 * bouge jamais pendant la journée d'un rappel. Une seule échéance due compte :
 * un mois sauté se répartit ainsi sur les suivants, il ne s'empile pas.
 */
export function upcomingSchedule(
  goal: Goal,
  now: Date = new Date(),
  maxRows: number = 24,
  currencyCode: CurrencyCode | undefined
): { date: Date; amount: number }[] {
  const remaining = remainingAmount(goal);
  if (remaining <= 0) return [];
  const rows: { date: Date; amount: number }[] = [];
  const target = new Date(goal.targetDate);
  /**
   * Deux régimes, et c'est leur seule différence ici : qui borne l'échéancier.
   *
   * Plan classique : la DATE CIBLE borne, et le montant se déduit en lissant le
   * reste sur les échéances qui tiennent avant elle. Un mois creux remonte donc
   * les suivants.
   *
   * Montant fixé : le MONTANT borne, et la date est la conséquence. On génère
   * autant d'échéances qu'il en faut pour couvrir le reste, sans regarder la
   * date cible — sinon un mois creux rognerait le plan au lieu de l'allonger,
   * ce qui est exactement ce que la personne a refusé en fixant son montant.
   */
  const monthly = goalPlannedMonthly(goal);
  const neededCount = monthly ? monthsForMonthly(remaining, monthly) : null;
  const withinHorizon = (date: Date) => (neededCount === null ? date <= target : true);
  const cycles = normalizedReminderCycles(goal, now, 3).filter((cycle) => !cycle.settledAt);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const dates: Date[] = [];
  // Appelé dans l'ordre des dates : la plus récente échéance arrivée remplace la précédente.
  const keep = (date: Date) => {
    if (dates.length && date <= endOfToday) dates.pop();
    dates.push(date);
  };
  cycles
    .map(reminderAtForCycle)
    .filter(withinHorizon)
    .sort((a, b) => a.getTime() - b.getTime())
    .forEach(keep);
  let cursor = cycles.length
    ? new Date(cycles.at(-1)!.anchorAt)
    : nextReminderAfter(now, goal.reminderDay, goalReminderHour(goal));
  const maxDates = neededCount ?? 600;
  while (dates.length < maxDates && dates.length < 600 && (neededCount !== null || cursor <= target)) {
    cursor = nextReminderAfter(cursor, goal.reminderDay, goalReminderHour(goal));
    if (!withinHorizon(cursor)) break;
    keep(new Date(cursor));
  }
  if (!dates.length) dates.push(new Date(cursor));
  if (neededCount !== null && dates.length > neededCount) dates.length = neededCount;
  const amounts =
    goalSavingsMode(goal) === 'free'
      ? dates.map(() => 0)
      : monthly
        ? fixedMonthlyAmounts(remaining, monthly, dates.length)
        : plannedAmounts(remaining, dates.length, goal.rhythm ?? 'stable', currencyCode);
  for (let i = 0; i < dates.length && i < maxRows; i++) {
    rows.push({ date: dates[i], amount: amounts[i] });
  }
  return rows;
}

/**
 * Date d'arrivée réellement prévue.
 *
 * Sur un plan classique, c'est la date cible : elle est l'engagement, et le
 * montant s'ajuste pour la tenir. Sur un plan à montant fixé, c'est l'inverse —
 * la date est la conséquence, et elle recule d'un cran à chaque mois creux.
 * L'afficher figée à sa valeur de création reviendrait à promettre une arrivée
 * que l'échéancier ne tient plus.
 */
export function projectedEndDate(goal: Goal, now: Date = new Date()): Date {
  if (goalPlannedMonthly(goal) === null) return new Date(goal.targetDate);
  // Seules les dates comptent ici, et le montant fixé ne s'arrondit pas.
  const schedule = upcomingSchedule(goal, now, 600, undefined);
  return schedule.length ? schedule[schedule.length - 1].date : new Date(goal.targetDate);
}

/** Montant conseillé à la prochaine échéance, selon le rythme choisi. */
export function suggestedAmount(
  goal: Goal,
  now: Date = new Date(),
  currencyCode: CurrencyCode
): number {
  return upcomingSchedule(goal, now, 1, currencyCode)[0]?.amount ?? 0;
}

/** Effort mensuel le plus élevé encore prévu pour un plan. */
export function peakScheduledAmount(
  goal: Goal,
  now: Date = new Date(),
  currencyCode: CurrencyCode
): number {
  const schedule = upcomingSchedule(goal, now, 600, currencyCode);
  return schedule.length ? Math.max(...schedule.map((row) => row.amount)) : 0;
}

export function latestBalanceSnapshot(
  snapshots: BalanceSnapshot[] | undefined
): BalanceSnapshot | null {
  return (
    [...(snapshots ?? [])].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    )[0] ?? null
  );
}

/**
 * Avant une première confirmation, le total est la somme des enveloppes estimées.
 * Ensuite, il repart toujours du dernier solde réel et n'ajoute que les mouvements
 * plus récents. Une création/suppression de projet ne fabrique donc pas d'argent.
 */
export function estimatedGlobalBalance(
  goals: Goal[],
  snapshots: BalanceSnapshot[] | undefined
): number {
  const latest = latestBalanceSnapshot(snapshots);
  if (!latest) {
    return Math.round(goals.reduce((sum, goal) => sum + savedTotal(goal), 0) * 100) / 100;
  }
  const confirmedAt = new Date(latest.date).getTime();
  const movesSinceConfirmation = goals.reduce(
    (total, goal) =>
      total +
      goal.contributions.reduce((sum, contribution) => {
        if (new Date(contribution.date).getTime() <= confirmedAt) return sum;
        return sum + (contribution.type === 'deposit' ? contribution.amount : -contribution.amount);
      }, 0),
    0
  );
  return Math.max(0, Math.round((latest.amount + movesSinceConfirmation) * 100) / 100);
}

export function balanceCheckDue(
  goals: Goal[],
  snapshots: BalanceSnapshot[] | undefined,
  now: Date = new Date()
): boolean {
  if (!goals.length) return false;
  const latest = latestBalanceSnapshot(snapshots);
  const reference = latest
    ? new Date(latest.date)
    : new Date(Math.min(...goals.map((goal) => goalActivationDate(goal).getTime())));
  return calendarDayNumber(now) - calendarDayNumber(reference) >= BALANCE_CHECK_DAYS;
}

export function nextRebalanceReviewAt(from: Date = new Date()): Date {
  const next = new Date(from);
  next.setDate(next.getDate() + REBALANCE_REVIEW_DAYS);
  return next;
}

export function rebalanceReviewDue(
  review: RebalanceReview | undefined,
  now: Date = new Date()
): boolean {
  return Boolean(review && new Date(review.nextReviewAt) <= now);
}

export interface BalanceAllocation {
  allocations: Record<string, number>;
  unallocatedAmount: number;
}

/**
 * Répartit le solde réel selon les enveloppes estimées existantes, sans jamais
 * dépasser la cible d'un projet. Le surplus global reste non affecté.
 */
export function allocateGlobalBalance(goals: Goal[], amount: number): BalanceAllocation {
  const totalCents = Math.max(0, Math.round(amount * 100));
  const caps = new Map(goals.map((goal) => [goal.id, Math.max(0, Math.round(goal.targetAmount * 100))]));
  const allocatable = Math.min(
    totalCents,
    [...caps.values()].reduce((sum, cents) => sum + cents, 0)
  );
  const allocations = new Map(goals.map((goal) => [goal.id, 0]));
  let eligible = goals.map((goal) => goal.id);
  let remaining = allocatable;

  while (eligible.length && remaining > 0) {
    const rawWeights = eligible.map((id) => {
      const goal = goals.find((candidate) => candidate.id === id)!;
      return Math.max(0, Math.min(savedTotal(goal), goal.targetAmount));
    });
    const rawSum = rawWeights.reduce((sum, weight) => sum + weight, 0);
    const weights = rawSum > 0
      ? rawWeights
      : eligible.map((id) => caps.get(id) ?? 0);
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    if (weightSum <= 0) break;

    const cappedIds: string[] = [];
    eligible.forEach((id, index) => {
      const capLeft = (caps.get(id) ?? 0) - (allocations.get(id) ?? 0);
      const fairShare = (remaining * weights[index]) / weightSum;
      if (fairShare >= capLeft) cappedIds.push(id);
    });

    if (!cappedIds.length) {
      const raw = eligible.map((id, index) => ({
        id,
        cents: (remaining * weights[index]) / weightSum,
      }));
      const floors = raw.map((item) => ({ ...item, floor: Math.floor(item.cents) }));
      let leftover = remaining - floors.reduce((sum, item) => sum + item.floor, 0);
      floors
        .sort((a, b) => b.cents - b.floor - (a.cents - a.floor))
        .forEach((item) => {
          const extra = leftover > 0 ? 1 : 0;
          allocations.set(item.id, (allocations.get(item.id) ?? 0) + item.floor + extra);
          leftover -= extra;
        });
      remaining = 0;
      break;
    }

    for (const id of cappedIds) {
      const capLeft = (caps.get(id) ?? 0) - (allocations.get(id) ?? 0);
      allocations.set(id, (allocations.get(id) ?? 0) + capLeft);
      remaining -= capLeft;
    }
    eligible = eligible.filter((id) => !cappedIds.includes(id));
  }

  return {
    allocations: Object.fromEntries(
      [...allocations.entries()].map(([id, cents]) => [id, cents / 100])
    ),
    unallocatedAmount: (totalCents - allocatable) / 100,
  };
}

export interface GoalRebalanceProposal {
  goalId: string;
  goalName: string;
  currentTargetDate: string;
  proposedTargetDate: string;
  currentMonthly: number;
  proposedMonthly: number;
}

export interface GlobalRebalanceProposal {
  capacity: number;
  currentEffort: number;
  direction: 'accelerate' | 'relax';
  possible: boolean;
  goals: GoalRebalanceProposal[];
}

function targetDateForCapacity(
  goal: Goal,
  monthlyCapacity: number,
  now: Date,
  currencyCode: CurrencyCode | undefined
): { date: Date; monthly: number } | null {
  const remaining = remainingAmount(goal);
  if (remaining <= 0) return { date: new Date(goal.targetDate), monthly: 0 };
  if (monthlyCapacity <= 0) return null;

  /**
   * Projet à montant fixé : la capacité EST le nouveau montant, et la date s'en
   * déduit. Passer par la recherche ci-dessous donnerait une date calculée sur
   * un lissage que ce projet n'applique pas — le réajustement proposerait alors
   * une échéance que l'échéancier ne respecterait jamais.
   */
  const planned = goalPlannedMonthly(goal);
  if (planned !== null) {
    // Vers le bas : la somme des parts ne doit pas dépasser la capacité.
    const monthly = currencyCode
      ? roundProposal(monthlyCapacity, currencyCode, 'down') || monthlyCapacity
      : monthlyCapacity;
    const months = monthsForMonthly(remaining, monthly);
    let date = nextReminderAfter(goalScheduleReference(goal, now), goal.reminderDay, goalReminderHour(goal));
    for (let index = 1; index < months; index += 1) {
      date = nextReminderAfter(date, goal.reminderDay, goalReminderHour(goal));
    }
    return { date, monthly: Math.min(monthly, remaining) };
  }

  for (let months = 1; months <= 600; months += 1) {
    const amounts = plannedAmounts(remaining, months, goal.rhythm ?? 'stable', currencyCode);
    const peak = Math.max(...amounts);
    if (peak <= monthlyCapacity + 0.01) {
      let date = nextReminderAfter(goalScheduleReference(goal, now), goal.reminderDay, goalReminderHour(goal));
      for (let index = 1; index < months; index += 1) {
        date = nextReminderAfter(date, goal.reminderDay, goalReminderHour(goal));
      }
      return { date, monthly: amounts[0] };
    }
  }
  return null;
}

/** Proposition globale : la somme des parts n'excède jamais la capacité prudente. */
export function buildGlobalRebalanceProposal(
  goals: Goal[],
  budget: Budget,
  now: Date = new Date(),
  currencyCode: CurrencyCode
): GlobalRebalanceProposal {
  return buildRebalanceProposalForCapacity(goals, prudentCapacity(budget), now, currencyCode);
}

/**
 * La même proposition pour une capacité donnée : la capacité prudente du
 * budget, ou le montant que la personne met de côté chaque mois (Mon mois, D7).
 * Chaque projet guidé en cours reçoit sa part de la capacité, au prorata de
 * son mois le plus exigeant, et sa date s'en déduit.
 */
export function buildRebalanceProposalForCapacity(
  goals: Goal[],
  capacity: number,
  now: Date = new Date(),
  currencyCode: CurrencyCode
): GlobalRebalanceProposal {
  const active = goals.filter(
    (goal) => remainingAmount(goal) > 0 && goalSavingsMode(goal) === 'guided'
  );
  const currentAmounts = active.map((goal) => peakScheduledAmount(goal, now, currencyCode));
  const currentEffort = currentAmounts.reduce((sum, amount) => sum + amount, 0);
  const fallbackWeights = active.map((goal) => remainingAmount(goal));
  const weightSum = currentEffort > 0
    ? currentEffort
    : fallbackWeights.reduce((sum, amount) => sum + amount, 0);
  const goalsProposal: GoalRebalanceProposal[] = [];
  let possible = active.length === 0 || (capacity > 0 && weightSum > 0);

  active.forEach((goal, index) => {
    const weight = currentEffort > 0 ? currentAmounts[index] : fallbackWeights[index];
    const share = weightSum > 0 ? (capacity * weight) / weightSum : 0;
    const target = targetDateForCapacity(goal, share, now, currencyCode);
    if (!target) {
      possible = false;
      return;
    }
    goalsProposal.push({
      goalId: goal.id,
      goalName: goal.name,
      currentTargetDate: goal.targetDate,
      proposedTargetDate: target.date.toISOString(),
      currentMonthly: currentAmounts[index],
      proposedMonthly: target.monthly,
    });
  });

  return {
    capacity,
    currentEffort: Math.round(currentEffort * 100) / 100,
    direction: capacity >= currentEffort ? 'accelerate' : 'relax',
    possible,
    goals: goalsProposal,
  };
}
