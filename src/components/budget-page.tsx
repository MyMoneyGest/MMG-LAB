import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, type } from '@/constants/theme';
import { formatDayMonth } from '@/lib/format';
import { expectedPerMonth, monthlyRows } from '@/lib/overview';
import type { MonthlyRow } from '@/lib/overview';
import { SAFETY_MARGIN, prudentCapacity, resteAVivre } from '@/lib/plan';
import { useStore } from '@/lib/store';
import { useMoney } from '@/lib/use-money';
import { AppHeader } from './app-header';
import { Button, Card, Eyebrow } from './ui';

// La page « Mon budget » de l'écran d'ensemble, troisième onglet de la
// maquette V02 : une page de lecture, pas un formulaire. Ce que la personne
// met de côté chaque mois (« Mon mois », D7), sa capacité prudente d'après
// son budget, et ce que ses projets attendent, projet par projet, avec
// l'écart. Les deux formulaires existants (« Mon mois », « Ton budget »)
// s'ouvrent d'ici ; rien ne se saisit sur cette page, et ses montants
// passent par l'œil (`glance`), comme partout sur l'ensemble.
//
// Depuis le 28/12/2026 elle s'ouvre aussi du menu (`/budget`), donc avec un seul projet ou
// aucun : les phrases suivent.

