import { CURRENCIES, DEFAULT_CURRENCY, normalizeMoney, proposalStep } from './currency';
import type { CurrencyCode } from './currency';
import {
  contributionPlan,
  goalSavingsMode,
  goalStartsInFuture,
  remainingAmount,
  suggestedAmount,
} from './plan';
import type { ContributionIntent } from './plan';
import { allocate, cycleOutcome, fromUnits, roundShares, splitDeposit, toUnits } from './split';
import type { CycleOutcome, DepositRow } from './split';
import type { Goal } from './types';

// Le pont entre les projets de MMG et le moteur de répartition (`split.ts`),
// 100 % pur : il traduit chaque projet en une ligne du moteur, puis chaque part
// en ce qu'elle fera au projet. L'écran ne calcule rien, il montre ce qui sort
// d'ici et le confirme tel quel.
//
// Ce qu'un projet apporte au moteur :
// - un projet GUIDÉ et démarré : sa prochaine échéance est « ce que le mois
//   attend » ; la part qui l'atteint note l'échéance, une part plus petite
//   reste un surplus et le rappel reste (D1) ;
// - un projet LIBRE : rien n'est attendu, il reçoit ce qui reste après les
//   échéances (la règle du « projet libre » validée le 26/12) ; la moindre part
//   note son échéance, c'est le sens du mode libre : chaque montant compte ;
// - un projet PAS ENCORE DÉMARRÉ : rien n'est dû, il pèse par son plan dans le
//   surplus, et ce qu'il reçoit est de l'avance ;
// - un projet ATTEINT ne reçoit rien et n'apparaît pas.

export type SplitKind = 'planned' | 'free' | 'upcoming';

/**
 * Où en est l'échéance que la part noterait : en retard (rappel passé non
 * noté), ce mois-ci, ou déjà couverte ce mois-ci (la part noterait la suivante
 * en avance). `none` quand rien n'est attendu (libre, pas démarré).
 */
export type DueState = 'late' | 'this_month' | 'covered' | 'none';

export interface SplitLine {
  goalId: string;
  name: string;
  category: Goal['category'];
  kind: SplitKind;
  /** Ce que l'échéance à venir attend de ce projet ; 0 quand rien n'est dû. */
  due: number;
  /** Date ISO de l'échéance qu'une part suffisante noterait. */
  dueAt?: string;
  dueState: DueState;
  /** Ce qu'il reste à atteindre : aucune part ne va au-delà. */
  remaining: number;
  part: number;
  /** Part du total, en pourcentage (les parts font 100 ensemble). */
  percent: number;
  outcome: CycleOutcome;
  /** À passer à `confirmContribution` ; absente quand rien ne part. */
  intent?: ContributionIntent;
  /** La personne a fixé cette part elle-même (0 = exclu de ce versement). */
  locked: boolean;
}

export type SplitProblem = 'nothing' | 'locks_exceed' | 'unallocated' | 'too_much';

export interface SplitPreview {
  total: number;
  lines: SplitLine[];
  /** Nul quand la somme se répartit ; sinon les parts sont toutes à zéro. */
  problem: SplitProblem | null;
  /** Ce qu'il reste à mettre de côté sur les projets qui peuvent recevoir. */
  capacity: number;
}

/** Les projets qui peuvent encore recevoir, dans l'ordre donné. */
export function splitCandidates(goals: readonly Goal[]): Goal[] {
  return goals.filter((goal) => remainingAmount(goal) > 0);
}

/** Tout ce qu'il reste à mettre de côté sur les projets qui peuvent recevoir. */
export function splitCapacity(goals: readonly Goal[]): number {
  return splitCandidates(goals).reduce((sum, goal) => sum + remainingAmount(goal), 0);
}

/**
 * Sommes proposées en un geste, par devise : des ordres de grandeur d'un
 * versement mensuel, pas les petites sommes de la fiche. La somme de ce que
 * les échéances attendent ce mois-ci s'y ajoute à l'écran.
 */
export function splitPresets(currencyCode: CurrencyCode): number[] {
  return currencyCode === 'XAF' || currencyCode === 'XOF'
    ? [1000, 5000, 10000, 30000]
    : [20, 100, 200, 300];
}

function kindOf(goal: Goal, now: Date): SplitKind {
  if (goalSavingsMode(goal) === 'free') return 'free';
  if (goalStartsInFuture(goal, now)) return 'upcoming';
  return 'planned';
}

function dueStateOf(kind: SplitKind, dueAt: string | undefined, now: Date): DueState {
  if (kind !== 'planned' || !dueAt) return 'none';
  const at = new Date(dueAt);
  if (at <= now) return 'late';
  if (at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth()) return 'this_month';
  return 'covered';
}

/**
 * Répartit `total` entre les projets et dit, pour chacun, ce que sa part fera.
 * `locks` : les parts fixées par la personne, par identifiant de projet.
 */
