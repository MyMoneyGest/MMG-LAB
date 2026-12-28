// Le compte facultatif (28/12/2026) : la sauvegarde ne perd et n'écrase rien en silence.
// Joué avec le vrai magasin, le vrai moteur et la vraie traduction des erreurs, contre un
// faux serveur qui suit les règles de `supabase/migrations/20261228170000_compte_facultatif.sql`.
process.env.TZ = 'Europe/Paris';
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://exemple.test';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'cle-publique-de-test';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const wait = (ms = 8) => new Promise((resolve) => setTimeout(resolve, ms));

/** Le serveur : une ligne par personne, un numéro de version, et des pannes à volonté. */
function newServer() {
  const server = { rows: new Map(), users: new Map(), mails: [], calls: [], offline: false, limited: false, lose: 0, onSave: null, onFetch: null };
  server.user = (email) => {
    if (!server.users.has(email)) server.users.set(email, `id-${server.users.size + 1}`);
    return server.users.get(email);
  };
  server.save = (me, data, base) => {
    const row = server.rows.get(me);
    if (base === null ? row : row?.revision !== base) {
      return { saved: false, revision: row?.revision ?? null, updated_at: row?.updated_at ?? null };
    }
    const next = {
      // Comme la base : le contenu revient, pas l'ordre des champs.
      data: shuffled(JSON.parse(JSON.stringify(data))),
      revision: (row?.revision ?? 0) + 1,
      updated_at: '2026-12-28T18:00:00Z',
    };
    server.rows.set(me, next);
    return { saved: true, revision: next.revision, updated_at: next.updated_at };
  };
  return server;
}
function shuffled(value) {
  if (Array.isArray(value)) return value.map(shuffled);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, shuffled(v)]));
}

const MODEL = JSON.parse(read('scripts/fixtures/stores-versions-precedentes.json'))['2.3.0'].state.goals[0];
let goalId = 1;
const NETWORK = { name: 'AuthRetryableFetchError', message: 'Network request failed', status: 0 };

