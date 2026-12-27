import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, ReduceMotion, ZoomIn } from 'react-native-reanimated';

import { colors } from '@/constants/theme';
import { fitFontSize, formatDate, formatMonth } from '@/lib/format';
import { hapticContributionLogged, hapticGoalReached } from '@/lib/haptics';
import type { DepositVerdict } from '@/lib/plan';
import { useMoney } from '@/lib/use-money';
import { Button } from './ui';

// Le « moment marquant » : écran sombre réservé à la confirmation d'un
// versement. Ton non-punitif et encourageant.

/** Chaque phrase dit ce qui vient de se passer, jamais « moins » à qui a tout mis. */
const VERDICT_TEXT: Record<DepositVerdict, string> = {
  less: "Même moins que prévu, c'est déjà bien : le plan s'ajuste tout seul.",
  planned: "C'est la somme prévue : ton plan avance comme convenu.",
  more: "C'est plus que prévu : le plan s'ajuste tout seul.",
  extra: "C'est un extra : ton prochain rappel est maintenu.",
};

export function ConfirmationOverlay({
  visible,
  amount,
  goalName,
  nextReminderAt,
  nextAmount,
  done,
  cycleAnchorAt,
  verdict = 'planned',
  freeMode,
  onClose,
}: {
  visible: boolean;
  amount: number;
  goalName: string;
  nextReminderAt?: string;
  nextAmount?: number;
  /** true si l'objectif est atteint avec ce versement */
  done?: boolean;
  cycleAnchorAt?: string;
  /** ce que le versement représente face à la somme prévue (projet guidé) */
  verdict?: DepositVerdict;
  freeMode?: boolean;
  onClose: () => void;
}) {
  const { money } = useMoney();

  // La vibration accompagne l'apparition de l'écran, pas l'appui sur le bouton :
  // c'est le moment où le versement est acquis. `done` est figé tant que
  // l'écran reste ouvert (il vient d'un seul objet d'état), donc pas de
  // double déclenchement.
  useEffect(() => {
    if (!visible) return;
    if (done) hapticGoalReached();
    else hapticContributionLogged();
  }, [visible, done]);

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      {/* Heure et batterie en clair sur ce fond sombre. Retiré dès la fermeture,
          sans attendre la fin du fondu : l'écran d'après est blanc. */}
      {visible ? <StatusBar style="light" /> : null}
      <View style={styles.container}>
        <Animated.View
          entering={ZoomIn.duration(320).reduceMotion(ReduceMotion.System)}
          style={styles.badge}>
          <Text style={styles.badgeCheck}>✓</Text>
        </Animated.View>
        {done ? (
          <Animated.View
            entering={ZoomIn.delay(200).duration(320).reduceMotion(ReduceMotion.System)}
            style={styles.milestonePill}>
            <Text style={styles.milestoneText}>Objectif atteint</Text>
          </Animated.View>
        ) : null}
        <Animated.View
          entering={FadeInUp.delay(320).duration(320).reduceMotion(ReduceMotion.System)}
          style={styles.copy}>
          <Text style={styles.eyebrow}>{done ? 'Félicitations' : "C'est noté"}</Text>
          <Text
            style={[styles.amount, { fontSize: fitFontSize(money(amount), 52) }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.4}>
            {money(amount)}
          </Text>
          <Text style={styles.message}>
            {done
              ? `« ${goalName} » est financé. Tu viens d'atteindre ton objectif 🎉`
              : freeMode
                ? `mis de côté pour « ${goalName} ». Ton objectif avance, à ton rythme.`
                : `mis de côté pour « ${goalName} ». ${VERDICT_TEXT[verdict]}`}
          </Text>
        </Animated.View>
        {cycleAnchorAt ? (
          <Animated.Text
            entering={FadeInUp.delay(500).duration(300).reduceMotion(ReduceMotion.System)}
            style={styles.cycleInfo}>
            Ce versement compte pour {formatMonth(cycleAnchorAt)}.
          </Animated.Text>
        ) : null}
        {!done && nextReminderAt && (freeMode || (nextAmount !== undefined && nextAmount > 0)) ? (
          <Animated.View
            entering={FadeInUp.delay(620).duration(300).reduceMotion(ReduceMotion.System)}
            style={styles.nextCard}>
            <Text style={styles.nextLabel}>Prochain rappel</Text>
            <Text style={styles.nextValue}>
              {freeMode
                ? `${formatDate(nextReminderAt)} · montant libre`
                : `${formatDate(nextReminderAt)} · ${money(nextAmount ?? 0)} conseillés`}
            </Text>
          </Animated.View>
        ) : null}
        <Animated.View
          entering={FadeInUp.delay(760).duration(300).reduceMotion(ReduceMotion.System)}
          style={styles.cta}>
          <Button label="Continuer" variant="light-on-dark" onPress={onClose} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.dark,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  badge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
  },
  badgeCheck: { color: '#FFFFFF', fontSize: 42, fontWeight: '800' },
  milestonePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 14,
    marginTop: -12,
    marginBottom: 18,
  },
  milestoneText: {
    color: colors.textOnDark,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  copy: { alignItems: 'center', alignSelf: 'stretch' },
  eyebrow: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textOnDarkMuted,
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  amount: { fontSize: 52, fontWeight: '800', color: colors.textOnDark, marginBottom: 14 },
  message: {
    fontSize: 17,
    color: colors.textOnDarkMuted,
    textAlign: 'center',
    lineHeight: 25,
    marginBottom: 28,
  },
  cycleInfo: {
    color: colors.textOnDark,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: -16,
    marginBottom: 24,
  },
  nextCard: {
    backgroundColor: 'rgba(247, 242, 234, 0.08)',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 30,
  },
  nextLabel: { fontSize: 13, fontWeight: '700', color: colors.textOnDarkMuted, textTransform: 'uppercase', letterSpacing: 1 },
  nextValue: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textOnDark,
    marginTop: 4,
    // Un montant en FCFA passe sur deux lignes : centré comme tout l'écran.
    textAlign: 'center',
  },
  cta: { alignSelf: 'stretch', width: '100%' },
});
