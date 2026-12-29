import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Modal } from '@/components/app-modal';
import Animated, {
  Easing,
  FadeIn,
  FadeInUp,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { colors, type } from '@/constants/theme';
import { fitFontSize, formatDate, formatMonth } from '@/lib/format';
import { hapticContributionLogged, hapticGoalReached } from '@/lib/haptics';
import type { DepositVerdict } from '@/lib/plan';
import { useMoney } from '@/lib/use-money';
import { Button } from './ui';

// Le « moment marquant » : écran sombre réservé à la confirmation d'un
// versement. Ton non-punitif et encourageant.
//
// Il arrive et repart en fondu enchaîné (Patrick, 28/12/2026 : « le passage est trop
// brut »). Le fondu d'une fenêtre système dure un quart de seconde et ne se règle pas :
// la fenêtre est donc transparente, et c'est son fond qui se dissout sur la fiche.
//
// L'enregistrement se passe dans la même fenêtre. Quand il avait la sienne, iOS fermait
// l'une avant d'ouvrir l'autre : la fiche blanche réapparaissait, puis tout devenait noir.
const ARRIVE_MS = 420;
/** Le contenu s'efface d'abord, le fond ensuite : jamais deux textes l'un sur l'autre. */
const CONTENT_LEAVES_MS = 240;
const VEIL_LEAVES_MS = 560;
const LEAVE_MS = CONTENT_LEAVES_MS / 2 + VEIL_LEAVES_MS;
/** Si le téléphone n'annonce pas l'ouverture : jamais une fenêtre invisible qui bloque tout. */
const SHOW_FALLBACK_MS = 800;

// Un fondu n'est pas un mouvement : il reste, même quand le téléphone réduit les animations.
const fade = (to: number, duration: number) =>
  withTiming(to, {
    duration,
    easing: Easing.inOut(Easing.quad),
    reduceMotion: ReduceMotion.Never,
  });

/** Chaque phrase dit ce qui vient de se passer, jamais « moins » à qui a tout mis. */
const VERDICT_TEXT: Record<DepositVerdict, string> = {
  less: "Même moins que prévu, c'est déjà bien : le plan s'ajuste tout seul.",
  planned: "C'est la somme prévue : ton plan avance comme convenu.",
  more: "C'est plus que prévu : le plan s'ajuste tout seul.",
  extra: "C'est un extra : ton prochain rappel est maintenu.",
};

export function ConfirmationOverlay({
  saving,
  visible,
  amount,
  goalName,
  nextReminderAt,
  nextAmount,
  done,
  cycleAnchorAt,
  verdict = 'planned',
  freeMode,
  onLeave,
  onClose,
}: {
  /** Le versement s'enregistre : le fond est là, le résultat pas encore. */
  saving: boolean;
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
  /** Dès l'appui sur « Continuer » : l'écran couvre encore tout. */
  onLeave?: () => void;
  /** Une fois l'écran entièrement parti. */
  onClose: () => void;
}) {
  const { glance } = useMoney();

  // La vibration accompagne l'apparition de l'écran, pas l'appui sur le bouton :
  // c'est le moment où le versement est acquis. `done` est figé tant que
  // l'écran reste ouvert (il vient d'un seul objet d'état), donc pas de
  // double déclenchement.
  useEffect(() => {
    if (!visible) return;
    if (done) hapticGoalReached();
    else hapticContributionLogged();
  }, [visible, done]);

  const veil = useSharedValue(0);
  const content = useSharedValue(1);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: content.value }));
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const open = saving || visible;
  const arrived = useRef(false);
  // À l'ouverture réelle de la fenêtre : iOS attend que la précédente soit partie.
  const arrive = () => {
    if (arrived.current) return;
    arrived.current = true;
    veil.value = fade(1, ARRIVE_MS);
  };
  useEffect(() => {
    if (!open) return;
    setLeaving(false);
    arrived.current = false;
    content.value = 1;
    veil.value = 0;
    const fallback = setTimeout(arrive, SHOW_FALLBACK_MS);
    return () => {
      clearTimeout(fallback);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [open]);
  const leave = () => {
    if (leaving || !visible) return;
    setLeaving(true);
    onLeave?.();
    content.value = fade(0, CONTENT_LEAVES_MS);
    veil.value = withDelay(
      CONTENT_LEAVES_MS / 2,
      fade(0, VEIL_LEAVES_MS),
      ReduceMotion.Never
    );
    timer.current = setTimeout(onClose, LEAVE_MS);
  };

  return (
    <Modal
      visible={open}
      onShow={arrive}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={leave}>
      {/* Heure et batterie en clair sur ce fond sombre. Retiré dès la fermeture,
          sans attendre la fin du fondu : l'écran d'après est blanc. */}
      {open && !leaving ? <StatusBar style="light" /> : null}
      <Animated.View style={[styles.container, veilStyle]}>
        {!visible ? (
          <Animated.View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Enregistrement du versement…"
            entering={FadeIn.delay(260).duration(260).reduceMotion(ReduceMotion.Never)}
            exiting={FadeOut.duration(180).reduceMotion(ReduceMotion.Never)}
            style={styles.saving}>
            <ActivityIndicator size="large" color={colors.textOnDark} />
            <Text style={styles.savingText}>Enregistrement du versement…</Text>
          </Animated.View>
        ) : (
          <Animated.View style={[styles.content, contentStyle]}>
            <Animated.View
              entering={ZoomIn.delay(120).duration(360).reduceMotion(ReduceMotion.System)}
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
                style={[styles.amount, { fontSize: fitFontSize(glance(amount), 52) }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.4}>
                {glance(amount)}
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
                    : `${formatDate(nextReminderAt)} · ${glance(nextAmount ?? 0)} conseillés`}
                </Text>
              </Animated.View>
            ) : null}
            <Animated.View
              entering={FadeInUp.delay(760).duration(300).reduceMotion(ReduceMotion.System)}
              style={styles.cta}>
              <Button label="Continuer" variant="light-on-dark" onPress={leave} />
            </Animated.View>
          </Animated.View>
        )}
      </Animated.View>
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
  content: { alignSelf: 'stretch', alignItems: 'center' },
  // Hors du flux : il s'efface pendant que le résultat prend sa place.
  saving: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 16 },
  savingText: { ...type.bodyStrong, color: colors.textOnDarkMuted },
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
