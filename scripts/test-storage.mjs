// Les données d'épargne ne se perdent pas en silence (audit du 28/12/2026). Joué avec le
// vrai magasin et les vraies actions, contre un faux disque et un faux téléphone :
//   1. les données écrites par CINQ versions déjà sorties se relisent sans perte ;
//   2. l'app coupée à n'importe quel moment d'un geste retrouve l'avant ou l'après ;
//   3. une lecture ou une écriture refusée se dit, et n'efface rien.
process.env.TZ = 'Europe/Paris';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = process.cwd();
const KEY = 'mmg-store-v1';
const wait = (ms = 8) => new Promise((resolve) => setTimeout(resolve, ms));

const newPhone = () => ({ pending: new Map(), permission: 'granted', next: 1, onAsk: null });

function app({ clock, files = new Map(), phone = newPhone(), broken = {} }) {
  const writes = [];
  // L'iPhone OUBLIE une clé qu'il n'a pas su rendre : il répond ensuite « rien », et la
  // première écriture, sous n'importe quelle clé, rend cet oubli définitif.
  const forgotten = new Set();
  const settleManifest = (key) => {
    forgotten.delete(key);
    for (const lost of forgotten) files.delete(lost);
  };
  const storage = {
    getItem: async (key) => {
      if (broken.read) throw new Error('verrouillé');
      if (forgotten.has(key)) return null;
      if (broken.iphone?.includes(key)) {
        forgotten.add(key);
        throw new Error('Failed to read storage file.');
      }
      return files.get(key) ?? null;
    },
    setItem: async (key, value) => {
      if (broken.write) throw new Error('disque plein');
      settleManifest(key);
      files.set(key, value);
      if (key === KEY) writes.push(value);
    },
    removeItem: async (key) => {
      settleManifest(key);
      files.delete(key);
    },
  };
  const N = {
    AndroidImportance: { HIGH: 4, LOW: 2 },
    SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
    setNotificationHandler() {},
    setNotificationCategoryAsync: async () => {},
    setNotificationChannelAsync: async () => {},
    getPermissionsAsync: async () => ({ granted: phone.permission === 'granted', canAskAgain: true }),
    requestPermissionsAsync: async () => {
      phone.onAsk?.();
      phone.permission = 'granted';
      return { granted: true };
    },
    getPresentedNotificationsAsync: async () => [],
    dismissNotificationAsync: async () => {},
    getAllScheduledNotificationsAsync: async () =>
      [...phone.pending].map(([identifier, request]) => ({ identifier, ...request })),
    cancelScheduledNotificationAsync: async (id) => void phone.pending.delete(id),
    scheduleNotificationAsync: async (request) => {
      await new Promise((resolve) => setImmediate(resolve));
      const id = `natif-${phone.next++}`;
      phone.pending.set(id, request);
      return id;
    },
  };
  class FakeDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(clock.time);
    }
    static now() {
      return clock.time;
    }
  }
  const mocks = {
    'expo-notifications': N,
    'expo-constants': {
      default: { executionEnvironment: 'standalone' },
      ExecutionEnvironment: { StoreClient: 'storeClient' },
    },
    'react-native': { Platform: { OS: 'ios' } },
    '@react-native-async-storage/async-storage': { default: storage },
    './analytics': { track() {} },
  };
  const cache = new Map();
  const load = (name) => {
    if (cache.has(name)) return cache.get(name).exports;
    const { outputText } = ts.transpileModule(
      fs.readFileSync(path.join(root, 'src/lib', `${name}.ts`), 'utf8'),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
      }
    );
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
  const { useStore, reopenStore } = load('store');
  return {
    load,
    files,
    phone,
    writes,
    broken,
    reopenStore,
    ready: () => useStore.persist.hasHydrated(),
    state: () => useStore.getState(),
    health: () => load('safe-storage').useStorageHealth.getState(),
  };
}

const reminders = (phone, goalId) =>
  [...phone.pending.values()]
    .filter(({ content }) => content.data.goalId === goalId && content.data.reminderKind !== 'mid_cycle_nudge')
    .map(({ trigger }) => new Date(trigger.date).toLocaleDateString('fr-FR'))
    .sort((a, b) => a.split('/').reverse().join().localeCompare(b.split('/').reverse().join()));

