import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { RebalanceModal } from '@/components/rebalance-modal';
import { Button, Card, Field, Screen } from '@/components/ui';
import { colors, radius, type } from '@/constants/theme';
import { applyGlobalRebalance } from '@/lib/actions';
import { normalizeMoney } from '@/lib/currency';
import { parseAmountInput } from '@/lib/format';
import { forgetMenuReturns } from '@/lib/menu-return';
import { expectedPerMonth } from '@/lib/overview';
import { buildRebalanceProposalForCapacity, prudentCapacity } from '@/lib/plan';
import type { GlobalRebalanceProposal } from '@/lib/plan';
import { splitPresets } from '@/lib/split-goals';
import { useStore } from '@/lib/store';
import { MIN_INLINE_LOADING_MS, waitForMinimumLoading } from '@/lib/timing';
import { useMoney } from '@/lib/use-money';

// Mon mois (D7, 26/12/2026) : le montant que la personne met de côté chaque
// mois, saisi une fois. Patrick : « les gens n'ont qu'un seul montant fixe
// pour épargner, plusieurs projets indépendants rajoutent des calculs et
// l'appli devient une corvée ». Ce montant préremplit « Répartir un
// versement », et l'ensemble le compare à ce que les projets attendent. Quand
// les projets en demandent plus, le réajustement global existant ramène leurs
// plans dans ce montant, sur son accord seulement : rien n'est écrit sur les
// projets sans ce oui, et « Garder mes plans » ne programme aucune relance.

export default function MonthlyAmountScreen() {
  const router = useRouter();
  const { currency, currencyCode, money, amountInput } = useMoney();
  const goals = useStore((s) => s.goals);
  const budget = useStore((s) => s.budget);
  const monthlyAmount = useStore((s) => s.monthlyAmount);
  const setMonthlyAmount = useStore((s) => s.setMonthlyAmount);

  const [entered, setEntered] = useState(monthlyAmount ? amountInput(String(monthlyAmount)) : '');
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<GlobalRebalanceProposal | null>(null);

  // Un seul projet : rien à répartir, et tout se dit au singulier.
  const single = goals.length < 2;
  const theirs = single ? 'ton projet' : 'tes projets';
  const expects = single ? 'Ton projet attend' : 'Tes projets attendent';
  const now = new Date();
  const amount = parseAmountInput(entered, currencyCode);
  const valid = amount !== null && amount > 0;
  const expected = normalizeMoney(expectedPerMonth(goals, now, currencyCode), currencyCode);
  const capacity = budget ? prudentCapacity(budget) : null;
  const presets = [...new Set([...splitPresets(currencyCode), ...(expected > 0 ? [expected] : [])])].sort(
    (a, b) => a - b
  );
  // Positif : les projets attendent plus que le montant. Négatif : de la marge.
  const gap = valid && expected > 0 ? Math.round((expected - amount) * 100) / 100 : 0;

  const save = () => {
    if (!valid) {
      setError('Indique un montant par mois.');
      return;
    }
    setMonthlyAmount(amount);
    forgetMenuReturns();
    if (gap > 0) {
      const next = buildRebalanceProposalForCapacity(goals, amount, now, currencyCode);
      if (next.goals.length || !next.possible) {
        setProposal(next);
        return;
      }
    }
    router.back();
  };

  const remove = () => {
    setMonthlyAmount(undefined);
    forgetMenuReturns();
    router.back();
  };

  return (
    <Screen>
      <AppHeader showBack title="Mon mois" />
      <Card>
        <Text style={styles.title}>Combien mets-tu de côté chaque mois ?</Text>
        <Text style={styles.body}>
          {single
            ? 'MMG compare ce montant à ce que ton projet attend.'
            : 'Un seul montant, le tien. Il préremplit « Répartir un versement », et MMG le compare à ce que tes projets attendent.'}
        </Text>

        <Field
          label="Montant par mois"
          value={entered}
          onChangeText={(text) => {
            setEntered(amountInput(text));
            setError(null);
          }}
          keyboardType="decimal-pad"
          placeholder={expected > 0 ? amountInput(String(expected)) : '0'}
          suffix={currency.symbol}
          error={error}
        />
        <View style={styles.chips}>
          {presets.map((preset) => {
            const on = valid && amount === preset;
            return (
              <Pressable
                key={preset}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${money(preset)}${preset === expected ? `, ce que ${single ? 'ton projet attend' : 'tes projets attendent'}` : ''}`}
                onPress={() => {
                  setEntered(amountInput(String(preset)));
                  setError(null);
                }}
                style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                  {money(preset)}
                  {preset === expected ? ` · ${theirs}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.facts}>
          <Text style={styles.fact}>
            {expected > 0
              ? `${expects} ${money(expected)} par mois.`
              : "Aucun projet n'attend de mensualité pour le moment."}
          </Text>
          {capacity !== null ? (
            <Text style={styles.fact}>
              Sans te serrer, d'après ton budget : {money(Math.max(0, capacity))} par mois.
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Ouvre ton budget"
              onPress={() => router.push({ pathname: '/onboarding/budget', params: { standalone: '1' } })}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
              <Text style={styles.linkText}>Calculer un montant avec mon budget ›</Text>
            </Pressable>
          )}
        </View>

        {valid && gap > 0 ? (
          <Text style={styles.warn}>
            {expects} {money(gap)} de plus que ce montant. En enregistrant, MMG te proposera{' '}
            {single ? "de l'ajuster pour qu'il tienne dedans." : "de les ajuster pour qu'ils tiennent dedans."}
          </Text>
        ) : valid && gap < 0 ? (
          <Text style={styles.note}>
            {money(-gap)} de marge après {theirs}.
            {single ? '' : " La répartition d'un versement te laissera la main dessus."}
          </Text>
        ) : null}

        <Button label="Enregistrer" onPress={save} style={styles.save} />
        {monthlyAmount ? (
          <Pressable
            accessibilityRole="button"
            onPress={remove}
            style={({ pressed }) => [styles.removeLink, pressed && styles.pressed]}>
            <Text style={styles.removeText}>Retirer mon montant mensuel</Text>
          </Pressable>
        ) : null}
      </Card>
      <RebalanceModal
        proposal={proposal}
        reason="monthly"
        onKeep={() => {
          setProposal(null);
          router.back();
        }}
        onApply={async () => {
          if (!proposal) return;
          const loadingStartedAt = Date.now();
          await applyGlobalRebalance(proposal);
          await waitForMinimumLoading(loadingStartedAt, MIN_INLINE_LOADING_MS);
          setProposal(null);
          router.back();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.question, color: colors.text, marginBottom: 8 },
  body: { ...type.body, color: colors.textSecondary, marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.cardSoft },
  chipText: { ...type.labelStrong, color: colors.text },
  chipTextOn: { color: colors.accent },
  facts: {
    gap: 6,
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  fact: { ...type.label, color: colors.textSecondary },
  link: { alignSelf: 'flex-start', paddingVertical: 4 },
  linkText: { ...type.labelStrong, color: colors.accent },
  warn: {
    ...type.label,
    color: colors.accent,
    backgroundColor: `${colors.accent}14`,
    borderRadius: radius.field,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 16,
  },
  note: {
    ...type.label,
    color: colors.textSecondary,
    backgroundColor: colors.cardSoft,
    borderRadius: radius.field,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 16,
  },
  save: { marginTop: 16 },
  removeLink: { alignSelf: 'center', paddingVertical: 12, marginTop: 4 },
  removeText: { ...type.labelStrong, color: colors.textSecondary },
  pressed: { opacity: 0.6 },
});
