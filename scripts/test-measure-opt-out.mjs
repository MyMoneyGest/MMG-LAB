import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// L'interrupteur « Autoriser la mesure d'usage », testé sur le VRAI code : le store
// et le module de mesure tournent ici avec un faux serveur, et on compte ce qui
// part. L'écran Confidentialité promet que plus rien n'est envoyé une fois coupé ;
// une promesse pareille ne se vérifie pas en relisant le code.

const nodeRequire = createRequire(import.meta.url);
const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const load = (file, mocks) => {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const loaded = { exports: {} };
  new Function('exports', 'module', 'require', outputText)(loaded.exports, loaded, (name) =>
    name in mocks ? mocks[name] : nodeRequire(name)
  );
  return loaded.exports;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Une app neuve, avec le stockage donné : ce que ferait un redémarrage. */
const openApp = async (disk) => {
  const sent = [];
  const server = { error: null, gate: null };
  const storage = {
    getItem: async (key) => disk.get(key) ?? null,
    setItem: async (key, value) => void disk.set(key, value),
    removeItem: async (key) => void disk.delete(key),
  };
  const store = load('src/lib/store.ts', {
    './currency': { DEFAULT_CURRENCY: 'EUR' },
    './currency-conversion': {},
    './balance': {},
    './goal-money': {},
    './plan': {},
    './safe-storage': load('src/lib/safe-storage.ts', {
      '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    }),
    './tips': load('src/lib/tips.ts', {}),
  });
  const analytics = load('src/lib/analytics.ts', {
    'expo-constants': { __esModule: true, default: { expoConfig: { version: '2.3.0' } } },
    'react-native': { Platform: { OS: 'ios' } },
    './build-info': { BUILD_CHANNEL: 'production', IS_TEST_BUILD: false },
    './store': store,
    './supabase': {
      supabase: {
        from: () => ({
          insert: async (rows) => {
            if (server.gate) await server.gate;
            if (server.error) return { error: { message: server.error } };
            sent.push(...rows.map((row) => row.event_type));
            return { error: null };
          },
        }),
      },
    },
  });
  await settle();
  return { ...analytics, server, sent, state: () => store.useStore.getState() };
};

const disk = new Map();
let app = await openApp(disk);

// Allumée par défaut : la mesure repose sur l'intérêt légitime, avec opposition.
assert.equal(app.state().measureUsage, true);
app.track('app_open');
await settle();
assert.deepEqual(app.sent, ['app_open']);

// Un envoi raté attend dans la file ; couper la mesure l'efface avec la panne.
app.server.error = 'fetch failed';
app.track('goal_created');
await settle();
assert.equal(app.state().pendingEvents.length, 1);
app.state().setMeasureUsage(false);
assert.deepEqual(app.state().pendingEvents, []);
assert.equal(app.state().lastTrackFailure, undefined);

// Coupée : plus rien ne part, plus rien n'attend, même au retour du réseau.
app.server.error = null;
app.track('contribution_logged');
app.trackOnboardingStep('budget');
await app.flushPendingEvents();
await settle();
assert.deepEqual(app.sent, ['app_open'], 'aucun événement ne doit partir une fois coupée');
assert.deepEqual(app.state().pendingEvents, []);

// Le choix survit à un redémarrage, et à la restauration d'une sauvegarde.
app = await openApp(disk);
assert.equal(app.state().measureUsage, false, 'le choix doit être retenu');
app.state().restoreUserData({ currencyCode: 'EUR', goals: [], measureUsage: true });
assert.equal(app.state().measureUsage, false, 'restaurer ne doit pas rallumer la mesure');
app.track('app_open');
await settle();
assert.deepEqual(app.sent, []);

// Rallumée : la mesure reprend, sans faire ressortir ce qui a eu lieu entre-temps.
app.state().setMeasureUsage(true);
app.track('goal_deleted');
await settle();
assert.deepEqual(app.sent, ['goal_deleted']);

// Coupée PENDANT un envoi qui échoue ensuite : l'événement ne revient pas en file.
let release;
app.server.gate = new Promise((resolve) => (release = resolve));
app.server.error = 'fetch failed';
app.track('reminder_opened');
app.state().setMeasureUsage(false);
release();
await settle();
assert.deepEqual(app.state().pendingEvents, [], 'un échec tardif ne doit rien garder');
assert.equal(app.state().lastTrackFailure, undefined);

// Une installation d'avant ce réglage garde la mesure allumée, sans migration.
const old = new Map([
  ['mmg-store-v1', JSON.stringify({ state: { installId: 'install-x', goals: [] }, version: 0 })],
]);
app = await openApp(old);
assert.equal(app.state().installId, 'install-x');
assert.equal(app.state().measureUsage, true);

// Rien ne contourne la porte : seul analytics.ts parle à la table `events`.
const sources = fs
  .readdirSync(path.join(process.cwd(), 'src'), { recursive: true })
  .filter((file) => /\.tsx?$/.test(file));
assert.deepEqual(
  sources.filter((file) => /\.from\('events'\)/.test(read(`src/${file}`))),
  [path.join('lib', 'analytics.ts')]
);

// L'écran : un vrai interrupteur, la bonne adresse, et le lien vers la politique.
const legal = read('src/app/legal.tsx');
assert.match(legal, /<Switch\s+accessibilityLabel="Autoriser la mesure d'usage"/);
assert.match(legal, /onValueChange=\{setMeasureUsage\}/);
assert.match(legal, /CONTACT_EMAIL = 'contact@mymoneygest\.com'/);
assert.match(legal, /https:\/\/mymoneygest\.com\/confidentialite/);
assert.doesNotMatch(legal, /gmail/i);

console.log("Mesure d'usage : coupure immédiate, file effacée, choix retenu et adresse validés.");
