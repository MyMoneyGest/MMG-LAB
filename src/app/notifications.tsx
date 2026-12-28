import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/app-header';
import { Button, Card, Screen } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { formatMonth, formatReminderDay } from '@/lib/format';
import { nextReminder, noticeDate, receivedNotices, unreadNotices } from '@/lib/notices';
import type { Notice } from '@/lib/notices';
import { notificationPermissionState, requestNotificationPermission } from '@/lib/notifications';
import type { NotificationPermissionState } from '@/lib/notifications';
import { renewReminders } from '@/lib/reminder-sync';
import { useStore } from '@/lib/store';
import { CATEGORY_EMOJI } from '@/lib/types';

// Ce que la cloche ouvre : les rappels et petits points arrivés ces deux derniers
// mois, projet par projet. Un toucher mène au projet concerné, comme le ferait la
// notification elle-même. Les nouveautés restent en relief pendant la visite, puis
// ne le sont plus : les avoir vues suffit, rien à cocher.

export default function NotificationsScreen() {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);

  const goals = useStore((s) => s.goals);
  const pastNudges = useStore((s) => s.pastNudges);
  const readNotices = useStore((s) => s.readNotices);
  const markNoticesRead = useStore((s) => s.markNoticesRead);
  const setOpenNudge = useStore((s) => s.setOpenNudge);
  // Un message arrivé pendant que l'app dormait s'ajoute au retour.
  useStore((s) => s.lastAppOpenAt);

  const [fresh, setFresh] = useState<readonly string[]>([]);
  const [permission, setPermission] = useState<NotificationPermissionState | null>(null);

  const now = new Date();
  const welcomedAt = useStore((s) => s.welcomedAt);
  const notices = receivedNotices(goals, pastNudges ?? [], now, welcomedAt);
  const unread = unreadNotices(notices, readNotices).map((notice) => notice.id);
  const unreadKey = unread.join('|');
  useEffect(() => {
    if (!hydrated || !unreadKey) return;
    const ids = unreadKey.split('|');
    setFresh((current) => [...current, ...ids]);
    markNoticesRead(ids);
  }, [hydrated, markNoticesRead, unreadKey]);

  const readPermission = useCallback(async () => {
    setPermission(await notificationPermissionState());
  }, []);
  useEffect(() => {
    void readPermission();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void readPermission();
    });
    return () => subscription.remove();
  }, [readPermission]);

  if (!hydrated) return null;

  const off = permission === 'denied' || permission === 'blocked';
  const turnOn = async () => {
    if (permission === 'blocked') {
      await Linking.openSettings();
      return;
    }
    if (await requestNotificationPermission()) await renewReminders();
    await readPermission();
  };

  const open = (notice: Notice) => {
    if (notice.kind === 'welcome') {
      if (notice.href) router.push(notice.href);
      return;
    }
    if (notice.kind === 'nudge' && notice.step && notice.step !== 'progress') {
      // La fiche propose la même chose que le message, comme après la notification.
      setOpenNudge({ goalId: notice.goalId, step: notice.step, at: new Date().toISOString() });
    }
    router.dismissTo({
      pathname: '/goal/[id]',
      params: {
        id: notice.goalId,
        from: notice.kind === 'nudge' ? 'mid-cycle-nudge' : 'reminder',
      },
    });
  };

  const next = nextReminder(goals, now);

  return (
    <Screen>
      <AppHeader showBack title="Notifications" fallbackHref="/" />

      {off ? (
        <View style={styles.off}>
          <Text style={styles.offTitle}>Les notifications sont coupées pour MMG.</Text>
          <Text style={styles.offText}>
            Tes rappels s'affichent ici, mais ton téléphone ne te prévient pas.
          </Text>
          <Button
            label={permission === 'blocked' ? 'Ouvrir les réglages' : 'Activer les notifications'}
            onPress={() => void turnOn()}
          />
        </View>
      ) : null}

      <Card>
        {notices.length === 0 ? (
          <Text style={styles.empty}>
            Rien pour l'instant. Tes rappels et tes petits points s'afficheront ici quand ils
            seront arrivés.
          </Text>
        ) : (
          notices.map((notice, index) => {
            const isNew = fresh.includes(notice.id) || unread.includes(notice.id);
            const date = noticeDate(notice.at, now);
            return (
              <Pressable
                key={notice.id}
                accessibilityRole="button"
                accessibilityLabel={`${isNew ? 'Nouveau. ' : ''}${notice.goalName}, ${date}. ${notice.body}`}
                accessibilityHint={notice.kind === 'welcome' ? 'Ouvre la page' : 'Ouvre le projet'}
                onPress={() => open(notice)}
                style={({ pressed }) => [
                  styles.row,
                  index === 0 && styles.rowFirst,
                  pressed && styles.pressed,
                ]}>
                <View style={styles.icon}>
                  <Text style={styles.emoji}>
                    {notice.emoji ?? CATEGORY_EMOJI[notice.category] ?? CATEGORY_EMOJI.other}
                  </Text>
                </View>
                <View style={styles.copy}>
                  <View style={styles.head}>
                    <Text numberOfLines={1} style={styles.name}>
                      {notice.goalName}
                    </Text>
                    {isNew ? <View style={styles.dot} /> : null}
                  </View>
                  <Text style={styles.body}>{notice.body}</Text>
                  <Text style={styles.date}>{date}</Text>
                </View>
              </Pressable>
            );
          })
        )}
      </Card>

      {next && !off ? (
        <Text style={styles.next}>
          Prochain rappel : {formatReminderDay(next.at.getDate())} {formatMonth(next.at)} à{' '}
          {next.at.getHours()} h, pour « {next.goalName} ».
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  off: {
    backgroundColor: colors.cardSoft,
    borderColor: colors.cardSoftBorder,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: 18,
    gap: 8,
    marginBottom: 12,
  },
  offTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  offText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginBottom: 6 },
  empty: { fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowFirst: { borderTopWidth: 0, paddingTop: 0 },
  pressed: { opacity: 0.6 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 20 },
  copy: { flex: 1, gap: 3 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
  body: { fontSize: 14, lineHeight: 20, color: colors.text },
  date: { fontSize: 12.5, color: colors.textSecondary },
  next: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
});
