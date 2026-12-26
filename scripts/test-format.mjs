import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function compile(file) {
  const source = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
  return ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
}

const currencyLoaded = { exports: {} };
new Function('exports', 'module', compile('src/lib/currency.ts'))(
  currencyLoaded.exports,
  currencyLoaded
);
const loaded = { exports: {} };
new Function('exports', 'module', 'require', compile('src/lib/format.ts'))(
  loaded.exports,
  loaded,
  (specifier) => {
    if (specifier === './currency') return currencyLoaded.exports;
    throw new Error(`Import de test non géré : ${specifier}`);
  }
);

const {
  fitFontSize,
  formatAmountInput,
  formatDateInput,
  formatReminderDay,
  maxAmountDigits,
  parseDateInput,
  parseAmountInput,
  tidyText,
} = loaded.exports;

// fitFontSize : les montants courts (euro) gardent la taille de base ; les gros
// montants FCFA rétrécissent pour tenir sur une ligne, avec un plancher à 50 %.
assert.equal(fitFontSize('300 €', 36), 36); // 5 caractères → intact
assert.equal(fitFontSize('123 456 €', 36), 36); // 9 caractères → intact (sous la limite)
assert.equal(fitFontSize('1 234 567 €', 36), 32); // 11 caractères → léger rétrécissement
assert.equal(fitFontSize('12 187 500 FCFA', 36), 24); // 15 car. → floor(360/15)
assert.equal(fitFontSize('137 812 500 FCFA', 36), 22); // 16 car. → floor(360/16)
assert.equal(fitFontSize('123 456 789 012 345 FCFA', 36), 18); // très long → plancher base×0.5

// Avec une largeur imposée, c'est elle qui commande — seul modèle juste quand
// la place est bornée, comme à l'intérieur de l'anneau de progression.
// L'anneau fait 180 px de diamètre, 14 px de trait : 180 - 28 - 16 = 136 px.
const DANS_ANNEAU = 136;
// Un montant court garde la taille de base : la largeur ne doit jamais grossir.
assert.equal(fitFontSize('300 €', 26, DANS_ANNEAU), 26);
assert.equal(fitFontSize('2 916,66 €', 26, DANS_ANNEAU), 23);
// ⚠️ LE CAS QUI DÉBORDAIT : le plafond en zone CFA, 18 caractères. L'ancien
// modèle rendait 14 px et le texte sortait du cercle des deux côtés.
const PLAFOND_CFA = '4 999 999 999 FCFA';
assert.equal(PLAFOND_CFA.length, 18);
assert.ok(fitFontSize(PLAFOND_CFA, 26, DANS_ANNEAU) < 14, 'doit rétrécir plus que l’ancien modèle');
// Et dans tous les cas, le texte TIENT dans la largeur imposée.
for (const montant of [
  '300 €', '2 916,66 €', '1 234 567 €', '2 000 000 FCFA', '137 812 500 FCFA', PLAFOND_CFA,
]) {
  const taille = fitFontSize(montant, 26, DANS_ANNEAU);
  assert.ok(
    montant.length * taille * 0.58 <= DANS_ANNEAU + 0.6,
    `« ${montant} » déborde à ${taille} px`,
  );
  assert.ok(taille >= 10, 'jamais plus petit que le plancher');
  assert.ok(taille <= 26, 'jamais plus grand que la base');
}

assert.equal(formatDateInput(''), '');
assert.equal(formatDateInput('1'), '1');
assert.equal(formatDateInput('120'), '12/0');
assert.equal(formatDateInput('1207'), '12/07');
assert.equal(formatDateInput('12072027'), '12/07/2027');
assert.equal(formatDateInput('12/07/2027'), '12/07/2027');
assert.equal(formatDateInput('1a2b0c72027xyz'), '12/07/2027');
assert.equal(formatDateInput('120720271234'), '12/07/2027');

assert.ok(parseDateInput('29/02/2028'));
assert.equal(parseDateInput('29/02/2027'), null);
assert.equal(parseDateInput('31/04/2027'), null);
assert.equal(formatReminderDay(1), '1er');
assert.equal(formatReminderDay(2), '2');
assert.equal(formatReminderDay(28), '28');

