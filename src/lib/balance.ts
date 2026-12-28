import { CURRENCIES, DEFAULT_CURRENCY, normalizeMoney, proposalStep } from './currency';
import type { CurrencyCode } from './currency';
import { latestBalanceSnapshot, savedTotal } from './plan';
import { NO_CAP, allocate, fromUnits, roundShares, toUnits } from './split';
import type { BalanceSnapshot, Goal } from './types';

// Le solde réel, 100 % pur (Patrick, 28/12/2026) : « l'objectif ne devrait pas
// changer, c'est juste le solde qui change ». Un solde confirmé remplace ce que MMG
// comptait, jamais ce que la personne avait prévu ; au-delà de l'objectif, l'argent
// reste compté et l'écran le dit.
//
// Avec plusieurs projets, la base est le DERNIER montant connu de chacun, pas celui
// de la création : chaque part suit ce que le projet a déjà. Ce qui dépasse un
// objectif ne part jamais ailleurs sans le demander (« on lui impose rien »).

/** Ce que devient l'argent qui dépasse un objectif : il reste là, ou il aide les autres. */
export type SurplusChoice = 'keep' | 'share';

/** À partir de là, un écart ressemble à une faute de frappe : on demande. */
const GAP_TIMES = 3;

const decimalsOf = (code: CurrencyCode) => (CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY]).decimals;

/** La nouvelle part de chaque projet. Leur somme est toujours le solde saisi. */
export function splitBalance(
  goals: readonly Goal[],
  amount: number,
  surplus: SurplusChoice,
  currencyCode: CurrencyCode
): Record<string, number> {
  const decimals = decimalsOf(currencyCode);
  const units = (value: number) => toUnits(value, decimals);
  const total = units(Math.max(0, amount));
  const saved = goals.map((goal) => units(savedTotal(goal)));
  const targets = goals.map((goal) => units(Math.max(0, goal.targetAmount)));
  const none = goals.map(() => NO_CAP);
  /** Des parts rondes en FCFA, comme partout où l'app propose un montant. */
  const rounded = (shares: { part: number; cap: number; locked: boolean }[]) => {
    const free = shares.filter((share) => !share.locked && share.part > 0).map((share) => share.part);
    if (free.length < 2) return shares.map((share) => share.part);
    const step = units(proposalStep(normalizeMoney(fromUnits(Math.min(...free), decimals), currencyCode), currencyCode));
    return roundShares(shares, step);
  };

  let shares: number[];
  if (total === saved.reduce((sum, value) => sum + value, 0)) {
    shares = saved;
  } else {
    // Rien de côté nulle part : il ne reste que les objectifs pour se repérer.
    const weights = saved.some((value) => value > 0) ? saved : targets;
    const exact = allocate(total, weights, none) ?? saved;
    shares = rounded(exact.map((part) => ({ part, cap: NO_CAP, locked: false })));
  }

  if (surplus === 'share') {
    const extra = shares.map((part, i) => Math.max(0, part - targets[i]));
    const missing = shares.map((part, i) => Math.max(0, targets[i] - part));
    const pool = extra.reduce((sum, value) => sum + value, 0);
    const need = missing.reduce((sum, value) => sum + value, 0);
    const given = allocate(Math.min(pool, need), missing, missing);
    const left = allocate(pool - Math.min(pool, need), extra, none);
    if (pool > 0 && need > 0 && given && left) {
      const moved = shares.map((part, i) => ({
        part: extra[i] > 0 ? targets[i] + left[i] : part + given[i],
        cap: extra[i] > 0 ? NO_CAP : targets[i],
        locked: extra[i] > 0,
      }));
      shares = pool < need ? rounded(moved) : moved.map((share) => share.part);
    }
  }
  return Object.fromEntries(goals.map((goal, i) => [goal.id, fromUnits(shares[i], decimals)]));
}

