import type { TextStyle } from 'react-native';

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

  // Les trois gestes à côté de « J'ai mis de côté » (Patrick, 28/12/2026) : vert pour
  // l'argent ajouté, bleu pour la date, ocre pour l'imprévu. Pas de rouge : noter un
  // imprévu n'est pas une faute. La couleur aide à repérer, le libellé reste en noir.
  action: {
    amount: { ink: '#3F7D59', fill: '#E8EFEB', line: '#B2CBBD' },
    postpone: { ink: '#3A6EA5', fill: '#E7EEF4', line: '#B0C5DB' },
    unexpected: { ink: '#96641F', fill: '#F6EFE2', line: '#E6D0AB' },
  },

  category: {
    emergency: '#2E7D8A',
    car: '#3A6EA5',
    moving: '#C08A2D',
    travel: '#8A3A62',
    housing: '#4F8B5B',
    wedding: '#C2607A',
    birthday: '#7657A8',
    school: '#9A5B34',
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

/**
 * L'ÉCHELLE TYPOGRAPHIQUE (chantier fond-premium-polish, maquette du 17/11).
 *
 * Sept pas, pas douze. La fiche projet portait 12 tailles, dont 13/14/15/16/17
 * qui cohabitaient : cinq tailles qu'on ne distingue pas ne font pas une
 * hiérarchie, elles font du bruit — et c'est ce qui se lit comme « plat ».
 *
 * Chaque pas porte SA police et SA graisse : on ne compose pas une taille d'un
 * côté et une graisse de l'autre, sinon les combinaisons repartent à douze.
 *
 * ⚠️ Les graisses s'arrêtent à 700. Inter n'est chargé qu'en 400, 600 et 700
 * (`_layout.tsx`) : un `fontWeight: '800'` posé à côté d'`Inter` fait chercher à
 * Android une graisse absente, et il retombe sur la police système — sans rien
 * signaler, et invisible en développement iOS. Même piège que pour le serif.
 *
 * ⚠️ Tout ce qui porte un nombre qu'on lit d'un écran à l'autre prend
 * `fontVariant: ['tabular-nums']` : sans ça, les chiffres n'ont pas la même
 * largeur et un montant qui change sautille sous les yeux.
 */
export const type = {
  /** Le montant du mois. Un seul par écran, jamais deux. */
  display: {
    fontFamily: fonts.sansBold,
    fontSize: 38,
    lineHeight: 46,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  /** Le nom du projet : les mots de l'utilisateur (cf. la règle serif ci-dessus). */
  title: { fontFamily: fonts.serifItalic, fontSize: 26, lineHeight: 32 },
  /** Les titres de section. */
  heading: { fontFamily: fonts.sansBold, fontSize: 20, lineHeight: 26 },
  /**
   * La question que MMG pose : même corps que le titre de section, en serif.
   * Le serif/sans est une distinction de VOIX (cf. la règle plus haut), pas de
   * taille — les deux partagent donc le même pas plutôt que d'en créer un.
   */
  question: { fontFamily: fonts.serifBold, fontSize: 20, lineHeight: 26 },
  /** Les chiffres qu'on compare entre eux : objectif, restant, échéances. */
  figure: {
    fontFamily: fonts.sansBold,
    fontSize: 17,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  /** Le corps de texte. */
  body: { fontFamily: fonts.sansRegular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.sansSemiBold, fontSize: 15, lineHeight: 22 },
  /** Le secondaire : légendes, mentions, liens discrets. */
  label: { fontFamily: fonts.sansRegular, fontSize: 13, lineHeight: 20 },
  labelStrong: { fontFamily: fonts.sansSemiBold, fontSize: 13, lineHeight: 20 },
  /**
   * Les pastilles et les onglets : même corps que le sur-titre, mais SANS
   * capitales. Une pastille d'état et un onglet se lisent d'un coup d'œil ;
   * les mettre en capitales les rend lourds et leur donne l'importance d'un
   * titre, qu'ils n'ont pas.
   */
  caption: { fontFamily: fonts.sansSemiBold, fontSize: 11, lineHeight: 16, letterSpacing: 0.4 },
  /** Les sur-titres en capitales. */
  eyebrow: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
} satisfies Record<string, TextStyle>;

/**
 * LA GRILLE D'ESPACEMENT. Six pas, tous multiples de 4.
 *
 * La fiche projet portait 17 valeurs, dont 1, 3, 5, 7, 9, 11, 13, 15 et 18 px —
 * chacune choisie à l'œil, un jour. Avec six pas, choisir un espacement cesse
 * d'être une appréciation et redevient une décision à trois options.
 */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const radius = {
  card: 22,
  button: 18,
  field: 14,
} as const;

/**
 * Les deux espacements de structure, pris DANS la grille ci-dessus plutôt qu'à
 * côté. `card: 18` traînait hors grille et s'appliquait à toutes les cartes de
 * l'app : c'est le seul pas commun à tous les écrans, donc le seul qu'on
 * redresse avant d'avoir converti chacun d'eux.
 */
export const spacing = {
  screen: space.lg,
  card: space.xl,
} as const;
