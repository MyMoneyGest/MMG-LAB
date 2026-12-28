// Système de devises manuel (fr-FR), sans dépendre d'Intl (Hermes).
// V2 — Lot A : ajoute le multi-devises en GARDANT l'euro à l'identique de la V1.
//
// Fichier VOLONTAIREMENT autonome (aucun import) : les tests (.mjs) transpilent
// chaque fichier isolément, donc `currency.ts` doit se suffire à lui-même.
// `formatEuro` reste dans format.ts pour la compatibilité des anciens tests ;
// les écrans V2 utilisent `formatMoney(montant, currencyCode)` via useMoney.

export type CurrencyCode = 'EUR' | 'XAF' | 'XOF' | 'USD';

export interface CurrencyDef {
  code: CurrencyCode;
  /** Symbole affiché (« € », « FCFA », « $ »). */
  symbol: string;
  /** Symbole placé APRÈS le montant (true) ou avant (false). */
  symbolAfter: boolean;
  /** Nombre de décimales (0 pour le FCFA — pas de centimes). */
  decimals: number;
  /** Masquer « ,00 » quand le montant est entier (comportement V1 de l'euro). */
  hideZeroDecimals: boolean;
  /** Nom lisible. */
  name: string;
  /**
   * Plafond de saisie d'un montant cible. Il n'est PAS là pour limiter
   * l'ambition mais pour attraper les fautes de frappe : sans lui, un zéro de
   * trop traverse tout le calcul de plan et casse l'affichage. Il doit donc
   * rester large, et surtout dépendre de la devise — 10 millions ont un sens
   * en euro, aucun en franc CFA, où la même somme s'écrit avec trois chiffres
   * de plus.
   */
  maxAmount: number;
  /**
   * Petites sommes proposées tant qu'on ne sait rien du rythme de la personne ;
   * ensuite, `smallAmountsFor` les met à sa mesure. Volontairement basses : elles
   * doivent parler à quelqu'un qui n'a presque rien à mettre de côté ce jour-là.
   */
  smallAmounts: number[];
  /**
   * Les échelons des petites sommes, du plus haut au plus bas : « à partir de tant
   * prévu par mois, on propose ces trois-là » (Patrick, 28/12/2026 : pas 2 € à qui met
   * 600 € par mois). La troisième ne dépasse jamais la moitié du mois, sauf tout en bas.
   */
  smallAmountTiers: readonly (readonly [fromMonthly: number, amounts: readonly number[]])[];
  /**
   * Unités rondes des montants que l'app PROPOSE, « à partir de tant, par tant »,
   * de la plus grande à la plus petite. Personne ne met 13 636 francs de côté :
   * c'est 14 000 ou 13 500 (Patrick, 27/12/2026). Une somme SAISIE n'est jamais
   * arrondie : un solde de mobile money tombe où il veut. Liste vide : la
   * précision de la devise.
   */
  roundSteps: readonly (readonly [from: number, step: number])[];
}

const EURO_SIZED_TIERS: CurrencyDef['smallAmountTiers'] = [
  [1_200, [200, 400, 600]],
  [600, [100, 200, 300]],
  [300, [50, 100, 150]],
  [120, [20, 40, 60]],
  [60, [10, 20, 30]],
  [30, [5, 10, 15]],
  [0, [1, 2, 5]],
];

const FCFA_TIERS: CurrencyDef['smallAmountTiers'] = [
  [600_000, [100_000, 200_000, 300_000]],
  [300_000, [50_000, 100_000, 150_000]],
  [150_000, [25_000, 50_000, 75_000]],
  [60_000, [10_000, 20_000, 30_000]],
  [30_000, [5_000, 10_000, 15_000]],
  [15_000, [2_000, 4_000, 6_000]],
  [5_000, [500, 1_000, 2_000]],
  [0, [200, 500, 1_000]],
];

