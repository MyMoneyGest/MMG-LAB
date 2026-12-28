// Les étiquettes qui présentent les boutons importants (Patrick, 28/12/2026 :
// « quelqu'un qui se connecte pour la première fois, il ne va pas comprendre »).
// Une étiquette par geste qu'on ne devine pas seul, montrée la première fois que son
// écran s'ouvre, et une seule à la fois. Six au départ ; Patrick a demandé celle de
// « Où ? » le jour même. En ajouter une se décide avec Patrick.
//
// Elles ne remplacent pas un bon libellé : un bouton qu'on peut nommer plus
// clairement se renomme. Et rien n'est imposé : « Passer » les range toutes, le
// menu permet de les revoir.

export type TipKey = 'amounts' | 'where' | 'deposit' | 'menu' | 'split' | 'unexpected' | 'tabs';
export type TipScreen = 'goal' | 'projects';

export interface Tip {
  /** Le nom du bouton, dit par le lecteur d'écran : à l'œil, c'est la découpe qui le montre. */
  name: string;
  text: string;
}

export const TIPS: Record<TipKey, Tip> = {
  amounts: {
    name: 'Afficher les montants',
    text: 'Tes montants sont cachés. Touche ici pour les voir.',
  },
  where: {
    name: 'Où est ton argent',
    text: 'Banque, espèces, mobile money : note où est ton argent.',
  },
  deposit: {
    name: "J'ai mis de côté",
    text: "L'argent est de côté ? Note-le ici. MMG ne déplace rien.",
  },
  menu: {
    name: 'Le menu',
    text: "Un autre projet, ton budget, ta sauvegarde : c'est ici.",
  },
  split: {
    name: 'Répartir un versement',
    text: 'Une seule somme pour plusieurs projets ? MMG la partage.',
  },
  unexpected: {
    name: 'Noter un imprévu',
    text: 'Tu as dû piocher dans ton épargne ? Note-le ici.',
  },
  tabs: {
    name: 'Les onglets',
    text: 'Glisse pour voir ton historique et ton budget.',
  },
};

/** L'ordre de lecture de chaque écran. Le menu ferme la marche : il ramène en haut de la fiche. */
export const SCREEN_TIPS: Record<TipScreen, readonly TipKey[]> = {
  goal: ['amounts', 'where', 'deposit', 'menu'],
  projects: ['split', 'unexpected', 'tabs'],
};

/**
 * Ce qu'il reste à montrer sur cet écran. Une étiquette dont le bouton n'est pas
 * là (rien à répartir encore, projet déjà atteint) attend sans être perdue.
 */
export function pendingTips(
  screen: TipScreen,
  seen: readonly TipKey[] | undefined,
  available: Partial<Record<TipKey, boolean>>
): TipKey[] {
  return SCREEN_TIPS[screen].filter((key) => available[key] && !seen?.includes(key));
}

export function withSeenTips(
  seen: readonly TipKey[] | undefined,
  keys: readonly TipKey[]
): TipKey[] {
  return [...new Set([...(seen ?? []), ...keys])];
}

export interface TipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * De combien faire défiler pour que le bouton tienne dans la zone visible, avec
 * la place d'une étiquette. Zéro s'il y est déjà : on ne bouge pas sans raison.
 */
export function scrollDelta(rect: TipRect, visibleTop: number, visibleBottom: number): number {
  if (rect.y >= visibleTop && rect.y + rect.height <= visibleBottom) return 0;
  const middle = visibleTop + (visibleBottom - visibleTop) / 2;
  return rect.y + rect.height / 2 - middle;
}

/** L'étiquette va du côté où il y a le plus de place, sinon un gros texte serait coupé. */
export function tipSide(rect: TipRect, top: number, bottom: number): 'above' | 'below' {
  return bottom - (rect.y + rect.height) >= rect.y - top ? 'below' : 'above';
}
