import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// Les rappels du mois, joués contre un faux téléphone : il retient ce qu'on lui
// programme, refuse sans permission, et répond avec un temps de retard comme le vrai.
// Il se lit depuis le code réel (magasin compris) : rien n'est recopié ici.

const require = createRequire(import.meta.url);
const root = process.cwd();

function app({ now, permission = 'granted' }) {
  const phone = { pending: new Map(), permission, next: 1, posed: 0, onSchedule: null };
  const N = {
    AndroidImportance: { HIGH: 4, LOW: 2 },
    SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
    setNotificationHandler() {},
    setNotificationCategoryAsync: async () => {},
    setNotificationChannelAsync: async () => {},
    getPermissionsAsync: async () => ({
      granted: phone.permission === 'granted',
      canAskAgain: phone.permission !== 'blocked',
    }),
    requestPermissionsAsync: async () => ({ granted: phone.permission === 'granted' }),
    getPresentedNotificationsAsync: async () => [],
    dismissNotificationAsync: async () => {},
    getAllScheduledNotificationsAsync: async () =>
      [...phone.pending].map(([identifier, request]) => ({ identifier, ...request })),
    cancelScheduledNotificationAsync: async (id) => void phone.pending.delete(id),
    scheduleNotificationAsync: async (request) => {
      await new Promise((resolve) => setImmediate(resolve));
      if (phone.permission !== 'granted') throw new Error('Notifications not allowed');
      const id = `natif-${phone.next++}`;
      phone.pending.set(id, request);
      phone.posed += 1;
      await phone.onSchedule?.(id, request);
      return id;
    },
  };
  let clock = now;
  class FakeDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(clock.getTime());
    }
    static now() {
      return clock.getTime();
    }
  }
  const mocks = {
    'expo-notifications': N,
    'expo-constants': { default: { executionEnvironment: 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' } },
    'react-native': { Platform: { OS: 'ios' } },
    '@react-native-async-storage/async-storage': {
      default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
    },
    './analytics': { track() {} },
  };
  const cache = new Map();
  const load = (name) => {
    if (cache.has(name)) return cache.get(name).exports;
    const source = fs.readFileSync(path.join(root, 'src/lib', `${name}.ts`), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    const module = { exports: {} };
    cache.set(name, module);
    new Function('exports', 'module', 'require', 'Date', outputText)(
      module.exports,
      module,
      (specifier) => {
        if (mocks[specifier]) return { __esModule: true, ...mocks[specifier] };
        if (specifier.startsWith('./')) return load(specifier.slice(2));
        return require(specifier);
      },
      FakeDate
    );
    return module.exports;
  };
  const { useStore } = load('store');
  return {
    phone,
    store: useStore,
    sync: load('reminder-sync'),
    notifications: load('notifications'),
    actions: load('actions'),
    plan: load('plan'),
    at: (date) => (clock = date),
    /** Les rappels du mois en attente sur le téléphone pour ce projet, triés. */
    reminders: (goalId) =>
      [...phone.pending.values()]
        .filter(({ content }) => content.data.goalId === goalId && content.data.reminderKind !== 'mid_cycle_nudge')
        .map(({ trigger }) => day(trigger.date))
        .sort(),
  };
}

const day = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const goalOf = (id, start, more = {}) => ({
  id,
  name: id,
  category: 'other',
  targetAmount: 2400,
  alreadyAvailable: 0,
  targetDate: new Date(start.getFullYear() + 2, start.getMonth(), start.getDate()).toISOString(),
  reminderDay: 2,
  rhythm: 'stable',
  savingsMode: 'guided',
  createdAt: start.toISOString(),
  contributions: [],
  nextReminderAt: new Date(2027, 0, 2, 9).toISOString(),
  ...more,
});
const start = new Date(2026, 11, 28, 15);
const SIX = ['2027-01-02', '2027-02-02', '2027-03-02', '2027-04-02', '2027-05-02', '2027-06-02'];

// --- Six rappels d'avance, et rien de reposé quand tout est là -------------------
{
  const mmg = app({ now: start });
  mmg.store.setState({ goals: [goalOf('a', start), goalOf('b', start, { reminderDay: 5, nextReminderAt: new Date(2027, 0, 5, 9).toISOString() })] });
  await mmg.sync.renewReminders();
  assert.deepEqual(mmg.reminders('a'), SIX);
  assert.equal(mmg.reminders('b').length, 6, 'tous les projets, pas seulement le premier');
  const posed = mmg.phone.posed;
  for (let index = 0; index < 5; index += 1) await mmg.sync.renewReminders();
  assert.equal(mmg.phone.posed, posed, "rouvrir l'app ne repose pas ce qui est déjà là");

  // Deux mois passent sans rien noter, mais l'app s'ouvre : le stock se refait.
  mmg.phone.pending.forEach(({ trigger }, id) => trigger.date <= new Date(2027, 2, 1) && mmg.phone.pending.delete(id));
  mmg.at(new Date(2027, 2, 1, 12));
  await mmg.sync.renewReminders();
  assert.deepEqual(mmg.reminders('a'), ['2027-03-02', '2027-04-02', '2027-05-02', '2027-06-02', '2027-07-02', '2027-08-02']);
  assert.equal(mmg.reminders('b').length, 6);
}

// --- L'œil : cachés par la personne, les montants se taisent aussi dans les rappels ---
{
  const mmg = app({ now: start });
  const guided = goalOf('Voiture', start);
  const ahead = goalOf('Voyage', start, {
    reminderDay: 5,
    nextReminderAt: new Date(2027, 0, 5, 9).toISOString(),
  });
  const free = goalOf('Réserve', start, { savingsMode: 'free' });
  mmg.store.setState({ goals: [guided, ahead, free] });
  const bodies = () => [...mmg.phone.pending.values()].map(({ content }) => content.body);
  await mmg.sync.renewReminders();
  // Visibles à la première ouverture : personne n'a rien choisi, le montant est dans le rappel.
  assert.equal(mmg.store.getState().hideAmounts, false);
  assert.ok(bodies().some((body) => /^Mets \d.*€ de côté pour « Voiture »/.test(body)));

  mmg.store.getState().setHideAmounts(false);
  await mmg.sync.renewReminders();
  const posed = mmg.phone.posed;
  mmg.store.getState().setHideAmounts(true);
  await mmg.sync.renewReminders();
  assert.ok(mmg.phone.posed > posed, 'les rappels déjà posés changent de texte');
  assert.equal(bodies().length, 18, 'toujours six par projet, aucun doublon');
  for (const body of bodies()) assert.doesNotMatch(body, /\d|€|FCFA/, `montant visible : ${body}`);
  assert.ok(bodies().every((body) => /Voiture|Voyage|Réserve/.test(body)), 'le projet reste nommé');
  const muted = mmg.phone.posed;
  await mmg.sync.renewReminders();
  assert.equal(mmg.phone.posed, muted, 'une seule fois, pas à chaque ouverture');

  mmg.store.getState().setHideAmounts(false);
  await mmg.sync.renewReminders();
  assert.ok(bodies().some((body) => /^Mets \d/.test(body)), 'montrés de nouveau, ils reviennent');
}
{
  const { reminderBody } = app({ now: start }).notifications;
  for (const free of [true, false]) {
    for (const surplus of [null, '40 €']) {
      const body = reminderBody({ name: 'Voiture', free, surplus, amount: '150 €', muted: true });
      assert.doesNotMatch(body, /\d|€/);
      assert.match(body, /« Voiture »/);
    }
  }
}

// --- Un projet d'avant (trois rappels) passe à six à la première ouverture --------
{
  const mmg = app({ now: start });
  mmg.store.setState({ goals: [goalOf('a', start)] });
  await mmg.sync.syncGoalReminders('a');
  const [goal] = mmg.store.getState().goals;
  goal.reminderCycles.slice(3).forEach((cycle) => mmg.phone.pending.delete(cycle.anchorNotificationId));
  mmg.store.setState({ goals: [{ ...goal, reminderCycles: goal.reminderCycles.slice(0, 3) }] });
  assert.equal(mmg.reminders('a').length, 3);
  await mmg.sync.renewReminders();
  assert.deepEqual(mmg.reminders('a'), SIX, 'complété, sans aucun doublon');
}

// --- Retour après huit mois : il ne restait AUCUN rappel à venir -------------------
{
  const mmg = app({ now: start });
  mmg.store.setState({ goals: [goalOf('a', start)] });
  await mmg.sync.renewReminders();
  mmg.phone.pending.clear();
  mmg.at(new Date(2027, 7, 20, 12));
  await mmg.sync.renewReminders();
  assert.deepEqual(mmg.reminders('a'), ['2027-09-02', '2027-10-02', '2027-11-02', '2027-12-02', '2028-01-02', '2028-02-02']);
}

// --- Notifications refusées puis autorisées dans les réglages ----------------------
{
  const mmg = app({ now: start, permission: 'blocked' });
  mmg.store.setState({ goals: [goalOf('a', start)] });
  await mmg.sync.syncGoalReminders('a');
  await mmg.sync.renewReminders();
  assert.equal(mmg.phone.pending.size, 0);
  mmg.phone.permission = 'granted';
  await mmg.sync.renewReminders();
  assert.deepEqual(mmg.reminders('a'), SIX, 'les rappels arrivent dès que la personne les autorise');
}

// --- « Fait » touché pendant que l'ouverture renouvelle les rappels ----------------
{
  const mmg = app({ now: new Date(2027, 0, 2, 10) });
  mmg.store.setState({ goals: [goalOf('a', start)] });
  let confirmed;
  mmg.phone.onSchedule = () => {
    // Au beau milieu du renouvellement, une seule fois.
    confirmed ??= mmg.actions.confirmContribution(mmg.store.getState().goals[0], 100, 'one_tap');
  };
  await mmg.sync.renewReminders();
  await confirmed;
  const [goal] = mmg.store.getState().goals;
  assert.equal(goal.contributions.length, 1);
  const january = goal.reminderCycles.find((cycle) => cycle.anchorAt.startsWith('2027-01-02'));
  assert.ok(january.settledAt, 'le mois noté reste noté');
  assert.equal(mmg.reminders('a').length, 6);
  assert.equal(new Set(mmg.reminders('a')).size, 6, 'aucun rappel en double');
  const known = goal.reminderCycles.map((cycle) => cycle.anchorNotificationId).filter(Boolean);
  assert.deepEqual(new Set(known), new Set(
    [...mmg.phone.pending].filter(([, r]) => r.content.data.reminderKind !== 'mid_cycle_nudge').map(([id]) => id)
  ), 'le projet connaît exactement ce que le téléphone va sonner');
}

// --- Projet supprimé pendant le renouvellement : plus rien ne sonne ------------------
{
  const mmg = app({ now: start });
  mmg.store.setState({ goals: [goalOf('a', start), goalOf('b', start)] });
  let removed;
  mmg.phone.onSchedule = () => {
    removed ??= mmg.actions.removeGoal(mmg.store.getState().goals[0]);
  };
  await mmg.sync.renewReminders();
  await removed;
  assert.deepEqual(mmg.reminders('a'), []);
  assert.equal(mmg.reminders('b').length, 6);
}

// --- Un rappel orphelin (fermeture brutale) est retiré, pas doublé -------------------
{
  const mmg = app({ now: start });
  mmg.store.setState({ goals: [goalOf('a', start)] });
  await mmg.sync.renewReminders();
  const [, ghost] = [...mmg.phone.pending][0];
  mmg.phone.pending.set('fantome', ghost);
  await mmg.sync.renewReminders();
  assert.deepEqual(mmg.reminders('a'), SIX);
}

// --- La limite d'iOS : 64 notifications, petits points compris ------------------------
for (const count of [1, 9, 10, 20]) {
  const mmg = app({ now: start });
  mmg.store.setState({ goals: Array.from({ length: count }, (_, index) => goalOf(`p${index}`, start)) });
  await mmg.sync.renewReminders();
  assert.ok(mmg.phone.pending.size <= 64 - 8, `${count} projets : ${mmg.phone.pending.size} rappels`);
  assert.ok(mmg.reminders('p0').length >= 1);
  if (count <= 9) assert.equal(mmg.reminders('p0').length, 6);
}

// --- Projet atteint : plus aucun rappel ------------------------------------------------
{
  const mmg = app({ now: start });
  mmg.store.setState({ goals: [goalOf('a', start, { alreadyAvailable: 2400 })] });
  await mmg.sync.renewReminders();
  assert.equal(mmg.phone.pending.size, 0);
}

// --- Le branchement : à chaque ouverture, et une seule porte pour poser ----------------
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
assert.match(read('src/app/_layout.tsx'), /recordAppOpen\(\);[\s\S]*?await renewReminders\(\);\s*await scheduleNudges\(\);/);
for (const file of ['src/lib/actions.ts', 'src/lib/backup-io.ts', 'src/app/adjust-goal.tsx']) {
  assert.doesNotMatch(read(file), /scheduleGoalReminders/, `${file} passe par syncGoalReminders`);
}

console.log("Tests rappels : six d'avance, renouvelés à l'ouverture, sans doublon ni versement perdu.");
