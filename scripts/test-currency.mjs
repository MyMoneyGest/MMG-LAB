import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/currency.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'module', compiled)(loaded.exports, loaded);

const {
  formatMoney,
  normalizeMoney,
  convertMoney,
  defaultCurrencyForCountry,
  CURRENCIES,
  COUNTRIES,
  COUNTRIES_ALPHABETICAL,
  foldAccents,
  maxAmountFor,
  maskMoney,
  MASKED_DIGITS,
} = loaded.exports;

// EUR : rendu IDENTIQUE à la V1 (formatEuro) — pas de « ,00 » sur un entier.
assert.equal(formatMoney(300, 'EUR'), '300\u00a0€');
assert.equal(formatMoney(204.42, 'EUR'), '204,42\u00a0€');
assert.equal(formatMoney(1350, 'EUR'), '1\u202f350\u00a0€');
assert.equal(formatMoney(1234567.5, 'EUR'), '1\u202f234\u202f567,50\u00a0€');
assert.equal(formatMoney(0, 'EUR'), '0\u00a0€');

// XAF / XOF (FCFA) : AUCUNE décimale, symbole « FCFA » après.
// Un montant démesuré (au-delà de 1e21) s'écrit en chiffres, jamais en
// notation scientifique : « 4.5 666e +25 » sortait dans un message (26/12/2026).
const demesure = formatMoney(4.5666e25, 'EUR');
assert.doesNotMatch(demesure, /[eE.]/);
assert.match(demesure, /^45(\u202f\d{3}){8}\u00a0€$/, 'vingt-six chiffres, groupés par trois');
assert.equal(formatMoney(2500, 'XAF'), '2\u202f500\u00a0FCFA');
assert.equal(formatMoney(2500.9, 'XAF'), '2\u202f501\u00a0FCFA'); // arrondi à l'entier
assert.equal(formatMoney(1000000, 'XOF'), '1\u202f000\u202f000\u00a0FCFA');
assert.equal(formatMoney(0, 'XAF'), '0\u00a0FCFA');
assert.equal(normalizeMoney(2500.9, 'XAF'), 2501);
assert.equal(normalizeMoney(12.345, 'EUR'), 12.35);
assert.equal(convertMoney(100, 655.957, 'XAF'), 65596);
assert.equal(convertMoney(65596, 1 / 655.957, 'EUR'), 100);

// USD : 2 décimales, toujours affichées (réglage provisoire).
assert.equal(formatMoney(2500, 'USD'), '2\u202f500,00\u00a0$');

// Devise inconnue → repli EUR.
assert.equal(formatMoney(10, 'ZZZ'), '10\u00a0€');

// Pays → devise par défaut (pré-remplissage du sélecteur).
assert.equal(defaultCurrencyForCountry('GA'), 'XAF'); // Gabon
assert.equal(defaultCurrencyForCountry('ci'), 'XOF'); // Côte d'Ivoire (casse ignorée)
assert.equal(defaultCurrencyForCountry('FR'), 'EUR');
assert.equal(defaultCurrencyForCountry('US'), 'USD');
assert.equal(defaultCurrencyForCountry(undefined), 'EUR'); // fallback
assert.equal(defaultCurrencyForCountry('XX'), 'EUR'); // pays inconnu → fallback

// FCFA sans centimes, euro avec : contrat central du multi-devises.
assert.equal(CURRENCIES.XAF.decimals, 0);
assert.equal(CURRENCIES.EUR.decimals, 2);

// Repli des accents : sans lui, 'ô' (U+00F4) dépasse 'z' en comparaison brute.
assert.equal(foldAccents("Côte d'Ivoire"), "cote d'ivoire");
assert.equal(foldAccents('États-Unis'), 'etats-unis');
assert.equal(foldAccents('Sénégal'), 'senegal');

// La liste affichée est triée, la liste source garde son ordre par zone.
assert.equal(COUNTRIES_ALPHABETICAL.length, COUNTRIES.length);
assert.equal(COUNTRIES[0].name, 'Gabon'); // ordre source : Afrique centrale d'abord
const displayed = COUNTRIES_ALPHABETICAL.map((c) => c.name);
assert.deepEqual(displayed.slice(0, 6), [
  'Belgique',
  'Bénin', // « Belgique » avant « Bénin » : on compare bien lettre à lettre
  'Burkina Faso',
  'Cameroun',
  'Congo',
  "Côte d'Ivoire", // le piège : après « Congo », pas relégué en fin de liste
]);
assert.equal(displayed[6], 'États-Unis'); // É replié sur E, donc entre C et F
assert.equal(displayed[displayed.length - 1], 'Togo');

