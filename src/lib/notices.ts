import { formatMonth, formatReminderDay } from './format';
import { remainingAmount, reminderAtForCycle } from './plan';
import type { Goal, GoalCategory, NudgeStep, PastNudge, ReminderCycle } from './types';

// La cloche (Patrick, 28/12/2026) : « pour que la personne puisse voir les
// notifications qu'elle a manquées ». Ouvrir l'app vide le tiroir du téléphone,
// petits points compris : sans cet écran, un message non touché était perdu.
//
// Rien n'est inventé ni recopié pour les rappels du mois : les cycles du projet
// disent déjà lesquels ont sonné et lesquels sont notés, donc la cloche ne peut
// pas contredire la fiche. Seuls les petits points sont gardés à part, avec le
// texte exact qui a été envoyé (`pastNudges`).
//
// Aucun montant ici : additionner deux rappels manqués ferait croire à une dette,
// alors que le plan a déjà réparti la somme sur les mois qui restent.

/** On montre les deux derniers mois : au-delà, un rappel n'aide plus personne. */
export const NOTICE_DAYS = 60;
const DAY = 24 * 60 * 60 * 1000;

export interface Notice {
  id: string;
  kind: 'reminder' | 'nudge' | 'welcome';
  goalId: string;
  goalName: string;
  category: GoalCategory;
  /** ISO datetime à laquelle le message est arrivé. */
  at: string;
  body: string;
  /** Rappel du mois que rien n'a encore soldé. */
  toNote: boolean;
  step?: NudgeStep;
  /** Message d'accueil : son image, et la page qu'il ouvre (aucun projet derrière). */
  emoji?: string;
  href?: '/legal' | '/onboarding/new-goal';
}

/** L'heure fait partie de l'identifiant : un rappel reporté revient comme neuf. */
export function reminderNoticeId(goalId: string, cycle: ReminderCycle): string {
  return `rappel:${goalId}:${reminderAtForCycle(cycle).toISOString()}`;
}

function reminderNotices(goal: Goal, now: Date): Notice[] {
  return (goal.reminderCycles ?? []).flatMap((cycle): Notice[] => {
    const at = reminderAtForCycle(cycle);
    if (!(at <= now) || now.getTime() - at.getTime() > NOTICE_DAYS * DAY) return [];
    // Noté avant l'heure : ce rappel a été annulé, il n'est jamais arrivé.
    if (cycle.settledAt && new Date(cycle.settledAt) <= at) return [];
    // Projet atteint : il n'y a plus rien à noter, on ne le réclame pas.
    if (!cycle.settledAt && remainingAmount(goal) <= 0) return [];
    return [
      {
        id: reminderNoticeId(goal.id, cycle),
        kind: 'reminder',
        goalId: goal.id,
        goalName: goal.name,
        category: goal.category,
        at: at.toISOString(),
        body: cycle.settledAt
          ? "Ton rappel du mois. C'est noté."
          : 'Ton rappel du mois. Si tu as mis quelque chose de côté, pense à le noter.',
        toNote: !cycle.settledAt,
      },
    ];
  });
}

// Les messages d'accueil (Patrick, 29/12/2026) : à la première ouverture, avec ou sans
// compte, la cloche s'allume
// avec trois choses utiles qu'on ne voit pas tout de suite, pas un simple « bienvenue ». Elle donne le réflexe d'y
// revenir. Le titre tient la place du nom de projet.
function welcomeNotices(welcomedAt: string | undefined, now: Date): Notice[] {
  if (!welcomedAt) return [];
  const at = new Date(welcomedAt);
  if (!(at <= now) || now.getTime() - at.getTime() > NOTICE_DAYS * DAY) return [];
  const base = { kind: 'welcome' as const, goalId: '', category: 'other' as const, at: welcomedAt, toNote: false };
  return [
    {
      ...base,
      id: 'accueil:banque',
      goalName: 'Aucune information bancaire',
      emoji: '🔒',
      href: '/legal',
      body: "MMG n'est pas relié à ta banque. On ne te demandera jamais tes codes ni ton numéro de carte : c'est toi qui mets l'argent de côté, là où tu veux.",
    },
    {
      ...base,
      id: 'accueil:projets',
      goalName: 'Autant de projets que tu veux',
      emoji: '🎯',
      href: '/onboarding/new-goal',
      body: 'Chaque projet a son montant, sa date et son propre jour de rappel. Tu peux en créer un autre à tout moment.',
    },
    {
      ...base,
      id: 'accueil:mois-serre',
      goalName: 'Un mois plus serré ?',
      emoji: '🌤️',
      body: 'Tu peux reporter un rappel ou noter un imprévu. MMG répartit la suite sur les mois qui restent, sans rien te reprocher.',
    },
  ];
}

/** Tout ce qui est arrivé ces deux derniers mois, du plus récent au plus ancien. */
export function receivedNotices(
  goals: readonly Goal[],
  nudges: readonly PastNudge[],
  now: Date = new Date(),
  welcomedAt?: string
): Notice[] {
  const seen = new Set<string>();
  const fromNudges = nudges.flatMap((nudge): Notice[] => {
    const goal = goals.find((candidate) => candidate.id === nudge.goalId);
    const at = new Date(nudge.at);
    if (!goal || !nudge.body || seen.has(nudge.id)) return [];
    if (!(at <= now) || now.getTime() - at.getTime() > NOTICE_DAYS * DAY) return [];
    seen.add(nudge.id);
    return [
      {
        id: nudge.id,
        kind: 'nudge',
        goalId: goal.id,
        goalName: goal.name,
        category: goal.category,
        at: nudge.at,
        body: nudge.body,
        toNote: false,
        step: nudge.step,
      },
    ];
  });
  return [
    ...goals.flatMap((goal) => reminderNotices(goal, now)),
    ...fromNudges,
    ...welcomeNotices(welcomedAt, now),
  ].sort(
    (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()
  );
}

/**
 * Ce que la personne a manqué : ni vu dans la cloche, ni ouvert depuis le
 * téléphone, ni déjà noté. Un rappel suivi d'un versement ne rallume rien.
 */
export function unreadNotices(notices: readonly Notice[], read: readonly string[] = []): Notice[] {
  return notices.filter(
    (notice) => !read.includes(notice.id) && (notice.kind !== 'reminder' || notice.toNote)
  );
}

/** Le prochain rappel du mois, tous projets confondus. */
export function nextReminder(
  goals: readonly Goal[],
  now: Date = new Date()
): { goalName: string; at: Date } | null {
  const upcoming = goals
    .filter((goal) => remainingAmount(goal) > 0)
    .flatMap((goal) =>
      (goal.reminderCycles ?? [])
        .filter((cycle) => !cycle.settledAt)
        .map((cycle) => ({ goalName: goal.name, at: reminderAtForCycle(cycle) }))
    )
    .filter(({ at }) => at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  return upcoming[0] ?? null;
}

/** « Aujourd'hui à 9 h », « Hier à 9 h », puis « 2 janvier ». */
export function noticeDate(date: Date | string, now: Date = new Date()): string {
  const at = new Date(date);
  const midnight = (day: Date) => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const days = Math.round((midnight(now) - midnight(at)) / DAY);
  if (days === 0) return `Aujourd'hui à ${at.getHours()} h`;
  if (days === 1) return `Hier à ${at.getHours()} h`;
  return `${formatReminderDay(at.getDate())} ${formatMonth(at)}`;
}
