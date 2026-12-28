import type { AccountFailure } from './account-client';
import type { SyncStatus } from './account-sync';
import type { Goal } from './types';

// Les mots du compte, au même endroit : le menu, la page et le bandeau disent la même chose.

export const LINK_FAILURE: Record<AccountFailure, string> = {
  offline: 'Pas de réseau pour l’instant. Réessaie dans un moment.',
  limited: 'Trop de demandes d’un coup. Attends quelques minutes, puis réessaie.',
  email: 'Cette adresse ne semble pas correcte. Vérifie-la.',
  password: 'Adresse ou mot de passe incorrect.',
  exists: 'Un compte existe déjà à cette adresse. Connecte-toi, ou touche « Mot de passe oublié ? ».',
  weak: 'Ce mot de passe est trop court : huit caractères au moins.',
  link: 'Ce lien ne marche plus. Il sert une seule fois, pendant une heure, et sur le téléphone qui l’a demandé. Redemande-le avec « Mot de passe oublié ? ».',
  expired: 'Ta connexion a pris fin. Reconnecte-toi.',
  other: 'Ça n’a pas marché cette fois. Réessaie dans un moment.',
};

export const SYNC_TEXT: Record<Exclude<SyncStatus, 'idle'>, { title: string; body: string }> = {
  saving: { title: 'Sauvegarde en cours…', body: 'Tes projets partent dans ton compte.' },
  saved: {
    title: 'Tes projets sont sauvegardés',
    body: 'Chaque changement part tout seul dans ton compte. Sur un autre téléphone, entre la même adresse et tout revient.',
  },
  waiting: {
    title: 'En attente du réseau',
    body: 'Tes derniers changements sont sur ce téléphone. Ils partiront tout seuls dès que possible.',
  },
  expired: {
    title: 'Reconnecte-toi',
    body: 'Tes projets sont sur ce téléphone, mais ils ne partent plus dans ton compte. Reconnecte-toi avec ton mot de passe.',
  },
  choice: {
    title: 'Quels projets veux-tu garder ?',
    body: 'Ton compte et ce téléphone n’ont pas les mêmes. Rien n’est effacé tant que tu n’as pas choisi.',
  },
  outdated: {
    title: 'Mets MMG à jour',
    body: 'Ton compte a été rempli par une version plus récente de MMG. Mets l’app à jour sur ce téléphone pour reprendre la sauvegarde.',
  },
  failed: {
    title: 'La sauvegarde n’est pas passée',
    body: 'Tes projets sont bien sur ce téléphone. Réessaie dans un moment.',
  },
};

/** À droite de « Mon compte », dans le menu. */
export function accountMenuValue(linked: boolean, status: SyncStatus): string {
  if (!linked) return 'Facultatif';
  if (status === 'saving') return 'En cours…';
  if (status === 'waiting') return 'En attente';
  if (status === 'expired' || status === 'choice' || status === 'outdated' || status === 'failed') {
    return 'À vérifier';
  }
  return 'Sauvegardé';
}

/** « Voiture, Voyage et 1 autre. 12 versements. » : de quoi reconnaître les siens. */
export function describeGoals(goals: Goal[], hasBudget = false): string {
  if (!goals.length) return hasBudget ? 'Aucun projet, mais un budget noté.' : 'Aucun projet.';
  const shown = goals.slice(0, 3).map((goal) => goal.name);
  const rest = goals.length - shown.length;
  const names = rest
    ? `${shown.join(', ')} et ${rest} autre${rest > 1 ? 's' : ''}`
    : shown.join(', ');
  const gestures = goals.reduce((total, goal) => total + (goal.contributions?.length ?? 0), 0);
  const count = gestures === 0 ? 'Aucun versement' : `${gestures} versement${gestures > 1 ? 's' : ''}`;
  return `${names}. ${count}.`;
}

/** Une faute de frappe évidente s'arrête ici ; le reste, c'est l'e-mail reçu qui le prouve. */
export function cleanEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  // Un seul arobase, un nom avant, un domaine avec un point et une extension de lettres, pas
  // de point en tête, en fin ou doublé.
  if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email)) return null;
  if (/\.\.|^\.|\.@|@-|-\./.test(email)) return null;
  return email;
}

// Les fautes de frappe qu'on voit partout (Patrick, 29/12/2026) : sans e-mail de confirmation,
// une adresse fausse ferait un compte dont on ne peut plus récupérer le mot de passe. On ne
// juge que les grands fournisseurs : « .co » est une vraie extension ailleurs.
const KNOWN_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'yahoo.fr',
  'hotmail.com',
  'hotmail.fr',
  'outlook.com',
  'outlook.fr',
  'icloud.com',
  'live.fr',
  'live.com',
  'orange.fr',
  'free.fr',
  'sfr.fr',
  'laposte.net',
  'wanadoo.fr',
  // De vrais fournisseurs proches des précédents : jamais « corrigés ».
  'mail.com',
  'email.com',
  'mail.fr',
  'gmx.de',
  'ymail.com',
  'gmx.com',
  'gmx.fr',
  'me.com',
  'msn.com',
  'aol.com',
  'live.be',
  'yahoo.co.uk',
  'outlook.be',
  'hotmail.be',
];

function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return (
    restA.slice(1) === restB.slice(1) || // une lettre changée
    restA.slice(1) === restB || // une lettre en trop
    restA === restB.slice(1) || // une lettre oubliée
    (restA.length > 1 && restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2)) // deux lettres inversées
  );
}

/** L'adresse corrigée quand le domaine ressemble à une faute de frappe (gmail.co, gmial.com), sinon rien. */
export function emailSuggestion(value: string): string | null {
  const email = cleanEmail(value);
  if (!email) return null;
  const at = email.lastIndexOf('@');
  const domain = email.slice(at + 1);
  if (KNOWN_DOMAINS.includes(domain)) return null;
  const dot = domain.indexOf('.');
  const name = domain.slice(0, dot);
  const ending = domain.slice(dot);
  const fixed = KNOWN_DOMAINS.find((known) => {
    if (!oneEditApart(domain, known)) return false;
    const knownName = known.slice(0, known.indexOf('.'));
    const knownEnding = known.slice(known.indexOf('.'));
    // Même extension, nom écorché (gmial.com) : faute de frappe.
    if (ending === knownEnding) return true;
    // Même nom, extension écorchée (gmail.co) : seulement pour un fournisseur qui n'en a
    // qu'une. hotmail.de ou live.se sont de vraies adresses.
    return name === knownName && KNOWN_DOMAINS.filter((d) => d.startsWith(`${name}.`)).length === 1;
  });
  return fixed ? `${email.slice(0, at)}@${fixed}` : null;
}

/** Quand la sauvegarde est arrêtée et que le bandeau doit le dire. */
const LONG_WAIT_MS = 3 * 24 * 3_600_000;

export function pauseReason(status: SyncStatus, savedAt?: string, now = Date.now()): string | null {
  if (status === 'choice') return 'Il faut choisir entre deux versions de tes projets.';
  if (status === 'expired') return 'Reconnecte-toi pour la reprendre.';
  if (status === 'outdated') return 'Mets MMG à jour pour la reprendre.';
  if (status === 'failed') return 'Le dernier envoi n’est pas passé.';
  if (status === 'waiting' && savedAt && now - new Date(savedAt).getTime() > LONG_WAIT_MS) {
    return 'Rien n’est parti depuis plusieurs jours.';
  }
  return null;
}
