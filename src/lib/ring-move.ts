// Les mouvements de l'anneau de progression, sans React : ce que chaque situation
// demande, dans l'ordre. L'exécution est dans components/ring-progress.ts.

export interface RingStep {
  to: number;
  ms: number;
}

export interface RingMove {
  /** Repartir de zéro avant le premier pas. */
  restart: boolean;
  steps: RingStep[];
}

/** Assez lent pour être vu : c'est la récompense du geste. */
const FILL_MS = 1_100;
const REACHED_MS = 1_400;
const EMPTY_MS = 300;

/**
 * - À l'ouverture : de zéro au niveau réel. Un tour complet qui redescend a été essayé
 *   le 28/12/2026 ; Patrick a préféré s'arrêter où la personne en est, et le dernier
 *   mouvement qu'elle voit est une avancée.
 * - Un versement : de l'ancien niveau au nouveau, sans repasser par zéro.
 * - L'objectif atteint : toujours un tour complet.
 *
 * `refill` : rejouer l'ouverture sur un anneau déjà plein. Il se vide en douceur d'abord.
 */
export function ringMove(from: number, target: number, refill: boolean): RingMove | null {
  const fill = { to: target, ms: target >= 100 ? REACHED_MS : FILL_MS };
  if (refill && target > 0) return { restart: false, steps: [{ to: 0, ms: EMPTY_MS }, fill] };
  if (target === from || (target >= 100 && from >= 100)) return null;
  return { restart: target >= 100, steps: [fill] };
}

/** Le jour du téléphone, pas celui de Londres : minuit doit tomber à minuit. */
export function localDay(now = new Date()): string {
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}