export function previewSplit(
  goals: readonly Goal[],
  total: number,
  locks: Readonly<Record<string, number>> = {},
  currencyCode: CurrencyCode = DEFAULT_CURRENCY,
  now: Date = new Date()
): SplitPreview {
  const decimals = (CURRENCIES[currencyCode] ?? CURRENCIES[DEFAULT_CURRENCY]).decimals;
  const units = (amount: number) => toUnits(normalizeMoney(amount, currencyCode), decimals);
  const money = (value: number) => normalizeMoney(fromUnits(value, decimals), currencyCode);
  const totalUnits = units(total);

  const candidates = splitCandidates(goals).map((goal) => {
    const kind = kindOf(goal, now);
    const cap = units(remainingAmount(goal));
    // Un projet libre n'a pas de mensualité : son plan vaut 0 et le moteur le
    // sert avec ce qui reste. Un projet pas démarré pèse par son plan, mais rien
    // n'est dû : son `outstanding` est 0.
    const plan = kind === 'free' ? 0 : units(suggestedAmount(goal, now, currencyCode));
    const lock = locks[goal.id];
    const row: DepositRow = {
      plan,
      outstanding: kind === 'planned' ? undefined : 0,
      cap,
      lock: lock === undefined ? null : Math.min(units(lock), cap),
    };
    const due = kind === 'planned' ? Math.min(plan, cap) : 0;
    const dueAt = kind === 'upcoming' ? undefined : contributionPlan(goal, 'settle_current', now).cycleAnchorAt;
    return { goal, kind, row, due, cap, dueAt, locked: lock !== undefined };
  });

  const capacity = candidates.reduce((sum, c) => sum + c.cap, 0);
  const lockedUnits = candidates.reduce((sum, c) => sum + (c.row.lock ?? 0), 0);
  const freeCapacity = candidates.reduce((sum, c) => sum + (c.row.lock === null ? c.cap : 0), 0);
  let problem: SplitProblem | null = null;
  if (!candidates.length || totalUnits <= 0) problem = 'nothing';
  else if (lockedUnits > totalUnits) problem = 'locks_exceed';
  else if (candidates.every((c) => c.row.lock !== null) && lockedUnits < totalUnits) problem = 'unallocated';
  else if (lockedUnits + freeCapacity < totalUnits) problem = 'too_much';

  const exact = problem ? null : splitDeposit(totalUnits, candidates.map((c) => c.row));
  if (!problem && !exact) problem = 'too_much';
  // Des parts rondes dans la devise, à l'unité de la plus petite part calculée.
  const computed = exact?.filter((part, i) => part > 0 && !candidates[i].locked) ?? [];
  const parts =
    exact && computed.length
      ? roundShares(
          candidates.map((c, i) => ({ part: exact[i], cap: c.cap, locked: c.locked, due: c.due })),
          units(proposalStep(money(Math.min(...computed)), currencyCode))
        )
      : exact;
  const percents = parts && totalUnits > 0 ? allocate(10000, parts, parts.map(() => 10000)) : null;

  const lines: SplitLine[] = candidates.map((c, i) => {
    const partUnits = parts?.[i] ?? 0;
    // Mode libre : la moindre part note l'échéance. Une part FIXÉE par la
    // personne sur un projet guidé aussi, même plus petite que l'échéance :
    // elle l'a choisie, c'est le geste de la fiche (« n'importe quel montant
    // rattaché à un cycle le solde »). D1 ne vaut que pour une part calculée
    // par le moteur (approuvé par Patrick le 26/12/2026).
    const chosen = c.kind === 'free' || (c.locked && c.kind === 'planned');
    const outcome: CycleOutcome = chosen
      ? partUnits > 0
        ? 'settle'
        : 'none'
      : cycleOutcome(partUnits, c.due);
    const intent: ContributionIntent | undefined =
      outcome === 'settle' ? 'settle_current' : outcome === 'surplus' ? 'keep_surplus' : undefined;
    return {
      goalId: c.goal.id,
      name: c.goal.name,
      category: c.goal.category,
      kind: c.kind,
      due: money(c.due),
      dueAt: c.dueAt,
      dueState: dueStateOf(c.kind, c.dueAt, now),
      remaining: money(c.cap),
      part: money(partUnits),
      percent: percents ? percents[i] / 100 : 0,
      outcome,
      intent,
      locked: c.locked,
    };
  });

  return { total: money(totalUnits), lines, problem, capacity: money(capacity) };
}

/** Ce que les échéances attendent ce mois-ci, en retard compris : la somme « du mois ». */
export function monthDues(lines: readonly SplitLine[]): number {
  return lines.reduce(
    (sum, line) => sum + (line.dueState === 'late' || line.dueState === 'this_month' ? line.due : 0),
    0
  );
}

/** La règle du calcul, dite en une phrase selon les projets présents. */
export function splitExplanation(lines: readonly SplitLine[], custom: boolean): string {
  if (custom) {
    return "Fixe une somme ou décoche un projet pour l'exclure. Les autres parts s'ajustent. Une somme que tu fixes note son échéance, même plus petite.";
  }
  if (!lines.length) return '';
  if (lines.every((line) => line.kind === 'free')) {
    return 'À parts égales entre les projets libres, dans la limite de leurs objectifs.';
  }
  if (lines.some((line) => line.kind === 'free')) {
    return "D'abord ce que chaque échéance attend ce mois-ci. Le reste va aux projets libres.";
  }
  if (lines.some((line) => line.dueState === 'late' || line.dueState === 'this_month')) {
    return 'Les parts suivent ce que chaque échéance attend ce mois-ci.';
  }
  return 'Ce mois est couvert. Le complément suit les mensualités.';
}
