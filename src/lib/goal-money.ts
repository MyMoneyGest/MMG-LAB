import { latestBalanceSnapshot, remainingAmount, savedTotal } from './plan';
import type { BalanceSnapshot, Contribution, Goal } from './types';

// Ce que devient l'argent d'un projet qu'on supprime, 100 % pur (27/12/2026).
// Demande de Patrick : « il faut qu'elle indique ce qu'elle a fait de
// l'argent », simplement, une question et trois réponses que l'app sait
// appliquer, sans rien imposer. Avant, le total baissait sans un mot, même
// quand la somme était toujours là.

/**
 * `realised` : le projet est fait, l'argent a servi. `kept` : il continue sur
 * un autre projet. `dropped` : dépensé pour autre chose, ou à oublier. La
 * première et la dernière font la même chose aux comptes (la somme sort du
 * total) ; elles se distinguent parce qu'un projet réalisé mérite un bravo, et
 * un projet abandonné aucun commentaire.
 */
export type MoneyAnswer = 'realised' | 'kept' | 'dropped';

export type DeletionChoice =
  | { answer: 'realised' | 'dropped' }
  | { answer: 'kept'; goalId: string };

/** Les projets qui peuvent reprendre la somme : ceux qui en ont encore besoin d'abord. */
export function carryTargets(goals: readonly Goal[], goalId: string): Goal[] {
  const others = goals.filter((goal) => goal.id !== goalId);
  return [
    ...others.filter((goal) => remainingAmount(goal) > 0),
    ...others.filter((goal) => remainingAmount(goal) <= 0),
  ];
}

/** Les réponses proposées ; aucune quand le projet ne contient rien. */
export function moneyAnswers(goals: readonly Goal[], goal: Goal): MoneyAnswer[] {
  if (savedTotal(goal) <= 0) return [];
  return carryTargets(goals, goal.id).length
    ? ['realised', 'kept', 'dropped']
    : ['realised', 'dropped'];
}

/**
 * La ligne posée sur le projet qui reprend la somme. Un surplus, jamais un
 * versement du mois : le rappel en attente reste dû, puisque la personne n'a
 * rien mis de côté de plus.
 */
export function carriedContribution(from: Goal, amount: number, now: Date = new Date()): Contribution {
  return {
    id: `contrib-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    type: 'deposit',
    amount,
    date: now.toISOString(),
    allocation: 'surplus',
    carriedFrom: from.name,
  };
}

/**
 * Le dernier solde réel confirmé, sans la part du projet supprimé. Les
 * mouvements notés depuis disparaissent avec le projet ; reste ce qu'il avait
 * au moment de la confirmation, que le solde compterait encore. Une somme
 * reprise ailleurs revient par sa ligne, datée d'après la confirmation : sans
 * ce retrait, elle compterait deux fois.
 */
export function snapshotsWithoutGoal(
  snapshots: readonly BalanceSnapshot[],
  goal: Goal
): BalanceSnapshot[] {
  const latest = latestBalanceSnapshot([...snapshots]);
  if (!latest) return [...snapshots];
  const confirmedAt = new Date(latest.date).getTime();
  const movesSince = goal.contributions.reduce((sum, c) => {
    if (new Date(c.date).getTime() <= confirmedAt) return sum;
    return sum + (c.type === 'deposit' ? c.amount : -c.amount);
  }, 0);
  const share = savedTotal(goal) - movesSince;
  const amount = Math.max(0, Math.round((latest.amount - share) * 100) / 100);
  return snapshots.map((snapshot) =>
    snapshot.id === latest.id ? { ...snapshot, amount } : snapshot
  );
}

/** Retire un projet, et pose sa somme sur un autre quand elle est gardée. En un seul temps. */
export function withoutGoal(
  goals: readonly Goal[],
  snapshots: readonly BalanceSnapshot[],
  id: string,
  carry?: { goalId: string; contribution: Contribution }
): { goals: Goal[]; balanceSnapshots: BalanceSnapshot[] } {
  const removed = goals.find((goal) => goal.id === id);
  if (!removed) return { goals: [...goals], balanceSnapshots: [...snapshots] };
  return {
    goals: goals
      .filter((goal) => goal.id !== id)
      .map((goal) =>
        carry && goal.id === carry.goalId
          ? { ...goal, contributions: [...goal.contributions, carry.contribution] }
          : goal
      ),
    balanceSnapshots: snapshotsWithoutGoal(snapshots, removed),
  };
}

/** Le message après la suppression, selon la réponse. */
export function deletionMessage(
  name: string,
  answer?: string,
  keptOn?: string
): { title: string; detail: string } {
  if (answer === 'kept' && keptOn) {
    return {
      title: 'Projet supprimé',
      detail: `« ${name} » est supprimé. Son argent est maintenant sur « ${keptOn} ».`,
    };
  }
  if (answer === 'realised' || answer === 'dropped') {
    return {
      title: answer === 'realised' ? 'Projet réalisé, bravo !' : 'Projet supprimé',
      detail: `« ${name} » est supprimé. Son argent ne compte plus dans ton total.`,
    };
  }
  return {
    title: 'Projet supprimé',
    detail: `« ${name} » et son historique ont été supprimés.`,
  };
}