// --- 1. La mise à jour --------------------------------------------------------
// Voiture : 3 000 €, 150 € confirmés ce mois-ci. Voyage : 900 €, rappel du 5 reporté
// au 12. Écrit par le vrai code de chaque version, le 5 décembre 2026.
const released = JSON.parse(
  fs.readFileSync(path.join(root, 'scripts/fixtures/stores-versions-precedentes.json'), 'utf8')
);
assert.deepEqual(Object.keys(released), ['1.0.0', '2.0.0', '2.1.0', '2.2.0', '2.3.0']);
for (const [version, stored] of Object.entries(released)) {
  // `version` changé un jour, ou l'app ramenée en arrière : on garde tout, toujours.
  for (const storedVersion of [0, 1, 7]) {
    const clock = { time: new Date(2026, 11, 5, 13).getTime() };
    const files = new Map([[KEY, JSON.stringify({ ...stored, version: storedVersion })]]);
    const phone = newPhone();
    let opened;
    for (let opening = 0; opening < 2; opening += 1) {
      opened = app({ clock, files, phone });
      await wait();
      assert.ok(opened.ready(), `${version} : l'app doit s'ouvrir`);
      opened.state().recordAppOpen();
      await opened.load('reminder-sync').renewReminders();
      await wait();
      clock.time += 3_600_000;
    }
    const plan = opened.load('plan');
    const [car, trip] = opened.state().goals;
    const label = `${version}, numéro ${storedVersion}`;
    assert.equal(opened.state().goals.length, 2, label);
    assert.equal(car.contributions.length, 1, `${label} : une seule confirmation`);
    assert.equal(plan.remainingAmount(car), 2850, label);
    assert.equal(plan.hasPendingAction(car, new Date(clock.time)), false, `${label} : rien à redemander`);
    assert.equal(plan.remainingAmount(trip), 900, label);
    assert.deepEqual(reminders(phone, car.id).slice(0, 2), ['04/01/2027', '04/02/2027'], label);
    assert.deepEqual(reminders(phone, trip.id).slice(0, 2), ['12/12/2026', '05/01/2027'], label);
    assert.equal(new Set(reminders(phone, trip.id)).size, 6, `${label} : six rappels, aucun doublon`);
    assert.deepEqual(
      opened.state().budget,
      { income: 2000, fixedCharges: 900, variableExpenses: 500 },
      label
    );
    assert.equal(opened.state().currencyCode, 'EUR', label);
    assert.equal(opened.state().installId, 'appareil-de-test', label);
  }
}

// --- 2. L'app coupée en plein geste -------------------------------------------
const clock = { time: 0 };
async function threeGoals() {
  clock.time = new Date(2026, 11, 3, 10).getTime();
  const opened = app({ clock });
  await wait();
  const actions = opened.load('actions');
  opened.state().setLocale({ country: 'FR', currencyCode: 'EUR' });
  for (const [index, name] of ['Voiture', 'Voyage', 'Urgences'].entries()) {
    await actions.createGoal({
      name,
      category: 'other',
      targetAmount: 3000,
      alreadyAvailable: index ? 300 : 0,
      targetDate: new Date(2028, 5, 30),
      reminderDay: 4 + index,
      rhythm: 'stable',
      savingsMode: 'guided',
    });
    clock.time += 1000;
  }
  // Les trois rappels de décembre sont passés : chaque versement solde un mois.
  clock.time = new Date(2026, 11, 8, 12).getTime();
  await wait();
  return { opened, actions, ids: opened.state().goals.map((goal) => goal.id) };
}

/** Rouvre l'app sur chaque état que le disque a connu pendant ce geste. */
async function everyCut(gesture, describe) {
  const context = await threeGoals();
  context.opened.writes.length = 0;
  await gesture(context);
  await wait();
  const seen = new Set();
  for (const raw of context.opened.writes) {
    const reopened = app({ clock, files: new Map([[KEY, raw]]) });
    await wait(2);
    seen.add(JSON.stringify(describe(reopened, context.ids)));
  }
  return [...seen].map((text) => JSON.parse(text));
}
const goalOf = (opened, id) => opened.state().goals.find((goal) => goal.id === id);
const sumOf = (opened, id) =>
  goalOf(opened, id).contributions.reduce((total, { amount }) => total + amount, 0);

