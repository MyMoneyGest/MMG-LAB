import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/exchange-rate.ts'), 'utf8');
const conversionSource = fs.readFileSync(
  path.join(process.cwd(), 'src/lib/currency-conversion.ts'),
  'utf8'
);
const currencySource = fs.readFileSync(path.join(process.cwd(), 'src/lib/currency.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const conversionCompiled = ts.transpileModule(conversionSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const currencyCompiled = ts.transpileModule(currencySource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const fakeFetch = async () => ({
  ok: true,
  status: 200,
  json: async () => ({ date: '2026-08-10', rate: 1.25 }),
});
const loaded = { exports: {} };
const currencyLoaded = { exports: {} };
new Function('exports', 'module', currencyCompiled)(currencyLoaded.exports, currencyLoaded);
new Function('exports', 'module', 'require', 'fetch', compiled)(
  loaded.exports,
  loaded,
  (specifier) => {
    if (specifier === './currency') return {};
    throw new Error(`Import de test non géré : ${specifier}`);
  },
  fakeFetch
);

const {
  fetchSuggestedExchangeRate,
  fixedExchangeRate,
  formatExchangeRateInput,
  parseExchangeRateInput,
} = loaded.exports;

assert.equal(fixedExchangeRate('EUR', 'XAF').rate, 655.957);
assert.equal(fixedExchangeRate('XAF', 'XOF').rate, 1);
assert.ok(Math.abs(fixedExchangeRate('XAF', 'EUR').rate - 1 / 655.957) < 1e-12);
assert.equal(fixedExchangeRate('EUR', 'USD'), null);

assert.equal(parseExchangeRateInput('655,957'), 655.957);
assert.equal(parseExchangeRateInput(' 0,00152449 '), 0.00152449);
assert.equal(parseExchangeRateInput('0'), null);
assert.equal(formatExchangeRateInput(655.957), '655,957');

const eurUsd = await fetchSuggestedExchangeRate('EUR', 'USD');
assert.equal(eurUsd.rate, 1.25);
assert.equal(eurUsd.date, '2026-08-10');
const usdXaf = await fetchSuggestedExchangeRate('USD', 'XAF');
assert.ok(Math.abs(usdXaf.rate - 655.957 / 1.25) < 1e-12);