function newPhone(server, { files = new Map(), safe = new Map(), broken = {} } = {}) {
  const pending = new Map();
  /** Les fois où le téléphone a demandé « Autoriser les notifications ? ». */
  let questions = 0;
  /** Notifications déjà autorisées. `false` : le téléphone n'a encore rien demandé. */
  let allowed = true;
  let nextId = 1;
  const SecureStore = {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 7,
    getItemAsync: async (key) => safe.get(key) ?? null,
    setItemAsync: async (key, value) => {
      assert.match(key, /^[A-Za-z0-9._-]+$/, 'clé acceptée par le coffre');
      assert.ok(Buffer.byteLength(value) <= 2048, 'jamais plus de 2048 octets par case');
      safe.set(key, value);
    },
    deleteItemAsync: async (key) => void safe.delete(key),
  };
  const createClient = (url, key, options) => {
    const { storage, storageKey, flowType, detectSessionInUrl } = options.auth;
    assert.equal(flowType, 'pkce');
    assert.equal(detectSessionInUrl, false);
    const session = async () => JSON.parse((await storage.getItem(storageKey)) ?? 'null');
    const me = async () => {
      const current = await session();
      return current && server.users.get(current.email) === current.id ? current.id : null;
    };
    return {
      auth: {
        signInWithOtp: async ({ email, options: { emailRedirectTo } }) => {
          // Comme la vraie : le secret est remplacé AVANT l'envoi, et jeté si l'envoi échoue.
          const secret = `secret-${server.mails.length}`;
          await storage.setItem(`${storageKey}-code-verifier`, secret);
          if (server.offline || server.limited) {
            await storage.removeItem(`${storageKey}-code-verifier`);
            return { error: server.offline ? NETWORK : { status: 429, code: 'over_email_send_rate_limit' } };
          }
          server.mails.push({ email, secret, to: emailRedirectTo, code: `code-${server.mails.length}`, used: false });
          return { error: null };
        },
        exchangeCodeForSession: async (code) => {
          const secret = await storage.getItem(`${storageKey}-code-verifier`);
          await storage.removeItem(`${storageKey}-code-verifier`);
          if (server.offline) return { data: {}, error: NETWORK };
          const mail = server.mails.find((sent) => sent.code === code);
          if (!mail || mail.used || mail.secret !== secret) {
            return { data: {}, error: { name: 'AuthApiError', status: 400, message: 'bad code' } };
          }
          mail.used = true;
          const user = { id: server.user(mail.email), email: mail.email };
          await storage.setItem(storageKey, JSON.stringify(user));
          return { data: { user }, error: null };
        },
        getSession: async () => {
          const user = await session();
          return { data: { session: user ? { user } : null }, error: null };
        },
        signOut: async ({ scope }) => {
          assert.equal(scope, 'local', 'les autres téléphones restent connectés');
          // Comme la vraie : sans réseau, elle peut laisser la connexion en place.
          if (server.offline) return { error: NETWORK };
          await storage.removeItem(storageKey);
          return { error: null };
        },
        startAutoRefresh: async () => {},
        stopAutoRefresh: async () => {},
      },
      from: (table) => ({
        select: () => ({
          maybeSingle: async () => {
            assert.equal(table, 'backups');
            server.calls.push('fetch');
            server.onFetch?.();
            if (server.offline) return { data: null, error: { message: 'Network request failed' }, status: 0 };
            return { data: server.rows.get(await me()) ?? null, error: null, status: 200 };
          },
        }),
      }),
      rpc: async (name, args) => {
        server.calls.push(name);
        if (server.offline) return { data: null, error: { message: 'Network request failed' }, status: 0 };
        const id = await me();
        if (!id) return { data: null, error: { code: '42501', message: 'connexion requise' }, status: 403 };
        if (name === 'delete_my_account') {
          for (const [email, user] of server.users) if (user === id) server.users.delete(email);
          server.rows.delete(id);
          return { data: null, error: null, status: 204 };
        }
        assert.equal(name, 'save_backup');
        const row = server.save(id, args.p_data, args.p_base);
        await server.onSave?.();
        if (server.lose > 0) {
          server.lose -= 1;
          return { data: null, error: { message: 'The operation was aborted' }, status: 0 };
        }
        return { data: [row], error: null, status: 200 };
      },
    };
  };
  const forgotten = new Set();
  const mocks = {
    '@supabase/supabase-js': { createClient },
    'expo-secure-store': SecureStore,
    'expo-crypto': {
      getRandomValues: (array) => array,
      digest: async () => new ArrayBuffer(32),
      digestStringAsync: async (_algorithm, text) => `empreinte(${text})`,
      CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    },
    'expo-local-authentication': {
      AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
      hasHardwareAsync: async () => false,
      isEnrolledAsync: async () => false,
      supportedAuthenticationTypesAsync: async () => [],
      authenticateAsync: async () => ({ success: false, error: 'not_available' }),
    },
    'expo-document-picker': {},
    'expo-file-system': {},
    'expo-sharing': {},
    'expo-notifications': {
      AndroidImportance: { HIGH: 4, LOW: 2 },
      SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
      setNotificationHandler() {},
      setNotificationCategoryAsync: async () => {},
      setNotificationChannelAsync: async () => {},
      getPermissionsAsync: async () => ({ granted: allowed, canAskAgain: true }),
      requestPermissionsAsync: async () => {
        questions += 1;
        allowed = true;
        return { granted: true };
      },
      getPresentedNotificationsAsync: async () => [],
      dismissNotificationAsync: async () => {},
      getAllScheduledNotificationsAsync: async () =>
        [...pending].map(([identifier, request]) => ({ identifier, ...request })),
      cancelScheduledNotificationAsync: async (id) => void pending.delete(id),
      scheduleNotificationAsync: async (request) => {
        const id = `natif-${nextId++}`;
        pending.set(id, request);
        return id;
      },
    },
    'expo-constants': {
      default: { executionEnvironment: 'standalone', expoConfig: { version: '2.5.0' } },
      ExecutionEnvironment: { StoreClient: 'storeClient' },
    },
    'react-native': {
      Platform: { OS: 'ios' },
      AppState: { currentState: 'active', addEventListener: (_, listener) => {
        mocks.listeners.add(listener);
        return { remove: () => mocks.listeners.delete(listener) };
      } },
    },
    listeners: new Set(),
    '@react-native-async-storage/async-storage': {
      default: {
        getItem: async (key) => {
          if (forgotten.has(key)) return null;
          if (broken.iphone) {
            forgotten.add(key);
            throw new Error('Failed to read storage file.');
          }
          return files.get(key) ?? null;
        },
        setItem: async (key, value) => void files.set(key, value),
        removeItem: async (key) => void files.delete(key),
      },
    },
    './analytics': { track() {} },
  };
  const cache = new Map();
  const load = (name) => {
    if (cache.has(name)) return cache.get(name).exports;
    const { outputText } = ts.transpileModule(read(`src/lib/${name}.ts`), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    const module = { exports: {} };
    cache.set(name, module);
    new Function('exports', 'module', 'require', outputText)(module.exports, module, (specifier) => {
      if (specifier === 'expo-secure-store') return SecureStore;
      if (mocks[specifier]) return { __esModule: true, ...mocks[specifier] };
      if (specifier.startsWith('./')) return load(specifier.slice(2));
      return require(specifier);
    });
    return module.exports;
  };
  const { useStore } = load('store');
  const sync = load('account-sync');
  const phone = {
    load, files, safe, broken, sync, pending,
    secure: SecureStore,
    listeners: mocks.listeners,
    questions: () => questions,
    undecided: () => void (allowed = false),
    state: () => useStore.getState(),
    store: useStore,
    status: () => sync.useAccountSync.getState().status,
    choice: () => sync.useAccountSync.getState().choice,
    reminded: (name) =>
      [...pending.values()].some(({ content }) => String(content.data.goalId).startsWith(name)),
    names: () => useStore.getState().goals.map((goal) => goal.name),
    async mail(email) {
      await load('account-client').sendLink(email);
      return server.mails.at(-1).code;
    },
    async connect(email = 'awa@exemple.test') {
      return sync.connectAccount(await phone.mail(email));
    },
    goal(name) {
      useStore.getState().setLocale({ country: 'FR', currencyCode: 'EUR' });
      useStore.getState().addGoal({
        // Le même projet que ceux des versions sorties, sous un autre nom.
        ...structuredClone(MODEL), id: `${name}-${goalId++}`, name, contributions: [], reminderCycles: undefined,
      });
    },
    /** L'app fermée puis rouverte : seuls le disque et le coffre restent. */
    reopen: () => newPhone(server, { files, safe, broken }),
  };
  return phone;
}
const saved = (server, email = 'awa@exemple.test') =>
  server.rows.get(server.users.get(email))?.data.data.goals.map((goal) => goal.name);

// --- 1. Sans compte, rien ne tourne -------------------------------------------
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  const stop = phone.sync.startAccountSync();
  phone.goal('Voiture');
  await phone.sync.syncAccount();
  for (const listener of phone.listeners) listener('background');
  await wait();
  assert.deepEqual(server.calls, [], 'aucun appel sans compte');
  assert.equal(phone.safe.size, 0, 'rien dans le coffre');
  assert.equal(phone.status(), 'idle');
  stop();
}

