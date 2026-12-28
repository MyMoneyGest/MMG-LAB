import type { Contribution, Goal } from './types';

// La petite note d'un imprévu (Patrick, 28/12/2026 : « ça peut aider à se
// souvenir de la raison »). Facultative, courte, en texte libre. Elle ne quitte
// jamais le téléphone, sauf dans le fichier de sauvegarde que la personne crée
// elle-même : ni la mesure, ni les notifications, ni la note de panne ne la
// portent. Module pur, testé par `scripts/test-gesture-note.mjs`.

export const NOTE_MAX = 60;

/** La question aide à se souvenir ; « pourquoi as-tu retiré » demanderait des comptes. */
export const NOTE_LABEL = "C'était pour quoi ?";
export const NOTE_PLACEHOLDER = 'Réparation, santé, cadeau…';

/** Une seule ligne, sans espaces en trop, coupée à la limite ; vide = pas de note. */
export function cleanNote(text: string | undefined): string | undefined {
  const line = (text ?? '').replace(/\s+/g, ' ').trim();
  // Par caractère entier : une coupe au milieu d'un emoji laisserait un carré.
  return [...line].slice(0, NOTE_MAX).join('').trim() || undefined;
}

/** La même ligne d'historique, avec cette note, ou sans quand elle est vide. */
export function withNote(contribution: Contribution, text: string | undefined): Contribution {
  const { note: _previous, ...rest } = contribution;
  const note = cleanNote(text);
  return note ? { ...rest, note } : rest;
}

/** Un projet dont l'imprévu `key` (geste réparti ou seul) porte cette note. */
export function noteWithdrawal(goal: Goal, key: string, text: string | undefined): Goal {
  return {
    ...goal,
    contributions: goal.contributions.map((c) =>
      c.type === 'withdrawal' && (c.splitId ?? c.id) === key ? withNote(c, text) : c
    ),
  };
}

/** Un fichier de sauvegarde abîmé ou retouché ne doit pas casser l'historique. */
export function readNotes(goal: Goal): Goal {
  return {
    ...goal,
    contributions: goal.contributions.map((c) =>
      c.note === undefined ? c : withNote(c, typeof c.note === 'string' ? c.note : undefined)
    ),
  };
}
