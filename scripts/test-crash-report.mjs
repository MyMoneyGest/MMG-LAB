import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// La note de panne, testée sur le VRAI code avec un faux stockage, un faux
// serveur et un faux gestionnaire d'erreurs. Trois promesses à tenir :
//   1. l'app se ferme toujours, note écrite ou non ;
//   2. ni montant ni texte saisi par la personne ne quitte le téléphone ;
//   3. mesure coupée : rien n'est envoyé, rien n'est gardé.

const nodeRequire = createRequire(import.meta.url);
const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const load = (file, mocks = {}, globals = {}) => {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const loaded = { exports: {} };
  const names = Object.keys(globals);
  new Function('exports', 'module', 'require', ...names, outputText)(
    loaded.exports,
    loaded,
    (name) => (name in mocks ? mocks[name] : nodeRequire(name)),
    ...names.map((name) => globals[name])
  );
  return loaded.exports;
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── 1. Ce que la note garde, et ce qu'elle retire ───────────────────────────
const noteModule = load('src/lib/crash-note.ts');
const { cleanMessage, stackFrames, buildCrashNote } = noteModule;

assert.equal(
  cleanMessage('Solde 35 074,50 refusé pour Vacances à deux (Bo)', ['Bo', 'Vacances', 'Vacances à deux']),
  'Solde … refusé pour … (…)',
  'montant, prénom et nom de projet sont retirés, le nom le plus long d’abord'
);
// Les espaces fines des montants français comptent comme des espaces.
assert.equal(cleanMessage('1\u202f529\u202f692 FCFA', []), '… FCFA');
assert.equal(cleanMessage('200 puis 7', []), '… puis …');
// Les numéros d'erreur, eux, sont le message.
assert.equal(
  cleanMessage('Minified React error #185; visit https://react.dev/errors/185', []),
  'Minified React error #185; visit https://react.dev/errors/185'
);
assert.equal(cleanMessage('HTTP 404', []), 'HTTP 404');
assert.equal(
  cleanMessage("Cannot read property 'focus' of undefined", [undefined, '', ' ', 'x']),
  "Cannot read property 'focus' of undefined",
  'un nom absent, vide ou d’une lettre ne hache pas le message'
);
assert.equal(cleanMessage('a'.repeat(900), []).length, 300);

const hermes = [
  'TypeError: undefined is not a function',
  '    at commitName (address at /private/var/containers/Bundle/Application/9F1C-UUID/MMG.app/main.jsbundle:1:48213)',
  '    at apply (native)',
].join('\n');
assert.deepEqual(stackFrames(hermes), [
  'commitName (address at main.jsbundle:1:48213)',
  'apply (native)',
]);
assert.deepEqual(stackFrames(undefined), []);
assert.equal(stackFrames(Array(50).fill('at f (x.js:1:1)').join('\n')).length, 20);

// Un message sur plusieurs lignes ne se glisse pas dans la pile.
const sneaky = new Error('raté\nat Vacances 1529692');
const sneakyNote = buildCrashNote({
  error: sneaky,
  personal: ['Vacances'],
  screen: 'goal/[id]',
  systemVersion: '27.2.1',
  version: '2.4.0',
  at: new Date('2026-12-27T10:00:00.000Z'),
});
assert.doesNotMatch(JSON.stringify(sneakyNote), /Vacances|1529692/);
assert.equal(sneakyNote.crashedAt, '2026-12-27T10:00:00.000Z');
assert.equal(sneakyNote.screen, 'goal/[id]');
// Ce qui est levé n'est pas toujours une Error.
for (const thrown of ['texte', null, undefined, { a: 1 }]) {
  assert.equal(
    typeof buildCrashNote({
      error: thrown,
      personal: [],
      screen: 's',
      systemVersion: '1',
      version: '1',
      at: new Date(),
    }).message,
    'string'
  );
}

// ── 2. Écrire, fermer, transmettre ──────────────────────────────────────────
const KEY = 'mmg-last-crash-v1';
const startApp = ({ disk = new Map(), measureUsage = true, slowDisk = false, online = true } = {}) => {
  const app = { disk, closed: [], sent: [], online };
  let state = {
    measureUsage,
    userName: 'Bo',
    goals: [
      {
        name: 'Vacances',
        savingsLocation: 'Livret bleu',
        contributions: [{ note: 'Radio du genou' }, { carriedFrom: 'Mariage' }],
      },
    ],
  };
  const listeners = [];
  const useStore = {
    getState: () => state,
    subscribe: (listener) => listeners.push(listener),
  };
  app.setMeasure = (value) => {
    const previous = state;
    state = { ...state, measureUsage: value };
    listeners.forEach((listener) => listener(state, previous));
  };
  let handler = (error, isFatal) => app.closed.push([error, isFatal]);
  const ErrorUtils = {
    getGlobalHandler: () => handler,
    setGlobalHandler: (next) => (handler = next),
  };
  app.raise = (error, isFatal) => handler(error, isFatal);
  const report = load(
    'src/lib/crash-report.ts',
    {
      '@react-native-async-storage/async-storage': {
        __esModule: true,
        default: {
          getItem: async (key) => disk.get(key) ?? null,
          setItem: async (key, value) => {
            if (slowDisk) return new Promise(() => {});
            disk.set(key, value);
          },
          removeItem: async (key) => void disk.delete(key),
        },
      },
      'react-native': { Platform: { OS: 'ios', Version: '27.2.1' } },
      './safe-storage': { isStorageRefused: () => false },
      './analytics': {
        sendAppError: async (metadata) => {
          if (!state.measureUsage || !app.online) return false;
          app.sent.push(metadata);
          return true;
        },
      },
      './build-info': { APP_VERSION: '2.4.0' },
      './crash-note': noteModule,
      './store': { useStore },
    },
    { ErrorUtils }
  );
  report.installCrashRecorder();
  return Object.assign(app, report);
};

// Une erreur fatale est notée AVANT la fermeture, et l'app se ferme bien.
let app = startApp();
app.setCrashScreen('onboarding/country');
const boom = new Error('Vacances : 35 074');
app.raise(boom, true);
assert.deepEqual(app.closed, [], 'l’app attend que la note soit écrite');
app.raise(new Error('conséquence'), true);
await wait(20);
assert.deepEqual(app.closed, [[boom, true]], 'une seule fermeture, sur la première erreur');
const written = JSON.parse(app.disk.get(KEY));
assert.equal(written.message, 'Error: … : …');
assert.equal(written.screen, 'onboarding/country');
assert.equal(written.systemVersion, '27.2.1');

// Une erreur non fatale ne ferme rien : ni attente, ni note.
app = startApp();
app.raise(new Error('sans gravité'), false);
assert.equal(app.closed.length, 1, 'une erreur non fatale suit son chemin d’avant');
await wait(10);
assert.equal(app.disk.has(KEY), false);

// Stockage muet : l'app se ferme quand même, au bout du délai.
app = startApp({ slowDisk: true });
app.raise(boom, true);
await wait(100);
assert.equal(app.closed.length, 0);
await wait(350);
assert.equal(app.closed.length, 1, 'une panne ne doit jamais figer l’écran');

// Ouverture suivante : la note part, puis disparaît. Une seule fois.
app = startApp();
app.recordThenClose(boom, '\n    at CountryScreen (address at /x/y/main.jsbundle:1:9)');
await wait(20);
app = startApp({ disk: app.disk });
await Promise.all([app.forwardLastCrash(), app.forwardLastCrash()]);
assert.equal(app.sent.length, 1, 'deux passages au premier plan ne font qu’un envoi');
assert.deepEqual(app.sent[0].components, ['CountryScreen (address at main.jsbundle:1:9)']);
assert.doesNotMatch(JSON.stringify(app.sent[0]), /Vacances|Livret|35 074/);
assert.equal(app.disk.has(KEY), false);
await app.forwardLastCrash();
assert.equal(app.sent.length, 1);

// Sans réseau, la note attend l'ouverture suivante au lieu d'être perdue.
app = startApp({ online: false });
app.raise(boom, true);
await wait(20);
await app.forwardLastCrash();
assert.equal(app.disk.has(KEY), true);
app.online = true;
await app.forwardLastCrash();
assert.equal(app.sent.length, 1);
assert.equal(app.disk.has(KEY), false);

// Le prénom inconnu au moment de la panne est retiré au moment de l'envoi.
app = startApp({ disk: new Map([[KEY, JSON.stringify({ message: 'Error: Bo', stack: [] })]]) });
await app.forwardLastCrash();
assert.equal(app.sent[0].message, 'Error: …');

// La note d'un imprévu et le nom d'un projet supprimé partent comme le reste (28/12/2026).
app = startApp({
  disk: new Map([[KEY, JSON.stringify({ message: 'Error: Radio du genou, Mariage', stack: [] })]]),
});
await app.forwardLastCrash();
assert.equal(app.sent[0].message, 'Error: …, …');

// Une note illisible est jetée sans bruit.
app = startApp({ disk: new Map([[KEY, '{cassé']]) });
await app.forwardLastCrash();
assert.equal(app.sent.length, 0);
assert.equal(app.disk.has(KEY), false);

// ── 3. Mesure coupée ────────────────────────────────────────────────────────
app = startApp({ measureUsage: false });
app.raise(boom, true);
await wait(20);
assert.equal(app.closed.length, 1, 'couper la mesure ne change pas la fermeture');
assert.equal(app.disk.has(KEY), false, 'rien n’est gardé une fois coupée');

app = startApp({ online: false });
app.raise(boom, true);
await wait(20);
assert.equal(app.disk.has(KEY), true);
app.setMeasure(false);
await wait(0);
assert.equal(app.disk.has(KEY), false, 'couper la mesure efface la note en attente');

app = startApp({ measureUsage: false, disk: new Map([[KEY, JSON.stringify({ message: 'x' })]]) });
await app.forwardLastCrash();
assert.equal(app.sent.length, 0);
assert.equal(app.disk.has(KEY), false);

// ── 3 bis. La ligne envoyée, par le vrai `sendAppError` ─────────────────────
const inserted = [];
const queued = [];
let refuse = null;
let measured = true;
const { sendAppError } = load('src/lib/analytics.ts', {
  'expo-constants': { __esModule: true, default: { expoConfig: { version: '2.4.0' } } },
  'react-native': { Platform: { OS: 'ios', Version: '27.2.1' } },
  './build-info': { BUILD_CHANNEL: 'production', IS_TEST_BUILD: false, APP_VERSION: '2.4.0' },
  './store': {
    useStore: {
      getState: () => ({
        measureUsage: measured,
        installId: 'installation-de-test',
        pendingEvents: [],
        queueEvents: (rows) => queued.push(...rows),
      }),
    },
  },
  './supabase': {
    supabase: {
      from: (table) => ({
        insert: async (rows) => {
          assert.equal(table, 'events');
          if (!refuse) inserted.push(...rows);
          return { error: refuse };
        },
      }),
    },
  },
});
assert.equal(await sendAppError({ message: 'Error: …', screen: 'overview' }), true);
assert.equal(inserted.length, 1);
assert.equal(inserted[0].event_type, 'app_error');
assert.equal(inserted[0].metadata.message, 'Error: …');
assert.equal(inserted[0].metadata.screen, 'overview');
// Refusée par le serveur : la réponse est « non », et la file commune reste vide.
refuse = { message: 'refusé' };
assert.equal(await sendAppError({ message: 'x' }), false);
assert.deepEqual(queued, []);
refuse = null;
measured = false;
assert.equal(await sendAppError({ message: 'x' }), false);
assert.equal(inserted.length, 1);

// ── 4. Branchements ─────────────────────────────────────────────────────────
const layout = read('src/app/_layout.tsx');
assert.match(layout, /installCrashRecorder\(\);\n\nfunction waitForStoreHydration/, 'avant tout écran');
assert.match(layout, /<CrashBoundary>\s*<RootNavigation \/>\s*<\/CrashBoundary>/);
assert.match(layout, /const screen = useSegments\(\)\.join\('\/'\)/, 'la forme de l’écran, sans identifiant');
assert.match(layout, /await waitForStoreHydration\(\);[\s\S]*?void forwardLastCrash\(\);/);
const boundary = read('src/components/crash-boundary.tsx');
assert.match(boundary, /recordThenClose\(error, info\.componentStack\)/);

const analytics = read('src/lib/analytics.ts');
const sendSource = analytics.match(/export async function sendAppError[\s\S]*?\n}/)?.[0];
assert.ok(sendSource);
assert.match(sendSource, /if \(!useStore\.getState\(\)\.measureUsage\) return false;/);
assert.doesNotMatch(sendSource, /queueEvents/, 'une ligne refusée ne doit pas bloquer la file');

