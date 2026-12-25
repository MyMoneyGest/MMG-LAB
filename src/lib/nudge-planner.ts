// Planificateur PUR des petits points (aucun accès store/IO/notifs) : décide, à
// partir de l'état, la liste ordonnée des messages à poser d'avance sur le
// téléphone. Toute la logique délicate vit ici pour être testable — la couche
// notifications ne fait que construire l'entrée et programmer la sortie.
//
// Décision de Patrick du 25/12/2026 : l'ancienne règle (un message par quinzaine,
// ou après dix jours sans ouverture) laissait la première semaine vide, et c'est
// là que les gens partent. Désormais :
//   - un rendez-vous tous les trois jours pendant les deux premières semaines
//     d'un projet, puis un par semaine ;
//   - la personne peut choisir tous les trois jours, ou le rappel du mois seul ;
//   - jamais de message à quelqu'un qui vient d'ouvrir l'app : tout se compte à
//     partir de la DERNIÈRE ouverture, et chaque ouverture reprogramme tout ;
//   - après huit messages restés sans visite, l'app se tait. Le rappel du mois,
//     lui, continue : trop insister, c'est risquer de le faire couper aussi.

import type { NudgeRhythm, NudgeStep, NudgeTrigger, SeasonStep } from './types';

/** Durée de la phase de démarrage d'un projet, en jours. */
export const NUDGE_START_DAYS = 14;
export const NUDGE_SHORT_INTERVAL_DAYS = 3;
export const NUDGE_WEEKLY_INTERVAL_DAYS = 7;
/** Écart minimal, en jours de calendrier, avant n'importe quel rappel du mois. */
export const NUDGE_MIN_DAYS_FROM_REMINDER = 2;
/** Au-delà, la personne n'a pas répondu : on ne garde que le rappel du mois. */
export const NUDGE_MAX_UNANSWERED = 8;
export const NUDGE_HORIZON_DAYS = 60;

/**
 * Les grandes dates (demande de Patrick, 25/12/2026). Chacune dure quelques jours :
 * le mot part le premier où il ne suit pas de trop près une visite ou un rappel du
 * mois. Une date fixe tomberait à côté pour tous ceux dont le rappel est le 25 ou
 * le 1er. Aucune ne chevauche deux années.
 */
export const SEASONS: { step: SeasonStep; month: number; day: number; days: number }[] = [
  { step: 'new_year', month: 0, day: 1, days: 5 },
  { step: 'back_to_school', month: 8, day: 1, days: 7 },
  { step: 'holidays', month: 11, day: 25, days: 4 },
];

const DAY = 24 * 60 * 60 * 1000;

export interface NudgeCandidateGoal {
  goalId: string;
  /** Faux si la personne a éteint les messages de ce projet : ce refus reste valable. */
  nudgeEnabled: boolean;
  /** Projet atteint : plus aucun message. */
  reached: boolean;
  /** Aucun message avant cette date (démarrage différé). */
  activationAt: number;
  /** Dernier versement, ou création : le plus délaissé passe d'abord. */
  lastTouchedAt: number;
  /** Heure choisie pour les rappels de ce projet (0 à 23). */
  hour: number;
  /** Rappels du mois encore à venir. Ils comptent comme un rendez-vous. */
  reminderAts: number[];
  /** Petites choses à proposer, dans l'ordre (cf. `nudgeSteps`). */
  steps: NudgeStep[];
}

export interface NudgePlanConfig {
  now: number;
  lastAppOpenAt: number;
  rhythm: NudgeRhythm;
  /** Dernier mot de saison déjà arrivé (cf. `seasonId`) : jamais deux fois le même. */
  lastSeason?: string;
}

export interface PlannedNudge {
  goalId: string;
  at: number;
  trigger: NudgeTrigger;
  step: NudgeStep;
  /** Combien de fois cette étape est déjà revenue sur ce projet : fait tourner le texte. */
  round: number;
}

/**
 * Ce qu'une visite peut apporter, dans l'ordre où ça sert. Une étape déjà faite
 * disparaît : on ne redemande jamais ce que la personne a déjà donné.
 */
export function nudgeSteps(state: {
  hasSaved: boolean;
  hasLocation: boolean;
  hasBudget: boolean;
  isFree: boolean;
}): NudgeStep[] {
  return [
    ...(state.hasSaved ? [] : (['first_amount'] as const)),
    // Demander où est l'argent n'a de sens qu'une fois qu'il y en a.
    ...(state.hasSaved && !state.hasLocation ? (['where'] as const) : []),
    // L'épargne libre ne demande aucun budget (cf. FEATURES.md) : on n'y revient pas ici.
    ...(state.hasBudget || state.isFree ? [] : (['budget'] as const)),
    ...(state.hasSaved ? (['small_amount'] as const) : []),
    'progress',
  ];
}

/** Numéro du jour de calendrier local : deux heures d'un même jour donnent le même. */
function dayNumber(at: number): number {
  const date = new Date(at);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
}

/** « holidays-2026 » : une fête, une année. */
export function seasonId(step: NudgeStep, at: number): string {
  return `${step}-${new Date(at).getFullYear()}`;
}

/**
 * Le mot de saison qui prend la place du prochain message, s'il y en a un. Il passe
 * devant un petit point ordinaire, et celui-ci l'attend plutôt que de tomber la veille.
 */
