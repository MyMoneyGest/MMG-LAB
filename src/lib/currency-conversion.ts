import { CURRENCIES, convertMoney, normalizeMoney, proposalStep, roundProposal } from './currency';
import type { CurrencyCode } from './currency';
import { goalPlannedMonthly, monthsForMonthly, remainingAmount } from './plan';
import type { BalanceSnapshot, Budget, Goal, PlanFields } from './types';

export interface FinancialData {
  budget?: Budget;
  /** Mon mois : ce que la personne met de côté chaque mois. */
  monthlyAmount?: number;
  goals: Goal[];
  balanceSnapshots: BalanceSnapshot[];
}

/** Convertit toutes les valeurs financières persistées, sans modifier les dates ni les cycles. */
export function convertFinancialData(
  state: FinancialData,
  rate: number,
  targetCurrency: CurrencyCode
): FinancialData {
  const convert = (amount: number) => convertMoney(amount, rate, targetCurrency);
  /** La plus petite somme de la devise : un franc, un centime. */
  const unit = Math.pow(10, -CURRENCIES[targetCurrency].decimals);
  /**
   * Ce que la personne met de côté chaque mois, rond dans la nouvelle devise :
   * 20 € deviennent 13 500 FCFA et pas 13 119. Vers le haut, pour ne pas
   * allonger le plan. Jamais zéro : le projet passerait au plan par la date, et
   * « Mon mois » s'effacerait.
   */
  const convertFixed = (amount: number) =>
    amount > 0
      ? Math.max(unit, roundProposal(convert(amount), targetCurrency, 'up'))
      : amount;

  /**
   * La mensualité fixée d'un projet. Au centime ou au franc près, elle peut ne
   * plus couvrir l'objectif dans le même nombre de mois, le dernier pour presque
   * rien. Une unité de plus par mois garde la durée choisie.
   */
  const convertGoalMonthly = (goal: Goal, converted: Goal): number | undefined => {
    if (goal.plannedMonthly === undefined) return undefined;
    const monthly = convertFixed(goal.plannedMonthly);
    if (goalPlannedMonthly(goal) === null || remainingAmount(goal) <= 0) return monthly;
    const months = monthsForMonthly(remainingAmount(goal), goal.plannedMonthly);
    const remaining = remainingAmount(converted);
    const fuller = normalizeMoney(
      monthly + proposalStep(monthly, targetCurrency),
      targetCurrency
    );
    return monthsForMonthly(remaining, monthly) > months &&
      monthsForMonthly(remaining, fuller) <= months
      ? fuller
      : monthly;
  };

  const convertGoal = (goal: Goal): Goal => {
    const amounts: Goal = {
      ...goal,
      targetAmount: convert(goal.targetAmount),
      alreadyAvailable: convert(goal.alreadyAvailable),
      confirmedBalance:
        goal.confirmedBalance === undefined ? undefined : convert(goal.confirmedBalance),
      contributions: goal.contributions.map((contribution) => ({
        ...contribution,
        amount: convert(contribution.amount),
      })),
    };
    const monthly = convertGoalMonthly(goal, amounts);
    // Le plan d'avant et le plan posé par un imprévu. Celui qui est encore le
    // plan du projet garde exactement son montant : l'annulation les compare.
    const convertPlan = (plan: PlanFields): PlanFields =>
      plan.plannedMonthly === undefined
        ? plan
        : {
            ...plan,
            plannedMonthly:
              plan.plannedMonthly === goal.plannedMonthly
                ? monthly
                : convertFixed(plan.plannedMonthly),
          };
    return {
      ...amounts,
      ...(monthly === undefined ? {} : { plannedMonthly: monthly }),
      contributions: amounts.contributions.map((contribution) =>
        contribution.planChange
          ? {
              ...contribution,
              planChange: {
                before: convertPlan(contribution.planChange.before),
                after: convertPlan(contribution.planChange.after),
              },
            }
          : contribution
      ),
    };
  };

  const goals = state.goals.map(convertGoal);
  /** Le plan du projet garde son montant converti : l'annulation d'un solde les compare. */
  const convertSnapshotPlan = (goalId: string, plan: PlanFields): PlanFields => {
    if (plan.plannedMonthly === undefined) return plan;
    const index = state.goals.findIndex((goal) => goal.id === goalId);
    const his = index >= 0 && state.goals[index].plannedMonthly === plan.plannedMonthly;
    return {
      ...plan,
      plannedMonthly: his ? goals[index].plannedMonthly : convertFixed(plan.plannedMonthly),
    };
  };

  return {
    budget: state.budget
      ? {
          income: convert(state.budget.income),
          fixedCharges: convert(state.budget.fixedCharges),
          variableExpenses: convert(state.budget.variableExpenses),
        }
      : undefined,
    monthlyAmount:
      state.monthlyAmount === undefined ? undefined : convertFixed(state.monthlyAmount),
    goals,
    balanceSnapshots: state.balanceSnapshots.map((snapshot) => ({
      ...snapshot,
      amount: convert(snapshot.amount),
      allocations: Object.fromEntries(
        Object.entries(snapshot.allocations).map(([goalId, amount]) => [
          goalId,
          convert(amount),
        ])
      ),
      unallocatedAmount: convert(snapshot.unallocatedAmount),
      ...(snapshot.plans
        ? {
            plans: Object.fromEntries(
              Object.entries(snapshot.plans).map(([goalId, plan]) => [
                goalId,
                {
                  before: convertSnapshotPlan(goalId, plan.before),
                  after: convertSnapshotPlan(goalId, plan.after),
                },
              ])
            ),
          }
        : {}),
    })),
  };
}
