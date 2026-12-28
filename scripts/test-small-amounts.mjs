import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Les petites sommes de la fiche (Patrick, 28/12/2026) : à la mesure de ce qui est
// prévu par mois, par échelons, et notées par le même chemin qu'« Autre montant ».

const cache = new Map();
const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const compiled = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  new Function('exports', 'module', 'require', compiled)(mod.exports, mod, (spec) =>
    load(`src/lib/${spec.replace(/^\.\//, '')}.ts`)
  );
  return mod.exports;
}
const { CURRENCIES } = load('src/lib/currency.ts');
const { asksSmallAmount, monthlyHabit, smallAmountsFor } = load('src/lib/small-amounts.ts');

// --- Les échelons, dans chaque devise ------------------------------------------------
for (const [code, { smallAmountTiers: tiers }] of Object.entries(CURRENCIES)) {
  assert.equal(tiers.at(-1)[0], 0, `${code} : tout montant trouve son échelon`);
  tiers.forEach(([from, amounts], index) => {
    if (index) assert.ok(from < tiers[index - 1][0], `${code} : du plus haut au plus bas`);
    if (index) assert.ok(amounts[0] < tiers[index - 1][1][0], `${code} : un mois plus gros propose plus`);
    assert.equal(amounts.length, 3);
    assert.deepEqual([...amounts].sort((a, b) => a - b), [...amounts]);
    if (from > 0) assert.ok(amounts[2] <= from / 2, `${code} ${from} : jamais plus de la moitié du mois`);
    if (CURRENCIES[code].decimals === 0) assert.ok(amounts.every((amount) => amount % 100 === 0), 'ronds en FCFA');
  });
}

// --- Sur un projet ---------------------------------------------------------------------
const now = new Date(2026, 11, 2, 12);
const project = (plannedMonthly, extra = {}) => ({
  id: 'p',
  name: 'Projet',
  category: 'other',
  targetAmount: 10_000_000,
  alreadyAvailable: 0,
  targetDate: new Date(2040, 0, 1).toISOString(),
  reminderDay: 28,
  rhythm: 'stable',
  nextReminderAt: new Date(2026, 11, 28, 9).toISOString(),
  createdAt: new Date(2026, 0, 1).toISOString(),
  contributions: [],
  plannedMonthly,
  ...extra,
});
const euros = (monthly, extra) => smallAmountsFor(project(monthly, extra), now, 'EUR');
assert.deepEqual(euros(66.59), [10, 20, 30], "l'exemple de Patrick");
assert.deepEqual(euros(600), [100, 200, 300], 'pas 2 € à qui met 600 € par mois');
assert.deepEqual(euros(599), [50, 100, 150]);
assert.deepEqual(euros(100), [10, 20, 30]);
assert.deepEqual(euros(150), [20, 40, 60]);
assert.deepEqual(euros(40), [5, 10, 15]);
assert.deepEqual(euros(8), [1, 2, 5], 'un tout petit budget garde de toutes petites sommes');
assert.deepEqual(smallAmountsFor(project(40_000), now, 'XAF'), [5_000, 10_000, 15_000]);
assert.deepEqual(smallAmountsFor(project(14_000), now, 'XOF'), [500, 1_000, 2_000]);

// Une somme qui finirait le projet n'est pas proposée.
assert.deepEqual(euros(100, { targetAmount: 25 }), [1, 2, 5], 'près du but, le mois prévu baisse, les sommes aussi');
assert.deepEqual(euros(100, { targetAmount: 3 }), [1, 2]);
assert.deepEqual(euros(100, { targetAmount: 1 }), []);

// Épargne libre : rien n'est prévu, on regarde ce qui a été mis par mois.
const deposit = (amount, date) => ({ id: `${amount}-${date}`, type: 'deposit', amount, date: date.toISOString() });
const free = (contributions) => project(undefined, { savingsMode: 'free', targetDate: undefined, contributions });
assert.equal(monthlyHabit(free([]), now, 'EUR'), 0);
assert.deepEqual(smallAmountsFor(free([]), now, 'EUR'), CURRENCIES.EUR.smallAmounts, 'aucun repère encore');
assert.equal(monthlyHabit(free([deposit(80, new Date(2026, 10, 25))]), now, 'EUR'), 80, 'moins d’un mois compte pour un mois');
const twoMonths = free([deposit(100, new Date(2026, 9, 2, 12)), deposit(100, new Date(2026, 10, 2, 12))]);
assert.ok(Math.abs(monthlyHabit(twoMonths, now, 'EUR') - 100) < 1);
assert.deepEqual(smallAmountsFor(twoMonths, now, 'EUR'), [10, 20, 30]);

for (const step of ['first_amount', 'small_amount', 'new_year']) assert.equal(asksSmallAmount(step), true);
for (const step of ['where', 'budget', 'progress', 'holidays']) assert.equal(asksSmallAmount(step), false);

// --- Le même chemin qu'« Autre montant » -------------------------------------------------
const goal = read('src/app/goal/[id].tsx');
// Sur la fiche, les petites sommes ne sont plus posées sous le bouton (accueil allégé, 29/12/2026) :
// elles sont dans la fenêtre « Autre montant ». La carte du petit point garde les siennes.
assert.equal(goal.match(/onPick=\{\(picked\) => openAmount\(\{ picked \}\)\}/g).length, 1, 'la carte du petit point');
assert.match(goal, /quickAmounts=\{smallAmounts\}\s*onQuickPick=\{setPickedAmount\}/);
assert.match(read('src/components/amount-modal.tsx'), /<SmallAmounts\s+amounts=\{quickAmounts\}/);
assert.equal(goal.match(/setAmountModal\('deposit'\)/g).length, 1, 'une seule façon d’ouvrir la fenêtre du montant');
assert.match(goal, /initialAmount=\{pickedAmount\}/);
assert.match(goal, /confirm\(amount, source\);/);
// Le mois en attente reste dû.
assert.match(goal, /source === 'small_amount' && contributionPlan\(currentGoal\)\.forcedDebt\s*\? 'keep_surplus'\s*: intent/);
const modal = read('src/components/amount-modal.tsx');
assert.match(modal, /setValue\(initialAmount === undefined \? '' : amountInput\(String\(initialAmount\)\)\)/);
assert.match(modal, /autoFocus=\{initialAmount === undefined\}/);
assert.match(read('src/components/nudge-card.tsx'), /<SmallAmounts amounts=\{amounts\} onPick=\{onPick\} \/>/);

console.log('Tests petites sommes : échelons, épargne libre et parcours commun validés.');
