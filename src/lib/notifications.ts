import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

import { APP_SCHEME } from './app-scheme';
import { DEFAULT_CURRENCY, formatMoney } from './currency';
import {
  goalActivationDate,
  cyclesToSchedule,
  goalSavingsMode,
  goalReminderHour,
  nextReminderFromCycles,
  normalizedReminderCycles,
  nudgeEnabled,
  remainingAmount,
  remindersAhead,
  reminderAtForCycle,
  savedTotal,
  suggestedAmount,
  surplusForCycle,
} from './plan';
import {
  createReminderInbox,
  pendingReminderFromNotification,
  REMINDER_ACTION_IDENTIFIERS,
  reminderActionFromIdentifier,
} from './notification-model';
import { hashSeed, nudgeMessage, nudgeTitle } from './nudge-copy';
import { nudgeSteps, planNudges, seasonId } from './nudge-planner';
import { track } from './analytics';
import type {
  PendingReminder,
  ReminderKind,
  ReminderNotificationAction,
} from './notification-model';
import { amountsMuted, useStore } from './store';
import { Goal, NudgeStep, OpenNudge, ReminderCycle, ScheduledNudge } from './types';

// Des rappels datés par cycle, programmés à 9h : un éventuel report ponctuel
// et plusieurs ancres mensuelles indépendantes. Le tap ouvre l'app en deep link
// sur le bon projet (data.goalId, géré dans app/_layout.tsx).
//
// expo-notifications est chargé paresseusement : sur web il n'existe pas, et
// dans Expo Go Android le module jette une erreur dès l'import (retiré du
// client depuis le SDK 53). Dans ces deux environnements tout est neutralisé —
// le rituel complet se teste sur iPhone (Expo Go) et via le dev build Android.

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export const notificationsSupported =
  Platform.OS !== 'web' && !(Platform.OS === 'android' && isExpoGo);

type NotificationsModule = typeof import('expo-notifications');

let cachedModule: NotificationsModule | null = null;

function getNotifications(): NotificationsModule | null {
  if (!notificationsSupported) return null;
  if (!cachedModule) {
    cachedModule = require('expo-notifications') as NotificationsModule;
    cachedModule.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  }
  return cachedModule;
}

const CHANNEL_ID = 'reminders';
// Android. Canal distinct, importance basse : un petit point arrive sans son ni bannière
// intrusive, et l'utilisateur peut le couper sans toucher au canal des vrais
// rappels mensuels. L'identifiant date de l'ancien message de mi-parcours : le
// garder évite de rallumer les messages de quelqu'un qui a coupé ce canal.
const NUDGE_CHANNEL_ID = 'mid_cycle_nudges';
const ACTION_CATEGORY_ID = 'mmg_reminder_actions';

export interface ReminderNotificationResponse {
  notificationId: string;
  goalId: string;
  responseKey: string;
  action: ReminderNotificationAction;
  isTest: boolean;
  reminderKind: ReminderKind;
  cycleId?: string;
}

export type TestReminderResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'permission' | 'error' };

export interface ScheduledGoalReminders {
  reminderCycles: ReminderCycle[];
  nextReminderAt: string;
  notificationId: undefined;
  followingNotificationId: undefined;
  followingReminderAt: undefined;
  canIgnoreCurrentReminder: false;
  skippedRegularReminderAt: undefined;
}

let lastTestNotificationId: string | null = null;
const deliveredResponseKeys = new Set<string>();
const reminderInbox = createReminderInbox();
let initialNotificationResponsePromise:
  | Promise<import('expo-notifications').NotificationResponse | null>
  | null = null;

function initialNotificationResponse(N: NotificationsModule) {
  if (!initialNotificationResponsePromise) {
    initialNotificationResponsePromise = N.getLastNotificationResponseAsync();
  }
  return initialNotificationResponsePromise;
}

