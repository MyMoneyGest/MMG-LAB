import { CURRENCIES, DEFAULT_CURRENCY, normalizeMoney } from './currency';
import type { CurrencyCode } from './currency';
import {
  CLOSE_CONTRIBUTION_DAYS,
  goalPlannedMonthly,
  goalSavingsMode,
  projectedEndDate,
  remainingAmount,
  savedTotal,
  suggestedAmount,
} from './plan';
import { fromUnits, splitWithdrawal, toUnits } from './split';
import type { Goal } from './types';

// Le pont entre les projets et le moteur pour un IMPRÉVU (lot F, 26/12/2026) :
// une dépense déjà faite, prise sur l'argent mis de côté. 100 % pur, comme
// `split-goals.ts` : il traduit chaque projet en une ligne du moteur, puis dit
// ce que la part fera au rythme du projet. L'écran montre et confirme.
//
// La règle de répartition est celle de la V02 validée par Patrick : au prorata
// de ce que chaque projet a de côté, l'encours servant de poids et de plafond ;
// une somme fixée ou « Tout ici » par projet.
//
// L'effet sur le rythme suit le RÉGIME du projet (D3, recommandation de la
// revue) : à montant fixé, le montant tient et la date recule ; classique, la
// date tient et la mensualité monte ; libre, rien à ajuster. Rien n'est changé
// dans le projet : ces conséquences sont celles que `plan.ts` tire déjà d'un
// retrait. Changer de régime reste le geste d'« Ajuster », sur la fiche.

export interface WithdrawLine {
  goalId: string;
  name: string;
  category: Goal['category'];
  /** Ce que le projet a de côté : aucune part ne va au-delà. */
  saved: number;
  part: number;
  /** Ce qu'il restera de côté après la part. */
  after: number;
  /** Part du total, en pourcentage (les parts font 100 ensemble). */
  percent: number;
  /** La personne a fixé cette part elle-même (0 = préservé). */
  locked: boolean;
  effect: WithdrawEffect;
}

/** Ce qu'une part fait au rythme de son projet, selon son régime. */
export type WithdrawEffect =
  | { kind: 'none' }
  | { kind: 'free' }
  /** L'objectif reste atteint malgré la part. */
  | { kind: 'reached' }
  /** Montant fixé : le montant tient, la date d'arrivée recule. */
  | { kind: 'fixed'; monthly: number; endBefore: string; endAfter: string; reopened: boolean }
  /** Classique : la date tient, la mensualité monte. */
  | { kind: 'classic'; monthlyBefore: number; monthlyAfter: number; end: string; reopened: boolean }
  /** Classique dont la date cible est passée : plus d'échéancier, à ajuster. */
  | { kind: 'past_due'; remaining: number; reopened: boolean };

export type WithdrawProblem = 'nothing' | 'locks_exceed' | 'unallocated' | 'too_much';

export interface WithdrawPreview {
  total: number;
  lines: WithdrawLine[];
  /** Nul quand la somme se répartit ; sinon les parts sont toutes à zéro. */
  problem: WithdrawProblem | null;
  /** Tout ce qui est de côté sur les projets présents. */
  capacity: number;
}

/** Les projets qui ont quelque chose de côté, dans l'ordre donné. */
export function withdrawCandidates(goals: readonly Goal[]): Goal[] {
  return goals.filter((goal) => savedTotal(goal) > 0);
}

/** Tout ce qui est de côté sur les projets qui ont quelque chose. */
export function withdrawCapacity(goals: readonly Goal[]): number {
  return withdrawCandidates(goals).reduce((sum, goal) => sum + savedTotal(goal), 0);
}

/** Sommes proposées en un geste, par devise : des ordres de grandeur d'une dépense. */
export function withdrawPresets(currencyCode: CurrencyCode): number[] {
  return currencyCode === 'XAF' || currencyCode === 'XOF'
    ? [5000, 10000, 20000, 50000]
    : [20, 50, 100, 200];
}

/** Le projet tel qu'il serait après la part, pour relire ses conséquences avec `plan.ts`. */
function afterWithdrawal(goal: Goal, part: number, now: Date): Goal {
  return {
    ...goal,
    contributions: [
      ...goal.contributions,
      { id: 'preview', type: 'withdrawal', amount: part, date: now.toISOString() },
    ],
  };
}

function sameCalendarMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/**
 * Ce qu'une part fait au rythme de ce projet. Rien n'est inventé : on relit le
 * projet comme `plan.ts` le relira une fois la part notée.
 */
export function withdrawalEffect(goal: Goal, part: number, now: Date = new Date()): WithdrawEffect {
  if (!(part > 0)) return { kind: 'none' };
  const after = afterWithdrawal(goal, part, now);
  if (remainingAmount(after) <= 0) return { kind: 'reached' };
  if (goalSavingsMode(goal) === 'free') return { kind: 'free' };
  const reopened = remainingAmount(goal) <= 0;
  const monthly = goalPlannedMonthly(goal);
  if (monthly !== null) {
    return {
      kind: 'fixed',
      monthly,
      endBefore: projectedEndDate(goal, now).toISOString(),
      endAfter: projectedEndDate(after, now).toISOString(),
      reopened,
    };
  }
  const target = new Date(goal.targetDate);
  if (target < now && !sameCalendarMonth(target, now)) {
    return { kind: 'past_due', remaining: remainingAmount(after), reopened };
  }
  return {
    kind: 'classic',
    monthlyBefore: suggestedAmount(goal, now),
    monthlyAfter: suggestedAmount(after, now),
    end: goal.targetDate,
    reopened,
  };
}