const planLoaded = { exports: {} };
new Function(
  'exports',
  'module',
  'require',
  ts.transpileModule(fs.readFileSync(path.join(process.cwd(), 'src/lib/plan.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
)(planLoaded.exports, planLoaded, () => ({}));
const conversionLoaded = { exports: {} };
new Function('exports', 'module', 'require', conversionCompiled)(
  conversionLoaded.exports,
  conversionLoaded,
  (specifier) => {
    if (specifier === './currency') return currencyLoaded.exports;
    if (specifier === './types') return {};
    if (specifier === './plan') return planLoaded.exports;
    throw new Error(`Import de test non géré : ${specifier}`);
  }
);
const converted = conversionLoaded.exports.convertFinancialData(
  {
    budget: { income: 2000, fixedCharges: 900, variableExpenses: 500 },
    goals: [
      {
        id: 'goal-1',
        name: 'Test',
        category: 'other',
        savingsLocation: 'Airtel Money',
        targetAmount: 3500,
        alreadyAvailable: 100,
        confirmedBalance: 125,
        targetDate: '2027-08-10T00:00:00.000Z',
        reminderDay: 10,
        nextReminderAt: '2026-09-10T09:00:00.000Z',
        createdAt: '2026-08-10T00:00:00.000Z',
        contributions: [{ id: 'c-1', type: 'deposit', amount: 25, date: '2026-08-10' }],
      },
    ],
    balanceSnapshots: [
      {
        id: 'b-1',
        amount: 140,
        date: '2026-08-10',
        allocations: { 'goal-1': 125 },
        unallocatedAmount: 15,
      },
    ],
  },
  655.957,
  'XAF'
);
assert.deepEqual(converted.budget, {
  income: 1311914,
  fixedCharges: 590361,
  variableExpenses: 327979,
});
assert.equal(converted.goals[0].targetAmount, 2295850);
assert.equal(converted.goals[0].alreadyAvailable, 65596);
assert.equal(converted.goals[0].confirmedBalance, 81995);
assert.equal(converted.goals[0].savingsLocation, 'Airtel Money');
assert.equal(converted.goals[0].contributions[0].amount, 16399);
assert.equal(converted.balanceSnapshots[0].amount, 91834);
assert.equal(converted.balanceSnapshots[0].allocations['goal-1'], 81995);
assert.equal(converted.balanceSnapshots[0].unallocatedAmount, 9839);

// Sans montant fixé, rien n'est inventé.
assert.equal(converted.monthlyAmount, undefined);
assert.ok(!('plannedMonthly' in converted.goals[0]));

// --- Les montants fixés par la personne (27/12/2026) --------------------------
// « Mon mois » et la mensualité d'un projet restaient tels quels : 200 € par mois
// devenaient 200 FCFA.
const { convertFinancialData } = conversionLoaded.exports;
const { monthsForMonthly, remainingAmount } = planLoaded.exports;
const RATE = 655.957;
const fixed = (extra = {}) => ({
  id: 'fixe',
  name: 'Voiture',
  category: 'car',
  targetAmount: 3500,
  alreadyAvailable: 0,
  targetDate: '2028-05-10T00:00:00.000Z',
  reminderDay: 10,
  nextReminderAt: '2027-01-10T09:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  plannedMonthly: 200,
  contributions: [],
  ...extra,
});
const toCfa = (goal, monthlyAmount) =>
  convertFinancialData({ goals: [goal], balanceSnapshots: [], monthlyAmount }, RATE, 'XAF');
const enCfa = toCfa(fixed(), 200);
// Ronds en FCFA, vers le haut (Patrick, 27/12/2026) : 131 191 n'est pas une
// somme que quelqu'un met de côté. L'objectif, lui, se convertit au franc près.
assert.equal(enCfa.monthlyAmount, 135000);
assert.equal(enCfa.goals[0].plannedMonthly, 135000);
assert.equal(enCfa.goals[0].targetAmount, 2295850);
// Vers l'euro, la précision reste le centime.
const enEuros = convertFinancialData(
  { goals: [fixed({ targetAmount: 2000000, plannedMonthly: 65596 })], balanceSnapshots: [], monthlyAmount: 65596 },
  1 / RATE,
  'EUR'
);
assert.equal(enEuros.monthlyAmount, 100);
assert.equal(enEuros.goals[0].plannedMonthly, 100);

// L'arrondi n'ajoute pas un dernier mois de quelques francs.
assert.equal(monthsForMonthly(Math.round(1000 * RATE), Math.round(20 * RATE)), 51, 'le piège existe');
assert.equal(toCfa(fixed({ targetAmount: 1000, plannedMonthly: 20 })).goals[0].plannedMonthly, 13500);
for (const targetAmount of [600, 1000, 1200, 1500, 2000, 3000, 3500, 5000]) {
  for (const plannedMonthly of [20, 25, 30, 40, 50, 75, 100, 125, 150, 200, 250, 300]) {
    for (const alreadyAvailable of [0, 120, 333.33]) {
      const before = fixed({ targetAmount, plannedMonthly, alreadyAvailable });
      const after = toCfa(before).goals[0];
      assert.ok(
        monthsForMonthly(remainingAmount(after), after.plannedMonthly) <=
          monthsForMonthly(remainingAmount(before), plannedMonthly),
        `${targetAmount} € à ${plannedMonthly} € : la conversion allonge le plan`
      );
      const exact = plannedMonthly * RATE;
      assert.ok(after.plannedMonthly >= exact - 1 && after.plannedMonthly <= exact * 1.1, 'ronde, sans exagérer');
      assert.equal(after.plannedMonthly % 500, 0, 'une somme qui existe en billets et en pièces');
    }
  }
}

// Un montant fixé ne tombe jamais à zéro : le projet changerait de régime.
const minuscule = convertFinancialData(
  { goals: [fixed({ targetAmount: 100, plannedMonthly: 2 })], balanceSnapshots: [], monthlyAmount: 2 },
  1 / RATE,
  'EUR'
);
assert.equal(minuscule.goals[0].plannedMonthly, 0.01);
assert.equal(minuscule.monthlyAmount, 0.01);

// Un imprévu qui avait changé la mensualité : l'annulation compare le plan posé
// à celui du projet, puis rend celui d'avant. Les trois montants se convertissent.
const change = {
  id: 'e-1',
  type: 'withdrawal',
  amount: 100,
  date: '2026-12-20T10:00:00.000Z',
  planChange: {
    before: { targetDate: '2028-05-10T00:00:00.000Z', plannedMonthly: 150 },
    after: { targetDate: '2028-05-10T00:00:00.000Z', plannedMonthly: 20 },
  },
};
const imprevu = toCfa(
  fixed({ targetAmount: 1000, alreadyAvailable: 100, plannedMonthly: 20, contributions: [change] })
).goals[0];
assert.equal(imprevu.plannedMonthly, 13500);
assert.equal(imprevu.contributions[0].planChange.after.plannedMonthly, imprevu.plannedMonthly);
assert.equal(imprevu.contributions[0].planChange.before.plannedMonthly, 99000);
assert.equal(imprevu.contributions[0].planChange.before.targetDate, change.planChange.before.targetDate);
// Un plan d'avant sans mensualité (la date bornait) n'en reçoit pas.
const parDate = toCfa(
  fixed({ contributions: [{ ...change, planChange: { ...change.planChange, before: { targetDate: change.planChange.before.targetDate } } }] })
).goals[0];
assert.ok(!('plannedMonthly' in parDate.contributions[0].planChange.before));

// Aucun montant enregistré n'est oublié : un champ ajouté au modèle ou au
// magasin doit d'abord passer par ici.
const types = fs.readFileSync(path.join(process.cwd(), 'src/lib/types.ts'), 'utf8');
const store = fs.readFileSync(path.join(process.cwd(), 'src/lib/store.ts'), 'utf8');
const state = store.slice(store.indexOf('interface MMGState'), store.indexOf('setLocale:'));
const amountFields = [
  ...new Set([...(types + state).matchAll(/^  (\w+)\??: number;/gm)].map(([, name]) => name)),
].sort();
const notMoney = ['at', 'reminderDay', 'reminderHour'];
const money = amountFields.filter((name) => !notMoney.includes(name));
assert.deepEqual(money, [
  'alreadyAvailable',
  'amount',
  'confirmedBalance',
  'fixedCharges',
  'income',
  'monthlyAmount',
  'plannedMonthly',
  'targetAmount',
  'unallocatedAmount',
  'variableExpenses',
]);
for (const name of money) assert.ok(conversionSource.includes(name), `${name} n'est pas converti`);
// Et « Mon mois » seul suffit pour que l'écran pose la question.
const country = fs.readFileSync(path.join(process.cwd(), 'src/app/onboarding/country.tsx'), 'utf8');
assert.match(country, /Boolean\(state\.budget\) \|\| Boolean\(state\.monthlyAmount\) \|\| state\.goals\.length > 0/);

console.log('Tests change : parité CFA, taux USD, saisie manuelle et données converties.');
