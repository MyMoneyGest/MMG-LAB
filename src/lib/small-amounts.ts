import { CURRENCIES } from './currency';
import type { CurrencyCode } from './currency';
import { remainingAmount, suggestedAmount } from './plan';
import type { Goal, NudgeStep } from './types';

// Les trois petites sommes proposées sur la fiche. Elles étaient les mêmes pour tout
// le monde ; or « quelqu'un qui économise 600 € par mois, on ne va pas lui proposer
// un coup de pouce de 2 € » (Patrick, 28/12/2026). Elles suivent maintenant des
// échelons, selon ce qui est prévu par mois (cf. `smallAmountTiers`).

const DAYS_PER_MONTH = 30.44;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ce que la personne met de côté par mois : ce qui est prévu, sinon ce qu'elle a fait. */
export function monthlyHabit(goal: Goal, now: Date, currencyCode: CurrencyCode): number {
  const planned = suggestedAmount(goal, now, currencyCode);
  if (planned > 0) return planned;
  // Épargne libre : rien n'est prévu, on regarde la moyenne par mois depuis le premier versement.
  const deposits = goal.contributions.filter((contribution) => contribution.type === 'deposit');
  if (!deposits.length) return 0;
  const total = deposits.reduce((sum, contribution) => sum + contribution.amount, 0);
  const first = Math.min(...deposits.map((contribution) => new Date(contribution.date).getTime()));
  return total / Math.max(1, (now.getTime() - first) / DAY_MS / DAYS_PER_MONTH);
}

/**
 * Les trois sommes de l'échelon où tombe le mois de la personne : pour 66,59 € par
 * mois, 10, 20 et 30 €. Sans aucun repère, celles de la devise. Une somme qui finirait
 * le projet n'est pas proposée : elle passe par le grand bouton.
 */
export function smallAmountsFor(goal: Goal, now: Date, currencyCode: CurrencyCode): number[] {
  const currency = CURRENCIES[currencyCode];
  const habit = monthlyHabit(goal, now, currencyCode);
  const tier = currency.smallAmountTiers.find(([from]) => habit >= from);
  const amounts = habit > 0 && tier ? tier[1] : currency.smallAmounts;
  const remaining = remainingAmount(goal);
  return amounts.filter((amount) => amount < remaining);
}

/** Les petits points dont la carte propose de noter une petite somme. */
export function asksSmallAmount(step: NudgeStep): boolean {
  return step === 'first_amount' || step === 'small_amount' || step === 'new_year';
}