assert.deepEqual(
  await everyCut(
    ({ opened, actions, ids }) => actions.confirmContribution(goalOf(opened, ids[0]), 150, 'one_tap'),
    (opened, ids) => ({
      noted: sumOf(opened, ids[0]),
      due: opened.load('plan').hasPendingAction(goalOf(opened, ids[0]), new Date(clock.time)),
    })
  ),
  [{ noted: 150, due: false }],
  'un versement noté ne se redemande jamais'
);
assert.deepEqual(
  await everyCut(
    ({ actions, ids }) =>
      actions.confirmSplitDeposit(ids.map((goalId) => ({ goalId, amount: 100, intent: 'surplus' }))),
    (opened, ids) => ids.map((id) => sumOf(opened, id))
  ),
  [[100, 100, 100]],
  'une somme répartie est notée en entier'
);
assert.deepEqual(
  await everyCut(
    ({ actions, ids }) =>
      actions.confirmSplitWithdrawal(ids.slice(1).map((goalId) => ({ goalId, amount: 100 })), 'Garage'),
    (opened, ids) => ids.slice(1).map((id) => [sumOf(opened, id), goalOf(opened, id).contributions[0].note])
  ),
  [
    [
      [100, 'Garage'],
      [100, 'Garage'],
    ],
  ],
  'un imprévu est noté en entier, avec sa note'
);
assert.deepEqual(
  await everyCut(
    ({ actions, ids }) => actions.confirmGoalBalance(ids[1], 3500, 'share'),
    (opened, ids) => [
      Math.round(ids.reduce((total, id) => total + opened.load('plan').savedTotal(goalOf(opened, id)), 0)),
      opened.state().balanceSnapshots.length,
    ]
  ),
  // 3 500 € et les 300 € du troisième projet : l'argent en plus n'est ni perdu ni doublé.
  [[3800, 1]],
  'un solde réel partagé est noté en entier'
);
{
  const { opened, actions, ids } = await threeGoals();
  const splitId = await actions.confirmSplitDeposit(
    ids.map((goalId) => ({ goalId, amount: 100, intent: 'surplus' }))
  );
  await wait();
  opened.writes.length = 0;
  await actions.undoGesture(splitId);
  await wait();
  for (const raw of opened.writes) {
    const reopened = app({ clock, files: new Map([[KEY, raw]]) });
    await wait(2);
    assert.deepEqual(ids.map((id) => sumOf(reopened, id)), [0, 0, 0], 'un geste s’annule en entier');
  }
}
{
  // L'app fermée devant « MMG souhaite vous envoyer des notifications ».
  clock.time = new Date(2026, 11, 3, 10).getTime();
  const phone = { ...newPhone(), permission: 'denied' };
  const opened = app({ clock, phone });
  await wait();
  let kept;
  phone.onAsk = () => (kept = JSON.parse(opened.files.get(KEY)).state.goals.map((goal) => goal.name));
  await opened.load('actions').createGoal({
    name: 'Voiture',
    category: 'car',
    targetAmount: 3000,
    alreadyAvailable: 0,
    targetDate: new Date(2028, 5, 30),
    reminderDay: 4,
    rhythm: 'stable',
    savingsMode: 'guided',
  });
  assert.deepEqual(kept, ['Voiture'], 'le projet est gardé avant la question du téléphone');
  assert.equal(opened.state().goals.length, 1);
  assert.equal(phone.pending.size > 0, true, 'et ses rappels suivent la réponse');
}

