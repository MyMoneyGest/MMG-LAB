import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { StateStorage } from 'zustand/middleware';

// Le stockage du magasin, qui ne perd rien en silence (audit du 28/12/2026).
//
// Trois pannes laissaient la personne sans données ou sans le savoir :
//   - lecture refusée, ou contenu illisible : zustand n'annonce jamais la fin de
//     la relecture, et l'app restait sur un écran vide, sans fin ;
//   - écriture refusée (téléphone plein) : « C'est noté » s'affichait, et le
//     versement avait disparu à l'ouverture suivante ;
//   - app coupée au milieu d'un geste : une somme répartie sur trois projets
//     pouvait n'en servir qu'un.
//
// D'où : une copie de la dernière ouverture, un état de santé que l'app affiche,
// et une seule écriture pour tout ce qui change dans le même geste.

/** Les données telles qu'elles étaient à la dernière ouverture réussie. */
export const COPY_KEY = 'mmg-store-copie';
/** Un contenu qu'on n'a pas su relire : mis de côté, jamais effacé. */
export const UNREADABLE_KEY = 'mmg-store-illisible';

/** Un téléphone qui vient de s'allumer peut refuser les premières lectures. */
const READ_RETRIES_MS = [150, 600];

/** `refused` : le téléphone n'a pas répondu. `unreadable` : contenu abîmé, sans copie. */
export type ReadProblem = 'refused' | 'unreadable';

interface StorageHealth {
  readProblem: ReadProblem | null;
  /** Lecture refusée, mais la copie de la dernière ouverture répond : on peut la proposer. */
  copyAvailable: boolean;
  /** Les données viennent de la copie : les tout derniers gestes peuvent manquer. */
  usedCopy: boolean;
  /** Les derniers changements ne sont pas sur le téléphone. */
  writeFailing: boolean;
}

export const useStorageHealth = create<StorageHealth>()(() => ({
  readProblem: null,
  copyAvailable: false,
  usedCopy: false,
  writeFailing: false,
}));

/** Des données de MMG, et pas un reste coupé en route. */
export function isReadable(raw: string): boolean {
  try {
    return Array.isArray(JSON.parse(raw)?.state?.goals);
  } catch {
    return false;
  }
}

/**
 * Les clés que le téléphone a refusé de rendre depuis l'ouverture. Sur iPhone, après un
 * refus, le module natif OUBLIE la clé jusqu'à la fermeture de l'app : la lecture suivante
 * répond « rien », sans erreur, et la moindre écriture, même sous une autre clé, rend cet
 * oubli définitif (`_getValueForKey`, RNCAsyncStorage.mm ; constaté le 28/12/2026). Un
 * « rien » après un refus reste donc un refus, et personne n'écrit pendant ce temps.
 */
const refusedKeys = new Set<string>();

/** Vrai : ne rien écrire ni effacer dans AsyncStorage, sous aucune clé. */
export const isStorageRefused = () => refusedKeys.size > 0;

async function read(key: string, retries = READ_RETRIES_MS): Promise<string | null> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw === null && refusedKeys.has(key)) throw new Error('Lecture refusée');
      refusedKeys.delete(key);
      return raw;
    } catch (cause) {
      refusedKeys.add(key);
      if (attempt >= retries.length) throw cause;
      await new Promise((resolve) => setTimeout(resolve, retries[attempt]));
    }
  }
}

async function readCopy(retries = READ_RETRIES_MS): Promise<string | null> {
  const copy = await read(COPY_KEY, retries);
  return copy !== null && isReadable(copy) ? copy : null;
}

/** La personne a choisi la copie, après l'échec de la lecture. */
let copyChosen = false;
export function chooseCopy(): void {
  copyChosen = true;
}

/** Rien ne s'écrit tant qu'on n'a pas relu : on effacerait ce qu'on n'a pas su lire. */
let writable = false;
let pending: { name: string; value: string } | null = null;
let failed: { name: string; value: string } | null = null;

async function flush(): Promise<void> {
  const write = pending;
  pending = null;
  if (!write) return;
  try {
    await AsyncStorage.setItem(write.name, write.value);
    failed = null;
    if (useStorageHealth.getState().writeFailing) useStorageHealth.setState({ writeFailing: false });
  } catch {
    failed = write;
    useStorageHealth.setState({ writeFailing: true });
  }
}

export const safeStorage: StateStorage<Promise<void> | void> = {
  async getItem(name) {
    writable = false;
    const fromCopy = copyChosen;
    copyChosen = false;
    let raw: string | null = null;
    let copy: string | null = null;
    try {
      if (!fromCopy) raw = await read(name);
      if (raw === null || !isReadable(raw)) copy = await readCopy();
      if (fromCopy && copy === null) throw new Error('Copie introuvable');
    } catch (cause) {
      const spare = await readCopy([]).catch(() => null);
      useStorageHealth.setState({ readProblem: 'refused', copyAvailable: spare !== null });
      throw cause;
    }
    if (raw !== null && isReadable(raw)) {
      writable = true;
      useStorageHealth.setState({ readProblem: null });
      // Un téléphone trop plein pour la copie n'empêche pas d'ouvrir l'app.
      void AsyncStorage.setItem(COPY_KEY, raw).catch(() => {});
      return raw;
    }
    if (raw !== null) await AsyncStorage.setItem(UNREADABLE_KEY, raw).catch(() => {});
    if (copy !== null) {
      refusedKeys.clear();
      writable = true;
      useStorageHealth.setState({ readProblem: null, usedCopy: true });
      return copy;
    }
    if (raw !== null) {
      useStorageHealth.setState({ readProblem: 'unreadable' });
      throw new Error('Données illisibles');
    }
    // Rien d'enregistré : première ouverture.
    writable = true;
    useStorageHealth.setState({ readProblem: null });
    return null;
  },

  // Tout ce qu'un même geste change part en une seule écriture : coupée au milieu,
  // l'app retrouve l'avant ou l'après, jamais une moitié.
  setItem(name, value) {
    if (!writable) return;
    const waiting = pending !== null;
    pending = { name, value };
    if (!waiting) return Promise.resolve().then(flush);
  },

  removeItem: (name) => AsyncStorage.removeItem(name),
};

/** Réécrit ce qui n'a pas pu l'être. Un geste fait depuis l'a peut-être déjà fait. */
export function retryWrite(): Promise<void> {
  if (failed && !pending) pending = failed;
  return flush();
}

/** Les données relues n'ont pas pu être reprises : ne pas écrire par-dessus. */
export function blockWrites(): void {
  writable = false;
}

/**
 * Repartir sans les données illisibles. Elles sont d'abord gardées à part : si le téléphone
 * n'a pas la place, on s'arrête là, et rien n'est effacé.
 */
export async function startOver(name: string): Promise<void> {
  const raw = await read(name);
  if (raw !== null) await AsyncStorage.setItem(UNREADABLE_KEY, raw);
  await AsyncStorage.removeItem(name);
  await AsyncStorage.removeItem(COPY_KEY);
}