// --- 2. Le cas normal : créer, noter, changer de téléphone --------------------
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  assert.equal((await phone.connect()).kind, 'connected');
  assert.equal(server.mails[0].to, 'mmg://connexion');
  assert.deepEqual(saved(server), ['Voiture'], 'la première sauvegarde part à la connexion');
  assert.equal(phone.status(), 'saved');

  const before = server.calls.length;
  await phone.sync.syncAccount();
  assert.equal(server.calls.length, before, 'rien de neuf : aucun appel');

  phone.goal('Voyage');
  await phone.sync.syncAccount();
  assert.deepEqual(saved(server), ['Voiture', 'Voyage']);

  const stored = JSON.stringify([...server.rows.values()]);
  assert.doesNotMatch(stored, /notificationId|awa@|installId|"account"/, 'ni appareil ni adresse');

  const other = newPhone(server);
  await wait();
  const result = await other.connect('awa@exemple.test');
  assert.equal(result.kind, 'restored');
  assert.equal(result.reminders, 'scheduled');
  assert.deepEqual(other.names(), ['Voiture', 'Voyage'], 'tout revient sur le nouveau téléphone');
  assert.equal(other.state().country, 'FR');
  assert.equal(other.status(), 'saved');
  assert.ok(other.pending.size > 0, 'les rappels aussi');

  // L'app rouverte reste connectée, et reprend au bon numéro.
  await wait();
  const reopened = other.reopen();
  await wait();
  reopened.goal('Mariage');
  await reopened.sync.syncAccount();
  assert.deepEqual(saved(server), ['Voiture', 'Voyage', 'Mariage']);

  // L'ancien téléphone, resté en arrière, n'écrase rien : il demande.
  phone.goal('Vieux projet');
  await phone.load('reminder-sync').renewReminders();
  assert.ok(phone.reminded('Vieux projet'), 'son rappel est posé');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'choice');
  assert.deepEqual(saved(server), ['Voiture', 'Voyage', 'Mariage'], 'le compte est intact');
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage', 'Vieux projet'], 'le téléphone aussi');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'choice', 'tant que la personne n\'a pas choisi, rien ne part');
  await phone.sync.settleChoice('account');
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage', 'Mariage']);
  assert.equal(phone.status(), 'saved');
  assert.ok(phone.reminded('Mariage'), 'les rappels du compte sont posés');
  assert.ok(!phone.reminded('Vieux projet'), 'plus de rappel pour un projet remplacé');
}

// --- 3. Deux versions à la connexion : la personne choisit --------------------
for (const keep of ['account', 'phone']) {
  const server = newServer();
  const first = newPhone(server);
  await wait();
  first.goal('Voiture');
  await first.connect();
  const second = newPhone(server);
  await wait();
  second.goal('Studio');
  await second.connect();
  assert.equal(second.status(), 'choice');
  assert.deepEqual(saved(server), ['Voiture']);
  assert.deepEqual(second.names(), ['Studio']);
  // Fermée sans répondre : la question revient, rien n'est parti.
  await wait();
  const again = second.reopen();
  await wait();
  await again.sync.syncAccount();
  assert.equal(again.status(), 'choice');
  await again.sync.settleChoice(keep);
  const kept = keep === 'account' ? ['Voiture'] : ['Studio'];
  assert.deepEqual(again.names(), kept);
  assert.deepEqual(saved(server), kept);
  assert.equal(again.status(), 'saved');
}

// --- 4. Le réseau : coupé, revenu, ou coupé au pire moment ---------------------
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  await phone.connect();
  server.offline = true;
  phone.goal('Voyage');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'waiting');
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage'], 'le geste est gardé sur le téléphone');
  server.offline = false;
  await wait();
  const back = phone.reopen();
  await wait();
  await back.sync.syncAccount();
  assert.deepEqual(saved(server), ['Voiture', 'Voyage'], 'il part à la réouverture');

  // Enregistré par le serveur, mais la réponse s'est perdue : pas de fausse question.
  server.lose = 1;
  back.goal('Mariage');
  await back.sync.syncAccount();
  assert.equal(back.status(), 'waiting');
  await wait();
  const third = back.reopen();
  await wait();
  third.goal('Études');
  await third.sync.syncAccount();
  assert.equal(third.status(), 'saved', 'il reconnaît son propre envoi');
  assert.deepEqual(saved(server), ['Voiture', 'Voyage', 'Mariage', 'Études']);

  // Un geste noté pendant l'envoi part à son tour.
  let once = true;
  server.onSave = () => {
    if (once) third.goal('Vacances');
    once = false;
  };
  third.goal('Travaux');
  await third.sync.syncAccount();
  assert.deepEqual(saved(server).slice(-2), ['Travaux', 'Vacances']);
  server.onSave = null;

  // Première sauvegarde dont la réponse se perd.
  const lost = newPhone(server);
  await wait();
  lost.goal('Moto');
  server.lose = 1;
  await lost.connect('koffi@exemple.test');
  assert.equal(lost.status(), 'waiting');
  lost.goal('Casque');
  await lost.sync.syncAccount();
  assert.equal(lost.status(), 'saved');
  assert.deepEqual(saved(server, 'koffi@exemple.test'), ['Moto', 'Casque']);
}