async function ensureAndroidChannel(N: NotificationsModule): Promise<void> {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Rappels mensuels',
    importance: N.AndroidImportance.HIGH,
  });
}

async function ensureAndroidNudgeChannel(N: NotificationsModule): Promise<void> {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync(NUDGE_CHANNEL_ID, {
    name: 'Petits points (facultatifs)',
    importance: N.AndroidImportance.LOW,
  });
}

async function ensureReminderActions(N: NotificationsModule): Promise<void> {
  await N.setNotificationCategoryAsync(ACTION_CATEGORY_ID, [
    {
      identifier: REMINDER_ACTION_IDENTIFIERS.done,
      buttonTitle: 'Fait',
      options: {
        opensAppToForeground: true,
        isAuthenticationRequired: false,
        isDestructive: false,
      },
    },
    {
      identifier: REMINDER_ACTION_IDENTIFIERS.edit,
      buttonTitle: 'Modifier',
      options: {
        opensAppToForeground: true,
        isAuthenticationRequired: false,
        isDestructive: false,
      },
    },
    {
      identifier: REMINDER_ACTION_IDENTIFIERS.postpone,
      buttonTitle: 'Reporter',
      options: {
        opensAppToForeground: true,
        isAuthenticationRequired: false,
        isDestructive: false,
      },
    },
  ]);
}

/**
 * Demande la permission de notification. À appeler à la création du premier
 * objectif ou après une action explicite de test — jamais à l'ouverture de l'app.
 */
export async function requestNotificationPermission(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  await ensureAndroidChannel(N);
  const current = await N.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await N.requestPermissionsAsync();
  return asked.granted;
}

export async function hasNotificationPermission(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  const current = await N.getPermissionsAsync();
  return current.granted;
}

/**
 * État de la permission, SANS jamais la demander.
 *
 * Pourquoi ce n'est pas `hasNotificationPermission()` : celle-ci répond `false`
 * aussi bien pour un refus que pour une plateforme où le module n'existe pas
 * (web, Expo Go Android). Pour l'interface, les deux cas se valent — il n'y
 * aura pas de rappel. Pour la mesure, ils ne se valent pas du tout : l'un dit
 * que la personne a dit non, l'autre qu'on ne lui a jamais posé la question.
 *
 * Les confondre nous a coûté cher. On a longtemps vu « un seul rappel ouvert
 * sur vingt-trois projets » sans pouvoir dire si les rappels étaient refusés,
 * impossibles, ou simplement arrivés trop tard — la mesure ne distinguait rien.
 *
 * `blocked` est le cas qui mérite une action : la personne a refusé et le
 * système ne redemandera plus ; seul un détour par les réglages la rétablit.
 */
export type NotificationPermissionState = 'granted' | 'denied' | 'blocked' | 'unavailable';

export async function notificationPermissionState(): Promise<NotificationPermissionState> {
  const N = getNotifications();
  if (!N) return 'unavailable';
  try {
    const current = await N.getPermissionsAsync();
    if (current.granted) return 'granted';
    return current.canAskAgain ? 'denied' : 'blocked';
  } catch {
    // Une permission illisible ne doit jamais empêcher l'app de démarrer ni de
    // tracer son ouverture : on dit « inconnu » plutôt que de laisser remonter.
    return 'unavailable';
  }
}

/**
 * Le texte du rappel. `muted` : la personne a caché ses montants, l'écran verrouillé ne les
 * dit pas non plus. Le nom du projet reste : il dit de quoi on parle, pas combien.
 */
