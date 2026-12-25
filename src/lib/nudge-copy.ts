// Textes des petits points. Chaque message part d'un moment que la personne
// reconnaît, et propose UNE petite chose à faire dans l'app, en une minute.
//
// Garde-fous de contenu (non négociables) :
//   - jamais un montant, ni ce qu'il reste à mettre ;
//   - jamais d'ordre de verser : on demande, on propose, on ne réclame pas ;
//   - aucun reproche d'être absent, aucune promesse de résultat ;
//   - ni ville ni pays, et rien qui gêne un petit budget ;
//   - le nom du projet toujours présent.
//
// Avant le 25/12/2026, ces messages disaient « Rien à faire ». C'était cohérent
// avec un message par quinzaine ; ça ne donnait aucune raison de revenir.
//
// Module VOLONTAIREMENT autonome (types seulement) : testable en isolation, et
// prêt à être un jour complété par une source distante sans réécriture.

import type { NudgeStep } from './types';

const NAME_TOKEN = '{name}';

const POOLS: Record<Exclude<NudgeStep, 'progress'>, string[]> = {
  first_amount: [
    'Tu as mis quelque chose de côté pour « {name} » ? Même une pièce, ça se note en un geste.',
    "Pas besoin d'attendre la fin du mois : une petite somme compte déjà pour « {name} ».",
    'La monnaie au fond de ta poche, ça peut être le début de « {name} ».',
  ],
  small_amount: [
    'Tu as évité une dépense ces jours-ci ? Elle peut faire avancer « {name} ».',
    'Une petite somme est restée de côté ? Elle a sa place dans « {name} ».',
    'Quelques pièces de plus pour « {name} » ? Ça se note en un geste.',
  ],
  where: [
    "Dans trois mois, tu sauras encore où est l'argent de « {name} » ? Note l'endroit.",
    "Compte, mobile money, espèces… Note où tu gardes l'argent de « {name} ».",
    "L'argent de « {name} », tu le gardes où ? Note-le, tu n'auras plus à y penser.",
  ],
  budget: [
    '« {name} » tient-il dans ton mois ? Deux minutes sur ton budget, et tu y vois plus clair.',
    'Loyer, courses, transport… Regarde ce que tu peux garder pour « {name} » sans te serrer.',
    'Deux minutes sur ton budget, et tu sais si le rythme de « {name} » te va.',
  ],
  // Les grandes dates. Le vœu est dans le titre ; ici, l'idée de Patrick : continuer,
  // et voir venir l'année d'après. « Fêtes » et pas « Noël » : tout le monde ne le fête
  // pas. La rentrée parle aussi à qui n'a pas d'enfant : c'est le moment où on reprend.
  holidays: [
    "Les cadeaux, ça se prépare toute l'année, petit à petit. Comme « {name} ».",
    'Et si les prochaines fêtes se préparaient dès janvier, un peu chaque mois ? Comme « {name} ».',
    "Profite bien des tiens. « {name} » t'attend tranquillement.",
  ],
  new_year: [
    'Pas besoin de grande résolution : « {name} » est déjà lancé.',
    "« {name} » commence l'année avec toi. Un petit pas après l'autre.",
    'Nouvelle année, même cap : « {name} ». À ton rythme, comme toujours.',
  ],
  back_to_school: [
    'Tout se remet en route. Viens voir où en est « {name} ».',
    'On reprend ses marques, et « {name} » aussi. Un petit pas à la fois.',
    'La prochaine rentrée peut se préparer tout doucement, un peu chaque mois. Comme « {name} ».',
  ],
};

/** « Voilà où tu en es » : seulement quand il y a quelque chose à montrer. */
const PROGRESS: string[] = [
  "« {name} », tu en es où ? Un coup d'œil, et tu sais.",
  'Petit à petit, « {name} » se remplit. Viens voir ce que tu as déjà fait.',
  'Vite ou doucement, peu importe. Regarde le chemin déjà fait pour « {name} ».',
  'Beaucoup y pensent, peu se lancent. Toi, tu as lancé « {name} ». Viens voir où tu en es.',
  "Le temps d'un café, regarde où en est « {name} ».",
];

/** Rien de noté encore : parler de chemin parcouru sonnerait faux. */
const PROGRESS_START: string[] = [
  "« {name} » est lancé. Le plus dur, s'y mettre, c'est déjà fait. Viens voir la suite.",
  "« {name} » t'attend, sans pression. Un coup d'œil, et tu sais quoi faire ensuite.",
  '« {name} » ne fait que commencer. Pas de course, juste un cap : viens le revoir.',
];

/** Titres variés, tirés indépendamment du corps. (Volontairement PAS de « Coucou ».) */
const NUDGE_TITLES: string[] = [
  'MMG — un petit point',
  'MMG — une petite chose',
  'MMG — juste un mot',
];

const SEASON_TITLES: Partial<Record<NudgeStep, string>> = {
  holidays: 'MMG — joyeuses fêtes',
  new_year: 'MMG — bonne année',
  back_to_school: "MMG — c'est la rentrée",
};

export interface NudgeContext {
  goalName: string;
  step: NudgeStep;
  /** Quelque chose est déjà noté sur ce projet. */
  hasSaved: boolean;
}

function poolFor({ step, hasSaved }: NudgeContext): string[] {
  if (step === 'progress') return hasSaved ? PROGRESS : PROGRESS_START;
  return POOLS[step];
}

/**
 * Hash déterministe d'une graine (djb2). Sert à choisir un message/titre stable
 * par utilisateur et par date, mais qui varie de l'un à l'autre — sans rien
 * persister. Toujours positif.
 */
export function hashSeed(input: string): number {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function pick(pool: string[], index: number): string {
  const safe = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  return pool[safe % pool.length];
}

/** Corps du message : textes de l'étape + rotation déterministe par index. */
export function nudgeMessage(context: NudgeContext, index: number): string {
  return pick(poolFor(context), index).split(NAME_TOKEN).join(context.goalName);
}

/** Titre du message : le vœu aux grandes dates, sinon tiré indépendamment du corps. */
export function nudgeTitle(index: number, step?: NudgeStep): string {
  return (step && SEASON_TITLES[step]) ?? pick(NUDGE_TITLES, index);
}
