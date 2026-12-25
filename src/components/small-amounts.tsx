import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, type } from '@/constants/theme';
import { logSmallAmount, undoSmallAmount } from '@/lib/actions';
import { remainingAmount } from '@/lib/plan';
import { useStore } from '@/lib/store';
import type { Goal } from '@/lib/types';
import { useMoney } from '@/lib/use-money';

const UNDO_MS = 8000;

/**
 * Noter une petite somme en un geste, pour que chaque visite serve à quelque
 * chose. Aucune question, aucun écran : on touche, c'est noté, et un « Annuler »
 * reste là quelques secondes. La réponse s'affiche ici même et non en haut de
 * page, où la personne ne regarde pas.
 */
export function SmallAmounts({ goal, title }: { goal: Goal; title?: string }) {
  const { currency, money } = useMoney();
  const [saving, setSaving] = useState(false);
  const [last, setLast] = useState<{ id: string; amount: number } | null>(null);

  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setLast(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [last]);

  // La somme qui finit le projet passe par le grand bouton : atteindre son
  // objectif mérite son écran, pas une ligne discrète.
  const amounts = currency.smallAmounts.filter((amount) => amount < remainingAmount(goal));

  const run = async (work: (current: Goal) => Promise<void>) => {
    const current = useStore.getState().goals.find((candidate) => candidate.id === goal.id);
    if (saving || !current) return;
    setSaving(true);
    try {
      await work(current);
    } finally {
      setSaving(false);
    }
  };

  if (!amounts.length && !last) return null;

  return (
    <View style={styles.box}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <View style={styles.row}>
        {amounts.map((amount) => (
          <Pressable
            key={amount}
            accessibilityRole="button"
            accessibilityLabel={`Noter ${money(amount)} mis de côté`}
            accessibilityState={{ disabled: saving }}
            disabled={saving}
            onPress={() =>
              void run(async (current) => {
                const contribution = await logSmallAmount(current, amount);
                setLast({ id: contribution.id, amount });
              })
            }
            style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}>
            <Text style={styles.chipText}>+ {money(amount)}</Text>
          </Pressable>
        ))}
      </View>
      {last ? (
        <View accessibilityLiveRegion="polite" style={styles.done}>
          <Text style={styles.doneText}>✓ {money(last.amount)} notés</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Annuler les ${money(last.amount)} notés`}
            disabled={saving}
            hitSlop={10}
            onPress={() =>
              void run(async (current) => {
                await undoSmallAmount(current, last.id);
                setLast(null);
              })
            }>
            <Text style={styles.undo}>Annuler</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, gap: 8 },
  title: { ...type.labelStrong, color: colors.textSecondary },
  // `wrap` : en FCFA ou en gros caractères, trois pastilles passent à la ligne
  // au lieu de rétrécir.
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipPressed: { opacity: 0.6 },
  chipText: { ...type.bodyStrong, color: colors.accent },
  done: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  // Pas en vert : à cette taille, `success` ne se lit pas assez (contraste 2,8).
  doneText: { ...type.labelStrong, color: colors.text },
  undo: { ...type.labelStrong, color: colors.accent, textDecorationLine: 'underline' },
});