export function reminderBody({
  name,
  free,
  surplus,
  amount,
  muted,
}: {
  name: string;
  free: boolean;
  /** Déjà mis de côté ce mois-ci, en plus du versement prévu. */
  surplus: string | null;
  amount: string;
  muted: boolean;
}): string {
  if (free) {
    if (!surplus) {
      return `C'est ton rappel pour « ${name} ». Mets de côté le montant qui te convient aujourd'hui.`;
    }
    const done = muted ? 'Tu as déjà mis de côté' : `Tu as déjà mis ${surplus}`;
    return `${done} ce mois-ci pour « ${name} ». Ajoute quelque chose seulement si tu le souhaites.`;
  }
  if (surplus) {
    return muted
      ? `Tu as déjà mis de côté ce mois-ci pour « ${name} ». Ton versement prévu : fait, ou tu ajustes ?`
      : `Tu as déjà mis ${surplus} ce mois-ci. Ton versement prévu (${amount}) : fait, ou tu ajustes ?`;
  }
  return muted
    ? `C'est le moment de mettre de côté pour « ${name} ». Même moins que prévu, c'est déjà bien.`
    : `Mets ${amount} de côté pour « ${name} ». Même moins, c'est déjà bien.`;
}

/**
 * (Re)programme l'échéance courante et, si nécessaire, le rappel mensuel conservé.
 * Retourne leurs identifiants natifs éventuels.
 *
 * Chaque rappel annonce le montant que l'app affichera CE JOUR-LÀ si rien n'est
 * noté d'ici là, et non celui du jour de la programmation : plusieurs rappels sont
 * posés d'avance, et ils annonçaient tous le montant du premier. Tout versement,
 * report ou réglage reprogramme, donc le texte reste juste.
 */
export async function scheduleGoalReminders(goal: Goal): Promise<ScheduledGoalReminders> {
  const now = new Date();
  const cleanCycles = normalizedReminderCycles(goal, now).map((cycle) => ({
    ...cycle,
    anchorNotificationId: undefined,
    postponedNotificationId: undefined,
    midCycleNotificationId: undefined,
  }));
  const result = (reminderCycles: ReminderCycle[]): ScheduledGoalReminders => ({
    reminderCycles,
    nextReminderAt: nextReminderFromCycles(reminderCycles).toISOString(),
    notificationId: undefined,
    followingNotificationId: undefined,
    followingReminderAt: undefined,
    canIgnoreCurrentReminder: false,
    skippedRegularReminderAt: undefined,
  });
  const N = getNotifications();
  if (!N) return result(cleanCycles);
  try {
    await cancelGoalReminder(goal);
    if (remainingAmount(goal) <= 0) {
      return result(cleanCycles);
    }
    await ensureAndroidChannel(N);
    await ensureReminderActions(N);
    const currencyCode = useStore.getState().currencyCode ?? DEFAULT_CURRENCY;
    const muted = amountsMuted(useStore.getState());
    const toSchedule = new Set(
      cyclesToSchedule(goal, now, remindersAhead(useStore.getState().goals)).map(
        (cycle) => cycle.id
      )
    );
    const scheduleCycle = async (cycle: ReminderCycle): Promise<ReminderCycle> => {
      if (!toSchedule.has(cycle.id)) return cycle;
      let scheduledCycle = cycle;
      const when = reminderAtForCycle(cycle);
      if (when > now) {
        try {
          const isPostponed = Boolean(cycle.postponedTo);
          const surplus = isPostponed ? 0 : surplusForCycle(goal, cycle);
          const freeMode = goalSavingsMode(goal) === 'free';
          const amount = suggestedAmount(goal, when, currencyCode);
          const body = reminderBody({
            name: goal.name,
            free: freeMode,
            surplus: surplus > 0 ? formatMoney(surplus, currencyCode) : null,
            amount: formatMoney(amount, currencyCode),
            muted,
          });
          const notificationId = await N.scheduleNotificationAsync({
            content: {
              title: 'MMG : ton rituel du mois',
              body,
              data: {
                goalId: goal.id,
                cycleId: cycle.id,
                url: `${APP_SCHEME}://goal/${goal.id}`,
                reminderKind: isPostponed ? 'postponed' : 'anchor',
              },
              categoryIdentifier: ACTION_CATEGORY_ID,
            },
            trigger: {
              type: N.SchedulableTriggerInputTypes.DATE,
              date: when,
              channelId: CHANNEL_ID,
            },
          });
          scheduledCycle = isPostponed
            ? { ...scheduledCycle, postponedNotificationId: notificationId }
            : { ...scheduledCycle, anchorNotificationId: notificationId };
        } catch {
          // Un cycle qui échoue ne doit pas empêcher les autres échéances d'être programmées.
        }
      }
      // Les petits points sont programmés globalement (espacement partagé entre
      // projets) par scheduleNudges(), pas cycle par cycle.
      return scheduledCycle;
    };
    const reminderCycles = await Promise.all(cleanCycles.map(scheduleCycle));
    return result(reminderCycles);
  } catch {
    return result(cleanCycles);
  }
}