// Plafond de saisie : il attrape les fautes de frappe, il ne borne pas
// l'ambition. Le point qui compte est qu'il DÉPENDE de la devise — 10 millions
// ont un sens en euro, aucun en franc CFA, où la même somme s'écrit avec trois
// chiffres de plus. Un plafond unique rendrait l'app inutilisable en zone CFA.
assert.equal(maxAmountFor('EUR'), 10_000_000);
assert.equal(maxAmountFor('USD'), 10_000_000);
assert.equal(maxAmountFor('XAF'), 5_000_000_000);
assert.equal(maxAmountFor('XOF'), 5_000_000_000);
assert.ok(maxAmountFor('XAF') > maxAmountFor('EUR') * 100);
// Devise inconnue : on retombe sur l'euro plutôt que sur undefined, sinon la
// comparaison `montant > plafond` serait toujours fausse et le garde-fou muet.
assert.equal(maxAmountFor(undefined), 10_000_000);
assert.equal(maxAmountFor('JPY'), 10_000_000);
// Un objectif réaliste passe, dans les deux zones.
assert.ok(2_000_000 < maxAmountFor('XAF')); // 2 M FCFA, l'exemple de l'app
assert.ok(3_500 < maxAmountFor('EUR'));

// Petites sommes sans repère (les échelons sont dans test-small-amounts) : trois par devise, croissantes, et assez basses pour
// ne gêner personne (environ dix euros au plus, 2 000 FCFA valant trois euros).
for (const [code, def] of Object.entries(CURRENCIES)) {
  assert.equal(def.smallAmounts.length, 3, code);
  assert.deepEqual([...def.smallAmounts].sort((a, b) => a - b), def.smallAmounts, code);
  assert.ok(def.smallAmounts.every((amount) => normalizeMoney(amount, code) === amount && amount > 0));
}
assert.deepEqual(CURRENCIES.EUR.smallAmounts, [2, 5, 10]);
assert.deepEqual(CURRENCIES.XAF.smallAmounts, CURRENCIES.XOF.smallAmounts);
assert.ok(Math.max(...CURRENCIES.XAF.smallAmounts) <= 2000);

// Masquage : la devise reste, les chiffres partent.
assert.equal(maskMoney('EUR'), `${MASKED_DIGITS} €`);
assert.equal(maskMoney('XAF'), `${MASKED_DIGITS} FCFA`);
assert.equal(maskMoney(undefined), `${MASKED_DIGITS} €`);
assert.equal(maskMoney('JPY'), `${MASKED_DIGITS} €`);
// Et le symbole reste du MÊME CÔTÉ que dans l'affichage normal, quelle que
// soit la devise : sinon l'écran changerait de forme en même temps qu'il
// masque, et le simple fait de masquer déplacerait tout. Vérifié contre
// formatMoney plutôt que contre des chaînes écrites à la main, pour que la
// règle tienne encore le jour où une devise à symbole préfixé sera ajoutée.
for (const code of Object.keys(CURRENCIES)) {
  const { symbol } = CURRENCIES[code];
  const normal = formatMoney(1234, code);
  const masked = maskMoney(code);
  assert.ok(masked.includes(symbol), `${code} : le masque doit garder la devise`);
  assert.equal(
    normal.indexOf(symbol) === 0,
    masked.indexOf(symbol) === 0,
    `${code} : le symbole doit rester du même côté qu'en affichage normal`,
  );
}
// ⚠️ Le masque ne doit RIEN dire du montant. Une longueur variable trahirait
// l'ordre de grandeur : « •• » pour 12 € et « ••••••• » pour 2 M aurait
// l'apparence du secret sans en avoir l'effet.
assert.equal(maskMoney('EUR'), maskMoney('EUR'));
assert.ok(!/\d/.test(maskMoney('EUR')));
assert.ok(!/\d/.test(maskMoney('XAF')));
for (const amount of [0, 12, 3_500, 2_000_000, 5_000_000_000]) {
  assert.ok(
    !maskMoney('XAF').includes(String(amount)),
    'le masque ne doit contenir aucun chiffre du montant',
  );
}

console.log(
  'Tests devises : EUR (rendu V1), FCFA sans centimes, repli, pays→devise, tri alphabétique, plafonds et masquage validés.'
);
