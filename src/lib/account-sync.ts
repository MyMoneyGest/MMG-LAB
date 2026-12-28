import { AppState } from 'react-native';
import { create } from 'zustand';

import {
  AccountError,
  currentIdentity,
  deleteAccount,
  fetchBackup,
  fetchRevision,
  keepFresh,
  openLink,
  saveBackup,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  type AccountIdentity,
  type RemoteBackup,
} from './account-client';
import { forgetLock } from './app-lock';
import { currentBackup, restoreBackup, type RestoredReminders } from './backup-io';
import { parseBackup, type BackupData, type BackupFile } from './backup';
import { isStorageRefused } from './safe-storage';
import { useStore } from './store';
import type { AccountLink, Goal } from './types';

// La sauvegarde dans le compte facultatif (Patrick, 28/12/2026 : « le plus important, c'est
// d'avoir la possibilité de sauvegarder les données »).
//
// Le téléphone reste la référence : tout s'y écrit d'abord, avec ou sans réseau. Le compte
// en garde une copie, renvoyée après chaque changement. Une seule règle : RIEN NE S'ÉCRASE
// EN SILENCE. Chaque enregistrement annonce la version d'où il part ; si le compte en a une
// autre, le serveur refuse et c'est la personne qui choisit. Seule exception, sans perte
// possible : un téléphone qui n'a rien noté depuis sa dernière sauvegarde suit le compte.
// Sans compte, rien ne tourne.

/**
 * `waiting` : pas de réseau, ça repartira seul. `expired` : se reconnecter. `choice` : deux
 * versions différentes. `outdated` : écrite par une app plus récente. `failed` : refusée.
 */
export type SyncStatus =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'waiting'
  | 'expired'
  | 'choice'
  | 'outdated'
  | 'failed';

export interface AccountChoice {
  backup: BackupFile;
  revision: number;
  updatedAt: string;
}

interface SyncState {
  status: SyncStatus;
  choice: AccountChoice | null;
}

export const useAccountSync = create<SyncState>()(() => ({ status: 'idle', choice: null }));

const setStatus = (status: SyncStatus, choice: AccountChoice | null = null) =>
  useAccountSync.setState({ status, choice });

/** Même contenu, même texte : la base ne garde pas l'ordre des champs. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const fields = Object.entries(value)
      .filter(([, field]) => field !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${fields.map(([key, field]) => `${JSON.stringify(key)}:${stable(field)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Ce que la personne a décidé pour ses rappels, sans ce que l'app en déduit. À chaque
 * ouverture, l'app ajoute d'elle-même les rappels des mois à venir : compté comme un
 * changement, cela ferait croire à deux téléphones qu'ils ont chacun noté quelque chose.
 */
function ownChoices(goal: Goal): unknown {
  return {
    ...goal,
    nextReminderAt: undefined,
    followingReminderAt: undefined,
    // Deux restes d'un ancien fonctionnement, que poser un rappel remet à leur valeur neutre.
    canIgnoreCurrentReminder: undefined,
    skippedRegularReminderAt: undefined,
    reminderCycles: (goal.reminderCycles ?? []).filter(
      (cycle) => cycle.settledAt || cycle.postponedTo
    ),
  };
}

/**
 * Empreinte d'une sauvegarde, `null` si elle ne pourrait pas être relue : on n'envoie pas
 * une copie inutilisable. Le dernier projet regardé n'y compte pas, il change sans cesse.
 */
