import { CURRENCIES, DEFAULT_CURRENCY, normalizeMoney, proposalStep } from './currency';
import type { CurrencyCode } from './currency';
import { latestBalanceSnapshot, savedTotal } from './plan';
import { allocate, fromUnits, roundShares, toUnits } from './split';
import type { BalanceSnapshot, Goal } from './types';

// Le solde réel, 100 % pur (Patrick, 28/12/2026) : « l'objectif ne devrait pas
// changer, c'est juste le solde qui change ». Un solde confirmé remplace ce que MMG
// comptait, jamais ce que la personne avait prévu ; au-delà de l'objectif, l'argent
// reste compté et l'écran le dit.
//
// Il se met à jour sur la page d'un projet, et ne concerne que lui : « ça concerne que
// ce projet-là ». Le montant écrit est celui que le cercle affiche. Avant, c'était un
// total partagé entre tous les projets, et 433 € devenaient 135,90 € sans que personne
// comprenne pourquoi. Les autres projets ne bougent que si la
// personne leur donne ce qui dépasse l'objectif de celui-ci.

/** Ce que devient l'argent qui dépasse un objectif : il reste là, ou il aide les autres. */
export type SurplusChoice = 'keep' | 'share';

/** À partir de là, un écart ressemble à une faute de frappe : on demande. */
const GAP_TIMES = 3;

const decimalsOf = (code: CurrencyCode) => (CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY]).decimals;

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const missingOf = (goal: Goal) => Math.max(0, goal.targetAmount - savedTotal(goal));

/**
 * Les nouveaux montants, seulement pour les projets que ce solde change : celui qu'on met
 * à jour prend exactement le montant écrit. Avec `share`, ce qui dépasse son objectif va
 * aux autres, selon ce qu'il leur manque ; ce qui ne rentre nulle part reste chez lui.
 */
export function balanceShares(
  goals: readonly Goal[],
  goalId: string,
  amount: number,
  surplus: SurplusChoice,
  currencyCode: CurrencyCode
): Record<string, number> {
  const goal = goals.find((candidate) => candidate.id === goalId);
  if (!goal) return {};
  const typed = normalizeMoney(Math.max(0, amount), currencyCode);
  const others = goals.filter((other) => other.id !== goalId && missingOf(other) > 0);
  if (surplus === 'keep' || typed <= goal.targetAmount || !others.length) return { [goalId]: typed };

  const decimals = decimalsOf(currencyCode);
  const units = (value: number) => toUnits(value, decimals);
  const missing = others.map((other) => units(missingOf(other)));
  const extra = units(typed) - units(goal.targetAmount);
  const given = Math.min(extra, sum(missing));
  const exact = allocate(given, missing, missing);
  if (!exact) return { [goalId]: typed };
  // Des sommes rondes en FCFA, comme partout où l'app propose un montant.
  const served = exact.filter((part) => part > 0);
  const parts =
    given < sum(missing) && served.length > 1
      ? roundShares(
          exact.map((part, i) => ({ part, cap: missing[i], locked: false })),
          units(proposalStep(fromUnits(Math.min(...served), decimals), currencyCode))
        )
      : exact;
  return Object.fromEntries([
    [goalId, fromUnits(units(typed) - given, decimals)],
    ...others
      .map((other, i): [string, number] => [
        other.id,
        fromUnits(units(savedTotal(other)) + parts[i], decimals),
      ])
      .filter((_, i) => parts[i] > 0),
  ]);
}

export interface BalanceReview {
  estimated: number;
  amount: number;
  /** L'écart qui ressemble à une faute de frappe, sinon rien. */
  gap: { kind: 'more' | 'less'; times: number } | { kind: 'empty' } | null;
  /** Ce qui dépasse l'objectif et pourrait servir ailleurs, quand il y a un ailleurs. */
  surplus: {
    extra: number;
    from: { id: string; name: string };
    to: { id: string; name: string; missing: number }[];
    /** Ce qui dépasserait encore une fois tous les projets remplis. */
    left: number;
  } | null;
}

/**
 * Faut-il demander quelque chose avant d'enregistrer ce solde ? `null` : non, et
 * c'est le cas courant. Dépasser un objectif n'est pas une question en soi, c'est
 * une information : la fiche la donne.
 */
