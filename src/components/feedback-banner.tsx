import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, FadeOutUp, ReduceMotion } from 'react-native-reanimated';

import { colors, radius } from '@/constants/theme';

export interface FeedbackMessage {
  key: string;
  title: string;
  detail: string;
  /** Rien n'a été fait : un « i », pas une coche qui dirait le contraire. */
  tone?: 'info';
}

export function FeedbackBanner({
  message,
  onFinished,
  duration = 4200,
  floating = false,
}: {
  message: FeedbackMessage;
  onFinished: () => void;
  duration?: number;
  /**
   * Posé en bas de l'écran, au-dessus des onglets, plutôt qu'en haut de la page : les
   * boutons qui le déclenchent sont en bas, et personne ne le voyait (Patrick, 28/12/2026).
   */
  floating?: boolean;
}) {
  useEffect(() => {
    const timer = setTimeout(onFinished, duration);
    return () => clearTimeout(timer);
  }, [duration, message.key, onFinished]);

  return (
    <Animated.View
      entering={FadeInDown.duration(360).reduceMotion(ReduceMotion.System)}
      exiting={(floating ? FadeOutDown : FadeOutUp).duration(280).reduceMotion(ReduceMotion.System)}
      accessibilityLiveRegion="polite"
      style={floating && styles.floating}>
      {/* Un toucher le range : il couvre un instant ce qu'il y a dessous. */}
      <Pressable
        accessibilityHint="Toucher pour fermer"
        onPress={onFinished}
        style={[styles.banner, floating && styles.bannerFloating]}>
        <View style={styles.badge}>
          <Text style={styles.check}>{message.tone === 'info' ? 'i' : '✓'}</Text>
        </View>
        <View style={styles.copy}>
          <Text style={styles.title}>{message.title}</Text>
          <Text style={styles.detail}>{message.detail}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    padding: 13,
    marginBottom: 12,
  },
  bannerFloating: { marginBottom: 0 },
  // Le fond est requis par l'ombre d'Android.
  floating: {
    borderRadius: radius.field,
    backgroundColor: colors.cardSoft,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  check: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  copy: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: '800' },
  detail: { color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 2 },
});
