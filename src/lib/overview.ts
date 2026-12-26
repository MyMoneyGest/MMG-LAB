import {
  goalSavingsMode,
  goalStartsInFuture,
  oldestUnsettledDebt,
  remainingAmount,
  reminderAtForCycle,
  savedTotal,
  suggestedAmount,
} from './plan';
import type { Goal } from './types';

// Ce que l'écran d'ensemble (« Mes projets ») lit, 100 % pur : le total mis de
// côté, ce que les projets attendent par mois, ce qui a été ajouté ce mois-ci,
// l'état de chaque projet en une ligne, et les derniers gestes tous projets
// confondus. Décision de Patrick du 26/12/2026 : l'écran d'ensemble prend la
// forme de la maquette V02 (total des avoirs en tête, une ligne par projet,
// dernières opérations), la fiche reste l'endroit du détail.

export function sameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/** Ce qui a été mis de côté sur ce projet pendant le mois de `now` (les retraits ne comptent pas). */
export function monthDeposits(goal: Goal, now: Date = new Date()): number {
  return goal.contributions.reduce(
    (sum, c) => sum + (c.type === 'deposit' && sameMonth(new Date(c.date), now) ? c.amount : 0),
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
export function expectedPerMonth(goals: readonly Goal[], now: Date = new Date()): number {
  return goals.reduce((sum, goal) => {
    if (remainingAmount(goal) <= 0) return sum;
    if (goalStartsInFuture(goal, now)) return sum;
    if (goalSavingsMode(goal) === 'free') return sum;
    return sum + suggestedAmount(goal, now);
  }, 0);
}

/** L'échéance du mois de `now` est-elle notée ? (Les cycles notés restent en mémoire.) */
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
export function overviewStatus(goal: Goal, now: Date = new Date()): OverviewStatus {
  if (remainingAmount(goal) <= 0) return { kind: 'reached' };
  if (goalStartsInFuture(goal, now)) {
    return { kind: 'upcoming', at: goal.startDate ?? goal.nextReminderAt };
  }
  const added = monthDeposits(goal, now);
  if (goalSavingsMode(goal) === 'free') return { kind: 'free', added };
  const debt = oldestUnsettledDebt(goal, now);
  if (debt) {
    return { kind: 'pending', at: reminderAtForCycle(debt).toISOString(), due: suggestedAmount(goal, now) };
  }
  if (monthNoted(goal, now)) return { kind: 'noted', added };
  return { kind: 'planned', at: goal.nextReminderAt, due: suggestedAmount(goal, now) };
}

export interface GesturePart {
  goalId: string;
  name: string;
  amount: number;
}

/** Un geste : un versement sur un projet, un versement réparti, ou un imprévu. */
export interface Gesture {
  /** Le `splitId` du geste réparti, sinon l'identifiant de la contribution. */
  key: string;
  kind: 'deposit' | 'withdrawal';
  date: string;
  amount: number;
  parts: GesturePart[];
}

/** Les derniers gestes, tous projets confondus, du plus récent au plus ancien. */
export function recentGestures(goals: readonly Goal[], limit: number = 3): Gesture[] {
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
        byKey.set(key, { key, kind: c.type, date: c.date, amount: c.amount, parts: [part] });
      }
    }
  }
  return [...byKey.values()]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, Math.max(0, limit));
}
