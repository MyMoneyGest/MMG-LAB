import { APP_SCHEME } from './app-scheme';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { accountStorage } from './account-storage';

// Tout ce qui parle au serveur pour le compte facultatif, et rien d'autre.
//
// Ce client est SÉPARÉ de celui de la mesure (`supabase.ts`) : les statistiques partent
// toujours sans compte ni adresse, comme l'annonce la page « Confidentialité ». Il ne se
// crée qu'à la première utilisation : sans compte, rien ne démarre.

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** Le lien de l'e-mail rouvre l'app ici. À autoriser aussi dans Supabase. */
export const ACCOUNT_LINK_URL = `${APP_SCHEME}://connexion`;

export const accountAvailable = Boolean(url && anonKey) && Platform.OS !== 'web';

/**
 * `offline` : pas de réseau, ça repassera. `expired` : la connexion n'est plus valable.
 * `limited` : trop de demandes d'affilée. `link` : lien déjà utilisé, trop vieux, ou
 * demandé depuis un autre téléphone.
 */
export type AccountFailure =
  | 'offline'
  | 'expired'
  | 'limited'
  | 'link'
  | 'email'
  /** Adresse ou mot de passe refusés : le serveur ne dit pas lequel, et nous non plus. */
  | 'password'
  /** Un compte existe déjà à cette adresse. */
  | 'exists'
  /** Mot de passe trop court pour le serveur. */
  | 'weak'
  | 'other';

export class AccountError extends Error {
  constructor(readonly kind: AccountFailure) {
    super(kind);
    this.name = 'AccountError';
  }
}

export interface AccountIdentity {
  userId: string;
  email: string;
}

export interface RemoteBackup {
  /** Jamais cru sur parole : passe par `parseBackup`, comme un fichier. */
  data: unknown;
  revision: number;
  updatedAt: string;
}

export type SaveResult =
  | { saved: true; revision: number; updatedAt: string }
  /** Une autre version existe déjà dans le compte : rien n'a été écrasé. */
  | { saved: false };

const SESSION_KEY = 'mmg-compte';
/** Le nom que la bibliothèque donne au secret qui lie l'e-mail à ce téléphone. */
const LINK_SECRET_KEY = `${SESSION_KEY}-code-verifier`;

let client: SupabaseClient | null = null;

/** Une seule barre de réseau : on renonce, et la sauvegarde repartira plus tard. */
const REQUEST_TIMEOUT_MS = 20_000;

/** Les réponses qui n'ont pas de contenu : leur en donner un est refusé. */
const EMPTY_STATUS = new Set([101, 204, 205, 304]);

/**
 * Le délai couvre la réponse ENTIÈRE, contenu compris. Avec le `fetch` d'Expo, une coupure
 * au milieu du contenu ne termine jamais sa lecture : la sauvegarde restait « en cours »
 * jusqu'à la fermeture de l'app, et plus rien ne partait.
 */
const fetchInTime: typeof fetch = (input, init) => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Network request timed out'));
    }, REQUEST_TIMEOUT_MS);
  });
  const whole = (async () => {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const body = await response.text();
    return new Response(EMPTY_STATUS.has(response.status) ? null : body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  })();
  return Promise.race([whole, tooLong]).finally(() => clearTimeout(timer));
};

/**
 * Le lien ne vaut que pour le téléphone qui l'a demandé (PKCE) : intercepté, il ne sert à
 * rien. La bibliothèque a besoin pour ça d'un vrai hasard et de SHA-256, que React Native
 * n'a pas ; sans eux elle se rabattrait sur `Math.random`.
 */
function provideCrypto(): void {
  const scope = globalThis as { crypto?: Partial<Crypto_> };
  const current = scope.crypto;
  if (current?.getRandomValues && current.subtle) return;
  const provided: Partial<Crypto_> = {
    getRandomValues: current?.getRandomValues?.bind(current) ?? Crypto.getRandomValues,
    subtle: {
      digest: (_algorithm: string, data: BufferSource) =>
        Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data),
    },
  };
  Object.defineProperty(scope, 'crypto', { value: provided, configurable: true, writable: true });
}
interface Crypto_ {
  getRandomValues: typeof Crypto.getRandomValues;
  subtle: { digest: (algorithm: string, data: BufferSource) => Promise<ArrayBuffer> };
}

