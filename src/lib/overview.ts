import {
  goalSavingsMode,
  goalStartsInFuture,
  oldestUnsettledDebt,
  prudentCapacity,
  remainingAmount,
  reminderAtForCycle,
  savedTotal,
  suggestedAmount,
} from './plan';
import { balanceMoves, undoableBalance, withoutBalance } from './balance';
import type { CurrencyCode } from './currency';
import type { BalanceSnapshot, Budget, Goal } from './types';

// Ce que l'écran d'ensemble (« Mes projets ») lit, 100 % pur : le total mis de
// côté, ce que les projets attendent par mois, ce qui a été ajouté ce mois-ci,
// l'état de chaque projet en une ligne, et les derniers gestes tous projets
// confondus. Décision de Patrick du 26/12/2026 : l'écran d'ensemble prend la
// forme de la maquette V02 (total des avoirs en tête, une ligne par projet,
// dernières opérations), la fiche reste l'endroit du détail.

export function sameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/**
 * Ce qui a été mis de côté sur ce projet pendant le mois de `now`. Les retraits
 * ne comptent pas, ni une somme reprise d'un projet supprimé : elle était déjà
 * de côté.
 */
export function monthDeposits(goal: Goal, now: Date = new Date()): number {
  return goal.contributions.reduce(
    (sum, c) =>
      sum +
      (c.type === 'deposit' && c.carriedFrom === undefined && sameMonth(new Date(c.date), now)
        ? c.amount
        : 0),
    0
  );
}

export function monthAdded(goals: readonly Goal[], now: Date = new Date()): number {
  return goals.reduce((sum, goal) => sum + monthDeposits(goal, now), 0);
}

export function totalSaved(goals: readonly Goal[]): number {
  return goals.reduce((sum, goal) => sum + savedTotal(goal), 0);
}

/**
 * Ce que les projets guidés et démarrés attendent par mois, ensemble. Un projet
 * libre n'attend rien ; un projet atteint ou pas encore démarré non plus.
 */
export function expectedPerMonth(
  goals: readonly Goal[],
  now: Date = new Date(),
  currencyCode: CurrencyCode
): number {
  return goals.reduce((sum, goal) => {
    if (remainingAmount(goal) <= 0) return sum;
    if (goalStartsInFuture(goal, now)) return sum;
    if (goalSavingsMode(goal) === 'free') return sum;
    return sum + suggestedAmount(goal, now, currencyCode);
  }, 0);
}

/**
 * Ce que chaque projet attend ce mois-ci, pour la page « Mon budget » : la
 * ligne par projet derrière le total de `expectedPerMonth`, avec les mêmes
 * règles (un projet libre n'attend rien, un projet atteint ou pas encore
 * démarré non plus), pour que la somme des lignes soit le total.
 */
export type MonthlyRow =
  | { id: string; name: string; kind: 'expected'; amount: number }
  | { id: string; name: string; kind: 'free' }
  | { id: string; name: string; kind: 'upcoming'; at: string }
  | { id: string; name: string; kind: 'reached' };

export function monthlyRows(
  goals: readonly Goal[],
  now: Date = new Date(),
  currencyCode: CurrencyCode
): MonthlyRow[] {
  return goals.map((goal) => {
    const head = { id: goal.id, name: goal.name };
    if (remainingAmount(goal) <= 0) return { ...head, kind: 'reached' };
    if (goalStartsInFuture(goal, now)) {
      return { ...head, kind: 'upcoming', at: goal.startDate ?? goal.nextReminderAt };
    }
    if (goalSavingsMode(goal) === 'free') return { ...head, kind: 'free' };
    return { ...head, kind: 'expected', amount: suggestedAmount(goal, now, currencyCode) };
  });
}

/** L'échéance du mois de `now` est-elle notée ? (Les cycles notés restent en mémoire.) */
export type BudgetLine =
  | { kind: 'margin'; amount: number }
  | { kind: 'exact' }
  | { kind: 'over'; amount: number };

/**
 * La ligne budget du bandeau (maquette V02) : ce qui reste chaque mois une
 * fois les projets servis, mesuré contre la capacité prudente, celle du
 * diagnostic « Confortable » et de l'écran du budget. Rien sans budget
 * estimé, rien quand aucun projet n'attend de mensualité : la ligne ne parle
 * que quand elle compare quelque chose.
 */
export function budgetLine(
  goals: readonly Goal[],
  budget: Budget | undefined,
  now: Date = new Date(),
  currencyCode: CurrencyCode
): BudgetLine | null {
  if (!budget) return null;
  const expected = expectedPerMonth(goals, now, currencyCode);
  if (expected <= 0) return null;
  const gap = Math.round((prudentCapacity(budget) - expected) * 100) / 100;
  if (gap > 0) return { kind: 'margin', amount: gap };
  if (gap === 0) return { kind: 'exact' };
  return { kind: 'over', amount: -gap };
}

/**
 * La ligne « Mon mois » (D7) : le montant que la personne met de côté chaque
 * mois, comparé à ce que ses projets attendent. Elle prend la place de la
 * ligne budget quand le montant est fixé : c'est son chiffre à elle, pas une
 * capacité calculée.
 */