function seasonBetween(
  contact: number,
  nextDay: number,
  seen: Set<string>
): { step: SeasonStep; day: number; id: string } | undefined {
  const earliest = dayNumber(contact) + NUDGE_SHORT_INTERVAL_DAYS;
  const year = new Date(contact).getFullYear();
  for (const candidateYear of [year, year + 1]) {
    for (const season of SEASONS) {
      const start = Date.UTC(candidateYear, season.month, season.day) / DAY;
      const day = Math.max(start, earliest);
      const id = `${season.step}-${candidateYear}`;
      if (
        !seen.has(id) &&
        day < start + season.days &&
        start < nextDay + NUDGE_SHORT_INTERVAL_DAYS
      ) {
        return { step: season.step, day, id };
      }
    }
  }
  return undefined;
}

/** Même heure locale, N jours plus tard, y compris au changement d'heure. */
function onDay(at: number, days: number, hour: number): number {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, hour).getTime();
}

/**
 * Décide la liste ordonnée des messages. Garantit :
 *  - aucun message sans projet éligible, ni si la personne veut le rappel du mois seul ;
 *  - au moins l'intervalle du moment entre deux contacts, ouverture et rappel compris ;
 *  - rien la veille ni le jour d'un rappel du mois, quel que soit le projet ;
 *  - rien avant le démarrage d'un projet différé ;
 *  - un mot par grande date au plus, qui compte comme un message ordinaire ;
 *  - jamais plus de `NUDGE_MAX_UNANSWERED` messages sans visite.
 */
export function planNudges(
  goals: NudgeCandidateGoal[],
  config: NudgePlanConfig
): PlannedNudge[] {
  const eligible = goals.filter((goal) => goal.nudgeEnabled && !goal.reached && goal.steps.length);
  if (config.rhythm === 'monthly_only' || !eligible.length) return [];

  // Le rappel d'un projet dont les messages sont éteints sonne quand même : il
  // compte dans l'espacement, sinon deux messages tomberaient le même jour.
  const reminders = goals
    .filter((goal) => !goal.reached)
    .flatMap((goal) => goal.reminderAts)
    .sort((a, b) => a - b);
  const horizonDay = dayNumber(config.now) + NUDGE_HORIZON_DAYS;
  const firstActivation = Math.min(...eligible.map((goal) => goal.activationAt));

  const isStarting = (day: number) =>
    eligible.some((goal) => {
      const age = day - dayNumber(goal.activationAt);
      return age >= 0 && age <= NUDGE_START_DAYS;
    });
  const intervalAfter = (contact: number) =>
    config.rhythm === 'three_days' ||
    isStarting(dayNumber(contact) + NUDGE_SHORT_INTERVAL_DAYS)
      ? NUDGE_SHORT_INTERVAL_DAYS
      : NUDGE_WEEKLY_INTERVAL_DAYS;

  const planned: PlannedNudge[] = [];
  // Dernier contact connu : la visite, puis chaque message ou rappel du mois.
  let contact = Math.max(config.lastAppOpenAt, firstActivation);
  const seen = new Set(config.lastSeason ? [config.lastSeason] : []);
  while (planned.length < NUDGE_MAX_UNANSWERED) {
    const interval = intervalAfter(contact);
    const season = seasonBetween(contact, dayNumber(contact) + interval, seen);
    const day = season?.day ?? dayNumber(contact) + interval;
    if (day > horizonDay) break;

    // Un rappel du mois qui sonne d'ici là, ou juste après, EST le rendez-vous :
    // le décompte repart de lui. Toujours après `contact`, donc la boucle avance.
    const reminder = reminders.find(
      (at) =>
        dayNumber(at) > dayNumber(contact) &&
        dayNumber(at) < day + NUDGE_MIN_DAYS_FROM_REMINDER
    );
    if (reminder !== undefined) {
      contact = reminder;
      continue;
    }

    // À tour de rôle entre les projets démarrés, le plus délaissé d'abord. Le tour
    // suit le calendrier, pas l'ordre de la liste : rouvrir l'app ne ramène pas
    // toujours le même projet.
    const active = eligible
      .filter((goal) => dayNumber(goal.activationAt) < day)
      .sort((a, b) => a.lastTouchedAt - b.lastTouchedAt || (a.goalId < b.goalId ? -1 : 1));
    const goal = active[Math.floor(day / interval) % active.length];
    const at = onDay(contact, day - dayNumber(contact), goal.hour);
    contact = at;
    if (season) seen.add(season.id);
    if (at <= config.now) continue;
    if (season) {
      planned.push({
        goalId: goal.goalId,
        at,
        trigger: 'season',
        step: season.step,
        round: new Date(at).getFullYear(),
      });
      continue;
    }

    // Rang du rendez-vous depuis le démarrage du projet, déduit du calendrier :
    // rien à retenir, et rouvrir l'app ne ramène pas au premier message.
    const age = day - dayNumber(goal.activationAt);
    const turn =
      interval === NUDGE_SHORT_INTERVAL_DAYS
        ? Math.floor(age / NUDGE_SHORT_INTERVAL_DAYS)
        : Math.floor(NUDGE_START_DAYS / NUDGE_SHORT_INTERVAL_DAYS) +
          Math.ceil((age - NUDGE_START_DAYS) / NUDGE_WEEKLY_INTERVAL_DAYS);
    const rank = Math.max(0, turn - 1);
    planned.push({
      goalId: goal.goalId,
      at,
      trigger:
        config.rhythm === 'three_days'
          ? 'three_days'
          : interval === NUDGE_SHORT_INTERVAL_DAYS
            ? 'first_weeks'
            : 'weekly',
      step: goal.steps[rank % goal.steps.length],
      round: Math.floor(rank / goal.steps.length),
    });
  }
  return planned;
}