export const CURRENCIES: Record<CurrencyCode, CurrencyDef> = {
  EUR: {
    code: 'EUR',
    symbol: '€',
    symbolAfter: true,
    decimals: 2,
    hideZeroDecimals: true,
    maxAmount: 10_000_000,
    smallAmounts: [2, 5, 10],
    smallAmountTiers: EURO_SIZED_TIERS,
    roundSteps: [],
    name: 'Euro',
  },
  // FCFA Afrique centrale (Gabon, Cameroun, Congo…). Pas de centimes en usage.
  XAF: {
    code: 'XAF',
    symbol: 'FCFA',
    symbolAfter: true,
    decimals: 0,
    hideZeroDecimals: true,
    maxAmount: 5_000_000_000,
    smallAmounts: [500, 1000, 2000],
    smallAmountTiers: FCFA_TIERS,
    roundSteps: [
      [500_000, 10_000],
      [100_000, 5_000],
      [20_000, 1_000],
      [5_000, 500],
      [1_000, 100],
      [100, 50],
      [50, 25],
      [10, 5],
    ],
    name: 'Franc CFA (Afrique centrale)',
  },
  // FCFA Afrique de l'Ouest (Sénégal, Côte d'Ivoire…). Même parité fixe à l'euro.
  XOF: {
    code: 'XOF',
    symbol: 'FCFA',
    symbolAfter: true,
    decimals: 0,
    hideZeroDecimals: true,
    maxAmount: 5_000_000_000,
    smallAmounts: [500, 1000, 2000],
    smallAmountTiers: FCFA_TIERS,
    roundSteps: [
      [500_000, 10_000],
      [100_000, 5_000],
      [20_000, 1_000],
      [5_000, 500],
      [1_000, 100],
      [100, 50],
      [50, 25],
      [10, 5],
    ],
    name: "Franc CFA (Afrique de l'Ouest)",
  },
  // Dollar : réglages provisoires (devise « plus tard » selon la roadmap).
  USD: {
    code: 'USD',
    symbol: '$',
    symbolAfter: true,
    decimals: 2,
    hideZeroDecimals: false,
    maxAmount: 10_000_000,
    smallAmounts: [2, 5, 10],
    smallAmountTiers: EURO_SIZED_TIERS,
    roundSteps: [],
    name: 'Dollar US',
  },
};

export const DEFAULT_CURRENCY: CurrencyCode = 'EUR';

/** Normalise un montant à la plus petite unité réellement disponible dans la devise. */
export function normalizeMoney(
  amount: number,
  code: CurrencyCode = DEFAULT_CURRENCY
): number {
  const def = CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY];
  const factor = Math.pow(10, def.decimals);
  return Math.round(amount * factor) / factor;
}

/** L'unité ronde d'un montant proposé de cette taille (cf. `roundSteps`). */
export function proposalStep(amount: number, code: CurrencyCode = DEFAULT_CURRENCY): number {
  const def = CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY];
  const row = def.roundSteps.find(([from]) => amount >= from);
  return row ? row[1] : Math.pow(10, -def.decimals);
}

/** Un montant que l'app propose, rond dans sa devise. Jamais une somme saisie. */
export function roundProposal(
  amount: number,
  code: CurrencyCode,
  direction: 'up' | 'down' | 'nearest'
): number {
  const step = proposalStep(amount, code);
  // Les flottants : 20 / 0,01 vaut 2000,0000000000002, qui monterait d'un centime.
  const units = Math.round((amount / step) * 1e6) / 1e6;
  const whole =
    direction === 'up' ? Math.ceil(units) : direction === 'down' ? Math.floor(units) : Math.round(units);
  return normalizeMoney(whole * step, code);
}

/** Plafond de saisie de la devise (cf. `maxAmount`). */
export function maxAmountFor(code: CurrencyCode = DEFAULT_CURRENCY): number {
  return (CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY]).maxAmount;
}

/** Convertit puis arrondit selon la précision réelle de la devise cible. */
export function convertMoney(
  amount: number,
  rate: number,
  targetCode: CurrencyCode
): number {
  return normalizeMoney(amount * rate, targetCode);
}

function groupThousands(intStr: string): string {
  let grouped = '';
  let rest = intStr;
  while (rest.length > 3) {
    grouped = '\u202f' + rest.slice(-3) + grouped;
    rest = rest.slice(0, -3);
  }
  return rest + grouped;
}

/**
 * Formate un montant dans la devise donnée (fr-FR : espace fine insécable pour
 * les milliers, virgule pour les décimales). L'euro reproduit exactement le
 * rendu V1, y compris l'espace insécable avant le symbole.
 */
export function formatMoney(amount: number, code: CurrencyCode = DEFAULT_CURRENCY): string {
  const def = CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY];
  const factor = Math.pow(10, def.decimals);
  const rounded = normalizeMoney(amount, code);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const int = Math.trunc(abs);
  // Au-delà de 1e21, String() passe en notation scientifique et le groupement
  // par milliers écrivait « 4.5 666 444e +25 » (constaté le 26/12/2026 avec
  // des saisies démesurées). Les chiffres exacts passent par BigInt.
  const grouped = groupThousands(int < 1e21 ? String(int) : BigInt(int).toString());

  let decStr = '';
  if (def.decimals > 0) {
    const dec = Math.round((abs - int) * factor);
    if (dec > 0 || !def.hideZeroDecimals) {
      decStr = ',' + String(dec).padStart(def.decimals, '0');
    }
  }

  const number = `${sign}${grouped}${decStr}`;
  return def.symbolAfter ? `${number}\u00a0${def.symbol}` : `${def.symbol}${number}`;
}

/**
 * Ce qui remplace les chiffres quand les montants sont masqu\u00e9s. Longueur fixe
 * et ind\u00e9pendante du montant : \u00ab \u2022\u2022\u2022 \u00bb pour 12 \u20ac comme pour 2 000 000 FCFA,
 * sinon la largeur du masque trahirait l'ordre de grandeur.
 */
