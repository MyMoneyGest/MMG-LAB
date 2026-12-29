import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import {
  PlayfairDisplay_400Regular_Italic,
  PlayfairDisplay_700Bold,
} from '@expo-google-fonts/playfair-display';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppDialog } from '@/components/app-dialog';
import { CrashBoundary } from '@/components/crash-boundary';
import { PendingReminderModal } from '@/components/pending-reminder-modal';
import type { PendingReminderChoice } from '@/components/pending-reminder-modal';
import { AccountNotice } from '@/components/account-notice';
import { StorageNotices, StorageProblemScreen } from '@/components/storage-notice';
import { colors } from '@/constants/theme';
import { flushPendingEvents, track } from '@/lib/analytics';
import { forwardLastCrash, installCrashRecorder, setCrashScreen } from '@/lib/crash-report';
import { pageRemoved } from '@/lib/menu-return';
import { mergePendingReminders } from '@/lib/notification-model';
import type { PendingReminder } from '@/lib/notification-model';
import {
  addReminderOpenListener,
  addReminderReceivedListener,
  notificationPermissionState,
  openedByMidCycleNudge,
  scheduleNudges,
  takePresentedReminders,
} from '@/lib/notifications';
import { LockGate } from '@/components/lock-gate';
import { startAccountSync } from '@/lib/account-sync';
import { useAppLock } from '@/lib/app-lock';
import { reminderNoticeId } from '@/lib/notices';
import { renewReminders } from '@/lib/reminder-sync';
import { useRestoreReport } from '@/lib/restore-report';
import { useStorageHealth } from '@/lib/safe-storage';
import { amountsMuted, useStore } from '@/lib/store';

SplashScreen.preventAutoHideAsync();
// Avant le premier écran : une panne au démarrage doit laisser une trace aussi.
installCrashRecorder();

function waitForStoreHydration(): Promise<void> {
  if (useStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
    if (useStore.persist.hasHydrated()) {
      unsubscribe();
      resolve();
    }
  });
}

export default function RootLayout() {
  return (
    <CrashBoundary>
      <RootNavigation />
    </CrashBoundary>
  );
}