/**
 * Répartit l'imprévu `total` entre les projets et dit, pour chacun, ce que sa
 * part fera. `locks` : les parts fixées par la personne, par identifiant de
 * projet (0 = préservé).
 */
export function previewWithdrawal(
  goals: readonly Goal[],
  total: number,
  locks: Readonly<Record<string, number>> = {},
  currencyCode: CurrencyCode = DEFAULT_CURRENCY,
  now: Date = new Date()
): WithdrawPreview {
  const decimals = (CURRENCIES[currencyCode] ?? CURRENCIES[DEFAULT_CURRENCY]).decimals;
  const units = (amount: number) => toUnits(normalizeMoney(amount, currencyCode), decimals);
  const money = (value: number) => normalizeMoney(fromUnits(value, decimals), currencyCode);
  const totalUnits = units(total);

  const candidates = withdrawCandidates(goals).map((goal) => {
    const cap = units(savedTotal(goal));
    const lock = locks[goal.id];
    return {
      goal,
      cap,
      // Une part fixée au-delà de ce qui est de côté est ramenée à ce qui l'est.
      lock: lock === undefined ? null : Math.min(units(lock), cap),
      locked: lock !== undefined,
    };
  });

  const capacity = candidates.reduce((sum, c) => sum + c.cap, 0);
  const lockedUnits = candidates.reduce((sum, c) => sum + (c.lock ?? 0), 0);
  const freeCapacity = candidates.reduce((sum, c) => sum + (c.lock === null ? c.cap : 0), 0);
  let problem: WithdrawProblem | null = null;
  if (!candidates.length || totalUnits <= 0) problem = 'nothing';
  else if (lockedUnits > totalUnits) problem = 'locks_exceed';
  else if (candidates.every((c) => c.lock !== null) && lockedUnits < totalUnits) problem = 'unallocated';
  else if (lockedUnits + freeCapacity < totalUnits) problem = 'too_much';

  const parts = problem
    ? null
    : splitWithdrawal(
        totalUnits,
        candidates.map((c) => c.cap),
        candidates.map((c) => c.lock)
      );
  if (!problem && !parts) problem = 'too_much';
  const percents = parts && totalUnits > 0 ? percentsOf(parts) : null;

  const lines: WithdrawLine[] = candidates.map((c, i) => {
    const partUnits = parts?.[i] ?? 0;
    const part = money(partUnits);
    return {
      goalId: c.goal.id,
      name: c.goal.name,
      category: c.goal.category,
      saved: money(c.cap),
      part,
      after: money(c.cap - partUnits),
      percent: percents ? percents[i] : 0,
      locked: c.locked,
      effect: withdrawalEffect(c.goal, part, now),
    };
  });

  return { total: money(totalUnits), lines, problem, capacity: money(capacity) };
}

/** Les parts en pourcentage du total, au centième, qui font 100 ensemble. */
function percentsOf(parts: readonly number[]): number[] {
  const total = parts.reduce((sum, part) => sum + part, 0);
  if (total <= 0) return parts.map(() => 0);
  const raw = parts.map((part) => (part * 10000) / total);
  const floored = raw.map(Math.floor);
  let rest = 10000 - floored.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; rest > 0 && order.length; i += 1, rest -= 1) {
    floored[order[i % order.length].index] += 1;
  }
  return floored.map((value) => value / 100);
}

/** La règle du calcul, dite en une phrase. */
export function withdrawExplanation(custom: boolean): string {
  return custom
    ? 'Indique une somme par projet, ou « Tout ici » pour tout prendre sur un seul.'
    : 'Les parts suivent ce que chaque projet a de côté. Décoche un projet pour le préserver.';
}

/**
 * Garde-fou D4 : un solde réel confirmé il y a peu tient peut-être déjà compte
 * de cette dépense. On rend la date de la confirmation la plus récente parmi
 * les projets servis, quand elle date de moins de `CLOSE_CONTRIBUTION_DAYS`
 * jours ; l'écran le dit, sans bloquer : c'est la personne qui sait.
 */
export function recentBalanceConfirmation(
  goals: readonly Goal[],
  lines: readonly WithdrawLine[],
  now: Date = new Date()
): string | null {
  const served = new Set(lines.filter((line) => line.part > 0).map((line) => line.goalId));
  const horizon = now.getTime() - CLOSE_CONTRIBUTION_DAYS * 24 * 60 * 60 * 1000;
  let latest: string | null = null;
  for (const goal of goals) {
    if (!served.has(goal.id) || !goal.balanceConfirmedAt) continue;
    const at = new Date(goal.balanceConfirmedAt).getTime();
    if (Number.isNaN(at) || at < horizon || at > now.getTime()) continue;
    if (!latest || at > new Date(latest).getTime()) latest = goal.balanceConfirmedAt;
  }
  return latest;
}
