// Direction visuelle MMG : premium et sobre, mais chaleureux.
// Tout est blanc — page ET cartes — et chaque carte est délimitée par son
// contour. Le terracotta reste réservé à l'accent, et le fond sombre aux
// moments marquants (récap de plan, confirmation de versement).
// Pas de dark mode pour l'instant.
//
// Ce parti-pris vient après plusieurs tentatives de séparer les sections par
// la couleur de fond : blanc cassé (invisible), sable et crème (« fade »),
// terracotta clair (pesant), gris neutre et taupe (froids, et surtout du gris
// sur presque-gris, dont la lisibilité dépend du téléphone et de la luminosité
// ambiante). Un contour ne dépend d'aucun des deux.

export const colors = {
  // Page et cartes partagent le même blanc : AUCUN écart de remplissage ne les
  // sépare, c'est le contour qui délimite chaque carte. Il porte donc toute la
  // structure de l'écran — voir la largeur de bordure dans `ui.tsx` et le
  // garde-fou dans `test-design.mjs`, qui exige un contour franc dès lors que
  // les deux remplissages sont identiques.
  background: '#FFFFFF',
  card: '#FFFFFF',

  // Mise en avant SUR une carte : ressort de 27 en luminance, et par sa teinte
  // chaude contre le blanc.
  cardSoft: '#F6E0D5',
  cardSoftBorder: '#C97A5E',

  // Surfaces en creux posées SUR une carte : champs de saisie, recherche,
  // boutons de mois du calendrier. Distinct de `background` bien que les deux
  // soient clairs — les confondre avait transformé chaque champ en pastille
  // colorée le jour où l'on a teinté la page. Un creux doit s'effacer, pas
  // attirer l'œil : il se règle par rapport à `card`.
  field: '#F3F0E9',

  accent: '#C04A31',
  accentPressed: '#A63F29',

  dark: '#2B211A',
  textOnDark: '#F7F2EA',
  textOnDarkMuted: '#B7ACA0',

  text: '#231F1A',
  textSecondary: '#6E675C',
  border: '#E2DBCE',

  success: '#5BA97C',
  banner: '#F3DCCF',

  // Progression encourageante : jamais de rouge d'alerte au démarrage.
  // Les teintes restent assez sombres pour conserver la lisibilité du pourcentage.
  progress: {
    start: '#8A6554',
    steady: '#B5432A',
    advanced: '#96641F',
    complete: '#3F7D59',
  },

  category: {
    emergency: '#2E7D8A',
    car: '#3A6EA5',
    moving: '#C08A2D',
    travel: '#8A3A62',
    housing: '#4F8B5B',
    other: '#6E675C',
  },
} as const;

/** Paliers de la progression, en pourcentage atteint. */
const PROGRESS_THRESHOLDS = [
  { from: 100, color: colors.progress.complete },
  { from: 70, color: colors.progress.advanced },
  { from: 35, color: colors.progress.steady },
  { from: 0, color: colors.progress.start },
] as const;

/**
 * Couleur de l'avancement. La teinte porte une partie de l'information : voir
 * un anneau vert suffit à savoir où on en est sans lire le pourcentage.
 *
 * Calculé en JS plutôt qu'interpolé par une animation : sur `react-native-svg`,
 * un `stroke` passé en `animatedProps` n'est appliqué qu'à la valeur initiale
 * et ne suit pas l'animation — l'anneau restait brun à 100 %. Même raison que
 * `fitFontSize` : on veut un résultat identique sur web et natif.
 */
export function progressColor(pct: number): string {
  const value = Math.min(100, Math.max(0, pct));
  return (PROGRESS_THRESHOLDS.find((step) => value >= step.from) ?? PROGRESS_THRESHOLDS[3]).color;
}

// Titres de questions et noms de projet en serif éditorial ; tout le reste
// (chiffres, libellés, paragraphes) en Sans, pour un rendu "rigoureux et bancaire".
/**
 * LA RÈGLE TYPOGRAPHIQUE (décidée le 16/11, chantier fond-serif-balayage).
 *
 * Le Serif (Playfair Display) ne dit que deux choses :
 *   1. LA QUESTION QUE MMG POSE — « Combien peux-tu mettre de côté sans te
 *      serrer ? », « Quand te prévenir ? ». L'app s'adresse à quelqu'un, en
 *      serifBold.
 *   2. LES MOTS DE L'UTILISATEUR — le nom qu'il a donné à son projet, son
 *      prénom. En serifItalic, parce que ce sont ses mots dans notre page.
 *
 * Tout le reste est en Sans (Inter) : libellés, valeurs, boutons, statuts, et
 * les titres qui NOMMENT au lieu de demander — « Mes projets », « Date cible »,
 * « Type de projet » désignent une liste, ils ne posent aucune question.
 *
 * ⚠️ JAMAIS de Serif sur un chiffre. Playfair n'a pas de chiffres de largeur
 * fixe : un montant qui change sous les yeux sautillerait. Les montants et les
 * pourcentages restent en Sans avec `fontVariant: ['tabular-nums']`.
 *
 * ⚠️ Avec une police Serif, NE PAS mettre `fontWeight`. Playfair est chargé en
 * variante 700 pour le gras et 400 italique ; ajouter un poids fait chercher à
 * Android une variante qui n'existe pas, et il retombe sur la police système —
 * le bug serait invisible en développement iOS.
 */
export const fonts = {
  serifBold: 'Serif-Bold',
  serifItalic: 'Serif-Italic',
  sansRegular: 'Sans-Regular',
  sansSemiBold: 'Sans-SemiBold',
  sansBold: 'Sans-Bold',
} as const;

export const radius = {
  card: 22,
  button: 18,
  field: 14,
} as const;

export const spacing = {
  screen: 16,
  card: 18,
} as const;
