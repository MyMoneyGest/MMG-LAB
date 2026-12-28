// Formatage manuel fr-FR pour ne pas dépendre du support Intl de Hermes.

/**
 * Largeur moyenne d'un caractère, en fraction de la taille de police. Mesurée
 * sur Inter en graisse 700 avec chiffres tabulaires, qui est ce que l'app
 * affiche en gros : les chiffres font ~0,60 em, l'espace fine ~0,30, les
 * lettres de « FCFA » ~0,65. 0,58 est la moyenne d'un montant réel.
 */
const LARGEUR_MOYENNE_CARACTERE = 0.58;

/**
 * Taille de police adaptée à un montant affiché en gros.
 *
 * Les montants FCFA sont ~655× plus longs que l'euro et débordaient. Déterministe
 * (web ET natif), contrairement à `adjustsFontSizeToFit` qui est ignoré sur le web
 * — c'est donc cette fonction, et elle seule, qui empêche le débordement.
 *
 * Deux modèles. Avec `maxWidth`, on calcule la taille qui FAIT TENIR le texte
 * dans cette largeur : c'est le seul modèle juste quand la place est bornée,
 * comme à l'intérieur de l'anneau de progression. Sans, on retombe sur
 * l'ancienne règle proportionnelle, qui suppose qu'environ 10 caractères
 * tiennent à la taille de base.
 *
 * ⚠️ L'ancien modèle seul ne suffisait PAS : à « 4 999 999 999 FCFA » (le
 * plafond en zone CFA) il rendait 14 px, et le texte débordait quand même de
 * l'anneau des deux côtés — constaté à l'écran le 02/12. Un plancher
 * proportionnel à la taille de base ne sait rien de la place disponible.
 */
export function fitFontSize(text: string, base: number, maxWidth?: number): number {
  const len = Math.max(1, text.length);
  if (maxWidth !== undefined) {
    const tenant = Math.floor(maxWidth / (len * LARGEUR_MOYENNE_CARACTERE));
    // Plancher bas assumé : sur un montant extrême, un chiffre petit mais
    // entier vaut mieux qu'un chiffre coupé ou débordant.
    return Math.max(10, Math.min(base, tenant));
  }
  if (len <= 10) return base;
  return Math.max(Math.round(base * 0.5), Math.floor((base * 10) / len));
}

import { CURRENCIES, DEFAULT_CURRENCY } from './currency';
import type { CurrencyCode } from './currency';

export function formatEuro(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const int = Math.trunc(abs);
  const cents = Math.round((abs - int) * 100);

  let intStr = String(int);
  let grouped = '';
  while (intStr.length > 3) {
    grouped = ' ' + intStr.slice(-3) + grouped;
    intStr = intStr.slice(0, -3);
  }
  grouped = intStr + grouped;

  const centsStr = cents > 0 ? ',' + String(cents).padStart(2, '0') : '';
  return `${sign}${grouped}${centsStr} €`;
}

/** « 10 Janvier 2027 » : plus lisible qu'un 10/01/2027, et sans ambiguïté
 *  jour/mois d'une culture à l'autre. Le mois est capitalisé pour se détacher
 *  des deux nombres qui l'encadrent. */
export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${formatReminderDay(d.getDate())} ${capitalize(MONTHS[d.getMonth()])} ${d.getFullYear()}`;
}

/** Dans une phrase : « 1er février 2028 », sans majuscule au mois. */
export function formatLongDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${formatReminderDay(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Forme courte, pour les pastilles : « 10 Jan ». */
export function formatDayMonth(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${formatReminderDay(d.getDate())} ${capitalize(MONTHS[d.getMonth()].slice(0, 3))}`;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

export function formatMonth(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return MONTHS[d.getMonth()];
}

/**
 * Un texte saisi, tel qu'on l'enregistre : sans blanc autour, et un seul
 * espace entre les mots. Un collage peut apporter des sauts de ligne ou des
 * tabulations qu'un champ sur une ligne ne montre pas ; ils seraient sinon
 * gardés dans le nom et ressortiraient ailleurs.
 */
