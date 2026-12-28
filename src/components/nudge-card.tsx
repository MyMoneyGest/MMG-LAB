import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, type } from '@/constants/theme';
import type { NudgeStep } from '@/lib/types';
import { SmallAmounts } from './small-amounts';
import { Button } from './ui';

type CardStep = Exclude<NudgeStep, 'progress'>;

const COPY: Record<CardStep, { title: string; body: string; action?: string }> = {
  first_amount: {
    title: 'Ta première petite somme',
    body: 'Même une pièce compte. Touche ce que tu as mis de côté, MMG le note.',
  },
  small_amount: {
    title: 'Un peu plus, sans attendre le rappel',
    body: 'Touche ce que tu as mis de côté. Ton rappel du mois ne bouge pas.',
  },
  where: {
    title: 'Où gardes-tu cet argent ?',
    body: 'Note l’endroit une fois, et tu le retrouveras ici.',
    action: "Indiquer l'endroit",
  },
  budget: {
    title: 'Ce projet tient-il dans ton mois ?',
    body: 'Deux minutes sur ton budget, et tu y vois plus clair.',
    action: 'Regarder mon budget',
  },
  holidays: {
    title: 'Joyeuses fêtes !',
    body: 'Les prochaines peuvent se préparer dès maintenant, un peu chaque mois.',
    action: 'Préparer les prochaines fêtes',
  },
  new_year: {
    title: 'Bonne année !',
    body: 'On commence en douceur. Touche ce que tu as mis de côté, MMG le note.',
  },
  back_to_school: {
    title: 'C’est la rentrée',
    body: 'La prochaine peut se préparer dès maintenant, un peu chaque mois.',
    action: 'Préparer la prochaine rentrée',
  },
};

/**
 * Le petit point, une fois dans l'app : la chose annoncée par le message, tout en
 * haut de la fiche. Sans elle, la notification mènerait à un écran où il faudrait
 * chercher quoi faire.
 */
export function NudgeCard({
  amounts,
  step,
  onAction,
  onPick,
  onDismiss,
}: {
  /** Les petites sommes de ce projet. */
  amounts: readonly number[];
  step: CardStep;
  onAction: () => void;
  /** Une petite somme touchée : la fiche ouvre la fenêtre du montant. */
  onPick: (amount: number) => void;
  onDismiss: () => void;
}) {
  const { title, body, action } = COPY[step];
  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>Petit point</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {action ? null : <SmallAmounts amounts={amounts} onPick={onPick} />}
      <View style={styles.buttons}>
        {action ? <Button label={action} onPress={onAction} /> : null}
        <Button label={action ? 'Plus tard' : 'Fermer'} variant="secondary" onPress={onDismiss} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    // Fond blanc et contour terracotta : sur le fond rosé, les textes de cette
    // carte passent sous le contraste lisible.
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.card,
    padding: 16,
    marginBottom: 16,
  },
  eyebrow: { ...type.eyebrow, color: colors.accent },
  title: { ...type.heading, color: colors.text, marginTop: 4 },
  body: { ...type.label, color: colors.textSecondary, marginTop: 4 },
  buttons: { gap: 8, marginTop: 12 },
});
