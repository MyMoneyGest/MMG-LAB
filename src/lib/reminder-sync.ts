import {
  cancelGoalReminder,
  cancelReminderIds,
  notificationPermissionState,
  scheduledReminderIds,
  scheduleGoalReminders,
} from './notifications';
import { cyclesToSchedule, reminderIdOfCycle, remindersAhead } from './plan';
import { amountsMuted, useStore } from './store';
import type { Goal } from './types';

// La seule porte pour poser les rappels du mois ET écrire leurs identifiants.
//
// L'ouverture de l'app renouvelle les rappels de tous les projets (Patrick,
// 28/12/2026) au moment même où un « Fait » touché dans la notification peut
// noter un versement. Deux précautions, donc :
//   - un seul projet à la fois, chacun son tour ;
//   - si le projet a changé pendant qu'on posait ses rappels, on recommence avec
//     la version à jour au lieu d'écrire l'ancienne : elle rouvrirait un mois que
//     la personne vient de noter.

let queue: Promise<unknown> = Promise.resolve();

function inTurn(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

const findGoal = (goalId: string): Goal | undefined =>
  useStore.getState().goals.find((goal) => goal.id === goalId);

async function syncOne(goalId: string): Promise<void> {
  let last: Goal | undefined;
  for (;;) {
    const goal = findGoal(goalId);
    if (!goal) {
      // Supprimé pendant ce temps : ce qu'on vient de poser sonnerait dans le vide.
      if (last) await cancelGoalReminder(last);
      return;
    }
    const scheduled = await scheduleGoalReminders(goal);
    if (findGoal(goalId) === goal) {
      useStore.getState().updateGoal(goalId, scheduled);
      return;
    }
    last = { ...goal, ...scheduled };
  }
}

/** Un projet qui n'est plus sur ce téléphone (restauration, compte) ne sonne plus. */
async function silenceUnknownGoals(onPhone: Map<string, Set<string>>): Promise<void> {
  for (const [goalId, ids] of onPhone) {
    if (!findGoal(goalId)) await cancelReminderIds(ids);
  }
}

/**
 * Après une restauration : les projets remplacés se taisent, ceux qui arrivent sonnent.
 * Leurs rappels ne sont connus que du téléphone, la sauvegarde ne les contient pas.
 */
export function syncRestoredReminders(): Promise<void> {
  return inTurn(async () => {
    const onPhone = await scheduledReminderIds();
    if (onPhone) await silenceUnknownGoals(onPhone);
    for (const { id } of useStore.getState().goals) await syncOne(id);
  });
}

/** Repose tous les rappels d'un projet. À appeler après tout changement de plan. */
export function syncGoalReminders(goalId: string): Promise<void> {
  return inTurn(() => syncOne(goalId));
}

/**
 * À chaque ouverture : complète les rappels des projets auxquels il en manque.
 *
 * Avant, les rappels étaient posés trois mois à l'avance et rien ne les
 * renouvelait sans un geste sur le plan : quelqu'un qui ouvrait l'app sans rien
 * noter finissait par ne plus rien recevoir. Même chose pour qui autorise les
 * notifications après coup. On compare avec ce que le téléphone a VRAIMENT, et un
 * projet complet n'est pas touché : ouvrir l'app dix fois ne repose rien dix fois.
 * Appelé aussi quand l'œil change, pour que le texte des rappels le suive.
 */
export function renewReminders(): Promise<void> {
  return inTurn(async () => {
    if ((await notificationPermissionState()) !== 'granted') return;
    const onPhone = await scheduledReminderIds();
    if (!onPhone) return;
    await silenceUnknownGoals(onPhone);
    const now = new Date();
    const { goals, remindersMuted } = useStore.getState();
    // L'œil a changé depuis : les rappels déjà posés disent (ou taisent) encore les montants.
    const muted = amountsMuted(useStore.getState());
    const outdated = Boolean(remindersMuted) !== muted;
    const ahead = remindersAhead(goals);
    for (const goal of goals) {
      const posed = onPhone.get(goal.id) ?? new Set<string>();
      const expected = cyclesToSchedule(goal, now, ahead).map(reminderIdOfCycle);
      const complete =
        expected.length === posed.size && expected.every((id) => id !== undefined && posed.has(id));
      if (!complete || outdated) await syncOne(goal.id);
    }
    if (outdated) useStore.getState().setRemindersMuted(muted);
  }).catch(() => {});
}