// --- 3. Le téléphone refuse de lire ou d'écrire ---------------------------------
const good = JSON.stringify(released['2.3.0']);
clock.time = new Date(2026, 11, 6, 9).getTime();
{
  // Lecture refusée : rien n'est écrit par-dessus, et « Réessayer » retrouve tout.
  const opened = app({ clock, files: new Map([[KEY, good]]), broken: { read: true } });
  await wait(900);
  assert.equal(opened.ready(), false);
  assert.equal(opened.health().readProblem, 'refused');
  opened.state().recordAppOpen();
  await wait();
  assert.equal(opened.files.get(KEY), good, 'rien ne s’écrit par-dessus ce qu’on n’a pas su lire');
  opened.broken.read = false;
  await opened.reopenStore();
  assert.ok(opened.ready());
  assert.equal(opened.health().readProblem, null);
  assert.equal(opened.state().goals.length, 2);
}
for (const withCopy of [true, false]) {
  // Le vrai refus de l'iPhone, fichier intact : ni l'ancienne copie reprise en douce, ni une
  // app vide prise pour une première ouverture. Rouvrir l'app retrouve tout.
  const older = JSON.stringify({ ...released['2.3.0'], state: { ...released['2.3.0'].state, goals: [] } });
  const files = new Map([[KEY, good], ...(withCopy ? [['mmg-store-copie', older]] : [])]);
  const opened = app({ clock, files, broken: { iphone: [KEY] } });
  await wait(900);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    assert.equal(opened.ready(), false);
    assert.equal(opened.health().readProblem, 'refused');
    assert.equal(opened.health().copyAvailable, withCopy);
    assert.equal(opened.load('safe-storage').isStorageRefused(), true, 'personne n’écrit');
    opened.state().recordAppOpen();
    await opened.reopenStore();
  }
  assert.equal(files.get(KEY), good, 'le fichier refusé est toujours là, intact');
  const reopened = app({ clock, files: new Map(files) });
  await wait();
  assert.equal(reopened.state().goals.length, 2, 'rouvrir l’app retrouve tout');
  if (withCopy) {
    // Reprise de la copie, seulement si la personne la demande.
    await opened.reopenStore('copy');
    await wait();
    assert.ok(opened.ready());
    assert.equal(opened.health().usedCopy, true);
    assert.deepEqual(opened.state().goals, []);
  }
}
{
  // Repartir de zéro sur un téléphone plein : rien ne s'efface sans avoir été mis à part.
  const files = new Map([[KEY, '{"state":{']]);
  const opened = app({ clock, files, broken: { write: true } });
  await wait();
  await assert.rejects(opened.reopenStore('fresh'));
  assert.equal(files.get(KEY), '{"state":{');
}
{
  // Contenu abîmé, avec la copie de la dernière ouverture : on la reprend, et on le dit.
  const files = new Map([[KEY, good]]);
  app({ clock, files });
  await wait();
  files.set(KEY, good.slice(0, 200));
  const opened = app({ clock, files });
  await wait();
  assert.ok(opened.ready());
  assert.equal(opened.state().goals.length, 2);
  assert.equal(opened.health().usedCopy, true);
  assert.equal(files.get('mmg-store-illisible'), good.slice(0, 200), 'le contenu abîmé est gardé à part');
}
{
  // Abîmé et sans copie : un message, et rien d'effacé tant que la personne n'a pas choisi.
  const files = new Map([[KEY, '{"state":{"goals":[{']]);
  const opened = app({ clock, files });
  await wait();
  assert.equal(opened.ready(), false);
  assert.equal(opened.health().readProblem, 'unreadable');
  opened.state().recordAppOpen();
  await wait();
  assert.equal(files.get(KEY), '{"state":{"goals":[{');
  await opened.reopenStore('fresh');
  assert.ok(opened.ready());
  assert.equal(opened.health().readProblem, null);
  assert.deepEqual(opened.state().goals, []);
  assert.equal(files.get('mmg-store-illisible'), '{"state":{"goals":[{');
}
{
  // Première ouverture : rien à relire n'est pas une panne.
  const opened = app({ clock });
  await wait();
  assert.ok(opened.ready());
  assert.deepEqual(opened.health(), {
    readProblem: null,
    copyAvailable: false,
    usedCopy: false,
    writeFailing: false,
  });
}
{
  // Téléphone plein : l'app le dit, puis tout s'enregistre dès que ça repasse.
  const opened = app({ clock, files: new Map([[KEY, good]]) });
  await wait();
  opened.broken.write = true;
  opened.state().setBudget({ income: 1500, fixedCharges: 0, variableExpenses: 0 });
  await wait();
  assert.equal(opened.health().writeFailing, true);
  await opened.load('safe-storage').retryWrite();
  assert.equal(opened.health().writeFailing, true, 'réessayer sans place ne fait pas semblant');
  opened.broken.write = false;
  await opened.load('safe-storage').retryWrite();
  assert.equal(opened.health().writeFailing, false);
  assert.equal(JSON.parse(opened.files.get(KEY)).state.budget.income, 1500);
}

// --- 4. Ce que l'app en fait ----------------------------------------------------
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
// L'autre code qui écrit au même endroit s'arrête aussi quand le téléphone refuse.
const crash = read('src/lib/crash-report.ts');
assert.match(crash, /if \(isStorageRefused\(\)\) return;/);
assert.match(crash, /if \(forwarding \|\| isStorageRefused\(\)\) return;/);
const layout = read('src/app/_layout.tsx');
assert.match(layout, /if \(readProblem\) \{[\s\S]*?<StorageProblemScreen problem=\{readProblem\} \/>/);
assert.match(layout, /<StorageNotices \/>/);
// iPhone laissait les données de MMG hors des sauvegardes iCloud : un téléphone changé, et
// tout était perdu. Android les sauvegarde par défaut, on ne le coupe pas.
const config = JSON.parse(read('app.json')).expo;
assert.equal(config.ios.infoPlist.RCTAsyncStorageExcludeFromBackup, false);
assert.notEqual(config.android.allowBackup, false);

// --- 5. Les mois courts ----------------------------------------------------------
const { addMonths } = app({ clock }).load('plan');
const day = (date) => `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()}`;
assert.equal(day(addMonths(new Date(2026, 7, 31, 10), 6)), '28/2/2027');
assert.equal(day(addMonths(new Date(2027, 7, 31, 10), 6)), '29/2/2028', 'année bissextile');
assert.equal(day(addMonths(new Date(2026, 10, 30), 3)), '28/2/2027');
assert.equal(day(addMonths(new Date(2026, 11, 31), 3)), '31/3/2027');
assert.equal(day(addMonths(new Date(2026, 11, 28), 12)), '28/12/2027');

console.log(
  'Tests stockage : cinq versions relues sans perte, gestes coupés tout ou rien, pannes dites et rien effacé.'
);