export function BudgetPage() {
  const router = useRouter();
  const goals = useStore((s) => s.goals);
  const budget = useStore((s) => s.budget);
  const monthlyAmount = useStore((s) => s.monthlyAmount);
  const { currencyCode, glance } = useMoney();

  const now = new Date();
  const rows = monthlyRows(goals, now, currencyCode);
  const expected = expectedPerMonth(goals, now, currencyCode);
  const capacity = budget ? prudentCapacity(budget) : null;
  // La référence de l'écart : le montant fixé par la personne d'abord (c'est
  // son chiffre), sinon la capacité calculée, comme la ligne de l'ensemble.
  const reference: Reference | null =
    monthlyAmount && monthlyAmount > 0
      ? { kind: 'monthly', amount: monthlyAmount }
      : capacity !== null
        ? { kind: 'capacity', amount: capacity }
        : null;
  const single = goals.length < 2;
  const gap =
    reference && expected > 0 ? Math.round((reference.amount - expected) * 100) / 100 : null;

  return (
    <>
      <Card>
        <Eyebrow>Mon mois</Eyebrow>
        {monthlyAmount ? (
          <>
            <Text style={styles.figure}>{glance(monthlyAmount)}</Text>
            <Text style={styles.body}>
              {single
                ? 'Ce que tu mets de côté chaque mois.'
                : 'Ce que tu mets de côté chaque mois, tous projets confondus.'}
            </Text>
          </>
        ) : (
          <Text style={styles.body}>
            {single
              ? 'Ce que tu peux mettre de côté chaque mois. MMG le compare à ce que ton projet attend.'
              : "Un seul montant pour tous tes projets : il préremplit la répartition d'un versement, et l'ensemble le compare à ce que tes projets attendent."}
          </Text>
        )}
        <Button
          variant="secondary"
          label={monthlyAmount ? 'Modifier mon mois' : 'Fixer mon mois'}
          onPress={() => router.push('/monthly-amount')}
          style={styles.action}
        />
      </Card>

      <Card>
        <Eyebrow>Ce que je peux mettre de côté</Eyebrow>
        {budget ? (
          <>
            <Row label="Revenus nets" value={glance(budget.income)} />
            <Row label="Charges fixes" value={glance(budget.fixedCharges)} />
            <Row label="Dépenses variables" value={glance(budget.variableExpenses)} />
            <Row label="Reste à vivre" value={glance(resteAVivre(budget))} />
            <Row
              label={`Sans te serrer, marge de ${Math.round(SAFETY_MARGIN * 100)} %`}
              value={glance(Math.max(0, prudentCapacity(budget)))}
              strong
            />
          </>
        ) : (
          <Text style={styles.body}>
            Trois ordres de grandeur suffisent pour estimer ce que tu peux mettre de côté sans te
            serrer.
          </Text>
        )}
        <Button
          variant="secondary"
          label={budget ? 'Ajuster mon budget' : 'Remplir mon budget'}
          onPress={() => router.push({ pathname: '/onboarding/budget', params: { standalone: '1' } })}
          style={styles.action}
        />
      </Card>

      {goals.length ? (
        <Card>
          <Eyebrow>{single ? 'Mon projet chaque mois' : 'Mes projets chaque mois'}</Eyebrow>
          {rows.map((row) => (
            <Row
              key={row.id}
              label={row.name}
              value={rowValue(row, glance)}
              serif
              muted={row.kind !== 'expected'}
            />
          ))}
          {single ? null : <Row label="Ensemble" value={glance(expected)} strong />}
          {gap !== null && reference ? (
            <Text style={[styles.verdict, gap < 0 && styles.verdictOver]}>
              {budgetVerdict(gap, reference.kind, glance, single)}
            </Text>
          ) : expected > 0 ? (
            <Text style={styles.body}>
              Fixe ton mois ou remplis ton budget pour savoir si ce rythme tient.
            </Text>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

type Reference = { kind: 'monthly' | 'capacity'; amount: number };

function Row({
  label,
  value,
  strong = false,
  muted = false,
  serif = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
  /** Le nom d'un projet, ce sont les mots de la personne : en serif, sans poids. */
  serif?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text numberOfLines={2} style={[styles.rowLabel, serif && styles.rowLabelSerif, strong && styles.rowLabelStrong]}>
        {label}
      </Text>
      <Text style={[styles.rowValue, strong && styles.rowValueStrong, muted && styles.rowValueMuted]}>
        {value}
      </Text>
    </View>
  );
}

/** Ce qu'un projet attend ce mois-ci, en un mot quand ce n'est pas un montant. */
export function rowValue(row: MonthlyRow, glance: (amount: number) => string): string {
  switch (row.kind) {
    case 'expected':
      return glance(row.amount);
    case 'free':
      return 'Montant libre';
    case 'upcoming':
      return `Dès le ${formatDayMonth(row.at)}`;
    case 'reached':
      return 'Atteint';
  }
}

/** L'écart entre ce que les projets attendent et la référence, en une phrase. */
export function budgetVerdict(
  gap: number,
  reference: 'monthly' | 'capacity',
  glance: (amount: number) => string,
  /** Un seul projet : la même chose, au singulier. */
  single = false
): string {
  if (reference === 'capacity') {
    if (gap > 0) return `D'après ton budget, il te reste ${glance(gap)} par mois après ${single ? 'ton projet' : 'tes projets'}.`;
    if (gap === 0) return `${single ? 'Ton projet tient' : 'Tes projets tiennent'} tout juste dans ton budget.`;
    return `${single ? 'Ton projet attend' : 'Tes projets attendent'} ${glance(-gap)} de plus par mois que ce que ton budget permet.`;
  }
  const what = 'ton mois';
  if (single) {
    if (gap > 0) return `Il te reste ${glance(gap)} par mois après ton projet, sur ${what}.`;
    if (gap === 0) return `Ton projet prend exactement ${what}.`;
    return `Ton projet attend ${glance(-gap)} de plus que ${what}.`;
  }
  if (gap > 0) return `Il te reste ${glance(gap)} par mois après tes projets, sur ${what}.`;
  if (gap === 0) return `Tes projets prennent exactement ${what}.`;
  return `Tes projets attendent ${glance(-gap)} de plus que ${what}.`;
}

const styles = StyleSheet.create({
  body: { ...type.body, color: colors.textSecondary, marginTop: 8 },
  figure: {
    fontFamily: fonts.sansBold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    marginTop: 8,
  },
  action: { marginTop: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowLabel: { ...type.body, color: colors.textSecondary, flex: 1 },
  rowLabelSerif: { fontFamily: fonts.serifItalic, fontSize: 16, lineHeight: 22, color: colors.text },
  rowLabelStrong: { ...type.bodyStrong, color: colors.text },
  rowValue: { ...type.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  rowValueStrong: { color: colors.accent },
  rowValueMuted: { ...type.label, color: colors.textSecondary },
  // L'écart : discret quand il reste de la marge, à l'accent quand les projets dépassent.
  verdict: { ...type.label, color: colors.textSecondary, marginTop: 12 },
  verdictOver: { ...type.labelStrong, color: colors.accent },
});

/** L'en-tête de la page, à part : il reste en haut pendant que la page défile dessous. */
export function BudgetHeader({ showBack = false }: { showBack?: boolean }) {
  return <AppHeader title="Mon budget" showBack={showBack} menuKey="/budget" />;
}
BudgetHeader.pinsToTop = true;
