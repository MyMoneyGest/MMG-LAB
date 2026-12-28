import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text } from 'react-native';

import { colors, radius, type } from '@/constants/theme';
import { hasNotificationPermission, notificationsSupported } from '@/lib/notifications';

/**
 * Les rappels ne peuvent pas arriver sur ce téléphone. Relu à chaque retour sur l'écran,
 * et au retour des réglages.
 */
export function useRemindersOff(): [boolean, (off: boolean) => void] {
  const [off, setOff] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!notificationsSupported) return; // web : pas de rappels, pas de message
      const check = () =>
        void hasNotificationPermission()
          .then((granted) => setOff(!granted))
          .catch(() => {});
      check();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') check();
      });
      return () => subscription.remove();
    }, [])
  );
  return [off, setOff];
}

/**
 * Le message, et le chemin : l'écran des notifications sait demander l'autorisation ou
 * ouvrir les réglages. Sur un téléphone neuf qui reprend les données de l'ancien, MMG n'a
 * jamais posé la question : la personne n'aurait même pas trouvé l'app dans les réglages.
 */
export function RemindersOffLine() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Ouvre les notifications, où tu peux les activer"
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
      <Text style={styles.text}>Ton téléphone ne te préviendra pas : les rappels sont coupés.</Text>
      <Text style={styles.action}>Activer ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.banner,
    borderRadius: radius.field,
    padding: 14,
    marginBottom: 12,
  },
  text: { ...type.label, flex: 1, color: colors.text },
  action: { ...type.bodyStrong, color: colors.accent },
  pressed: { opacity: 0.6 },
});