export const MASKED_DIGITS = '\u2022\u2022\u2022';

/**
 * Montant masqu\u00e9, devise conserv\u00e9e. On cache la somme, pas l'unit\u00e9 : savoir
 * qu'on lit des FCFA et non des euros n'apprend rien sur l'\u00e9pargne de
 * quelqu'un, et le garder \u00e9vite que l'\u00e9cran paraisse cass\u00e9.
 */
export function maskMoney(code: CurrencyCode = DEFAULT_CURRENCY): string {
  const def = CURRENCIES[code] ?? CURRENCIES[DEFAULT_CURRENCY];
  return def.symbolAfter
    ? `${MASKED_DIGITS}\u00a0${def.symbol}`
    : `${def.symbol}${MASKED_DIGITS}`;
}

/** Pays proposés au premier lancement (starter — Codex peut étendre). */
export interface CountryDef {
  code: string; // ISO 3166-1 alpha-2
  name: string;
  flag: string;
  currency: CurrencyCode;
}

export const COUNTRIES: CountryDef[] = [
  // Afrique centrale (XAF)
  { code: 'GA', name: 'Gabon', flag: '🇬🇦', currency: 'XAF' },
  { code: 'CM', name: 'Cameroun', flag: '🇨🇲', currency: 'XAF' },
  { code: 'CG', name: 'Congo', flag: '🇨🇬', currency: 'XAF' },
  { code: 'TD', name: 'Tchad', flag: '🇹🇩', currency: 'XAF' },
  { code: 'CF', name: 'République centrafricaine', flag: '🇨🇫', currency: 'XAF' },
  { code: 'GQ', name: 'Guinée équatoriale', flag: '🇬🇶', currency: 'XAF' },
  // Afrique de l'Ouest (XOF)
  { code: 'SN', name: 'Sénégal', flag: '🇸🇳', currency: 'XOF' },
  { code: 'CI', name: "Côte d'Ivoire", flag: '🇨🇮', currency: 'XOF' },
  { code: 'ML', name: 'Mali', flag: '🇲🇱', currency: 'XOF' },
  { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫', currency: 'XOF' },
  { code: 'BJ', name: 'Bénin', flag: '🇧🇯', currency: 'XOF' },
  { code: 'TG', name: 'Togo', flag: '🇹🇬', currency: 'XOF' },
  { code: 'NE', name: 'Niger', flag: '🇳🇪', currency: 'XOF' },
  // Zone euro (échantillon)
  { code: 'FR', name: 'France', flag: '🇫🇷', currency: 'EUR' },
  { code: 'BE', name: 'Belgique', flag: '🇧🇪', currency: 'EUR' },
  // Dollar
  { code: 'US', name: 'États-Unis', flag: '🇺🇸', currency: 'USD' },
];

/**
 * Replie les accents sur leur lettre de base pour trier et chercher.
 * Sans ça « Côte d'Ivoire » se retrouverait après « Togo » (le code de 'ô'
 * dépasse celui de 'z') et taper « senegal » ne trouverait pas « Sénégal ».
 * Table explicite plutôt que `localeCompare('fr')` ou `normalize('NFD')` :
 * le reste du module écarte déjà Intl pour ne pas dépendre de Hermes.
 */
const FOLDED: Record<string, string> = {
  à: 'a', â: 'a', ä: 'a', ç: 'c', é: 'e', è: 'e', ê: 'e', ë: 'e',
  î: 'i', ï: 'i', ô: 'o', ö: 'o', ù: 'u', û: 'u', ü: 'u', ÿ: 'y',
};

export function foldAccents(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, (char) => FOLDED[char] ?? char);
}

/**
 * Les pays par ordre alphabétique français, pour l'affichage. `COUNTRIES`
 * garde son ordre par zone monétaire : il documente quelles devises sont
 * couvertes, ce qu'une liste triée ne montrerait plus.
 */
export const COUNTRIES_ALPHABETICAL: CountryDef[] = [...COUNTRIES].sort((a, b) => {
  const left = foldAccents(a.name);
  const right = foldAccents(b.name);
  return left < right ? -1 : left > right ? 1 : 0;
});

const COUNTRY_CURRENCY: Record<string, CurrencyCode> = COUNTRIES.reduce(
  (acc, c) => {
    acc[c.code] = c.currency;
    return acc;
  },
  {} as Record<string, CurrencyCode>
);

/** Devise par défaut d'un pays (fallback EUR). Sert au pré-remplissage. */
export function defaultCurrencyForCountry(country?: string): CurrencyCode {
  if (!country) return DEFAULT_CURRENCY;
  return COUNTRY_CURRENCY[country.toUpperCase()] ?? DEFAULT_CURRENCY;
}