export type MonthlyLine =
  | { kind: 'margin'; monthly: number; amount: number }
  | { kind: 'exact'; monthly: number }
  | { kind: 'over'; monthly: number; amount: number }
  /** Aucun projet n'attend de mensualité : le montant est là, sans comparaison. */
  | { kind: 'idle'; monthly: number };

export function monthlyLine(
  goals: readonly Goal[],
  monthlyAmount: number | undefined,
  now: Date = new Date(),
  currencyCode: CurrencyCode
): MonthlyLine | null {
  if (!(monthlyAmount !== undefined && monthlyAmount > 0)) return null;
  const expected = expectedPerMonth(goals, now, currencyCode);
  if (expected <= 0) return { kind: 'idle', monthly: monthlyAmount };
  const gap = Math.round((monthlyAmount - expected) * 100) / 100;
  if (gap > 0) return { kind: 'margin', monthly: monthlyAmount, amount: gap };
  if (gap === 0) return { kind: 'exact', monthly: monthlyAmount };
  return { kind: 'over', monthly: monthlyAmount, amount: -gap };
}

export function monthNoted(goal: Goal, now: Date = new Date()): boolean {
  return (goal.reminderCycles ?? []).some(
    (cycle) => Boolean(cycle.settledAt) && sameMonth(new Date(cycle.anchorAt), now)
  );
}

export type OverviewStatus =
  | { kind: 'reached' }
  | { kind: 'upcoming'; at: string }
  | { kind: 'free'; added: number }
  /** Un rappel passé attend toujours : il prime sur tout le reste. */
  | { kind: 'pending'; at: string; due: number }
  | { kind: 'noted'; added: number }
  | { kind: 'planned'; at: string; due: number };

/** L'état d'un projet en une ligne, du plus pressant au plus calme. */
export function overviewStatus(
  goal: Goal,
  now: Date = new Date(),
  currencyCode: CurrencyCode
): OverviewStatus {
  if (remainingAmount(goal) <= 0) return { kind: 'reached' };
  if (goalStartsInFuture(goal, now)) {
    return { kind: 'upcoming', at: goal.startDate ?? goal.nextReminderAt };
  }
  const added = monthDeposits(goal, now);
  if (goalSavingsMode(goal) === 'free') return { kind: 'free', added };
  const debt = oldestUnsettledDebt(goal, now);
  if (debt) {
    return { kind: 'pending', at: reminderAtForCycle(debt).toISOString(), due: suggestedAmount(goal, now, currencyCode) };
  }
  if (monthNoted(goal, now)) return { kind: 'noted', added };
  return { kind: 'planned', at: goal.nextReminderAt, due: suggestedAmount(goal, now, currencyCode) };
}

export interface GesturePart {
  goalId: string;
  name: string;
  amount: number;
  /** Pour un solde réel seulement : ce que le projet avait avant. */
  before?: number;
}

/**
 * Un geste : un versement sur un projet, un versement réparti, un imprévu, ou un
 * solde réel confirmé (28/12/2026 : il changeait tout sans laisser de trace).
 */
export interface Gesture {
  /** Le `splitId` du geste réparti, l'identifiant de la contribution, ou celui du solde. */
  key: string;
  kind: 'deposit' | 'withdrawal' | 'balance';
  date: string;
  /** Pour un solde réel : le nouveau solde. */
  amount: number;
  /** Pour un solde réel : l'ancien, quand on le connaît encore. */
  before?: number;
  parts: GesturePart[];
  /** Le projet supprimé dont vient la somme, quand ce n'est pas un versement. */
  carriedFrom?: string;
  /** La petite note d'un imprévu, quand la personne en a laissé une. */
  note?: string;
}

/** Les derniers gestes, tous projets confondus, du plus récent au plus ancien. */
export function recentGestures(
  goals: readonly Goal[],
  limit: number = 3,
  snapshots: readonly BalanceSnapshot[] = []
): Gesture[] {
  const byKey = new Map<string, Gesture>();
  for (const goal of goals) {
    for (const c of goal.contributions) {
      const key = c.splitId ?? c.id;
      const part: GesturePart = { goalId: goal.id, name: goal.name, amount: c.amount };
      const known = byKey.get(key);
      if (known) {
        known.amount += c.amount;
        known.parts.push(part);
        if (new Date(c.date) < new Date(known.date)) known.date = c.date;
      } else {
        byKey.set(key, {
          key,
          kind: c.type,
          date: c.date,
          amount: c.amount,
          parts: [part],
          ...(c.carriedFrom !== undefined ? { carriedFrom: c.carriedFrom } : {}),
          ...(c.type === 'withdrawal' && c.note ? { note: c.note } : {}),
        });
      }
    }
  }
  const balances = balanceMoves(goals, snapshots)
    .filter((move) => move.parts.length > 0)
    .map(
      (move): Gesture => ({
        key: move.id,
        kind: 'balance',
        date: move.date,
        amount: move.after,
        ...(move.before === null ? {} : { before: move.before }),
        parts: move.parts.map((part) => ({
          goalId: part.goalId,
          name: part.name,
          amount: part.after,
          before: part.before,
        })),
      })
    );
  return [...byKey.values(), ...balances]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, Math.max(0, limit));
}

