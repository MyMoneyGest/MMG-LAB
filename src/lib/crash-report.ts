import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { sendAppError } from './analytics';
import { APP_VERSION } from './build-info';
import { buildCrashNote, cleanMessage } from './crash-note';
import type { CrashNote } from './crash-note';
import { isStorageRefused } from './safe-storage';
import { useStore } from './store';

// Faire parler la prochaine panne : l'app note l'erreur qui la ferme, se ferme
// comme avant, et transmet la note à l'ouverture suivante.
//
// DEUX chemins mènent à la fermeture, et il faut les écouter tous les deux :
//   - `ErrorUtils`, pour ce qui casse hors de l'affichage (minuteur, module) ;
//   - React, pour ce qui casse en dessinant un écran ou dans un effet. Celui-là
//     va droit au module natif sans passer par `ErrorUtils` (React Native 0.86,
//     `ErrorHandlers.js`), d'où la frontière `CrashBoundary`.

/** Clé à part : le store entier peut être justement ce qui est en panne. */
const CRASH_KEY = 'mmg-last-crash-v1';
/** Au-delà, on ferme sans la note : une panne ne doit pas figer l'écran. */
const WRITE_DEADLINE_MS = 300;

type FatalHandler = (error: unknown, isFatal?: boolean) => void;

/** Ce que faisait l'app avant nous : c'est toujours lui qui la ferme. */
let closeApp: FatalHandler = (error) => {
  throw error;
};
let installed = false;
let phase: 'idle' | 'writing' | 'closing' = 'idle';
let currentScreen = 'launch';

export function setCrashScreen(screen: string): void {
  currentScreen = screen;
}

/** Tout ce que la personne a écrit elle-même et que l'app garde. */
function personalWords(): (string | undefined)[] {
  const { userName, goals, account } = useStore.getState();
  return [
    userName,
    account?.email,
    ...goals.flatMap((goal) => [
      goal.name,
      goal.savingsLocation,
      // La note d'un imprévu, et le nom d'un projet supprimé dont la somme a été reprise.
      ...(goal.contributions ?? []).flatMap((c) => [c.note, c.carriedFrom]),
    ]),
  ];
}

async function writeNote(error: unknown, componentStack?: string | null): Promise<void> {
  // Avant l'hydratation, le choix de la personne n'est pas encore lu : on note
  // quand même, et l'ouverture suivante efface sans envoyer si elle a coupé.
  if (!useStore.getState().measureUsage) return;
  // Écrire ici ferait oublier à l'iPhone les données qu'il vient de refuser de rendre.
  if (isStorageRefused()) return;
  const note = buildCrashNote({
    error,
    componentStack,
    personal: personalWords(),
    screen: currentScreen,
    systemVersion: String(Platform.Version),
    version: APP_VERSION,
    at: new Date(),
  });
  await AsyncStorage.setItem(CRASH_KEY, JSON.stringify(note));
}

/** Note l'erreur, puis ferme l'app comme elle se serait fermée sans nous. */
export function recordThenClose(error: unknown, componentStack?: string | null): void {
  // La première erreur est la cause ; celles qui suivent pendant l'écriture
  // n'en sont que les conséquences.
  if (phase === 'writing') return;
  if (phase === 'closing') {
    closeApp(error, true);
    return;
  }
  phase = 'writing';
  const deadline = new Promise<void>((resolve) => setTimeout(resolve, WRITE_DEADLINE_MS));
  void Promise.race([writeNote(error, componentStack).catch(() => undefined), deadline]).then(() => {
    phase = 'closing';
    // Dans un minuteur et non dans la promesse : une erreur levée ici serait
    // avalée comme un simple rejet, et l'app resterait ouverte sur un écran vide.
    setTimeout(() => closeApp(error, true), 0);
  });
}

/** À appeler une fois, avant le premier écran. */
export function installCrashRecorder(): void {
  if (installed || typeof ErrorUtils === 'undefined') return;
  installed = true;
  closeApp = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    if (isFatal) recordThenClose(error);
    else closeApp(error, isFatal);
  });
  // Couper la mesure efface tout ce qui attendait, la note comprise.
  useStore.subscribe((state, previous) => {
    if (previous.measureUsage && !state.measureUsage) {
      void AsyncStorage.removeItem(CRASH_KEY).catch(() => undefined);
    }
  });
}

let forwarding = false;

/**
 * Transmet la note de la dernière panne, puis l'efface. Un envoi raté la laisse
 * en place pour l'ouverture suivante : elle ne rejoint pas la file commune, où
 * une ligne refusée par le serveur bloquerait toutes les autres.
 */
export async function forwardLastCrash(): Promise<void> {
  if (forwarding || isStorageRefused()) return;
  forwarding = true;
  try {
    const raw = await AsyncStorage.getItem(CRASH_KEY);
    if (!raw) return;
    if (useStore.getState().measureUsage) {
      const note = JSON.parse(raw) as CrashNote;
      // Nettoyé une seconde fois : au moment de la panne, le store n'était
      // peut-être pas lu, et le prénom pas encore connu.
      const message = cleanMessage(note.message, personalWords());
      if (!(await sendAppError({ ...note, message }))) return;
    }
    await AsyncStorage.removeItem(CRASH_KEY);
  } catch {
    // Une note illisible ou un stockage muet ne doit jamais gêner l'ouverture.
    await AsyncStorage.removeItem(CRASH_KEY).catch(() => undefined);
  } finally {
    forwarding = false;
  }
}