export function fingerprint(backup: unknown): string | null {
  const parsed = parseBackup(JSON.stringify(backup));
  if (!parsed.ok) return null;
  const { data } = parsed.backup;
  const text = stable({ ...data, lastViewedGoalId: undefined, goals: data.goals.map(ownChoices) });
  // Deux mélanges de 32 bits : assez pour comparer deux versions d'une même personne.
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return `${text.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Rien que la personne ait saisi : ni projet, ni budget, ni prénom. */
export function nothingNoted(data: BackupData): boolean {
  return !data.goals.length && !data.budget && !data.monthlyAmount && !data.userName;
}

const link = () => useStore.getState().account;

/** Le compte relié est-il toujours le même qu'au début de l'attente ? */
const stillLinked = (userId: string) => link()?.userId === userId;

function update(userId: string, change: Partial<AccountLink>): void {
  const current = link();
  if (current?.userId === userId) useStore.getState().setAccount({ ...current, ...change });
}

/** Pas de réseau, ou trop de demandes : ça repassera sans que la personne fasse rien. */
const passing = (cause: unknown) =>
  cause instanceof AccountError && (cause.kind === 'offline' || cause.kind === 'limited');

/** Les projets du compte remplacent ceux du téléphone, avec leur numéro, en une écriture. */
async function adopt(
  userId: string,
  choice: AccountChoice,
  /** `false` : le téléphone suit le compte de lui-même, sans rien demander à la personne. */
  ask = true
): Promise<RestoredReminders> {
  // `restoreBackup` pose les données avant sa première attente : le lien suit aussitôt.
  // Un rappel que le téléphone refuse n'annule pas la reprise : ils se reposent à chaque
  // ouverture.
  const reminders = restoreBackup(choice.backup, ask).catch((): RestoredReminders => 'none');
  update(userId, {
    revision: choice.revision,
    saved: fingerprint(currentBackup()) ?? undefined,
    sending: undefined,
    savedAt: choice.updatedAt,
  });
  setStatus('saved');
  return reminders;
}

/** Les envois dont on garde l'empreinte, tant qu'aucun n'a reçu de réponse. */
const MAX_SENDING = 8;

/** Une connexion est en cours : un téléphone encore vide reprend le compte sans question. */
let connecting = false;
/** Ce que cette connexion a rapporté, pour le dire une fois. */
let restored: { backup: BackupFile; reminders: RestoredReminders } | null = null;
/** Dernière fois que le numéro du compte a été relu. */
let checkedAt = 0;

/**
 * `check` : même sans rien à envoyer, relire le numéro du compte. Rend `true` pour
 * recommencer tout de suite.
 */
async function attempt(check: boolean): Promise<boolean> {
  const start = link();
  if (!start || !useStore.persist.hasHydrated() || isStorageRefused()) return false;
  if (useAccountSync.getState().status === 'choice') return false;
  const { userId } = start;
  const local = currentBackup();
  const print = fingerprint(local);
  if (!print) {
    setStatus('failed');
    return false;
  }
  /** Rien noté depuis la dernière sauvegarde : il n'y a rien à envoyer, ni à perdre. */
  const clean = start.revision !== null && start.saved === print;
  if (clean && !check) {
    setStatus('saved');
    return false;
  }

  let remote: RemoteBackup | null = null;
  try {
    if ((await currentIdentity())?.userId !== userId) {
      if (stillLinked(userId)) setStatus('expired');
      return false;
    }
    if (!stillLinked(userId)) return false;
    // Après le contrôle de connexion : « expirée » ne doit pas clignoter en « en cours ».
    if (!clean) setStatus('saving');
    if (start.revision === null) {
      // Ce téléphone ne sait pas encore ce que contient le compte.
      remote = await fetchBackup();
    } else if (clean) {
      const theirs = await fetchRevision();
      checkedAt = Date.now();
      if (theirs === start.revision) {
        setStatus('saved');
        return false;
      }
      if (theirs !== null) remote = await fetchBackup();
      if (!remote) {
        // La sauvegarde a disparu du compte : on la recrée depuis le téléphone.
        update(userId, { revision: null, saved: undefined });
        return true;
      }
    }
  } catch (cause) {
    // Rien à envoyer et pas de réseau pour vérifier : ce téléphone est à jour, autant qu'il sache.
    if (clean && passing(cause)) {
      if (stillLinked(userId)) setStatus('saved');
      return false;
    }
    throw cause;
  }

  if (!remote) {
    const sent = Array.isArray(start.sending) ? start.sending : [];
    update(userId, { sending: [...sent.filter((one) => one !== print), print].slice(-MAX_SENDING) });
    const result = await saveBackup(local, start.revision);
    if (!stillLinked(userId)) return false;
    if (result.saved) {
      update(userId, {
        revision: result.revision,
        saved: print,
        sending: undefined,
        savedAt: result.updatedAt,
      });
      checkedAt = Date.now();
      setStatus('saved');
      // Un geste noté pendant l'envoi : il part à son tour.
      return fingerprint(currentBackup()) !== print;
    }
    remote = await fetchBackup();
    if (!remote) {
      update(userId, { revision: null, saved: undefined });
      return true;
    }
  }
  if (!stillLinked(userId)) return false;

  const parsed = parseBackup(JSON.stringify(remote.data));
  if (!parsed.ok) {
    // Écrite par une version plus récente : la remplacer l'abîmerait.
    setStatus('outdated');
    return false;
  }
  const choice: AccountChoice = {
    backup: parsed.backup,
    revision: remote.revision,
    updatedAt: remote.updatedAt,
  };
  const theirs = fingerprint(parsed.backup);
  // Un geste noté pendant ces échanges : on repart de l'état d'aujourd'hui.
  if (fingerprint(currentBackup()) !== print) return true;
  if (theirs === print) {
    update(userId, {
      revision: remote.revision,
      saved: print,
      sending: undefined,
      savedAt: remote.updatedAt,
    });
    setStatus('saved');
    return false;
  }
  const mine = Array.isArray(start.sending) ? start.sending : [];
  if (
    theirs === start.saved ||
    (theirs !== null && mine.includes(theirs)) ||
    (nothingNoted(parsed.backup.data) && !nothingNoted(local.data))
  ) {
    // Notre propre envoi, dont la réponse s'était perdue, ou un compte encore vide : ce
    // téléphone a tout, plus ce qui a été noté depuis.
    update(userId, { revision: remote.revision, saved: undefined });
    return true;
  }
  if (clean) {
    // Le compte a avancé sans ce téléphone, qui n'a rien noté entre-temps : il le suit.
    // Sans question sur les notifications : la personne n'a rien demandé à cet instant.
    await adopt(userId, choice, false);
    return false;
  }
  if (connecting && start.revision === null && nothingNoted(local.data)) {
    // Un téléphone neuf, pendant la connexion : il n'a rien à perdre, il reprend tout.
    restored = { backup: choice.backup, reminders: await adopt(userId, choice) };
    return false;
  }
  setStatus('choice', choice);
  return false;
}

let running: Promise<void> | null = null;
let again = false;
let checkWanted = false;

/** Envoie ce qui a changé. Un seul envoi à la fois ; demandé pendant un envoi, il suit. */
export function syncAccount(options?: { check?: boolean }): Promise<void> {
  if (options?.check) checkWanted = true;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    // Borné : un serveur qui refuse sans fin ne fait pas tourner le téléphone.
    for (let round = 0; round < 5; round += 1) {
      again = false;
      const check = checkWanted;
      checkWanted = false;
      try {
        if (!(await attempt(check)) && !again) return;
      } catch (cause) {
        const kind = cause instanceof AccountError ? cause.kind : 'other';
        if (!link()) return;
        setStatus(passing(cause) ? 'waiting' : kind === 'expired' ? 'expired' : 'failed');
        return;
      }
    }
  })().finally(() => {
    running = null;
    if (!link()) setStatus('idle');
    // Sorti sans conclure (compte qui change sans arrêt) : on ne reste pas « en cours ».
    else if (useAccountSync.getState().status === 'saving') setStatus('waiting');
  });
  return running;
}

export type ConnectResult =
  | { kind: 'restored'; backup: BackupFile; reminders: RestoredReminders }
  | { kind: 'connected' };

/** Un lien ne sert qu'une fois : deux demandes avec le même partagent la même réponse. */
let opening: { code: string; result: Promise<ConnectResult> } | null = null;

/** Le lien de l'e-mail vient d'être ouvert. Lève `AccountError` s'il ne vaut plus rien. */
export function connectAccount(code: string): Promise<ConnectResult> {
  if (opening?.code === code) return opening.result;
  const result = connect(code).finally(() => {
    if (opening?.result === result) opening = null;
  });
  opening = { code, result };
  return result;
}

/** L'app a pu être lancée PAR le lien : relier un compte avant la lecture se perdrait. */
function storeReady(): Promise<void> {
  if (useStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = useStore.persist.onFinishHydration(() => {
      stop();
      resolve();
    });
  });
}

async function connect(code: string): Promise<ConnectResult> {
  await storeReady();
  return connectAs(await openLink(code));
}

/**
 * Connexion ou création par mot de passe. Le résultat se lit ensuite sur la page
 * « connexion », la même qu'après un lien : `lastConnection`.
 */
export async function connectWithPassword(
  email: string,
  password: string,
  create: boolean
): Promise<ConnectResult> {
  await storeReady();
  const identity = await (create ? signUpWithPassword : signInWithPassword)(email, password);
  lastResult = await connectAs(identity);
  return lastResult;
}

let lastResult: ConnectResult | null = null;
export const lastConnection = (): ConnectResult | null => lastResult;

async function connectAs(identity: AccountIdentity): Promise<ConnectResult> {
  const known = link();
  if (known?.userId !== identity.userId) {
    // Un autre compte : ni le numéro ni la question du précédent ne le concernent.
    useStore.getState().setAccount({ ...identity, revision: null });
    setStatus('idle');
  } else if (known.email !== identity.email) {
    // Reconnexion au même compte : on garde le numéro, sinon tout serait à recomparer.
    update(identity.userId, { email: identity.email });
  }
  if (useAccountSync.getState().status !== 'choice') setStatus('idle');
  return compareForConnection();
}

/**
 * Compare le téléphone et le compte, pendant une connexion. Le résultat ne dit pas tout :
 * lire `useAccountSync` pour savoir si la sauvegarde est réellement passée.
 */
export async function compareForConnection(): Promise<ConnectResult> {
  restored = null;
  connecting = true;
  try {
    await syncAccount({ check: true });
  } finally {
    connecting = false;
  }
  const back = restored as { backup: BackupFile; reminders: RestoredReminders } | null;
  restored = null;
  return back ? { kind: 'restored', ...back } : { kind: 'connected' };
}

/**
 * La personne a choisi entre les projets du compte et ceux du téléphone. `changed` : le
 * compte a bougé pendant qu'elle lisait, la question est reposée avec la version du jour.
 */
export async function settleChoice(keep: 'account' | 'phone'): Promise<'done' | 'changed'> {
  const { choice } = useAccountSync.getState();
  const current = link();
  if (!choice || !current) return 'done';
  if (keep === 'account') {
    // Ce qu'elle a lu n'est peut-être plus ce que contient le compte.
    const remote = await fetchBackup();
    if (!stillLinked(current.userId)) return 'done';
    const parsed = remote ? parseBackup(JSON.stringify(remote.data)) : null;
    if (!remote || !parsed) {
      update(current.userId, { revision: null, saved: undefined, sending: undefined });
      setStatus('idle');
      await syncAccount();
      return 'changed';
    }
    if (!parsed.ok) {
      setStatus('outdated');
      return 'changed';
    }
    if (remote.revision !== choice.revision) {
      setStatus('choice', {
        backup: parsed.backup,
        revision: remote.revision,
        updatedAt: remote.updatedAt,
      });
      return 'changed';
    }
    await adopt(current.userId, choice);
    return 'done';
  }
  // On part de la version qu'elle a vue : si le compte a encore changé, on redemande.
  update(current.userId, { revision: choice.revision, saved: undefined, sending: undefined });
  setStatus('idle');
  await syncAccount();
  return useAccountSync.getState().status === 'choice' ? 'changed' : 'done';
}

/**
 * Les projets restent sur le téléphone, et la sauvegarde dans le compte. Les derniers
 * changements partent d'abord, si le réseau le permet.
 */
export async function disconnectAccount(): Promise<void> {
  await syncAccount().catch(() => undefined);
  await signOut();
  // Plus de compte, plus de verrou : sinon l'app redemanderait un mot de passe sans compte.
  await forgetLock();
  useStore.getState().setAccount(undefined);
  setStatus('idle');
}

/**
 * Se déconnecter comme dans les autres applications (Patrick, 28/12/2026) : le téléphone
 * redevient vide et rouvre sur la page de connexion, pour que la personne à qui on le prête
 * ne voie rien. Les projets attendent dans le compte.
 *
 * Rien n'est vidé tant que le dernier changement n'est pas dans le compte, sauf si la
 * personne l'a accepté (`force`) : sans cela, un versement noté hors ligne serait perdu.
 */
export async function leaveAccount(force = false): Promise<'left' | 'unsaved'> {
  await syncAccount().catch(() => undefined);
  const saved = link()?.saved;
  if (!force && (!saved || fingerprint(currentBackup()) !== saved)) return 'unsaved';
  await disconnectAccount();
  const now = currentBackup();
  // Le même chemin qu'une restauration : les rappels de l'ancien contenu sont retirés.
  await restoreBackup(
    {
      ...now,
      data: {
        ...now.data,
        country: undefined,
        userName: undefined,
        budget: undefined,
        // Sans cela « Mon mois » restait, et la reconnexion posait une question au lieu de
        // rendre les projets : le téléphone ne semblait plus vide.
        monthlyAmount: undefined,
        goals: [],
        balanceSnapshots: [],
        rebalanceReview: undefined,
        lastViewedGoalId: undefined,
      },
    },
    false
  ).catch((): RestoredReminders => 'none');
  return 'left';
}

/** Le compte et sa sauvegarde disparaissent du serveur. Les projets restent ici. */
export async function eraseAccount(): Promise<void> {
  if ((await currentIdentity())?.userId !== link()?.userId) {
    // La page montre alors le formulaire de reconnexion.
    setStatus('expired');
    throw new AccountError('expired');
  }
  await deleteAccount();
  await forgetLock();
  useStore.getState().setAccount(undefined);
  setStatus('idle');
}

/** On laisse un geste se terminer avant d'envoyer. */
const SETTLE_MS = 2500;
const RETRY_MS = 60_000;
/** Revenir dans l'app dix fois de suite ne relit pas le compte dix fois. */
const CHECK_EVERY_MS = 5 * 60_000;

/** À lancer une fois, à l'ouverture de l'app. Rend la fonction qui arrête tout. */
export function startAccountSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const later = (delay: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void syncAccount();
    }, delay);
  };
  const onScreen = () => AppState.currentState === 'active';
  const stopChanges = useStore.subscribe((state, previous) => {
    // Le lien change à chaque envoi : ce n'est pas un geste à sauvegarder.
    if (state.account && state.account === previous.account) later(SETTLE_MS);
  });
  const stopRetries = useAccountSync.subscribe(({ status }) => {
    if (status === 'waiting' && onScreen() && !timer) later(RETRY_MS);
  });
  const open = () => {
    if (!link()) return;
    keepFresh(true);
    void syncAccount({ check: Date.now() - checkedAt > CHECK_EVERY_MS });
  };
  const stopHydration = useStore.persist.onFinishHydration(open);
  if (useStore.persist.hasHydrated()) open();
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') open();
    else if (state === 'background') {
      // L'app s'en va : ce qui attendait part maintenant, tant qu'elle vit encore.
      if (timer) {
        clearTimeout(timer);
        timer = null;
        void syncAccount();
      }
      keepFresh(false);
    }
  });
  return () => {
    if (timer) clearTimeout(timer);
    stopChanges();
    stopRetries();
    stopHydration();
    appState.remove();
  };
}