// --- 5. Le lien de l'e-mail ----------------------------------------------------
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  const kind = (promise) => promise.then(() => 'passé', (error) => error.kind);
  const code = await phone.mail('awa@exemple.test');
  const thief = newPhone(server);
  await wait();
  assert.equal(await kind(thief.sync.connectAccount(code)), 'link', 'le lien ne vaut que sur ce téléphone');
  assert.equal(thief.state().account, undefined);
  server.offline = true;
  assert.equal(await kind(phone.sync.connectAccount(code)), 'offline');
  assert.equal(await kind(phone.mail('awa@exemple.test')), 'offline');
  server.offline = false;
  assert.equal(await kind(phone.sync.connectAccount(code)), 'passé', 'réessayer suffit');
  assert.equal(await kind(phone.sync.connectAccount(code)), 'link', 'une seule fois');
  assert.equal(phone.state().account.email, 'awa@exemple.test', 'un vieux lien ne déconnecte pas');
}

// --- 6. Connexion perdue, déconnexion, suppression ----------------------------
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  await phone.connect();
  const { userId } = phone.state().account;
  // Restauré par iCloud : les projets reviennent, pas la connexion.
  phone.safe.clear();
  phone.goal('Voyage');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'expired');
  assert.deepEqual(saved(server), ['Voiture']);
  await phone.connect();
  assert.equal(phone.status(), 'saved', 'se reconnecter suffit, sans question');
  assert.deepEqual(saved(server), ['Voiture', 'Voyage']);

  await phone.sync.disconnectAccount();
  assert.equal(phone.state().account, undefined);
  assert.equal(phone.safe.size, 0, 'plus rien dans le coffre');
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage'], 'les projets restent');
  assert.ok(server.rows.has(userId), 'la sauvegarde aussi');
  phone.goal('Sans compte');
  await phone.sync.syncAccount();
  assert.deepEqual(saved(server), ['Voiture', 'Voyage'], 'déconnecté, plus rien ne part');

  await phone.connect();
  assert.equal(phone.status(), 'choice');
  await phone.sync.settleChoice('phone');
  server.offline = true;
  await assert.rejects(phone.sync.eraseAccount(), { kind: 'offline' });
  assert.ok(phone.state().account, 'échec : le compte est toujours là, et on le dit');
  server.offline = false;
  await phone.sync.eraseAccount();
  assert.equal(server.rows.size, 0);
  assert.equal(server.users.size, 0);
  assert.equal(phone.state().account, undefined);
  assert.equal(phone.names().length, 3, 'les projets restent sur le téléphone');

  // Un autre compte sur le même téléphone ne reprend pas le numéro du premier.
  await phone.connect('koffi@exemple.test');
  assert.equal(phone.names().length, 3);
  assert.equal(saved(server, 'koffi@exemple.test').length, 3);
}

// --- 7. Ce que le téléphone refuse d'envoyer ou de reprendre --------------------
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  await phone.connect();
  await wait();
  // iPhone refuse de rendre les données : un magasin vide ne doit JAMAIS partir.
  const refused = newPhone(server, { files: phone.files, safe: phone.safe, broken: { iphone: true } });
  await wait(1000);
  const calls = server.calls.length;
  await refused.sync.syncAccount();
  assert.equal(server.calls.length, calls, 'aucun envoi tant que la lecture est refusée');
  assert.deepEqual(saved(server), ['Voiture']);

  // Écrite par une version plus récente de l'app : ni reprise à moitié, ni écrasée.
  const row = server.rows.get(phone.state().account.userId);
  row.data.version = 99;
  row.revision += 1;
  phone.goal('Voyage');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'outdated');
  assert.equal(server.rows.get(phone.state().account.userId).data.version, 99);
}

// --- 8. Le téléphone revenu à une version plus ancienne de ses données ---------
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  await phone.connect();
  await wait();
  const older = new Map(phone.files);
  phone.goal('Voyage');
  await phone.sync.syncAccount();
  const back = newPhone(server, { files: older, safe: phone.safe });
  await wait();
  assert.deepEqual(back.names(), ['Voiture']);
  back.goal('Note');
  await back.sync.syncAccount();
  assert.equal(back.status(), 'choice', 'la copie ancienne n\'écrase pas le compte');
  assert.deepEqual(saved(server), ['Voiture', 'Voyage']);
}