export function tidyText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** En français, seul le premier jour du mois prend l'ordinal « 1er ». */
export function formatReminderDay(day: number): string {
  return Math.round(day) === 1 ? '1er' : String(Math.round(day));
}

/**
 * Nombre de chiffres qu'une saisie de montant accepte avant la virgule : ceux
 * du plafond de la devise (10 000 000 € → 8, 5 000 000 000 FCFA → 10). Au-delà,
 * on n'est plus dans un montant mais dans une touche restée appuyée, et des
 * nombres de vingt chiffres finissaient en notation scientifique dans les
 * messages (constaté le 26/12/2026). Le plafond lui-même reste vérifié par
 * les écrans qui le refusent (« Montant trop élevé »).
 */
export function maxAmountDigits(code: CurrencyCode = DEFAULT_CURRENCY): number {
  const def = CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY];
  return String(Math.floor(def.maxAmount)).length;
}

/**
 * Rend les grands montants lisibles pendant la frappe, quelle que soit la
 * devise. Les espaces sont purement visuels et parseAmountInput les ignore.
 * Pour les devises à centimes, la virgule et les décimales déjà saisies sont
 * conservées : « 2500,50 » devient « 2 500,50 ». Tout ce qui n'est pas un
 * chiffre (lettres, signes, emoji, collage) disparaît, et les chiffres
 * au-delà de `maxAmountDigits` sont ignorés.
 */
export function formatAmountInput(
  value: string,
  code: CurrencyCode = DEFAULT_CURRENCY
): string {
  const decimals = CURRENCIES[code]?.decimals ?? CURRENCIES[DEFAULT_CURRENCY].decimals;
  const maxDigits = maxAmountDigits(code);

  if (decimals === 0) {
    const digits = value.replace(/\D/g, '');
    if (!digits) return '';
    const normalized = digits.replace(/^0+(?=\d)/, '').slice(0, maxDigits);
    return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  const sanitized = value.replace(/[^\d.,]/g, '').replace('.', ',');
  if (!sanitized) return '';

  const separatorIndex = sanitized.indexOf(',');
  const integerSource = separatorIndex >= 0 ? sanitized.slice(0, separatorIndex) : sanitized;
  const integerDigits = integerSource.replace(/\D/g, '');
  const normalizedInteger = (integerDigits || '0').replace(/^0+(?=\d)/, '').slice(0, maxDigits);
  const groupedInteger = normalizedInteger.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  if (separatorIndex < 0) return groupedInteger;

  const decimalDigits = sanitized
    .slice(separatorIndex + 1)
    .replace(/\D/g, '')
    .slice(0, decimals);
  return `${groupedInteger},${decimalDigits}`;
}

/** Insère automatiquement les séparateurs d'une saisie JJ/MM/AAAA. */
export function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Parse une saisie JJ/MM/AAAA. Retourne null si invalide. */
export function parseDateInput(value: string): Date | null {
  const m = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return d;
}

/**
 * Parse une saisie de montant ("1 250,50", "2 500 FCFA" ou "$1250.5").
 * Le résultat respecte la précision de la devise : aucun centime en XAF/XOF.
 */
export function parseAmountInput(
  value: string,
  code: CurrencyCode = DEFAULT_CURRENCY
): number | null {
  const cleaned = value
    .replace(/FCFA|XAF|XOF|EUR|USD/gi, '')
    .replace(/[\s  €$]/g, '')
    .replace(',', '.');
  if (!cleaned) return null;
  // Des chiffres et au plus un séparateur : « 1e5 » ou « 0x10 » sont des
  // nombres pour JavaScript, pas des montants qu'une personne a voulu écrire.
  if (!/^\d*\.?\d*$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  const decimals = CURRENCIES[code]?.decimals ?? CURRENCIES[DEFAULT_CURRENCY].decimals;
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}
