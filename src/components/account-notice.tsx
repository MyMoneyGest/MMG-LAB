import { usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, type } from '@/constants/theme';
import { pauseReason } from '@/lib/account-copy';
import { useAccountSync } from '@/lib/account-sync';
import { useStorageHealth } from '@/lib/safe-storage';
import { useStore } from '@/lib/store';

// La sauvegarde du compte s'est arrêtée, ou n'aboutit plus depuis des jours : se croire sauvegardé
// serait pire que ne pas avoir de compte. Un bandeau, pas une fenêtre (il peut arriver
// pendant un « C'est noté »), et « Plus tard » le range jusqu'à la prochaine ouverture.

export function AccountNotice() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const savedAt = useStore((s) => s.account?.savedAt);
  const linked = useStore((s) => Boolean(s.account));
  const status = useAccountSync((s) => s.status);
  const writeFailing = useStorageHealth((s) => s.writeFailing);
  const [later, setLater] = useState(false);
  const reason = pauseReason(status, savedAt);
  if (!linked || later || writeFailing || !reason) return null;
  if (pathname === '/account' || pathname === '/connexion' || pathname === '/legal') return null;

  return (
    <View accessibilityLiveRegion="polite" style={[styles.strip, { top: insets.top + 8 }]}>
      <Text style={styles.title}>Ta sauvegarde est en pause</Text>
      <Text style={styles.body}>{reason}</Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setLater(true)}
          style={({ pressed }) => pressed && styles.pressed}>
          <Text style={styles.later}>Plus tard</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.push('/account')}
          style={({ pressed }) => pressed && styles.pressed}>
          <Text style={styles.open}>Voir ›</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Le fond est requis par l'ombre d'Android.
  strip: {
    position: 'absolute',
    left: 12,
    right: 12,
    backgroundColor: colors.cardSoft,
    borderWidth: 1,
    borderColor: colors.cardSoftBorder,
    borderRadius: radius.field,
    padding: 13,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  title: { ...type.bodyStrong, color: colors.text },
  body: { ...type.label, color: colors.textSecondary, marginTop: 2 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 22, marginTop: 8 },
  later: { ...type.bodyStrong, color: colors.textSecondary },
  open: { ...type.bodyStrong, color: colors.accent },
  pressed: { opacity: 0.6 },
});
