import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { ExpenseEstimateModal } from '@/components/expense-estimate-modal';
import { RebalanceModal } from '@/components/rebalance-modal';
import { Button, Card, Field, Screen } from '@/components/ui';
import { colors, radius, type } from '@/constants/theme';
import {
  applyGlobalRebalance,
  clearGlobalRebalanceReview,
  deferGlobalRebalance,
} from '@/lib/actions';
import { trackOnboardingStep } from '@/lib/analytics';
import { parseAmountInput } from '@/lib/format';
import { forgetMenuReturns } from '@/lib/menu-return';
import {
  buildGlobalRebalanceProposal,
  prudentCapacity,
  resteAVivre,
  SAFETY_MARGIN,
} from '@/lib/plan';
import type { GlobalRebalanceProposal } from '@/lib/plan';
import { scheduleNudges } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import { MIN_INLINE_LOADING_MS, waitForMinimumLoading } from '@/lib/timing';
import { rhythmHolds } from '@/lib/rebalance-text';
import { useMoney } from '@/lib/use-money';

export default function BudgetScreen() {
  const { currency, currencyCode, money, amountInput } = useMoney();
  const router = useRouter();
  const { returnToGoal, standalone } = useLocalSearchParams<{
    returnToGoal?: string;
    standalone?: string;
  }>();
  const budget = useStore((s) => s.budget);
  const goals = useStore((s) => s.goals);
  const setBudget = useStore((s) => s.setBudget);

  // Compté comme étape quand on y arrive AUTREMENT que par le menu.
  //
  // Les deux entrées d'aujourd'hui : `returnToGoal` depuis le formulaire de
  // création — c'est le détour qu'on veut mesurer, et il revient au formulaire —
  // et `standalone` depuis le menu, qui est le geste d'un utilisateur installé,
  // pas un pas vers un premier projet. Les confondre gonflerait l'entonnoir dans
  // le sens flatteur. Un arrivant sans paramètre repart vers la création (voir la
  // sortie plus bas) : il compte donc aussi.
  //
  // ⚠️ Le garde-fou s'écrit ici en excluant le menu, et surtout pas en exigeant
  // `returnToGoal` : un troisième chemin vers cet écran serait alors muet, et
  // l'entonnoir perdrait une marche sans que rien ne le signale.
  useEffect(() => {
    if (standalone !== '1') trackOnboardingStep('budget');
  }, [standalone]);

  const [income, setIncome] = useState(budget ? amountInput(String(budget.income)) : '');
  const [fixed, setFixed] = useState(budget ? amountInput(String(budget.fixedCharges)) : '');
  const [variable, setVariable] = useState(
    budget ? amountInput(String(budget.variableExpenses)) : ''
  );
  const [error, setError] = useState<string | null>(null);
  const [expenseEstimateOpen, setExpenseEstimateOpen] = useState(false);
  const [rebalanceProposal, setRebalanceProposal] =
    useState<GlobalRebalanceProposal | null>(null);

  const parsed = {
    income: parseAmountInput(income, currencyCode),
    fixedCharges: parseAmountInput(fixed, currencyCode),
    variableExpenses: parseAmountInput(variable, currencyCode),
  };
  const complete =
    parsed.income !== null && parsed.fixedCharges !== null && parsed.variableExpenses !== null;
  const draft = complete
    ? { income: parsed.income!, fixedCharges: parsed.fixedCharges!, variableExpenses: parsed.variableExpenses! }
    : null;

  const save = () => {
    if (!draft) {
      setError('Complète les trois montants pour voir ce que tu peux mettre de côté.');
      return;
    }
    setBudget(draft);
    forgetMenuReturns();
    // Un petit point déjà posé ne doit pas redemander un budget qui vient d'être fait.
    void scheduleNudges();
    if (goals.length === 0) {
      clearGlobalRebalanceReview();
      if (returnToGoal === '1' || standalone === '1') router.back();
      else router.push('/onboarding/new-goal');
      return;
    }
    const proposal = buildGlobalRebalanceProposal(goals, draft, undefined, currencyCode);
    if (!proposal.goals.length && proposal.possible) {
      clearGlobalRebalanceReview();
      router.back();
      return;
    }
    setRebalanceProposal(proposal);
  };

  return (
    <Screen>
      <AppHeader showBack title="Ton budget" />
      <Card>
        <Text style={styles.title}>Combien peux-tu mettre de côté sans te serrer ?</Text>
        <Text style={styles.body}>
          Trois ordres de grandeur suffisent. Les revenus correspondent au total mensuel que
          tu considères comme disponible, pas aux entrées d'un compte ou portefeuille particulier.
        </Text>

        <Field
          label="Revenus nets par mois"
          value={income}
          onChangeText={(t) => {
            setIncome(amountInput(t));
            setError(null);
          }}
          keyboardType="decimal-pad"
          // En FCFA, les chiffres de l'euro ne diraient rien : « 2 000 » vaut 3 €.
          placeholder={currency.decimals === 0 ? amountInput('200000') : '2 000'}
          suffix={currency.symbol}
        />
        <Field
          label="Charges fixes (loyer, abonnements, crédits…)"
          value={fixed}
          onChangeText={(t) => {
            setFixed(amountInput(t));
            setError(null);
          }}
          keyboardType="decimal-pad"
          placeholder={currency.decimals === 0 ? amountInput('90000') : '900'}
          suffix={currency.symbol}
        />
        <Field
          label="Dépenses variables (courses, sorties…)"
          value={variable}
          onChangeText={(t) => {
            setVariable(amountInput(t));
            setError(null);
          }}
          keyboardType="decimal-pad"
          placeholder={currency.decimals === 0 ? amountInput('50000') : '500'}
          suffix={currency.symbol}
        />
        <Button
          label="M’aider à estimer mes dépenses"
          variant="secondary"
          onPress={() => setExpenseEstimateOpen(true)}
          style={styles.estimateButton}
        />

        {draft ? (
          <Text style={styles.capacity}>
            Sans te serrer : {money(Math.max(0, prudentCapacity(draft)))} / mois
          </Text>
        ) : null}
        {draft ? (
          <Text style={styles.capacityNote}>
            Reste à vivre {money(resteAVivre(draft))}, moins une marge de sécurité de{' '}
            {Math.round(SAFETY_MARGIN * 100)} % pour éviter un plan trop serré.
          </Text>
        ) : null}
        <View style={styles.checks}>
          <Text style={styles.check}>✓ Ton reste après les dépenses du quotidien</Text>
          <Text style={styles.check}>✓ Une marge de sécurité de 20 %</Text>
          <Text style={styles.check}>✓ L'effort cumulé de tous tes projets</Text>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Continuer" onPress={save} style={{ marginTop: 16 }} />
      </Card>
      <ExpenseEstimateModal
        visible={expenseEstimateOpen}
        onClose={() => setExpenseEstimateOpen(false)}
        onApply={({ fixedCharges, variableExpenses }) => {
          // Une section laissée vide vaut « je n'estime pas celle-ci » : on
          // garde ce qui est déjà saisi plutôt que d'y écrire un zéro.
          if (fixedCharges !== null) setFixed(amountInput(String(fixedCharges)));
          if (variableExpenses !== null) setVariable(amountInput(String(variableExpenses)));
          setError(null);
          setExpenseEstimateOpen(false);
        }}
      />
      <RebalanceModal
        proposal={rebalanceProposal}
        reason="budget"
        onKeep={() => {
          if (rebalanceProposal && rhythmHolds(rebalanceProposal)) clearGlobalRebalanceReview();
          else deferGlobalRebalance('budget');
          setRebalanceProposal(null);
          router.back();
        }}
        onApply={async () => {
          if (!rebalanceProposal) return;
          const loadingStartedAt = Date.now();
          await applyGlobalRebalance(rebalanceProposal);
          await waitForMinimumLoading(loadingStartedAt, MIN_INLINE_LOADING_MS);
          setRebalanceProposal(null);
          router.back();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.question, color: colors.text, marginBottom: 8 },
  body: { ...type.body, color: colors.textSecondary, marginBottom: 16 },
  capacity: { ...type.figure, color: colors.accent,
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    paddingVertical: 12,
    paddingHorizontal: 16,
    overflow: 'hidden',
    marginTop: 4 },
  capacityNote: { ...type.label, color: colors.textSecondary, marginTop: 12 },
  checks: { gap: 8, marginTop: 20, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  check: { ...type.label, color: colors.textSecondary },
  error: { ...type.bodyStrong, color: colors.accent, marginTop: 12 },
  estimateButton: { marginTop: -4, marginBottom: 8 },
});
