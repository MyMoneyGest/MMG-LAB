import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import { receivedNotices, unreadNotices } from '@/lib/notices';
import { useStore } from '@/lib/store';
import { BellIcon } from './tab-icons';

// La cloche, à côté du M (Patrick, 28/12/2026). Elle compte ce que la personne a
// manqué : un rappel déjà noté ou un message ouvert depuis le téléphone n'y est pas.

export function NoticeBell() {
  const router = useRouter();
  const goals = useStore((s) => s.goals);
  const pastNudges = useStore((s) => s.pastNudges);
  const readNotices = useStore((s) => s.readNotices);
  // Un rappel peut avoir sonné pendant que l'app dormait : on recompte au retour.
  useStore((s) => s.lastAppOpenAt);

  const welcomedAt = useStore((s) => s.welcomedAt);
  const missed = unreadNotices(
    receivedNotices(goals, pastNudges ?? [], new Date(), welcomedAt),
    readNotices
  ).length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        missed
          ? `Notifications, ${missed} ${missed > 1 ? 'nouvelles' : 'nouvelle'}`
          : 'Notifications'
      }
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.bell, pressed && styles.pressed]}>
      <BellIcon color={colors.text} />
      {missed ? (
        <View style={styles.count}>
          <Text maxFontSizeMultiplier={1.2} style={styles.countText}>
            {missed > 9 ? '9+' : missed}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: {
    // En rond, comme le compte à l'autre bout de l'en-tête (Patrick, 29/12/2026).
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  pressed: { opacity: 0.7 },
  count: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 11, lineHeight: 14, fontWeight: '800', color: '#FFFFFF' },
});