assert.equal(parseAmountInput('1 250,50', 'EUR'), 1250.5);
assert.equal(parseAmountInput('1\u202f250,50\u00a0€', 'EUR'), 1250.5);
assert.equal(parseAmountInput('2 500 FCFA', 'XAF'), 2500);
assert.equal(parseAmountInput('2 500,9 FCFA', 'XOF'), 2501);
assert.equal(parseAmountInput('$1 250.50', 'USD'), 1250.5);
assert.equal(parseAmountInput('-1', 'EUR'), null);
assert.equal(parseAmountInput('montant', 'EUR'), null);
assert.equal(formatAmountInput('2500000', 'XAF'), '2 500 000');
assert.equal(formatAmountInput('2 500 000 FCFA', 'XOF'), '2 500 000');
assert.equal(formatAmountInput('0002500', 'XAF'), '2 500');
assert.equal(formatAmountInput('2500', 'EUR'), '2 500');
assert.equal(formatAmountInput('2500,', 'EUR'), '2 500,');
assert.equal(formatAmountInput('2500,5', 'EUR'), '2 500,5');
assert.equal(formatAmountInput('2 500,50 €', 'EUR'), '2 500,50');
assert.equal(formatAmountInput('2500.50', 'USD'), '2 500,50');
assert.equal(formatAmountInput('0002500,567', 'EUR'), '2 500,56');
assert.equal(formatAmountInput(',5', 'EUR'), '0,5');
assert.equal(parseAmountInput(formatAmountInput('2500,50', 'EUR'), 'EUR'), 2500.5);

// --- Limite de chiffres (26/12/2026) --------------------------------------------
// Les chiffres du plafond de la devise, pas un de plus : une touche restée
// appuyée s'arrête là, au lieu de produire des nombres de vingt chiffres.
assert.equal(maxAmountDigits('EUR'), 8);
assert.equal(maxAmountDigits('USD'), 8);
assert.equal(maxAmountDigits('XAF'), 10);
assert.equal(maxAmountDigits('XOF'), 10);
assert.equal(formatAmountInput('123456789', 'EUR'), '12 345 678');
assert.equal(formatAmountInput('123456789,99', 'EUR'), '12 345 678,99');
assert.equal(formatAmountInput('222222222222222222222', 'XAF'), '2 222 222 222');
assert.equal(formatAmountInput('99999999999', 'XOF'), '9 999 999 999');
// Les zéros de tête ne comptent pas dans la limite.
assert.equal(formatAmountInput('00099999999', 'EUR'), '99 999 999');
// Sous la limite, rien ne change.
assert.equal(formatAmountInput('5000000000', 'XAF'), '5 000 000 000');

// --- Caractères spéciaux ------------------------------------------------------------
// Lettres, signes, emoji, sauts de ligne et collages : seuls les chiffres restent.
assert.equal(formatAmountInput('abc', 'EUR'), '');
assert.equal(formatAmountInput('-5', 'EUR'), '5');
assert.equal(formatAmountInput('1e5', 'XAF'), '15');
assert.equal(formatAmountInput('🙂12\n3', 'XAF'), '123');
assert.equal(formatAmountInput('1 2;3:4', 'EUR'), '1 234');
assert.equal(formatAmountInput('1,2,3', 'EUR'), '1,23');
assert.equal(formatAmountInput('1.5', 'USD'), '1,5');
assert.equal(formatAmountInput('.', 'EUR'), '0,');
assert.equal(parseAmountInput('0,', 'EUR'), 0);
assert.equal(parseAmountInput('1e5', 'EUR'), null, 'un exposant n’est pas un montant');
assert.equal(parseAmountInput('Infinity', 'EUR'), null);
assert.equal(parseAmountInput('12 🙂', 'EUR'), null);

// --- Texte saisi ---------------------------------------------------------------------
assert.equal(tidyText('  Vacances  '), 'Vacances');
assert.equal(tidyText('Mon\n\tprojet   d’été'), 'Mon projet d’été');
assert.equal(tidyText(' \n '), '');
assert.equal(tidyText('Noël 🎄'), 'Noël 🎄', 'les accents et les emoji restent');

console.log('Tests format : dates, saisies EUR/FCFA/USD, limite de chiffres, caractères spéciaux et texte nettoyé validés.');
