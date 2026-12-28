import type { ComponentType } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { colors, radius, type } from '@/constants/theme';

export interface ActionTile {
  key: string;
  label: string;
  /** Le geste en entier, pour le lecteur d'écran : le libellé est court. */
  spoken: string;
  Icon: ComponentType<{ color: string }>;
  onPress: () => void;
}

/** Ce que la rangée prend hors du texte : marges de l'écran et de la carte, icônes, écarts. */
const ROW_CHROME = 188;
/** Largeur des trois libellés mis bout à bout, pour une taille de 1. */
const LABELS_WIDTH = 15.1;
const LABEL_MAX = 13;
const LABEL_MIN = 11;

/**
 * Taille du libellé, calculée d'après l'écran. `adjustsFontSizeToFit` ne convient pas : dans une
 * case dont la largeur suit le texte, il le réduisait à presque rien (vu le 28/12/2026).
 * `null` : trop serré, les boutons passent l'un sous l'autre.
 */
export function rowLabelSize(width: number, fontScale: number): number | null {
  const fits = Math.floor((2 * (width - ROW_CHROME)) / (LABELS_WIDTH * fontScale)) / 2;
  return fits < LABEL_MIN ? null : Math.min(LABEL_MAX, fits);
}

/**
 * Des actions de même rang, côte à côte (Patrick, 28/12/2026). Un lien, un bouton puis un
 * autre lien, l'un sous l'autre, donnaient l'impression de restes ajoutés après coup.
 *
 * Aux couleurs de l'app, les mêmes pour les trois. Un vert, un bleu et un ocre pastel ont été
 * essayés puis retirés le même jour : ils n'existaient nulle part ailleurs dans MMG.
 */
export function ActionTiles({ actions }: { actions: ActionTile[] }) {
  const { width, fontScale } = useWindowDimensions();
  const rowSize = rowLabelSize(width, fontScale);
  const stacked = rowSize === null;
  return (
    <View style={[styles.row, stacked && styles.stack]}>
      {actions.map(({ key, label, spoken, Icon, onPress }) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          hitSlop={{ top: 3, bottom: 3 }}
          onPress={onPress}
          style={({ pressed }) => [
            styles.tile,
            !stacked && styles.tileInRow,
            pressed && styles.pressed,
          ]}>
          <Icon color={colors.accent} />
          <Text numberOfLines={1} style={[styles.label, { fontSize: rowSize ?? LABEL_MAX }]}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, marginTop: 8 },
  stack: { flexDirection: 'column' },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 38,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.field,
    backgroundColor: colors.card,
  },
  // La largeur suit le libellé : « Autre montant » en demande plus que les deux autres.
  tileInRow: { flexGrow: 1, flexShrink: 1 },
  pressed: { backgroundColor: colors.cardSoft },
  label: { ...type.labelStrong, flexShrink: 1, lineHeight: 18, color: colors.text },
});
