import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { Button, Card, ProgressRing, Screen } from '@/components/ui';
import { colors, type } from '@/constants/theme';
import { formatDate } from '@/lib/format';
import {
  goalSavingsMode,
  goalStartsInFuture,
  progressPct,
  progressText,
  projectedEndDate,
  remainingAmount,
  savedTotal,
} from '@/lib/plan';
import { splitCandidates } from '@/lib/split-goals';
import { useStore } from '@/lib/store';
import { useMoney } from '@/lib/use-money';

// Tous les projets d'un coup d'œil : un panneau par projet, avec le même
// anneau que sur sa fiche et ses trois repères (objectif, restant, échéance).
// Patrick, 26/12/2026 : « si quelqu'un clique sur un projet, ça lui ouvre la
// vue actuelle », puis « en dessous dans le carré on a la place pour ces
// infos ». La fiche reste l'endroit où l'on agit sur UN projet.
//
// Depuis le lot D (26/12), le geste qui concerne tous les projets part d'ici :
// « Mettre de côté » ouvre l'écran de répartition (`split.tsx`). En général
// les gens n'ont qu'un seul montant à épargner ; le calcul par projet est ce
// qui rend plusieurs projets pénibles.
//
// Le projet actif vient en premier, comme dans le menu : l'écran et le menu
// racontent le même ordre.

export default function ProjectsScreen() {
  const router = useRouter();
  // Même attente que l'aiguillage de l'accueil : rien n'est rendu tant que le
  // stockage n'est pas relu, sinon un écran vide ferait croire à zéro projet.
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const goals = useStore((s) => s.goals);
  const lastViewedGoalId = useStore((s) => s.lastViewedGoalId);
  const { glance } = useMoney();

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  if (!hydrated) return null;
  if (goals.length === 0) return <Redirect href="/" />;

  const active = goals.find((goal) => goal.id === lastViewedGoalId);
  const ordered = active ? [active, ...goals.filter((goal) => goal.id !== active.id)] : goals;
  // Répartir n'a de sens qu'entre au moins deux projets qui peuvent recevoir.
  const candidates = splitCandidates(goals);
  const canSplit = candidates.length >= 2;

  return (
    <Screen
      footer={
        canSplit ? (
          <Button label="Mettre de côté" onPress={() => router.push('/split')} />
        ) : undefined
      }>
      <AppHeader showBack title="Mes projets" />
      {ordered.map((goal) => {
        const saved = savedTotal(goal);
        const remaining = remainingAmount(goal);
        const reached = remaining <= 0;
        const endDate = formatDate(projectedEndDate(goal));
        const status = reached
          ? 'Atteint'
          : goalStartsInFuture(goal)
            ? 'À venir'
            : goalSavingsMode(goal) === 'free'
              ? 'Libre'
              : 'En cours';
        const pctLabel = progressText(goal);
        return (
          // Le panneau entier est UN bouton pour le lecteur d'écran : son
          // libellé dit tout ce que l'anneau montre.
          <Pressable
            key={goal.id}
            accessibilityRole="button"
            accessibilityLabel={`${goal.name}, ${status}, ${pctLabel} % atteint, ${glance(saved)} mis de côté, objectif ${glance(goal.targetAmount)}, restant ${glance(remaining)}, échéance ${endDate}`}
            accessibilityHint="Ouvre la fiche du projet"
            onPress={() => router.push({ pathname: '/goal/[id]', params: { id: goal.id } })}
            style={({ pressed }) => [pressed && styles.panelPressed]}>
            <Card>
              <View style={styles.panelHead}>
                <Text numberOfLines={2} style={styles.name}>
                  {goal.name}
                </Text>
                <Text style={styles.statusPill}>{status}</Text>
              </View>
              <View style={styles.ring}>
                <ProgressRing
                  pct={progressPct(goal)}
                  pctText={pctLabel}
                  amount={glance(saved)}
                  size={150}
                  strokeWidth={12}
                />
              </View>
              {/* Les trois repères de la fiche, dans le même ordre et la même
                  tenue, pour que l'œil retrouve ici ce qu'il connaît déjà. */}
              <View style={styles.statsRow}>
                <View style={styles.stat}>
                  <Text style={styles.statLabel}>Objectif</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.statValue}>
                    {glance(goal.targetAmount)}
                  </Text>
                </View>
                <View style={[styles.stat, styles.statMiddle]}>
                  <Text style={styles.statLabel}>Restant</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.statValue}>
                    {glance(remaining)}
                  </Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statLabel}>Échéance</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.statValueDate}>
                    {endDate}
                  </Text>
                </View>
              </View>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  panelPressed: { opacity: 0.85 },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  name: { ...type.title, color: colors.text, flex: 1 },
  statusPill: {
    ...type.caption,
    color: colors.accent,
    backgroundColor: colors.cardSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  ring: { alignItems: 'center', marginBottom: 16 },
  // Même rangée que sur la fiche : trois tiers, un filet au-dessus, les
  // montants au pas « figure », la date au pas « bodyStrong » pour tenir
  // dans son tiers.
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 16,
  },
  stat: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  statMiddle: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  statLabel: { ...type.eyebrow, color: colors.textSecondary },
  statValue: { ...type.figure, color: colors.text, minHeight: type.figure.lineHeight + 1 },
  statValueDate: {
    ...type.bodyStrong,
    color: colors.text,
    minHeight: type.bodyStrong.lineHeight + 1,
  },
});