function RootNavigation() {
  const router = useRouter();
  // Forme générale de l'écran (« goal/[id] »), sans identifiant : c'est elle
  // qu'une note de panne retient.
  const screen = useSegments().join('/') || 'index';
  useEffect(() => setCrashScreen(screen), [screen]);
  const [fontsLoaded, fontError] = useFonts({
    'Serif-Bold': PlayfairDisplay_700Bold,
    'Serif-Italic': PlayfairDisplay_400Regular_Italic,
    'Sans-Regular': Inter_400Regular,
    'Sans-SemiBold': Inter_600SemiBold,
    'Sans-Bold': Inter_700Bold,
  });
  const country = useStore((state) => state.country);
  const currencyCode = useStore((state) => state.currencyCode);
  const readProblem = useStorageHealth((state) => state.readProblem);
  const restoreReport = useRestoreReport((state) => state.message);
  const clearRestoreReport = useRestoreReport((state) => state.clear);
  const doorClosed = useAppLock((lock) => lock.state === 'locked' || lock.state === 'unknown');
  const appOpenTracked = useRef(false);
  // Sans compte, cet effet n'envoie rien et n'ouvre aucune connexion.
  useEffect(() => startAccountSync(), []);

  // Les messages d'accueil de la cloche (Patrick, 29/12/2026) : pour tout le monde, avec ou
  // sans compte, une fois, à la première ouverture de cette version sur ce téléphone.
  useEffect(() => {
    const welcome = () => {
      const { welcomedAt, setWelcomedAt } = useStore.getState();
      if (!welcomedAt) setWelcomedAt(new Date().toISOString());
    };
    if (useStore.persist.hasHydrated()) welcome();
    else return useStore.persist.onFinishHydration(welcome);
  }, []);
  const [pendingReminders, setPendingReminders] = useState<PendingReminder[]>([]);
  const enqueueReminders = useCallback((reminders: PendingReminder[]) => {
    setPendingReminders((current) => mergePendingReminders(current, reminders));
  }, []);

  // app_open : une seule fois, après hydratation ET choix du pays. Un nouveau
  // lancement V2 n'est donc jamais classé « pays inconnu » avant confirmation.
  useEffect(() => {
    const send = async () => {
      if (appOpenTracked.current) return;
      const state = useStore.getState();
      if (!state.country) return;
      appOpenTracked.current = true;
      if (await openedByMidCycleNudge()) return;
      // `notifPermission` dit si cette personne PEUT recevoir un rappel. Sans
      // lui, une rétention basse est illisible : on ne sait pas si le rituel a
      // échoué ou s'il n'a jamais eu lieu. C'est un état, pas une identité —
      // aucune donnée personnelle, et il suit l'évolution d'une ouverture à
      // l'autre (quelqu'un peut l'accorder plus tard dans les réglages).
      const notifPermission = await notificationPermissionState();
      track('app_open', {
        metadata: {
          country: state.country,
          currencyCode: state.currencyCode,
          notifPermission,
        },
      });
    };
    if (useStore.persist.hasHydrated()) void send();
    else return useStore.persist.onFinishHydration(() => void send());
  }, [country, currencyCode]);

  // Complète les rappels du mois de tous les projets, puis repart de cette
  // ouverture et reprogramme tous les petits points, à chaque passage au premier
  // plan : on n'écrit pas à quelqu'un qui vient de venir. Trace aussi, une fois,
  // ceux dont l'heure est passée depuis la dernière fois.
  useEffect(() => {
    const refresh = async () => {
      await waitForStoreHydration();
      useStore.getState().recordAppOpen();
      // Rejoue les événements qu'une panne de mesure avait mis en file. C'est
      // ici que le réseau est le plus souvent revenu, et l'appel ne bloque
      // rien : un échec laisse simplement la file en place.
      void flushPendingEvents();
      void forwardLastCrash();
      await renewReminders();
      await scheduleNudges();
    };
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, []);

  // L'œil vient de changer : l'écran verrouillé dit la même chose que l'app.
  const muted = useStore(amountsMuted);
  useEffect(() => {
    if (useStore.persist.hasHydrated()) void renewReminders();
  }, [muted]);

  // Boucle de rétention : notification → deep link vers le bon projet.
  useEffect(
    () =>
      addReminderOpenListener((reminder) => {
        const { notificationId, goalId, responseKey, action, isTest, reminderKind } = reminder;
        void (async () => {
          await waitForStoreHydration();
          const goal = useStore.getState().goals.find((candidate) => candidate.id === goalId);
          const cycle = reminder.cycleId
            ? goal?.reminderCycles?.find((candidate) => candidate.id === reminder.cycleId)
            : undefined;
          // Ouvert depuis le téléphone : la cloche ne le comptera pas comme manqué.
          useStore
            .getState()
            .markNoticesRead([cycle ? reminderNoticeId(goalId, cycle) : notificationId]);
          if (!goal || cycle?.settledAt) return;
          setPendingReminders((current) =>
            current.filter((reminder) => reminder.notificationId !== notificationId)
          );
          if (reminderKind === 'mid_cycle_nudge') {
            router.push({
              pathname: '/goal/[id]',
              params: { id: goalId, from: 'mid-cycle-nudge' },
            });
            return;
          }
          // `source` sépare les deux façons d'ouvrir un rappel. Sans elle, les
          // deux chemins se confondraient dans une seule courbe et on ne
          // saurait plus lequel marche — voir la note sur l'autre chemin dans
          // `handlePendingChoice`.
          if (!isTest) {
            const row = {
              goalId,
              metadata: { goalId, source: 'notification' as const },
            };
            if (useStore.persist.hasHydrated()) {
              track('reminder_opened', row);
            } else {
              const unsubscribe = useStore.persist.onFinishHydration(() => {
                unsubscribe();
                track('reminder_opened', row);
              });
            }
          }
          router.push({
            pathname: '/goal/[id]',
            params: {
              id: goalId,
              from: isTest ? 'test-reminder' : 'reminder',
              ...(action === 'open'
                ? {}
                : {
                    notificationAction: action,
                    notificationIsTest: isTest ? '1' : '0',
                    responseKey,
                  }),
            },
          });
        })();
      }),
    [router]
  );

  // Ouverture normale de l'app : retire les rappels du tiroir Android et propose leurs actions.
  useEffect(() => {
    let active = true;

    const enqueueIfGoalExists = async (reminders: PendingReminder[]) => {
      if (!reminders.length) return;
      await waitForStoreHydration();
      if (!active) return;
      const goals = useStore.getState().goals;
      enqueueReminders(
        reminders.filter((reminder) => {
          const goal = goals.find((candidate) => candidate.id === reminder.goalId);
          if (!goal) return false;
          const cycle = reminder.cycleId
            ? goal.reminderCycles?.find((candidate) => candidate.id === reminder.cycleId)
            : undefined;
          return !cycle?.settledAt;
        })
      );
    };

    const inspectPresented = async () => {
      const reminders = await takePresentedReminders();
      await enqueueIfGoalExists(reminders);
    };

    void inspectPresented();
    const removeReceivedListener = addReminderReceivedListener((reminder) => {
      void enqueueIfGoalExists([reminder]);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void inspectPresented();
    });

    return () => {
      active = false;
      removeReceivedListener();
      appStateSubscription.remove();
    };
  }, [enqueueReminders]);

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  /**
   * L'AUTRE chemin d'ouverture d'un rappel, et il était invisible à la mesure.
   *
   * Quand on ouvre MMG normalement alors qu'un rappel attend dans le tiroir,
   * l'app le retire et propose ses trois actions dans une fenêtre. C'est un
   * parcours délibéré, construit exprès — et il ne produisait aucun événement,
   * parce que `track('reminder_opened')` ne vivait que dans le listener des
   * réponses aux notifications. Tout l'usage passant par ici était donc compté
   * zéro, d'un montant qu'on ne pouvait même pas estimer.
   *
   * « Fermer pour le moment » ne compte pas : c'est l'équivalent de balayer la
   * notification sans la toucher, qui ne compte pas non plus. On enregistre
   * l'engagement, pas l'exposition — la même règle que pour `nudge_shown`.
   *
   * Pas de double compte possible : un rappel ouvert DEPUIS la notification est
   * retiré de `pendingReminders` par le listener avant d'arriver ici.
   */
  const handlePendingChoice = (choice: PendingReminderChoice) => {
    const reminder = pendingReminders[0];
    if (!reminder) return;
    setPendingReminders((current) => current.slice(1));
    // « Fermer pour le moment » le laisse dans la cloche, encore à voir.
    if (choice === 'ignore') return;
    const cycle = useStore
      .getState()
      .goals.find((goal) => goal.id === reminder.goalId)
      ?.reminderCycles?.find((candidate) => candidate.id === reminder.cycleId);
    if (cycle) useStore.getState().markNoticesRead([reminderNoticeId(reminder.goalId, cycle)]);
    if (!reminder.isTest) {
      track('reminder_opened', {
        goalId: reminder.goalId,
        metadata: { goalId: reminder.goalId, source: 'in_app' },
      });
    }
    router.push({
      pathname: '/goal/[id]',
      params: {
        id: reminder.goalId,
        from: reminder.isTest ? 'test-reminder' : 'reminder',
        notificationAction: choice,
        notificationIsTest: reminder.isTest ? '1' : '0',
        responseKey: `pending:${reminder.notificationId}:${choice}`,
      },
    });
  };

  if (!fontsLoaded && !fontError) return null;
  if (readProblem) {
    return (
      <>
        <StatusBar style="dark" />
        <StorageProblemScreen problem={readProblem} />
      </>
    );
  }

  return (
    // Les gestes reconnus par le téléphone (glisser entre les onglets d'un projet) en ont besoin.
    <GestureHandlerRootView style={styles.root}>
      <StatusBar style="dark" />
      <Stack
        screenListeners={{ beforeRemove: (event) => pageRemoved(event.data.action.type) }}
        screenOptions={{
          headerShown: false,
          // Sur Android, une page entre et sort par le côté (Patrick, 29/12/2026) : l'animation
          // d'origine la faisait monter du bas, et « retour » donnait un défilement à l'envers.
          animation: process.env.EXPO_OS === 'android' ? 'slide_from_right' : 'default',
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <LockGate />
      <PendingReminderModal
        // Une fenêtre passe devant tout : porte fermée, le rappel attend qu'elle s'ouvre.
        reminder={doorClosed ? null : (pendingReminders[0] ?? null)}
        onChoice={handlePendingChoice}
      />
      <AppDialog
        visible={restoreReport !== null}
        title="Données restaurées"
        message={restoreReport ?? ''}
        tone="success"
        onClose={clearRestoreReport}
      />
      <AccountNotice />
      <StorageNotices />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