function account(): SupabaseClient {
  if (!url || !anonKey) throw new AccountError('other');
  if (!client) {
    provideCrypto();
    client = createClient(url, anonKey, {
      global: { fetch: fetchInTime },
      auth: {
        storage: accountStorage,
        storageKey: SESSION_KEY,
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

interface ServerError {
  message?: string;
  status?: number;
  code?: string;
  name?: string;
}

/** Traduit une erreur du serveur en ce que la personne peut faire. */
export function failureOf(error: ServerError): AccountFailure {
  const { message = '', status, code = '', name = '' } = error;
  if (status === 429 || code.startsWith('over_')) return 'limited';
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'email';
  if (code === 'invalid_credentials') return 'password';
  if (code === 'user_already_exists' || code === 'email_exists') return 'exists';
  if (code === 'weak_password') return 'weak';
  if (
    name === 'AuthRetryableFetchError' ||
    status === 0 ||
    (status !== undefined && status >= 500) ||
    /network|fetch|timed? ?out|abort/i.test(message)
  ) {
    return 'offline';
  }
  if (
    name === 'AuthSessionMissingError' ||
    status === 401 ||
    status === 403 ||
    code === '42501' ||
    code.startsWith('PGRST30') ||
    /jwt|refresh token/i.test(message)
  ) {
    return 'expired';
  }
  return 'other';
}

function fail(error: ServerError): never {
  throw new AccountError(failureOf(error));
}

/** Envoie le lien de connexion. La même demande sert à créer le compte. */
export async function sendLink(email: string): Promise<void> {
  // On ne passe ici que déconnecté. Une ancienne connexion peut pourtant traîner dans le
  // coffre : sur iPhone, il survit à la désinstallation. La bibliothèque la renouvellerait
  // pendant la demande, et jetterait au passage le secret du lien : premier lien mort.
  await forgetSession();
  const auth = account().auth;
  // Attend la fin du démarrage de la bibliothèque, qui touche au même coffre.
  await auth.getSession();
  const earlier = await accountStorage.getItem(LINK_SECRET_KEY);
  const { error } = await auth.signInWithOtp({
    email,
    options: { emailRedirectTo: ACCOUNT_LINK_URL },
  });
  if (error) {
    // Renvoi refusé ou sans réseau : aucun e-mail n'est parti, et la bibliothèque a déjà
    // remplacé le secret. On remet l'ancien, pour que le lien déjà reçu marche encore.
    if (earlier) await accountStorage.setItem(LINK_SECRET_KEY, earlier);
    fail(error);
  }
  waitingLink = { email, at: Date.now() };
}

/** Le plus court que le serveur accepte. */
export const PASSWORD_MIN = 8;

/**
 * Connexion par adresse et mot de passe (Patrick, 29/12/2026 : sortir de l'app pour aller
 * toucher un lien, c'est risquer de perdre la personne). Le lien ne sert plus qu'au mot de
 * passe oublié.
 */
export async function signInWithPassword(email: string, password: string): Promise<AccountIdentity> {
  await forgetSession();
  const { data, error } = await account().auth.signInWithPassword({ email, password });
  if (error) fail(error);
  if (!data.user) throw new AccountError('other');
  return { userId: data.user.id, email: data.user.email ?? email };
}

/** Crée le compte et connecte aussitôt : aucun e-mail à confirmer, on ne sort pas de l'app. */
export async function signUpWithPassword(email: string, password: string): Promise<AccountIdentity> {
  await forgetSession();
  const { data, error } = await account().auth.signUp({ email, password });
  if (error) fail(error);
  // Sans connexion en retour, le serveur attend une confirmation par e-mail (réglage à
  // couper, cf. `docs/COMPTE-REGLAGES.md`) ou l'adresse a déjà un compte, qu'il ne dit pas.
  if (!data.session || !data.user) throw new AccountError('exists');
  return { userId: data.user.id, email: data.user.email ?? email };
}

const RECOVERY_KEY = `${SESSION_KEY}-recovery`;

/** Mot de passe oublié : un lien part, qui rouvre l'app connectée pour en choisir un autre. */
export async function sendPasswordReset(email: string): Promise<void> {
  const auth = account().auth;
  await auth.getSession();
  const { error } = await auth.resetPasswordForEmail(email, { redirectTo: ACCOUNT_LINK_URL });
  if (error) fail(error);
  await accountStorage.setItem(RECOVERY_KEY, '1');
  waitingLink = { email, at: Date.now() };
}

/** Le lien qui vient de s'ouvrir était-il celui d'un mot de passe oublié ? Se lit une fois. */
export async function takeRecovery(): Promise<boolean> {
  const asked = (await accountStorage.getItem(RECOVERY_KEY)) === '1';
  if (asked) await accountStorage.removeItem(RECOVERY_KEY);
  return asked;
}

/** Choisit ou remplace le mot de passe du compte connecté. */
export async function setPassword(password: string): Promise<void> {
  const { error } = await account().auth.updateUser({ password });
  if (error) fail(error);
}

/** Retire la connexion du coffre, quoi qu'en dise le serveur. Le lien en attente reste. */
async function forgetSession(): Promise<void> {
  await accountStorage.removeItem(SESSION_KEY);
  await accountStorage.removeItem(`${SESSION_KEY}-user`);
}

/** Termine la connexion avec ce que le lien a rapporté. */
/**
 * Le lien demandé et pas encore ouvert, gardé le temps de passer par sa messagerie : au
 * retour, la personne retrouve « Regarde tes e-mails », pas un formulaire vide.
 */
let waitingLink: { email: string; at: number } | null = null;
const WAITING_LINK_MS = 15 * 60_000;

export function pendingLink(): { email: string; at: number } | null {
  if (waitingLink && Date.now() - waitingLink.at > WAITING_LINK_MS) waitingLink = null;
  return waitingLink;
}

export function forgetPendingLink(): void {
  waitingLink = null;
}

export async function openLink(code: string): Promise<AccountIdentity> {
  const auth = account().auth;
  const secret = await accountStorage.getItem(LINK_SECRET_KEY);
  const { data, error } = await auth.exchangeCodeForSession(code);
  if (error) {
    const kind = failureOf(error);
    // La bibliothèque jette le secret du lien à la moindre erreur. Sans réseau, on le
    // garde : « Réessayer » doit marcher sans redemander un e-mail.
    if (kind === 'offline' && secret) await accountStorage.setItem(LINK_SECRET_KEY, secret);
    throw new AccountError(kind === 'offline' || kind === 'limited' ? kind : 'link');
  }
  // Ce lien a servi : dire plus tard « un lien vient de partir » serait faux.
  waitingLink = null;
  return { userId: data.user.id, email: data.user.email ?? '' };
}

/** Le téléphone est-il encore connecté ? Lu dans le coffre, renouvelé si besoin. */
export async function currentIdentity(): Promise<AccountIdentity | null> {
  const { data, error } = await account().auth.getSession();
  if (error) {
    if (failureOf(error) === 'offline') throw new AccountError('offline');
    return null;
  }
  const user = data.session?.user;
  return user ? { userId: user.id, email: user.email ?? '' } : null;
}

/** Le numéro de la version rangée dans le compte, sans la télécharger. `null` : aucune. */
export async function fetchRevision(): Promise<number | null> {
  const { data, error, status } = await account().from('backups').select('revision').maybeSingle();
  if (error) fail({ ...error, status });
  return data ? Number(data.revision) : null;
}

export async function fetchBackup(): Promise<RemoteBackup | null> {
  const { data, error, status } = await account()
    .from('backups')
    .select('data, revision, updated_at')
    .maybeSingle();
  if (error) fail({ ...error, status });
  if (!data) return null;
  return { data: data.data, revision: Number(data.revision), updatedAt: data.updated_at };
}

/** `base` : la version d'où part ce téléphone. Le serveur refuse si ce n'est plus la dernière. */
export async function saveBackup(data: unknown, base: number | null): Promise<SaveResult> {
  const {
    data: rows,
    error,
    status,
  } = await account().rpc('save_backup', { p_data: data, p_base: base });
  if (error) fail({ ...error, status });
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row?.saved) return { saved: false };
  return { saved: true, revision: Number(row.revision), updatedAt: row.updated_at };
}

/** Ce téléphone seulement : les autres restent connectés. */
export async function signOut(): Promise<void> {
  const auth = account().auth;
  // Prévient le serveur si le réseau le permet. Sans réseau et avec une connexion expirée,
  // la bibliothèque la laisserait dans le coffre : on la retire nous-mêmes, toujours.
  await auth.signOut({ scope: 'local' }).catch(() => undefined);
  await forgetSession();
  await accountStorage.removeItem(LINK_SECRET_KEY);
  waitingLink = null;
  await auth.stopAutoRefresh();
}

/** Efface le compte et sa sauvegarde, sur le serveur. Définitif. */
export async function deleteAccount(): Promise<void> {
  const { error, status } = await account().rpc('delete_my_account');
  if (error) fail({ ...error, status });
  await signOut();
}

/** Le renouvellement tourne en continu : on ne le laisse vivre que devant l'écran. */
export function keepFresh(active: boolean): void {
  if (!client) return;
  if (active) void client.auth.startAutoRefresh();
  else void client.auth.stopAutoRefresh();
}
