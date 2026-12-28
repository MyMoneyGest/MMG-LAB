import type { AccountFailure } from './account-client';
import type { SyncStatus } from './account-sync';
import type { Goal } from './types';

// Les mots du compte, au même endroit : le menu, la page et le bandeau disent la même chose.

export const LINK_FAILURE: Record<AccountFailure, string> = {
  offline: 'Pas de réseau pour l’instant. Réessaie dans un moment.',
  limited: 'Trop de demandes d’un coup. Attends quelques minutes, puis redemande un lien.',
  email: 'Cette adresse ne semble pas correcte. Vérifie-la.',
  link: 'Ce lien ne marche plus. Il sert une seule fois, pendant une heure, et sur le téléphone qui l’a demandé.',
  expired: 'Ta connexion a pris fin. Demande un nouveau lien.',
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
    body: 'Tes projets sont sur ce téléphone, mais ils ne partent plus dans ton compte. Un nouveau lien suffit.',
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
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : null;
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
