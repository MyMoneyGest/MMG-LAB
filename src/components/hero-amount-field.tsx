import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, fonts, type } from '@/constants/theme';

/**
 * La grande somme en tête de « Répartir un versement » et de « Noter un imprévu ».
 *
 * La largeur vient d'un texte invisible, pas du champ. Un champ se mesure sur ce
 * que le clavier vient d'écrire, avant que l'app n'y glisse l'espace des milliers :
 * « 3500 » devenait « 3 500 » dans une largeur trop courte, et le premier chiffre
 * était coupé ; à l'inverse, un raccourci plus court laissait un vide avant la
 * devise. Le texte, lui, est toujours mesuré sur ce qui est affiché.
 */
export function HeroAmountField({
  label,
  value,
  onChangeText,
  suffix,
}: {
  /** Ce que dit le lecteur d'écran ; le libellé visible reste à l'écran appelant. */
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  suffix: string;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.field}>
        <Text
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          numberOfLines={1}
          ellipsizeMode="clip"
          style={[styles.amount, styles.ruler]}>
          {value || '0'}
        </Text>
        <TextInput
          accessibilityLabel={label}
          autoFocus
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.textSecondary}
          selectionColor={colors.accent}
          selectTextOnFocus
          value={value}
          onChangeText={onChangeText}
          style={[styles.amount, styles.input]}
        />
      </View>
      <Text style={styles.suffix}>{suffix}</Text>
    </View>
  );
}

/** Place du curseur de part et d'autre du nombre, reprise sur l'écart avant la devise. */
const CARET_ROOM = 6;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 8 - CARET_ROOM, marginBottom: 12 },
  field: { minWidth: 64, flexShrink: 1, paddingHorizontal: CARET_ROOM },
  amount: {
    fontFamily: fonts.sansBold,
    fontSize: 36,
    lineHeight: 44,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  ruler: { opacity: 0 },
  input: { ...StyleSheet.absoluteFill, padding: 0 },
  suffix: { ...type.heading, color: colors.textSecondary },
});
