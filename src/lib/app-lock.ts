import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

// Le verrou de l'app (Patrick, 29/12/2026) : quand un compte est lié, le mot de passe est
// redemandé à chaque ouverture, comme dans une application de banque. L'adresse est retenue.
//
// La vérification se fait SUR le téléphone : sans réseau, on entre quand même. On ne garde
// jamais le mot de passe, seulement son empreinte salée, dans le coffre du téléphone
// (Trousseau, Keystore), à côté de la connexion.

const LOCK_KEY = 'mmg-verrou';
const EMAIL_KEY = 'mmg-adresse';
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

interface StoredLock {
  salt: string;
  hash: string;
  /** Empreinte ou visage acceptés à la place du mot de passe. */
  biometrics?: boolean;
}

interface LockState {
  /** `unknown` : le coffre n'est pas encore lu, on ne montre rien. */
  state: 'unknown' | 'none' | 'locked' | 'open';
  biometrics: boolean;
}

export const useAppLock = create<LockState>()(() => ({ state: 'unknown', biometrics: false }));

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const digest = (salt: string, password: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${password}`);

async function readLock(): Promise<StoredLock | null> {
  try {
    const raw = await SecureStore.getItemAsync(LOCK_KEY, OPTIONS);
    const lock = raw ? (JSON.parse(raw) as StoredLock) : null;
    return lock?.salt && lock.hash ? lock : null;
  } catch {
    // Une case que le coffre ne sait plus ouvrir vaut une case vide : pas de verrou.
    return null;
  }
}

const writeLock = (lock: StoredLock) => SecureStore.setItemAsync(LOCK_KEY, JSON.stringify(lock), OPTIONS);

/** À l'ouverture : y a-t-il un verrou ? Si oui, l'app démarre fermée. */
export async function loadLock(): Promise<void> {
  const lock = await readLock();
  useAppLock.setState({ state: lock ? 'locked' : 'none', biometrics: Boolean(lock?.biometrics) });
}

/** Après une connexion réussie : ce mot de passe ouvrira l'app, qui reste ouverte pour l'instant. */
export async function rememberPassword(password: string): Promise<void> {
  const earlier = await readLock();
  const salt = hex(Crypto.getRandomValues(new Uint8Array(16)));
  await writeLock({ salt, hash: await digest(salt, password), biometrics: earlier?.biometrics });
  useAppLock.setState({ state: 'open', biometrics: Boolean(earlier?.biometrics) });
}

export async function passwordOpens(password: string): Promise<boolean> {
  const lock = await readLock();
  return Boolean(lock) && (await digest(lock!.salt, password)) === lock!.hash;
}

export const openApp = () => useAppLock.setState({ state: 'open' });

/** L'app referme sa porte : au retour après une longue absence. */
export function closeApp(): void {
  if (useAppLock.getState().state === 'open') useAppLock.setState({ state: 'locked' });
}

/** Déconnexion, compte effacé ou mot de passe oublié : plus de verrou. */
export async function forgetLock(): Promise<void> {
  await SecureStore.deleteItemAsync(LOCK_KEY, OPTIONS).catch(() => undefined);
  useAppLock.setState({ state: 'none', biometrics: false });
}

// --- « Se souvenir de moi » : l'adresse, jamais le mot de passe ---------------------------

export const rememberedEmail = (): Promise<string | null> =>
  SecureStore.getItemAsync(EMAIL_KEY, OPTIONS).catch(() => null);

export async function rememberEmail(email: string | null): Promise<void> {
  if (email) await SecureStore.setItemAsync(EMAIL_KEY, email, OPTIONS).catch(() => undefined);
  else await SecureStore.deleteItemAsync(EMAIL_KEY, OPTIONS).catch(() => undefined);
}

// --- Empreinte ou visage -------------------------------------------------------------------

/** Le téléphone a-t-il un lecteur, avec au moins une empreinte ou un visage enregistré ? */
export async function biometricsReady(): Promise<boolean> {
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

/** « Face ID », « ton empreinte » : le mot que la personne connaît. */
export async function biometricsName(): Promise<string> {
  try {
    const kinds = await LocalAuthentication.supportedAuthenticationTypesAsync();
    if (process.env.EXPO_OS === 'ios') {
      return kinds.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) ? 'Face ID' : 'Touch ID';
    }
    return kinds.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
      ? 'ton empreinte'
      : 'la reconnaissance du visage';
  } catch {
    return 'la biométrie';
  }
}

async function askBiometrics(message: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: message,
      cancelLabel: 'Annuler',
      // Le code du téléphone n'est pas le mot de passe de MMG : on ne le propose pas.
      disableDeviceFallback: true,
    });
    return result.success;
  } catch {
    return false;
  }
}

/** Active ou coupe l'ouverture par empreinte ou visage. L'activer demande de la prouver une fois. */
export async function setBiometrics(enabled: boolean): Promise<boolean> {
  const lock = await readLock();
  if (!lock) return false;
  if (enabled && !(await askBiometrics('Confirme pour activer'))) return false;
  await writeLock({ ...lock, biometrics: enabled });
  useAppLock.setState({ biometrics: enabled });
  return true;
}

/** Ouvre l'app par empreinte ou visage, si la personne l'a activé. */
export async function openWithBiometrics(): Promise<boolean> {
  if (!useAppLock.getState().biometrics || !(await biometricsReady())) return false;
  const ok = await askBiometrics('Ouvrir MMG');
  if (ok) openApp();
  return ok;
}
