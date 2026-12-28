import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, type } from '@/constants/theme';
import { useMoney } from '@/lib/use-money';

/**
 * Trois petites sommes à portée de doigt, pour que chaque visite serve à quelque
 * chose. Un toucher ne note rien : il ouvre la fenêtre du montant, déjà remplie, puis
 * tout se passe comme pour un autre versement (Patrick, 28/12/2026 : « si tu cliques
 * par erreur, ça te modifie ton plan », « le parcours doit être pareil »).
 */
export function SmallAmounts({
  amounts,
  title,
  onPick,
}: {
  /** Déjà à la mesure du projet (cf. `smallAmountsFor`). */
  amounts: readonly number[];
  title?: string;
  onPick: (amount: number) => void;
}) {
  const { money } = useMoney();
  if (!amounts.length) return null;

  return (
    <View style={styles.box}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <View style={styles.row}>
        {amounts.map((amount) => (
          <Pressable
            key={amount}
            accessibilityRole="button"
            accessibilityLabel={`Noter ${money(amount)} mis de côté`}
            onPress={() => onPick(amount)}
            style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}>
            <Text style={styles.chipText}>+ {money(amount)}</Text>
          </Pressable>
        ))}
      </View>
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
});