// --- 9. Les cas trouvés à la relecture du 28/12/2026 ---------------------------
const pair = async () => {
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  await phone.connect();
  return { server, phone };
};
// Téléphone neuf, réseau coupé juste après le lien : connecté ne veut pas dire sauvegardé.
{
  const { server } = await pair();
  const fresh = newPhone(server);
  await wait();
  const code = await fresh.mail('awa@exemple.test');
  // Le lien passe, puis la lecture du compte échoue.
  let cut = false;
  const original = server.calls.push.bind(server.calls);
  server.calls.push = (name) => {
    if (cut && name === 'fetch') server.offline = true;
    return original(name);
  };
  cut = true;
  const result = await fresh.sync.connectAccount(code);
  cut = false;
  assert.equal(result.kind, 'connected');
  assert.equal(fresh.status(), 'waiting', 'ni « sauvegardé » ni « compte vide »');
  assert.deepEqual(fresh.names(), []);
  server.offline = false;
  // Plus tard, hors de l'écran de connexion : on demande, on ne remplace pas dans son dos.
  await fresh.sync.syncAccount();
  assert.equal(fresh.status(), 'choice');
  assert.deepEqual(fresh.names(), []);
  // « Réessayer » sur l'écran de connexion, lui, reprend tout.
  const again = newPhone(server);
  await wait();
  const second = await again.mail('awa@exemple.test');
  cut = true;
  await again.sync.connectAccount(second);
  cut = false;
  server.offline = false;
  const retried = await again.sync.compareForConnection();
  assert.equal(retried.kind, 'restored');
  assert.deepEqual(again.names(), ['Voiture']);
  server.calls.push = original;
}
// Deux téléphones l'un après l'autre : celui qui n'a rien noté suit le compte, sans question.
{
  const { server, phone } = await pair();
  const other = newPhone(server);
  await wait();
  await other.connect();
  other.goal('Voyage');
  await other.sync.syncAccount();
  await phone.sync.syncAccount();
  assert.deepEqual(phone.names(), ['Voiture'], 'sans relecture du compte, rien ne bouge');
  phone.undecided();
  const before = phone.questions();
  await phone.sync.syncAccount({ check: true });
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage'], 'à l\'ouverture, il suit le compte');
  assert.equal(phone.questions(), before, 'sans faire surgir la question des notifications');
  assert.equal(phone.status(), 'saved');
  assert.equal(phone.status(), 'saved');
  phone.goal('Mariage');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'saved', 'et il continue sans question');
  assert.deepEqual(saved(server), ['Voiture', 'Voyage', 'Mariage']);
  // Un geste noté pendant la relecture n'est pas remplacé par le compte.
  other.goal('Études');
  server.onFetch = () => {
    server.onFetch = null;
    other.goal('Vélo');
  };
  await other.sync.syncAccount({ check: true });
  assert.equal(other.status(), 'choice', 'deux versions : on demande');
  assert.ok(other.names().includes('Vélo') && other.names().includes('Études'));
}
// Données plus anciennes revenues sur le téléphone (iCloud, copie de secours).
{
  const { server, phone } = await pair();
  await wait();
  const older = new Map(phone.files);
  phone.goal('Voyage');
  await phone.sync.syncAccount();
  const back = newPhone(server, { files: older, safe: phone.safe });
  await wait();
  assert.deepEqual(back.names(), ['Voiture']);
  await back.sync.syncAccount({ check: true });
  assert.deepEqual(back.names(), ['Voiture', 'Voyage'], 'le compte rend ce qui manquait');
  // La connexion, elle, ne revient pas avec iCloud : on le dit au lieu d'afficher « sauvegardé ».
  const restored = newPhone(server, { files: new Map(older), safe: new Map() });
  await wait();
  await restored.sync.syncAccount({ check: true });
  assert.equal(restored.status(), 'expired');
  // Sans réseau pour vérifier, un téléphone à jour ne s'inquiète pas.
  server.offline = true;
  await back.sync.syncAccount({ check: true });
  assert.equal(back.status(), 'saved');
  server.offline = false;
}
// App réinstallée sur iPhone : l'ancienne connexion du coffre ne tue pas le nouveau lien.
{
  const { server, phone } = await pair();
  const reinstalled = newPhone(server, { safe: phone.safe });
  await wait();
  reinstalled.undecided();
  assert.ok(phone.safe.has('mmg-compte'));
  const code = await reinstalled.mail('awa@exemple.test');
  assert.ok(!phone.safe.has('mmg-compte'), 'l\'ancienne connexion est retirée avant la demande');
  assert.equal((await reinstalled.sync.connectAccount(code)).kind, 'restored');
  assert.equal(reinstalled.questions(), 1, 'reprise demandée par la personne : on pose la question');
}
// Un renvoi refusé ne tue pas le lien déjà reçu.
for (const refusal of ['offline', 'limited']) {
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.goal('Voiture');
  const first = await phone.mail('awa@exemple.test');
  server[refusal] = true;
  await assert.rejects(phone.mail('awa@exemple.test'), { kind: refusal });
  server[refusal] = false;
  assert.equal((await phone.sync.connectAccount(first)).kind, 'connected', refusal);
  assert.equal(phone.status(), 'saved');
}
// « Regarde tes e-mails » ne reste affiché que tant que le lien n'a pas servi.
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  const client = phone.load('account-client');
  assert.equal(client.pendingLink(), null);
  const code = await phone.mail('awa@exemple.test');
  assert.equal(client.pendingLink().email, 'awa@exemple.test', 'au retour de la messagerie');
  await phone.sync.connectAccount(code);
  assert.equal(client.pendingLink(), null, 'le lien a servi : rien ne dit qu\'un autre vient de partir');
  server.offline = true;
  await assert.rejects(phone.mail('awa@exemple.test'));
  assert.equal(client.pendingLink(), null, 'un envoi refusé n\'annonce pas un e-mail');
  server.offline = false;
}
// Deux envois sans réponse, puis le réseau revient : pas de fausse question.
{
  const { server, phone } = await pair();
  server.lose = 1;
  phone.goal('Voyage');
  await phone.sync.syncAccount();
  server.offline = true;
  phone.goal('Mariage');
  await phone.sync.syncAccount();
  server.offline = false;
  phone.goal('Études');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'saved');
  assert.deepEqual(saved(server), ['Voiture', 'Voyage', 'Mariage', 'Études']);
}
// La question reste ouverte pendant que le compte change encore.
{
  const { server, phone } = await pair();
  const other = newPhone(server);
  await wait();
  await other.connect();
  other.goal('Voyage');
  await other.sync.syncAccount();
  phone.goal('Moto');
  await phone.sync.syncAccount();
  assert.equal(phone.status(), 'choice');
  other.goal('Mariage');
  await other.sync.syncAccount();
  assert.equal(await phone.sync.settleChoice('account'), 'changed');
  assert.deepEqual(phone.names(), ['Voiture', 'Moto'], 'rien n\'est remplacé par une version périmée');
  assert.equal(phone.choice().backup.data.goals.length, 3, 'la question montre la version du jour');
  assert.equal(await phone.sync.settleChoice('account'), 'done');
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage', 'Mariage']);
}
// Les rappels que l'app ajoute d'elle-même ne sont pas un changement de la personne.
{
  const { server, phone } = await pair();
  const calls = server.calls.length;
  const edit = (change) =>
    phone.store.setState({ goals: phone.state().goals.map((goal) => ({ ...goal, ...change(goal) })) });
  edit(() => ({
    nextReminderAt: '2027-03-04T08:00:00.000Z',
    reminderCycles: [{ id: 'c-2027-03', anchorAt: '2027-03-04T08:00:00.000Z' }],
  }));
  await phone.sync.syncAccount();
  assert.equal(server.calls.length, calls, 'aucun envoi pour un rappel recalculé');
  edit((goal) => ({ reminderCycles: [{ ...goal.reminderCycles[0], postponedTo: '2027-03-09T08:00:00.000Z' }] }));
  await phone.sync.syncAccount();
  assert.equal(server.calls.length, calls + 1, 'un report décidé par la personne, lui, part');
}
// Preuve par le vrai code des rappels : autoriser les notifications après coup, puis rouvrir
// l'app, repose tous les rappels. Rien de cela ne part dans le compte.
{
  const server = newServer();
  const phone = newPhone(server);
  await wait();
  phone.undecided();
  phone.goal('Voiture');
  phone.goal('Voyage');
  // Comme un projet créé sans notifications : ce vieux champ n'y est pas encore.
  phone.store.setState({
    goals: phone.state().goals.map(({ canIgnoreCurrentReminder: _old, ...goal }) => goal),
  });
  await phone.connect();
  const calls = server.calls.length;
  const reminders = phone.load('reminder-sync');
  await phone.load('notifications').requestNotificationPermission();
  await reminders.renewReminders();
  await reminders.syncRestoredReminders();
  assert.ok(phone.pending.size > 0, 'les rappels sont bien posés');
  await phone.sync.syncAccount();
  assert.equal(server.calls.length, calls, 'aucun envoi pour des rappels reposés');
  assert.equal(phone.status(), 'saved');
}
// Le fil automatique, minuteurs compris : un geste part seul après un court délai, et sans
// réseau l'envoi se retente seul chaque minute, tant que l'app est à l'écran.
{
  const { server, phone } = await pair();
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const timers = [];
  globalThis.setTimeout = (run, delay, ...rest) => {
    if (!(delay >= 1000)) return real.set(run, delay, ...rest);
    const timer = { run, delay, live: true };
    timers.push(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => {
    if (timer && typeof timer === 'object' && 'live' in timer) timer.live = false;
    else real.clear(timer);
  };
  const pause = () => new Promise((resolve) => real.set(resolve, 8));
  const live = (delay) => timers.filter((timer) => timer.live && timer.delay === delay);
  const ring = async (delay) => {
    const [timer, ...others] = live(delay);
    assert.ok(timer, `un minuteur de ${delay} ms attend`);
    assert.equal(others.length, 0, 'un seul à la fois');
    timer.live = false;
    timer.run();
    await pause();
    await phone.sync.syncAccount();
  };
  try {
    const stop = phone.sync.startAccountSync();
    await pause();
    phone.goal('Voyage');
    await ring(2500);
    assert.deepEqual(saved(server), ['Voiture', 'Voyage'], 'le geste part seul');
    assert.equal(live(60_000).length, 0, 'rien à retenter quand tout est passé');
    server.offline = true;
    phone.goal('Mariage');
    await ring(2500);
    assert.equal(phone.status(), 'waiting');
    await ring(60_000);
    assert.equal(phone.status(), 'waiting', 'toujours pas de réseau');
    server.offline = false;
    await ring(60_000);
    assert.equal(phone.status(), 'saved', 'le réseau revenu, l\'envoi repart sans geste');
    assert.deepEqual(saved(server), ['Voiture', 'Voyage', 'Mariage']);
    assert.equal(live(60_000).length, 0);
    // L'app quitte l'écran : ce qui attendait part tout de suite, sans attendre le délai.
    phone.goal('Études');
    assert.equal(live(2500).length, 1);
    for (const listener of phone.listeners) listener('background');
    await pause();
    await phone.sync.syncAccount();
    assert.deepEqual(saved(server), ['Voiture', 'Voyage', 'Mariage', 'Études']);
    assert.equal(live(2500).length, 0);
    stop();
  } finally {
    globalThis.setTimeout = real.set;
    globalThis.clearTimeout = real.clear;
  }
}
// Se déconnecter fait d'abord partir ce qui attendait, et vide le coffre même sans réseau.
{
  const { server, phone } = await pair();
  phone.goal('Voyage');
  await phone.sync.disconnectAccount();
  assert.deepEqual(saved(server), ['Voiture', 'Voyage']);
  await phone.connect();
  server.offline = true;
  await phone.sync.disconnectAccount();
  assert.equal(phone.safe.size, 0, 'hors ligne, la connexion ne reste pas dans le coffre');
  assert.equal(phone.state().account, undefined);
  server.offline = false;
}
// Se déconnecter depuis la page : le téléphone se vide, le compte garde tout, et se
// reconnecter ramène les projets sans question.
{
  const { server, phone } = await pair();
  phone.goal('Voyage');
  assert.equal(await phone.sync.leaveAccount(), 'left');
  assert.deepEqual(saved(server), ['Voiture', 'Voyage'], 'le dernier changement est parti avant');
  assert.deepEqual(phone.names(), [], 'plus aucun projet visible sur le téléphone');
  assert.equal(phone.state().country, undefined, "l'app rouvre sur la page de connexion");
  assert.equal(phone.state().account, undefined);
  assert.equal(phone.safe.size, 0);
  await phone.connect();
  assert.equal(phone.status(), 'saved', 'pas de question : le téléphone était vide');
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage'], 'les projets reviennent');

  // Hors ligne avec un changement pas encore parti : rien n'est vidé sans accord.
  server.offline = true;
  phone.goal('Maison');
  assert.equal(await phone.sync.leaveAccount(), 'unsaved');
  assert.deepEqual(phone.names(), ['Voiture', 'Voyage', 'Maison'], 'rien de perdu');
  assert.ok(phone.state().account, 'toujours connecté');
  assert.equal(await phone.sync.leaveAccount(true), 'left', 'accepté en connaissance de cause');
  assert.deepEqual(phone.names(), []);
  server.offline = false;
  assert.deepEqual(saved(server), ['Voiture', 'Voyage'], 'le compte garde sa dernière sauvegarde');
}
// Un budget déjà saisi ne disparaît pas sans question, et un autre compte repart de zéro.
{
  const { server } = await pair();
  const budgeted = newPhone(server);
  await wait();
  budgeted.store.setState({ budget: { income: 2000, fixedCharges: 900, variableExpenses: 500 } });
  await budgeted.connect();
  assert.equal(budgeted.status(), 'choice');
  assert.ok(budgeted.state().budget);
  await budgeted.connect('koffi@exemple.test');
  assert.notEqual(budgeted.status(), 'choice', 'la question d\'un autre compte ne suit pas');
  assert.deepEqual(saved(server), ['Voiture'], 'le premier compte est intact');
  assert.deepEqual(saved(server, 'koffi@exemple.test'), []);
}

// --- 9. Le coffre du téléphone --------------------------------------------------
{
  const phone = newPhone(newServer());
  const { accountStorage } = phone.load('account-storage');
  const long = JSON.stringify({ jeton: 'é🙂'.repeat(2500) });
  await accountStorage.setItem('mmg-compte', long);
  assert.equal(await accountStorage.getItem('mmg-compte'), long);
  await accountStorage.setItem('mmg-compte', 'court');
  assert.equal(await accountStorage.getItem('mmg-compte'), 'court');
  assert.equal(phone.safe.size, 2, 'les anciens morceaux sont effacés');
  phone.safe.delete('mmg-compte.0');
  assert.equal(await accountStorage.getItem('mmg-compte'), null, 'une moitié ne vaut rien');
  await accountStorage.removeItem('mmg-compte');
  assert.equal(phone.safe.size, 0);
}

{
  const phone = newPhone(newServer());
  const { accountStorage } = phone.load('account-storage');
  await accountStorage.setItem('mmg-compte', 'x');
  phone.secure.getItemAsync = async () => {
    throw new Error('clé perdue');
  };
  assert.equal(await accountStorage.getItem('mmg-compte'), null, 'illisible : se reconnecter');
}
// Par défaut, ce module n'autorise QUE ses propres réglages dans la sauvegarde Google : les
// projets n'y seraient plus. Et il demanderait Face ID, dont MMG n'a pas besoin.
{
  const { plugins } = JSON.parse(read('app.json')).expo;
  const [, options] = plugins.find((plugin) => plugin[0] === 'expo-secure-store');
  assert.deepEqual(options, { faceIDPermission: false, configureAndroidBackup: false });
}

// --- 10. Ce que l'app promet ----------------------------------------------------
assert.doesNotMatch(read('src/lib/supabase.ts') + read('src/lib/analytics.ts'), /account/, 'la mesure ignore le compte');
assert.match(read('src/lib/crash-report.ts'), /account\?\.email/, 'l\'adresse ne sort pas dans une note de panne');
assert.doesNotMatch(read('src/lib/backup.ts'), /AccountLink/, 'le lien ne part pas dans la sauvegarde');

console.log('Compte : sauvegarde, reprise, choix, réseau coupé, lien, suppression ✓');

// --- Relecture du 28/12/2026 : deux défauts de la déconnexion ----------------------------
{
  const { readFileSync } = await import('node:fs');
  const screen = readFileSync('src/app/account.tsx', 'utf8');
  // L'avertissement « pas encore dans ton compte » restait invisible : la fenêtre se fermait
  // dans le `finally`, et « Me déconnecter quand même » n'était jamais proposé.
  assert.match(screen, /keepOpen = true;\s*setUnsaved\(true\);\s*return;/);
  assert.match(screen, /if \(!keepOpen\) setAsking\(null\);/);
  // « Mon mois » restait sur le téléphone : il n'était pas vide, et la reconnexion posait une
  // question dont une réponse écrasait les projets du compte.
  const sync = readFileSync('src/lib/account-sync.ts', 'utf8');
  const leave = sync.slice(sync.indexOf('export async function leaveAccount'));
  assert.match(leave.slice(0, 1400), /monthlyAmount: undefined,/);
}

// --- La page d'accueil revient à chaque ouverture sans compte (Patrick, 29/12/2026) ---------
{
  const index = read('src/app/index.tsx');
  assert.match(index, /if \(accountAvailable && !linked && !welcomePassed\(\)\) return <Redirect href="\/onboarding\/welcome" \/>;/);
  const welcome = read('src/app/onboarding/welcome.tsx');
  assert.match(welcome, /passWelcome\(\);\s*if \(returning\) router\.replace\('\/'\);/, 'déjà installé : droit à ses projets');
  assert.match(welcome, /if \(!returning\) trackOnboardingStep\('welcome'\);/, "l'entonnoir ne compte pas les retours");
  const gate = read('src/lib/welcome-gate.ts');
  assert.doesNotMatch(gate, /AsyncStorage|useStore/, 'rien d’enregistré : elle revient à la prochaine ouverture');
  // Changer d'avis après la création : plan MMG ou épargne libre.
  const adjust = read('src/app/adjust-goal.tsx');
  assert.match(adjust, /savingsMode: mode,\s*\}\);/);
  assert.match(adjust, /modeChanged \|\|/);
}