export interface BalanceReview {
  estimated: number;
  amount: number;
  /** L'écart qui ressemble à une faute de frappe, sinon rien. */
  gap: { kind: 'more' | 'less'; times: number } | { kind: 'empty' } | null;
  /** Ce qui dépasse les objectifs et pourrait servir ailleurs, quand il y a un ailleurs. */
  surplus: {
    extra: number;
    from: { id: string; name: string }[];
    to: { id: string; name: string; missing: number }[];
    /** Ce qui dépasserait encore une fois tous les projets remplis. */
    left: number;
  } | null;
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/**
 * Faut-il demander quelque chose avant d'enregistrer ce solde ? `null` : non, et
 * c'est le cas courant. Dépasser un objectif n'est pas une question en soi, c'est
 * une information : la fiche la donne.
 */
export function reviewBalance(
  goals: readonly Goal[],
  estimated: number,
  amount: number,
  currencyCode: CurrencyCode
): BalanceReview | null {
  const clean = (value: number) => normalizeMoney(value, currencyCode);
  const gap: BalanceReview['gap'] =
    estimated <= 0
      ? null
      : amount <= 0
        ? { kind: 'empty' }
        : amount >= estimated * GAP_TIMES
          ? { kind: 'more', times: amount / estimated }
          : estimated >= amount * GAP_TIMES
            ? { kind: 'less', times: estimated / amount }
            : null;

  const shares = splitBalance(goals, amount, 'keep', currencyCode);
  const over = goals.filter((goal) => shares[goal.id] > goal.targetAmount);
  const short = goals.filter((goal) => shares[goal.id] < goal.targetAmount);
  const extra = clean(sum(over.map((goal) => shares[goal.id] - goal.targetAmount)));
  const extraBefore = clean(sum(goals.map((goal) => Math.max(0, savedTotal(goal) - goal.targetAmount))));
  const missing = clean(sum(short.map((goal) => goal.targetAmount - shares[goal.id])));
  // Déjà en trop avant : la personne a choisi de le laisser là, on ne redemande pas.
  const surplus =
    over.length && short.length && extra > extraBefore
      ? {
          extra,
          from: over.map(({ id, name }) => ({ id, name })),
          to: short.map((goal) => ({
            id: goal.id,
            name: goal.name,
            missing: clean(goal.targetAmount - shares[goal.id]),
          })),
          left: clean(Math.max(0, extra - missing)),
        }
      : null;
  return gap || surplus ? { estimated, amount, gap, surplus } : null;
}

/** « environ 14 fois plus » : l'ordre de grandeur suffit, exact quand il l'est. */
function timesText(times: number, word: 'plus' | 'moins'): string {
  const round = Math.round(times);
  const about = Math.abs(times - round) < 0.005 ? '' : 'environ ';
  return `${about}${round.toLocaleString('fr-FR')} fois ${word}`;
}

/** Ce que la fenêtre demande, avec les mots de la personne : ce que MMG comptait, ce qu'elle a écrit. */
export function reviewMessage(review: BalanceReview, money: (amount: number) => string): string {
  const { gap, estimated, amount, surplus } = review;
  const counted = `MMG comptait ${money(estimated)} de côté.`;
  if (gap?.kind === 'empty') {
    return `${counted} Tu as écrit ${money(amount)} : il ne reste plus rien de côté.`;
  }
  if (gap) {
    return `${counted} Tu as écrit ${money(amount)}, ${timesText(gap.times, gap.kind === 'more' ? 'plus' : 'moins')}.`;
  }
  return surplus ? surplusMessage(surplus, money) : counted;
}

/** D'où vient l'argent en plus : sans le nom du projet, le chiffre tombait de nulle part. */
export function surplusMessage(
  { extra, from }: NonNullable<BalanceReview['surplus']>,
  money: (amount: number) => string
): string {
  return from.length === 1
    ? `« ${from[0].name} » dépasserait son objectif de ${money(extra)}.`
    : `Tes projets atteints dépasseraient leur objectif de ${money(extra)} en tout.`;
}

/** Les deux réponses possibles pour l'argent en plus. Aucune n'est cochée d'avance. */
export function surplusOptions(
  surplus: NonNullable<BalanceReview['surplus']>,
  money: (amount: number) => string
): Record<SurplusChoice, { title: string; body: string }> {
  const { from, to, left } = surplus;
  const one = from.length === 1;
  const stays = left > 0 ? ` ${money(left)} resteront en plus.` : '';
  return {
    keep: {
      title: one ? `Les laisser sur « ${from[0].name} »` : 'Les laisser où ils sont',
      body: one ? 'Il aura plus que prévu.' : 'Ces projets auront plus que prévu.',
    },
    share: {
      title: to.length === 1 ? `Les mettre sur « ${to[0].name} »` : 'Les partager entre mes autres projets',
      body:
        to.length === 1
          ? `Il lui manque ${money(to[0].missing)}.${stays}`
          : `Selon ce qu'il manque à chacun.${stays}`,
    },
  };
}

/**
 * Le mot d'après : ce qu'on a face à ce qu'on avait prévu, puis le nouveau rythme.
 * L'objectif est toujours nommé, parce qu'il n'a pas bougé.
 */
export function balanceFeedback(
  goal: Goal,
  monthly: number,
  money: (amount: number) => string
): string {
  const saved = savedTotal(goal);
  if (saved > goal.targetAmount) return `Tu as ${money(saved)}, tu avais prévu ${money(goal.targetAmount)}.`;
  const where = `« ${goal.name} » : ${money(saved)} sur ${money(goal.targetAmount)}.`;
  if (saved >= goal.targetAmount) return `${where} Objectif atteint.`;
  return monthly > 0 ? `${where} Ton rythme maintenant : ${money(monthly)} par mois.` : where;
}

// --- Dans l'historique, et le retour en arrière --------------------------------------

export interface BalancePart {
  goalId: string;
  name: string;
  before: number;
  after: number;
}

export interface BalanceMove {
  id: string;
  date: string;
  /** Ce que MMG comptait juste avant. Inconnu quand un projet a été supprimé depuis. */
  before: number | null;
  after: number;
  parts: BalancePart[];
}

const time = (date: string) => new Date(date).getTime();

/** Le solde confirmé juste avant celui-ci. */
function previousSnapshot(
  snapshots: readonly BalanceSnapshot[],
  snapshot: BalanceSnapshot
): BalanceSnapshot | null {
  return latestBalanceSnapshot(
    snapshots.filter((other) => other.id !== snapshot.id && time(other.date) < time(snapshot.date))
  );
}

/** La part d'un projet dans un solde ; absente s'il n'existait pas encore. */
const shareIn = (snapshot: BalanceSnapshot | null, goalId: string): number | undefined =>
  snapshot?.allocations?.[goalId];

/** Ce qu'un projet avait juste avant ce solde : l'ancienne base et ce qui a été noté dessus. */
function savedBefore(goal: Goal, previous: BalanceSnapshot | null, at: number): number {
  const base = shareIn(previous, goal.id);
  return savedTotal({
    ...goal,
    confirmedBalance: base,
    balanceConfirmedAt: base === undefined ? undefined : previous!.date,
    contributions: goal.contributions.filter((c) => time(c.date) <= at),
  });
}

/** Les soldes confirmés, du plus récent au plus ancien, relus depuis ce qui est déjà gardé. */
export function balanceMoves(
  goals: readonly Goal[],
  snapshots: readonly BalanceSnapshot[]
): BalanceMove[] {
  return [...snapshots]
    .sort((a, b) => time(b.date) - time(a.date))
    .map((snapshot) => {
      const previous = previousSnapshot(snapshots, snapshot);
      const served = Object.keys(snapshot.allocations ?? {});
      const parts = goals
        .filter((goal) => served.includes(goal.id))
        .map((goal) => ({
          goalId: goal.id,
          name: goal.name,
          before: savedBefore(goal, previous, time(snapshot.date)),
          after: shareIn(snapshot, goal.id) ?? 0,
        }));
      return {
        id: snapshot.id,
        date: snapshot.date,
        before: parts.length === served.length ? sum(parts.map((part) => part.before)) : null,
        after: snapshot.amount,
        parts,
      };
    });
}

/**
 * Le solde qu'on peut encore annuler : le dernier, tant qu'aucun de ses projets n'a
 * été supprimé. Sa somme a pu passer sur un autre projet, et on ne saurait plus la rendre.
 */
export function undoableBalance(
  goals: readonly Goal[],
  snapshots: readonly BalanceSnapshot[]
): BalanceSnapshot | null {
  const latest = latestBalanceSnapshot([...snapshots]);
  const served = Object.keys(latest?.allocations ?? {});
  if (!latest || !served.length) return null;
  return served.every((id) =>
    goals.some((goal) => goal.id === id && goal.balanceConfirmedAt === latest.date)
  )
    ? latest
    : null;
}

/**
 * Les projets et les soldes sans ce dernier solde : chacun retrouve son ancienne base,
 * et tout ce qui a été noté depuis compte toujours. Un échéancier changé à cause de ce
 * solde revient aussi, sauf si la personne l'a réglé elle-même entre-temps.
 */
export function withoutBalance(
  goals: readonly Goal[],
  snapshots: readonly BalanceSnapshot[],
  id: string
): { goals: Goal[]; balanceSnapshots: BalanceSnapshot[] } | null {
  const snapshot = undoableBalance(goals, snapshots);
  if (!snapshot || snapshot.id !== id) return null;
  const previous = previousSnapshot(snapshots, snapshot);
  return {
    goals: goals.map((goal) => {
      if (shareIn(snapshot, goal.id) === undefined) return goal;
      const base = shareIn(previous, goal.id);
      const plan = snapshot.plans?.[goal.id];
      const planStillHis =
        plan !== undefined &&
        goal.targetDate === plan.after.targetDate &&
        goal.plannedMonthly === plan.after.plannedMonthly;
      return {
        ...goal,
        confirmedBalance: base,
        balanceConfirmedAt: base === undefined ? undefined : previous!.date,
        ...(planStillHis
          ? { targetDate: plan.before.targetDate, plannedMonthly: plan.before.plannedMonthly }
          : {}),
      };
    }),
    balanceSnapshots: snapshots.filter((other) => other.id !== id),
  };
}
