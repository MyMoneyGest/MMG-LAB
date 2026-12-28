import { tidyText } from './format';
import { CATEGORY_LABELS } from './types';
import type { GoalCategory } from './types';

// Le lien entre le nom d'un projet et son type, à la création.
//
// Choisir « Voiture » dans la liste remplit le nom. Si la personne l'efface pour
// écrire autre chose, le choix s'annule (Patrick, 28/12/2026) : sinon « Mariage de
// Léa » gardait la voiture, sans que rien ne le montre à l'écran.

const plain = (value: string) =>
  tidyText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/’/g, "'")
    .toLowerCase();

/** Assez de lettres communes pour compléter un nom sans confondre Mariage et Marathon. */
const COMMON_START = 4;

/**
 * Reste-t-il quelque chose du nom proposé ? « Voiture de maman », « Ma voiture » et
 * « Rentrée de Léa » le précisent ; « Mariage de Léa » le remplace.
 */
function keepsSuggestedName(name: string, category: GoalCategory): boolean {
  const typed = plain(name);
  const label = plain(CATEGORY_LABELS[category]);
  if (typed.includes(label)) return true;
  let common = 0;
  while (common < typed.length && typed[common] === label[common]) common += 1;
  return common >= COMMON_START;
}

/**
 * Le type du projet pour le nom écrit en ce moment. Il se lit à chaque frappe au lieu
 * d'être effacé une fois pour toutes : corriger une lettre ne fait rien perdre.
 *
 * `pinned` : type choisi alors que la personne avait déjà écrit son propre nom. C'est
 * une réponse, elle tient tant que le champ n'est pas vidé.
 */
export function typeForName(name: string, picked: GoalCategory, pinned: boolean): GoalCategory {
  if (picked === 'other' || !tidyText(name)) return 'other';
  return pinned || keepsSuggestedName(name, picked) ? picked : 'other';
}