export function reviewBalance(
  goals: readonly Goal[],
  goalId: string,
  amount: number,
  currencyCode: CurrencyCode
): BalanceReview | null {
  const goal = goals.find((candidate) => candidate.id === goalId);
  if (!goal) return null;
  const clean = (value: number) => normalizeMoney(value, currencyCode);
  const estimated = clean(savedTotal(goal));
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

  const extra = clean(Math.max(0, amount - goal.targetAmount));
  const to = goals
    .filter((other) => other.id !== goalId && missingOf(other) > 0)
    .map((other) => ({ id: other.id, name: other.name, missing: clean(missingOf(other)) }));
  // Déjà en trop avant : la personne a choisi de le laisser là, on ne redemande pas.
  const surplus =
    to.length && extra > clean(Math.max(0, estimated - goal.targetAmount))
      ? {
          extra,
          from: { id: goal.id, name: goal.name },
          to,
          left: clean(Math.max(0, extra - sum(to.map((other) => other.missing)))),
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
  return `« ${from.name} » aurait ${money(extra)} de plus que son objectif.`;
}

/** Les deux réponses possibles pour l'argent en plus. Aucune n'est cochée d'avance. */
export function surplusOptions(
  surplus: NonNullable<BalanceReview['surplus']>,
  money: (amount: number) => string
): Record<SurplusChoice, { title: string; body: string }> {
  const { from, to, left } = surplus;
  const stays = left > 0 ? ` ${money(left)} resteront en plus.` : '';
  return {
    keep: {
      title: `Les laisser sur « ${from.name} »`,
      body: 'Il aura plus que prévu.',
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

/**
 * Où est passé l'argent en plus, quand la personne l'a donné ailleurs : elle a écrit
 * 1 500 € et le cercle dit 1 333 €, le mot d'après doit dire pourquoi.
 */
export function sharedElsewhere(
  goals: readonly Goal[],
  snapshots: readonly BalanceSnapshot[],
  goalId: string,
  money: (amount: number) => string
): string {
  const gifts = (balanceMoves(goals, snapshots)[0]?.parts ?? []).filter(
    (part) => part.goalId !== goalId && part.after - part.before >= 0.005
  );
  if (!gifts.length) return '';
  const where = gifts.length === 1 ? `« ${gifts[0].name} »` : 'tes autres projets';
  return ` Et ${money(sum(gifts.map((part) => part.after - part.before)))} de plus sur ${where}.`;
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

/** Le montant d'un projet dans un solde ; absent si ce solde ne le concernait pas. */
const shareIn = (snapshot: BalanceSnapshot | null, goalId: string): number | undefined =>
  snapshot?.allocations?.[goalId];

/** Le solde de CE projet confirmé juste avant celui-ci. */
function previousSnapshot(
  snapshots: readonly BalanceSnapshot[],
  snapshot: BalanceSnapshot,
  goalId: string
): BalanceSnapshot | null {
  return latestBalanceSnapshot(
    snapshots.filter(
      (other) =>
        other.id !== snapshot.id &&
        time(other.date) < time(snapshot.date) &&
        shareIn(other, goalId) !== undefined
    )
  );
}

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
      const served = Object.keys(snapshot.allocations ?? {});
      const parts = goals
        .filter((goal) => served.includes(goal.id))
        .map((goal) => ({
          goalId: goal.id,
          name: goal.name,
          before: savedBefore(goal, previousSnapshot(snapshots, snapshot, goal.id), time(snapshot.date)),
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
 * Ce solde peut-il encore s'annuler ? Oui tant qu'il est le dernier de chacun de ses
 * projets, et qu'aucun n'a été supprimé : sa somme a pu passer sur un autre, et on ne
 * saurait plus la rendre.
 */
export function balanceUndoable(
  goals: readonly Goal[],
  snapshots: readonly BalanceSnapshot[],
  id: string
): boolean {
  const snapshot = snapshots.find((candidate) => candidate.id === id);
  const served = Object.keys(snapshot?.allocations ?? {});
  return (
    snapshot !== undefined &&
    served.length > 0 &&
    served.every((goalId) =>
      goals.some((goal) => goal.id === goalId && goal.balanceConfirmedAt === snapshot.date)
    )
  );
}

/**
 * Les projets et les soldes sans ce solde : chacun retrouve son ancienne base, et tout ce
 * qui a été noté depuis compte toujours. Un échéancier changé à cause de ce solde revient
 * aussi, même sur un projet dont le montant n'a pas bougé, sauf si la personne l'a réglé
 * elle-même entre-temps.
 */
export function withoutBalance(
  goals: readonly Goal[],
  snapshots: readonly BalanceSnapshot[],
  id: string
): { goals: Goal[]; balanceSnapshots: BalanceSnapshot[] } | null {
  const snapshot = snapshots.find((candidate) => candidate.id === id);
  if (!snapshot || !balanceUndoable(goals, snapshots, id)) return null;
  return {
    goals: goals.map((goal) => {
      const served = shareIn(snapshot, goal.id) !== undefined;
      const plan = snapshot.plans?.[goal.id];
      const planStillHis =
        plan !== undefined &&
        goal.targetDate === plan.after.targetDate &&
        goal.plannedMonthly === plan.after.plannedMonthly;
      if (!served && !planStillHis) return goal;
      const previous = previousSnapshot(snapshots, snapshot, goal.id);
      const base = shareIn(previous, goal.id);
      return {
        ...goal,
        ...(served
          ? {
              confirmedBalance: base,
              balanceConfirmedAt: base === undefined ? undefined : previous!.date,
            }
          : {}),
        ...(planStillHis
          ? { targetDate: plan.before.targetDate, plannedMonthly: plan.before.plannedMonthly }
          : {}),
      };
    }),
    balanceSnapshots: snapshots.filter((other) => other.id !== id),
  };
}