/** Petites choses que ce projet peut proposer aujourd'hui, dans l'ordre. */
function stepsForGoal(goal: Goal): NudgeStep[] {
  return nudgeSteps({
    hasSaved: savedTotal(goal) > 0,
    hasLocation: Boolean(goal.savingsLocation),
    hasBudget: Boolean(useStore.getState().budget),
    isFree: goalSavingsMode(goal) === 'free',
  });
}

/**
 * Programme un petit point de test quelques secondes après le geste. Il est
 * volontairement IDENTIQUE au vrai (canal dédié à importance basse sur Android, bandeau et
 * son habituels sur iOS, aucune action native, `reminderKind: 'mid_cycle_nudge'`) : le but est
 * justement de laisser voir en quelques secondes ce que la personne recevra.
 *
 * iOS : « passif » le rangeait dans le centre de notifications sans rien montrer. Patrick,
 * téléphone en main, n'a rien vu (28/12/2026) : un message qui doit faire revenir se voit.
 * `isTest` garantit qu'il n'alimente jamais la mesure de rétention.
 */
export async function scheduleTestNudge(goal: Goal): Promise<TestReminderResult> {
  const N = getNotifications();
  if (!N) return { ok: false, reason: 'unsupported' };
  try {
    if (!(await hasNotificationPermission()) && !(await requestNotificationPermission())) {
      return { ok: false, reason: 'permission' };
    }
    await ensureAndroidNudgeChannel(N);
    if (lastTestNotificationId) {
      await N.cancelScheduledNotificationAsync(lastTestNotificationId).catch(() => {});
    }
    // Aperçu : index aléatoire pour montrer la variété des textes à chaque essai.
    const previewSeed = Math.floor(Math.random() * 100000);
    const steps = stepsForGoal(goal);
    const nudgeContext = {
      goalName: goal.name,
      step: steps[previewSeed % steps.length],
      hasSaved: savedTotal(goal) > 0,
    };
    lastTestNotificationId = await N.scheduleNotificationAsync({
      content: {
        title: nudgeTitle(previewSeed + 1),
        body: nudgeMessage(nudgeContext, previewSeed),
        interruptionLevel: 'active',
        data: {
          goalId: goal.id,
          url: `${APP_SCHEME}://goal/${goal.id}`,
          reminderKind: 'mid_cycle_nudge',
          isTest: true,
        },
      },
      trigger: {
        type: N.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 5,
        channelId: NUDGE_CHANNEL_ID,
      },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/**
 * Reprogramme TOUS les petits points d'un coup — l'espacement étant partagé entre
 * projets, aucun projet ne peut le décider seul. Annule les précédents, trace
 * (une seule fois) ceux dont l'heure est passée, puis programme la liste décidée
 * par le planificateur pur `planNudges`. À appeler après toute mutation de projet
 * et à chaque ouverture de l'app : c'est ce qui garantit qu'on n'écrit jamais à
 * quelqu'un qui vient de venir.
 */
export function scheduleNudges(): Promise<void> {
  // L'un après l'autre : au lancement, l'ouverture de l'app et la création d'un
  // projet peuvent se croiser, et deux programmations simultanées poseraient des
  // messages en double que plus personne ne saurait annuler.
  nudgeQueue = nudgeQueue.then(rescheduleNudges, rescheduleNudges);
  return nudgeQueue;
}

let nudgeQueue: Promise<void> = Promise.resolve();

const SEASON_CARD_MS = 4 * 24 * 60 * 60 * 1000;

async function rescheduleNudges(): Promise<void> {
  const N = getNotifications();
  const store = useStore.getState();
  const now = Date.now();
  const previous = store.nudgePlan ?? [];

  // 1. Tracer une seule fois les messages dont l'heure est passée (approx. d'un
  //    « affiché »). Jamais compté comme rétention (event dédié nudge_shown).
  const fired = previous.filter((scheduled) => new Date(scheduled.at).getTime() <= now);
  for (const scheduled of fired) {
    track('nudge_shown', { goalId: scheduled.goalId, metadata: { trigger: scheduled.trigger } });
  }
  // Ouvrir l'app les retire du téléphone : la cloche en garde le texte.
  store.addPastNudges(fired);
  // Le dernier message arrivé attend sur la fiche du projet, que la personne
  // soit venue en le touchant ou en ouvrant l'app elle-même. « Regarde où tu en
  // es » n'a pas besoin de carte : la fiche le montre déjà.
  const byDate = [...fired].sort((a, b) => (a.at < b.at ? 1 : -1));
  const latest = byDate[0];
  if (latest) {
    // « Joyeuses fêtes » lu trois semaines plus tard tomberait à plat.
    const stale =
      latest.trigger === 'season' && now - new Date(latest.at).getTime() > SEASON_CARD_MS;
    const openNudge: OpenNudge | undefined =
      latest.step && latest.step !== 'progress' && !stale
        ? { goalId: latest.goalId, step: latest.step, at: new Date(now).toISOString() }
        : undefined;
    store.setOpenNudge(openNudge);
  }
  const season = byDate.find((scheduled) => scheduled.trigger === 'season');
  if (season?.step) store.setLastSeason(seasonId(season.step, new Date(season.at).getTime()));

  if (!N) {
    // Web / Expo Go Android : pas de notifications.
    store.setNudgePlan([]);
    return;
  }

  const scheduled: ScheduledNudge[] = [];
  try {
    // 2. Annuler les messages précédemment programmés. On demande la liste au
    //    téléphone plutôt qu'au store : un message posé juste avant une fermeture
    //    brutale n'y serait pas, et partirait quand même.
    const pending = await N.getAllScheduledNotificationsAsync().catch(() => []);
    const stale = new Set([
      ...previous.map((nudge) => nudge.id),
      ...pending
        .filter(
          ({ content }) =>
            content.data?.reminderKind === 'mid_cycle_nudge' && content.data?.isTest !== true
        )
        .map(({ identifier }) => identifier),
    ]);
    await Promise.all(
      [...stale].map((id) => N.cancelScheduledNotificationAsync(id).catch(() => {}))
    );

    // 3. Construire l'entrée du planificateur depuis l'état courant.
    const goals = store.goals;
    const planned = planNudges(
      goals.map((goal) => {
        const deposits = goal.contributions.filter((c) => c.type === 'deposit');
        return {
          goalId: goal.id,
          nudgeEnabled: nudgeEnabled(goal),
          reached: remainingAmount(goal) <= 0,
          activationAt: goalActivationDate(goal).getTime(),
          lastTouchedAt: deposits.length
            ? Math.max(...deposits.map((c) => new Date(c.date).getTime()))
            : new Date(goal.createdAt).getTime(),
          hour: goalReminderHour(goal),
          reminderAts: normalizedReminderCycles(goal, new Date(now))
            .filter((cycle) => !cycle.settledAt)
            .map((cycle) => reminderAtForCycle(cycle).getTime())
            .filter((at) => at > now),
          steps: stepsForGoal(goal),
        };
      }),
      {
        now,
        lastAppOpenAt: store.lastAppOpenAt ? new Date(store.lastAppOpenAt).getTime() : now,
        rhythm: store.nudgeRhythm,
        // Relu dans le store : il vient peut-être d'être écrit juste au-dessus.
        lastSeason: useStore.getState().lastSeason,
      }
    );

    // 4. Programmer chaque message retenu.
    if (planned.length) await ensureAndroidNudgeChannel(N);
    const installId = store.installId ?? '';
    for (const nudge of planned) {
      const goal = goals.find((g) => g.id === nudge.goalId);
      if (!goal) continue;
      const context = {
        goalName: goal.name,
        step: nudge.step,
        hasSaved: savedTotal(goal) > 0,
      };
      // Le texte avance d'un cran à chaque retour de la même étape : tiré au sort,
      // il se répétait. Le point de départ varie d'une personne à l'autre.
      const seed = hashSeed(`${installId}:${goal.id}:${nudge.step}`) + nudge.round;
      const body = nudgeMessage(context, seed);
      try {
        const id = await N.scheduleNotificationAsync({
          content: {
            title: nudgeTitle(hashSeed(`${installId}:${nudge.at}`), nudge.step),
            body,
            interruptionLevel: 'active',
            data: {
              goalId: goal.id,
              url: `${APP_SCHEME}://goal/${goal.id}`,
              reminderKind: 'mid_cycle_nudge',
              nudgeTrigger: nudge.trigger,
            },
          },
          trigger: {
            type: N.SchedulableTriggerInputTypes.DATE,
            date: new Date(nudge.at),
            channelId: NUDGE_CHANNEL_ID,
          },
        });
        scheduled.push({
          id,
          at: new Date(nudge.at).toISOString(),
          trigger: nudge.trigger,
          step: nudge.step,
          goalId: goal.id,
          body,
        });
      } catch {
        // Un message qui échoue n'empêche pas les autres.
      }
    }
  } finally {
    // Ce qui a été posé, et rien d'autre : garder l'ancien plan en cas d'échec
    // ferait tracer une seconde fois des messages déjà passés.
    store.setNudgePlan(scheduled);
  }
}

/** Retire du tiroir système les rappels MMG déjà présentés et les retourne à l'interface. */
export async function takePresentedReminders(): Promise<PendingReminder[]> {
  const N = getNotifications();
  if (!N) return [];
  try {
    const notifications = await N.getPresentedNotificationsAsync();
    const reminders = await Promise.all(
      [...notifications]
        .sort((a, b) => a.date - b.date)
        .map((notification) =>
          reminderInbox.consume(notification, (notificationId) =>
            N.dismissNotificationAsync(notificationId).catch(() => {})
          )
        )
    );
    return reminders.filter(
      (reminder): reminder is PendingReminder =>
        reminder !== null && reminder.reminderKind !== 'mid_cycle_nudge'
    );
  } catch {
    return [];
  }
}

/** Capte aussi un rappel reçu pendant que l'application reste au premier plan. */
export function addReminderReceivedListener(
  onReceived: (reminder: PendingReminder) => void
): () => void {
  const N = getNotifications();
  if (!N) return () => {};
  const subscription = N.addNotificationReceivedListener((notification) => {
    void reminderInbox
      .consume(notification, (notificationId) =>
        N.dismissNotificationAsync(notificationId).catch(() => {})
      )
      .then((reminder) => {
        if (reminder && reminder.reminderKind !== 'mid_cycle_nudge') onReceived(reminder);
      });
  });
  return () => subscription.remove();
}

/**
 * Les rappels du mois que le téléphone a réellement en attente, projet par projet.
 * `null` : on ne sait pas (web, erreur de lecture), donc on ne conclut rien.
 */
export async function scheduledReminderIds(): Promise<Map<string, Set<string>> | null> {
  const N = getNotifications();
  if (!N) return null;
  try {
    const byGoal = new Map<string, Set<string>>();
    for (const { identifier, content } of await N.getAllScheduledNotificationsAsync()) {
      const goalId = content.data?.goalId;
      if (typeof goalId !== 'string' || content.data?.reminderKind === 'mid_cycle_nudge') continue;
      byGoal.set(goalId, (byGoal.get(goalId) ?? new Set()).add(identifier));
    }
    return byGoal;
  } catch {
    return null;
  }
}

/** Retire des rappels lus dans `scheduledReminderIds`. */
export async function cancelReminderIds(ids: Iterable<string>): Promise<void> {
  const N = getNotifications();
  if (!N) return;
  await Promise.all([...ids].map((id) => N.cancelScheduledNotificationAsync(id).catch(() => {})));
}

/**
 * Retire les rappels à venir d'un projet : ceux que le projet connaît, et ceux
 * que le téléphone garde pour lui. Un rappel posé juste avant une fermeture
 * brutale n'est écrit nulle part, et sonnerait en double.
 */
export async function cancelGoalReminder(goal: Goal): Promise<void> {
  const N = getNotifications();
  if (!N) return;
  const onPhone = (await scheduledReminderIds())?.get(goal.id) ?? [];
  const ids = [
    ...onPhone,
    goal.notificationId,
    goal.followingNotificationId,
    ...(goal.reminderCycles ?? []).flatMap((cycle) => [
      cycle.anchorNotificationId,
      cycle.postponedNotificationId,
      cycle.midCycleNotificationId,
    ]),
  ].filter(
    (id): id is string => Boolean(id)
  );
  await Promise.all(
    [...new Set(ids)].map((id) => N.cancelScheduledNotificationAsync(id).catch(() => {}))
  );
}

/** Retire uniquement une notification déjà affichée pour le cycle qui vient d'être soldé. */
export async function dismissPresentedCycle(goalId: string, cycleId: string): Promise<void> {
  const N = getNotifications();
  if (!N) return;
  const presented = await N.getPresentedNotificationsAsync().catch(() => []);
  const presentedIds = presented
    .filter(
      (notification) =>
        notification.request.content.data?.goalId === goalId &&
        notification.request.content.data?.cycleId === cycleId
    )
    .map((notification) => notification.request.identifier);
  await Promise.all(
    presentedIds.map((id) => N.dismissNotificationAsync(id).catch(() => {}))
  );
}

/**
 * Boucle de rétention : décrit l'action choisie quand l'app est ouverte via une
 * notification (à chaud comme à froid). Les réponses sont dédupliquées et la
 * dernière réponse native est effacée après traitement pour éviter sa relecture.
 */
export function addReminderOpenListener(
  onOpen: (response: ReminderNotificationResponse) => void
): () => void {
  const N = getNotifications();
  if (!N) return () => {};

  const handle = async (response: import('expo-notifications').NotificationResponse) => {
    const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
    if (deliveredResponseKeys.has(responseKey)) return;
    deliveredResponseKeys.add(responseKey);
    const pending = await reminderInbox.dismissResponse(response.notification, (notificationId) =>
      N.dismissNotificationAsync(notificationId).catch(() => {})
    );
    if (!pending) return;
    const action = reminderActionFromIdentifier(response.actionIdentifier);
    onOpen({
      ...pending,
      responseKey,
      action,
    });
    await N.clearLastNotificationResponseAsync().catch(() => {});
  };

  // Ouverture à froid depuis une notification.
  initialNotificationResponse(N).then((response) => {
    if (response) void handle(response);
  });
  const subscription = N.addNotificationResponseReceivedListener(handle);
  return () => subscription.remove();
}

/** Une ouverture déclenchée par un petit point ne doit pas alimenter la rétention. */
export async function openedByMidCycleNudge(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  const response = await initialNotificationResponse(N).catch(() => null);
  return response
    ? pendingReminderFromNotification(response.notification)?.reminderKind === 'mid_cycle_nudge'
    : false;
}
