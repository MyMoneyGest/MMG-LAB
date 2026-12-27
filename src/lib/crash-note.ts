// La note d'une panne : ce qu'on garde d'une erreur qui ferme l'app, et surtout
// ce qu'on en retire. Pur et testé (scripts/test-crash-report.mjs).
//
// Pourquoi : TestFlight dit qu'une panne a eu lieu et où en était le système,
// jamais le message de l'erreur JavaScript. Les quatre pannes du 23/12/2026
// sont restées sans explication pour cette seule raison.

export interface CrashNote {
  /** Message de l'erreur, sans nombre ni texte saisi par la personne. */
  message: string;
  /** Fonctions traversées, de la plus proche à la plus lointaine. */
  stack: string[];
  /** Composants traversés quand la panne vient de l'affichage. */
  components: string[];
  /** Écran sous sa forme générale (« goal/[id] »), jamais l'identifiant. */
  screen: string;
  systemVersion: string;
  /** Heure de la panne : la ligne envoyée, elle, date de l'ouverture suivante. */
  crashedAt: string;
  crashedVersion: string;
}

const MASK = '…';
const MAX_MESSAGE = 300;
const MAX_FRAMES = 20;
const MAX_FRAME = 120;

/**
 * Un nombre peut être un montant : ils partent tous. Seuls restent les numéros
 * d'erreur de React (« error #185 », « errors/185 ») et du réseau (« HTTP 404 »),
 * sans lesquels le message ne dit plus rien.
 */
const NUMBERS = /(#|errors\/|HTTP )?\d+(?:[.,\s]\d+)*/g;

/** Retire du message les textes saisis par la personne, puis les nombres. */
export function cleanMessage(raw: string, personal: readonly (string | undefined)[]): string {
  const words = personal
    .map((word) => word?.trim() ?? '')
    // Une lettre seule ne révèle rien, et la retirer hacherait tout le message.
    .filter((word) => word.length > 1)
    // Le plus long d'abord : « Vacances à deux » avant « Vacances ».
    .sort((a, b) => b.length - a.length);
  const withoutWords = words.reduce((text, word) => text.split(word).join(MASK), raw);
  return withoutWords
    .replace(NUMBERS, (match, code?: string) => (code ? match : MASK))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE);
}

/**
 * Garde les lignes « at fonction (fichier:ligne:colonne) », sans le chemin
 * d'installation. Les numéros restent : ils désignent notre code, et c'est eux
 * qui mènent à la ligne fautive.
 */
export function stackFrames(stack: string | null | undefined): string[] {
  return (stack ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '))
    .slice(0, MAX_FRAMES)
    .map((line) => line.slice(3).replace(/[^\s()]*\//g, '').slice(0, MAX_FRAME));
}

export function buildCrashNote(input: {
  error: unknown;
  componentStack?: string | null;
  personal: readonly (string | undefined)[];
  screen: string;
  systemVersion: string;
  version: string;
  at: Date;
}): CrashNote {
  const error = input.error instanceof Error ? input.error : null;
  const text = error ? error.message : String(input.error);
  // La pile recopie le message en tête : on l'en retire, une ligne de message
  // qui commencerait par « at » passerait sinon pour du code, sans nettoyage.
  const stack = text ? error?.stack?.split(text).join('') : error?.stack;
  return {
    message: cleanMessage(error ? `${error.name}: ${text}` : text, input.personal),
    stack: stackFrames(stack),
    components: stackFrames(input.componentStack),
    screen: input.screen,
    systemVersion: input.systemVersion,
    crashedAt: input.at.toISOString(),
    crashedVersion: input.version,
  };
}