/** Le titre d'une somme reprise d'un projet supprimé. */
export function carriedTitle(name: string): string {
  return `Repris de « ${name} »`;
}

/** Le titre d'un geste, le même sur l'ensemble et dans l'historique. */
export function gestureTitle(gesture: Gesture): string {
  if (gesture.kind === 'balance') return 'Solde réel';
  if (gesture.kind === 'withdrawal') return 'Imprévu';
  if (gesture.carriedFrom !== undefined) return carriedTitle(gesture.carriedFrom);
  return gesture.parts.length > 1 ? 'Versement réparti' : 'Versement';
}

/**
 * Ce geste a-t-il changé le régime d'un projet (un imprévu avec « Garder la
 * date », « Garder la mensualité » ou un autre montant) ? Le dialogue
 * d'annulation le dit alors : les rythmes reviennent aussi.
 */
export function gestureChangesPlan(
  goals: readonly Goal[],
  key: string,
  snapshots: readonly BalanceSnapshot[] = []
): boolean {
  const undone = withoutBalance(goals, snapshots, key);
  if (undone) {
    return undone.goals.some(
      (goal, i) =>
        goal.targetDate !== goals[i].targetDate || goal.plannedMonthly !== goals[i].plannedMonthly
    );
  }
  return goals.some((goal) =>
    goal.contributions.some((c) => (c.splitId ?? c.id) === key && c.planChange !== undefined)
  );
}

/**
 * Tous les gestes, du plus récent au plus ancien ; limités à ceux qui servent
 * un projet quand on en donne un (un geste réparti y figure en entier, avec
 * toutes ses parts : c'est lui qu'on annule, pas une part).
 */
export function allGestures(
  goals: readonly Goal[],
  goalId?: string,
  snapshots: readonly BalanceSnapshot[] = []
): Gesture[] {
  const gestures = recentGestures(goals, Number.MAX_SAFE_INTEGER, snapshots);
  if (!goalId) return gestures;
  return gestures.filter((gesture) => gesture.parts.some((part) => part.goalId === goalId));
}

export interface GestureMonth {
  /** `AAAA-MM`, pour la clé de rendu. */
  key: string;
  /** La date du premier geste du mois, pour le libellé. */
  date: string;
  gestures: Gesture[];
}

/** Les gestes regroupés par mois, dans l'ordre reçu. */
export function gesturesByMonth(gestures: readonly Gesture[]): GestureMonth[] {
  const months: GestureMonth[] = [];
  for (const gesture of gestures) {
    const d = new Date(gesture.date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const last = months[months.length - 1];
    if (last && last.key === key) last.gestures.push(gesture);
    else months.push({ key, date: gesture.date, gestures: [gesture] });
  }
  return months;
}

/**
 * Un geste s'annule tant qu'aucun solde réel confirmé depuis ne l'a absorbé :
 * `savedTotal` ignore déjà ce qui est daté d'avant la confirmation, l'annuler
 * ne changerait plus rien au solde et ferait mentir l'historique. Un geste
 * réparti se regarde projet par projet : une seule part absorbée le bloque.
 */
export function gestureUndoable(
  goals: readonly Goal[],
  gesture: Gesture,
  snapshots: readonly BalanceSnapshot[] = []
): boolean {
  if (gesture.kind === 'balance') return undoableBalance(goals, snapshots)?.id === gesture.key;
  const when = new Date(gesture.date).getTime();
  return gesture.parts.every((part) => {
    const goal = goals.find((g) => g.id === part.goalId);
    if (!goal?.balanceConfirmedAt) return true;
    return when > new Date(goal.balanceConfirmedAt).getTime();
  });
}

/**
 * Ce geste est bloqué par un solde réel, mais annuler ce solde le débloquerait : la
 * ligne peut alors dire quoi faire, au lieu de fermer la porte.
 */
export function freedByBalanceUndo(
  goals: readonly Goal[],
  gesture: Gesture,
  snapshots: readonly BalanceSnapshot[]
): boolean {
  const latest = undoableBalance(goals, snapshots);
  if (!latest || gesture.kind === 'balance') return false;
  const undone = withoutBalance(goals, snapshots, latest.id);
  return undone !== null && gestureUndoable(undone.goals, gesture);
}

/** Le total mis de côté si ce geste n'avait pas existé : ce que dit « Annuler ». */
export function totalWithoutGesture(
  goals: readonly Goal[],
  key: string,
  snapshots: readonly BalanceSnapshot[] = []
): number {
  const undone = withoutBalance(goals, snapshots, key);
  if (undone) return totalSaved(undone.goals);
  return totalSaved(
    goals.map((goal) => ({
      ...goal,
      contributions: goal.contributions.filter((c) => (c.splitId ?? c.id) !== key),
    }))
  );
}