// --- Mot de passe, verrou à l'ouverture, empreinte ou visage (Patrick, 29/12/2026) ---------
{
  const client = read('src/lib/account-client.ts');
  assert.match(client, /auth\.signInWithPassword\(\{ email, password \}\)/);
  assert.match(client, /auth\.signUp\(\{ email, password \}\)/);
  assert.match(client, /if \(!data\.session \|\| !data\.user\) throw new AccountError\('exists'\)/, 'pas de compte à moitié créé');
  assert.match(client, /resetPasswordForEmail\(email, \{ redirectTo: ACCOUNT_LINK_URL \}\)/);
  const lock = read('src/lib/app-lock.ts');
  assert.doesNotMatch(lock, /password\b[^\n]*setItemAsync|JSON\.stringify\(\{[^}]*password/, 'le mot de passe ne se range nulle part');
  assert.match(lock, /hash: await digest\(salt, password\)/, 'seulement son empreinte salée');
  assert.match(lock, /disableDeviceFallback: true/, 'le code du téléphone n’ouvre pas MMG');
  const gate = read('src/components/lock-gate.tsx');
  assert.match(gate, /const closed = Boolean\(email\) && state === 'locked' && !onLink;/);
  assert.match(gate, /if \(hydrated && !email && state === 'locked'\) void forgetLock\(\);/, 'pas de verrou sans compte');
  assert.match(read('src/app/_layout.tsx'), /<LockGate \/>/);
  const sync = read('src/lib/account-sync.ts');
  assert.equal((sync.match(/await forgetLock\(\);/g) ?? []).length, 2, 'déconnexion et suppression retirent le verrou');
  const form = read('src/components/account-password-form.tsx');
  assert.match(form, /await rememberEmail\(remember \|\| create \? address : null\);/, '« Se souvenir de moi » : l’adresse seulement');
  assert.match(read('app.json'), /"expo-local-authentication"/);
}

// --- L'adresse : la forme, et les fautes de frappe des grands fournisseurs (29/12/2026) ---
{
  const { readFileSync } = await import('node:fs');
  const tsc = (await import('typescript')).default;
  const source = readFileSync(new URL('../src/lib/account-copy.ts', import.meta.url), 'utf8');
  const { outputText } = tsc.transpileModule(source, {
    compilerOptions: { module: tsc.ModuleKind.CommonJS, target: tsc.ScriptTarget.ES2022 },
  });
  const copy = {};
  new Function('exports', 'require', outputText)(copy, () => ({}));
  const { cleanEmail, emailSuggestion } = copy;
  assert.equal(cleanEmail(' A@Gmail.Com '), 'a@gmail.com');
  for (const wrong of ['agmail.com', 'a@@gmail.com', 'a@gmail', 'a b@gmail.com', 'a@gmail..com', '.a@gmail.com', 'a@gmail.c0m', 'a@.com']) {
    assert.equal(cleanEmail(wrong), null, `refusée : ${wrong}`);
  }
  assert.equal(emailSuggestion('a@gmail.co'), 'a@gmail.com');
  assert.equal(emailSuggestion('a@gmial.com'), 'a@gmail.com');
  assert.equal(emailSuggestion('a@hotmal.fr'), 'a@hotmail.fr');
  // Une vraie adresse n'est jamais corrigée, même en « .co ».
  for (const fine of ['a@gmail.com', 'a@yahoo.fr', 'a@entreprise.co', 'a@mymoneygest.com', 'a@hotmail.de', 'a@live.se', 'a@outlook.de', 'a@email.com', 'a@mail.com']) {
    assert.equal(emailSuggestion(fine), null, `laissée : ${fine}`);
  }
}
