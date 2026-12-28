import { formatLongDate } from './format';
import type { GlobalRebalanceProposal, GoalRebalanceProposal } from './plan';

// Les mots de la fenêtre « On ajuste ton rythme ? » (Patrick, 28/12/2026). Elle parlait
// comme une banque : « capacité prudente globale », « effort cumulé au mois le plus
// exigeant ». Elle dit maintenant trois choses : ce qu'il faudrait par mois, ce qui
// serait plus confortable, et la date qui va avec. C'est la personne qui choisit.

/** `monthly` : la référence est le montant que la personne met de côté chaque mois. */
export type RebalanceWindowReason = 'budget' | 'balance' | 'review' | 'monthly';

export interface RebalanceText {
  eyebrow: string;
  title: string;
  body: string;
  /** Une ligne par projet, quand il y en a plusieurs. Seul, il est dans la phrase. */
  rows: { id: string; name: string; dates: string; monthly: string }[];
  /** Quelque chose à appliquer ; sinon il ne reste qu'à garder ses plans. */
  canApply: boolean;
}

/** Ce qui vient d'être enregistré : la fenêtre ne remet pas ça en question. */
const EYEBROWS: Record<RebalanceWindowReason, string> = {
  balance: 'Solde enregistré',
  budget: 'Budget enregistré',
  monthly: 'Montant enregistré',
  review: 'Ton échéancier',
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** La proposition retombe sur le plan actuel : rien à ajuster pour ce projet. */
function unchanged(goal: GoalRebalanceProposal): boolean {
  if (goal.rhythm !== 'varying') {
    return Math.abs(goal.proposedMonthly - goal.currentMonthly) <= goal.currentMonthly * 0.01;
  }
  const gap = new Date(goal.proposedTargetDate).getTime() - new Date(goal.currentTargetDate).getTime();
  return Math.abs(gap) < 31 * DAY_MS;
}

export function rebalanceText(
  proposal: GlobalRebalanceProposal,
  reason: RebalanceWindowReason,
  money: (amount: number) => string
): RebalanceText {
  const { goals, capacity, currentEffort } = proposal;
  const eyebrow = EYEBROWS[reason];
  const one = goals.length === 1 ? goals[0] : null;
  const single = proposal.projectCount === 1;
  const relax = currentEffort > capacity;
  /** « Environ » : au franc ou à l'euro près, les centimes n'aident pas à choisir. */
  const about = (amount: number) => `environ ${money(amount >= 10 ? Math.round(amount) : amount)}`;
  const upTo = goals.some((goal) => goal.rhythm === 'varying') ? "jusqu'à " : '';
  const total = single ? '' : ' en tout';
  // Additionnés, les montants arrondis de chaque projet laissent un centime de trop.
  const needed = `${upTo}${single ? money(currentEffort) : about(currentEffort)} par mois${total}`;
  const before = reason === 'review' ? `La dernière fois, tu as gardé ${single ? 'ta date' : 'tes dates'}. ` : '';

  // Un montant fixé tient tout seul, c'est sa date qui bouge : « pour garder ta date »
  // ne serait pas vrai.
  const asks =
    proposal.possible && relax && goals.every((goal) => goal.rhythm !== 'fixed')
      ? `Pour ${before ? (single ? 'la garder' : 'les garder') : `garder ${single ? 'ta date' : 'tes dates'}`}, il faudrait ${needed}.`
      : `${single ? 'Ton plan demande' : 'Tes plans demandent'} ${needed}.`;
  const comfortable =
    reason === 'monthly'
      ? `Tu mets ${money(capacity)} de côté par mois.`
      : `D'après ton budget, ${money(capacity)}${total} serait plus confortable.`;

  if (!proposal.possible) {
    const why =
      capacity > 0
        ? `${comfortable} Aucune autre date ne tient dans ce montant.`
        : reason === 'monthly'
          ? comfortable
          : "D'après ton budget, il ne reste rien à mettre de côté pour le moment.";
    return {
      eyebrow,
      title: single ? "On garde ta date pour l'instant" : "On garde tes dates pour l'instant",
      body: `${before}${asks} ${why} Tu pourras ajuster ${reason === 'monthly' ? 'ton montant' : 'ton budget'} ou ${single ? 'ton projet' : 'tes projets'} quand tu voudras.`,
      rows: [],
      canApply: false,
    };
  }

  if (!relax && goals.every(unchanged)) {
    return {
      eyebrow,
      title: 'Ton rythme tient',
      body: `${asks} ${reason === 'monthly' ? 'Ton montant le permet' : 'Ton budget le permet'} : rien à changer.`,
      rows: [],
      canApply: false,
    };
  }

  const room = relax
    ? comfortable
    : reason === 'monthly'
      ? comfortable
      : `D'après ton budget, tu pourrais aller jusqu'à ${money(capacity)}.`;
  const free = relax ? '' : " Rien ne t'y oblige.";
  const title = relax ? 'On ajuste ton rythme ?' : 'Tu peux aller plus vite';

  if (one) {
    const move = relax ? 'En repoussant au' : 'En avançant au';
    const there = one.rhythm === 'varying' ? 'tu commencerais à' : 'tu serais à';
    return {
      eyebrow,
      title,
      body: `${before}${asks} ${room} ${move} ${formatLongDate(one.proposedTargetDate)}, ${there} ${about(one.proposedMonthly)} par mois.${free}`,
      rows: [],
      canApply: true,
    };
  }
  return {
    eyebrow,
    title,
    body: `${before}${asks} ${room}${free} Voici ce que ça donnerait :`,
    rows: goals.map((goal) => ({
      id: goal.goalId,
      name: goal.goalName,
      dates: `${formatLongDate(goal.currentTargetDate)} → ${formatLongDate(goal.proposedTargetDate)}`,
      monthly:
        goal.rhythm === 'varying'
          ? `${about(goal.proposedMonthly)} au prochain rappel`
          : `${about(goal.proposedMonthly)} par mois`,
    })),
    canApply: true,
  };
}