// L'écran Confidentialité dit ce que la note contient, ce qu'on en retire, et
// ce qui arrive quand la mesure est coupée.
const legal = read('src/app/legal.tsx');
assert.match(legal, /Si une erreur ferme l'app, MMG garde sur ton téléphone une courte note technique/);
assert.match(legal, /ton prénom, les noms de tes projets, les lieux d'épargne\s+que tu as notés, les notes de tes imprévus, les montants et tout autre nombre, sauf les codes d'erreur/);
assert.match(legal, /Si la mesure\s+est coupée, cette note n'est ni envoyée ni conservée/);

// ── 5. Le champ du prénom, premier suspect des pannes du 23/12/2026 ─────────
const country = read('src/app/onboarding/country.tsx');
const nameField = country.match(/const nameField = \([\s\S]*?\n  \);/)?.[0];
assert.ok(nameField);
assert.match(nameField, /^const nameField = \(\s*<>\s*<TextInput/, 'le champ est monté sans condition');
assert.doesNotMatch(nameField, /autoFocus/);
assert.match(nameField, /autoCorrect=\{false\}/);
assert.match(nameField, /!nameEditing && styles\.nameInputAside/);
assert.match(country, /if \(nameEditing\) nameInputRef\.current\?\.focus\(\)/);
const aside = country.match(/nameInputAside: \{[^}]*\}/)?.[0];
assert.ok(aside);
assert.doesNotMatch(aside, /display/, 'masquer par `display` déferait le champ sous le clavier');
assert.match(
  country,
  /const keyboardClosed = closeKeyboard\(\);[\s\S]*?await keyboardClosed;[\s\S]*?router\.replace\('\/onboarding\/new-goal'\)/,
  'le clavier est rangé avant de quitter l’écran'
);

// Le rangement du clavier rend toujours la main.
const keyboard = (visible, hides) => {
  const calls = { dismissed: 0, removed: 0 };
  let onHide;
  const { closeKeyboard } = load('src/lib/keyboard.ts', {
    'react-native': {
      Keyboard: {
        isVisible: () => visible,
        dismiss: () => {
          calls.dismissed += 1;
          if (hides) setTimeout(() => onHide?.(), 5);
        },
        addListener: (event, listener) => {
          assert.equal(event, 'keyboardDidHide');
          onHide = listener;
          return { remove: () => (calls.removed += 1) };
        },
      },
    },
  });
  return { calls, closeKeyboard };
};
let k = keyboard(false, false);
await k.closeKeyboard();
assert.deepEqual(k.calls, { dismissed: 1, removed: 0 });
k = keyboard(true, true);
await k.closeKeyboard();
assert.deepEqual(k.calls, { dismissed: 1, removed: 1 });
k = keyboard(true, false);
await k.closeKeyboard(30);
assert.deepEqual(k.calls, { dismissed: 1, removed: 1 }, 'un clavier muet ne retient personne');

console.log('Tests panne : note nettoyée, fermeture garantie, envoi unique, mesure coupée et champ du prénom validés.');
