import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Ce que l'écran d'ensemble lit (`overview.ts`, 26/12/2026) : total mis de
// côté, attendu par mois, ajouté ce mois-ci, l'état d'un projet en une ligne,
// les derniers gestes tous projets confondus. Modules purs, chargés avec le
// même petit résolveur que `test-split-goals.mjs`.

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const source = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const req = (spec) => load(`src/lib/${spec.replace(/^\.\//, '')}.ts`);
  new Function('exports', 'module', 'require', compiled)(mod.exports, mod, req);
  return mod.exports;
}

const {
  allGestures,
  budgetLine,
  expectedPerMonth,
  gestureChangesPlan,
  gesturesByMonth,
  gestureTitle,
  gestureUndoable,
  monthAdded,
  monthDeposits,
  monthNoted,
  monthlyLine,
  overviewStatus,
  recentGestures,
  sameMonth,
  totalSaved,
  totalWithoutGesture,
} = load('src/lib/overview.ts');

const at = (year, month, day, hour = 9) => new Date(year, month - 1, day, hour, 0, 0, 0);
// Le 26 décembre 2026 à midi ; les rappels tombent le 28.
const now = at(2026, 12, 26, 12);
const base = {
  category: 'car',
  alreadyAvailable: 0,
  targetDate: at(2028, 12, 31).toISOString(),
  reminderDay: 28,
  rhythm: 'stable',
  nextReminderAt: at(2026, 12, 28).toISOString(),
  createdAt: at(2026, 1, 1).toISOString(),
  contributions: [],
};
const deposit = (id, amount, date, extra = {}) => ({ id, type: 'deposit', amount, date: date.toISOString(), ...extra });
const withdrawal = (id, amount, date) => ({ id, type: 'withdrawal', amount, date: date.toISOString() });

// La note d'un imprévu suit le geste, une fois pour toutes ses parts (28/12/2026).
{
  const part = (id, name) => ({
    ...base,
    id,
    name,
    contributions: [{ ...withdrawal(`w-${id}`, 20, now), splitId: 'event-1', note: 'Santé' }],
  });
  const [gesture] = recentGestures([part('a', 'A'), part('b', 'B')]);
  assert.equal(gesture.note, 'Santé');
  assert.equal(gesture.parts.length, 2);
  const plain = { ...base, id: 'c', name: 'C', contributions: [withdrawal('w', 20, now)] };
  assert.equal('note' in recentGestures([plain])[0], false);
}

const voiture = {
  ...base,
  id: 'voiture',
  name: 'Voiture',
  targetAmount: 5000,
  plannedMonthly: 200,
  contributions: [
    deposit('c-a', 100, at(2026, 12, 10)),
    deposit('c-nov', 50, at(2026, 11, 30)),
    withdrawal('c-w', 20, at(2026, 12, 12)),
    deposit('c-s1', 150, at(2026, 12, 20), { splitId: 'split-1' }),
  ],
};
const voyage = {
  ...base,
  id: 'voyage',
  name: 'Prochain voyage',
  targetAmount: 5000,
  plannedMonthly: 100,
  contributions: [deposit('c-s2', 50, at(2026, 12, 20), { splitId: 'split-1' })],
};
const notee = {
  ...base,
  id: 'notee',
  name: 'Mariage',
  targetAmount: 5000,
  plannedMonthly: 200,
  nextReminderAt: at(2027, 1, 28).toISOString(),
  reminderCycles: [
    {
      id: 'cyc-dec',
      anchorAt: at(2026, 12, 28).toISOString(),
      settledAt: at(2026, 12, 20).toISOString(),
      settledByContributionId: 'c-m',
    },
  ],
  contributions: [deposit('c-m', 200, at(2026, 12, 20), { allocation: 'cycle', cycleId: 'cyc-dec' })],
};
const enDette = { ...base, id: 'en-dette', name: 'Toit', targetAmount: 5000, plannedMonthly: 200, nextReminderAt: at(2026, 11, 28).toISOString() };
const libre = {
  ...base,
  id: 'libre',
  name: 'Cadeaux',
  targetAmount: 1000,
  savingsMode: 'free',
  contributions: [deposit('c-l', 50, at(2026, 12, 10)), withdrawal('c-lw', 30, at(2026, 12, 22))],
};
const aVenir = {
  ...base,
  id: 'a-venir',
  name: 'Rentrée',
  targetAmount: 3000,
  plannedMonthly: 100,
  startDate: at(2027, 2, 1).toISOString(),
  nextReminderAt: at(2027, 2, 28).toISOString(),
};
const atteint = {
  ...base,
  id: 'atteint',
  name: 'Fini',
  targetAmount: 100,
  contributions: [deposit('c-fini', 100, at(2026, 6, 1))],
};

// --- Le mois ---------------------------------------------------------------------
assert.equal(sameMonth(at(2026, 12, 1), at(2026, 12, 31)), true);
assert.equal(sameMonth(at(2026, 12, 31), at(2027, 1, 1)), false);
assert.equal(monthDeposits(voiture, now), 250, 'décembre : 100 + 150 ; novembre et le retrait ne comptent pas');
assert.equal(monthDeposits(libre, now), 50);
assert.equal(monthDeposits(atteint, now), 0);
assert.equal(monthAdded([voiture, voyage, libre, atteint], now), 350, '250 + 50 (part du geste réparti) + 50');

// --- Le total et l'attendu du mois ------------------------------------------------------
assert.equal(totalSaved([voiture, voyage, libre, atteint]), 280 + 50 + 20 + 100);
assert.equal(expectedPerMonth([voiture, voyage], now), 300);
assert.equal(expectedPerMonth([voiture, libre, aVenir, atteint], now), 200, 'libre, pas démarré et atteint n’attendent rien');
assert.equal(expectedPerMonth([notee], now), 200, 'un mois noté attend encore le suivant');
assert.equal(expectedPerMonth([libre, atteint], now), 0);

// --- Le mois noté ----------------------------------------------------------------------
assert.equal(monthNoted(notee, now), true);
assert.equal(monthNoted(voiture, now), false);
assert.equal(monthNoted(notee, at(2027, 1, 5)), false, 'janvier n’est pas noté par décembre');

// --- L'état d'un projet, du plus pressant au plus calme -----------------------------
assert.deepEqual(overviewStatus(atteint, now), { kind: 'reached' });
assert.deepEqual(overviewStatus(aVenir, now), { kind: 'upcoming', at: aVenir.startDate });
assert.deepEqual(overviewStatus(libre, now), { kind: 'free', added: 50 });
assert.deepEqual(overviewStatus(notee, now), { kind: 'noted', added: 200 });
let status = overviewStatus(voiture, now);
assert.equal(status.kind, 'planned');
assert.equal(status.at, voiture.nextReminderAt);
assert.equal(status.due, 200);
status = overviewStatus(enDette, now);
assert.equal(status.kind, 'pending');
assert.equal(new Date(status.at).getTime(), at(2026, 11, 28).getTime(), 'le rappel passé du 28 novembre');
assert.equal(status.due, 200);
// Un rappel passé prime sur un mois noté.
const noteeAvecDette = {
  ...notee,
  reminderCycles: [{ id: 'cyc-nov', anchorAt: at(2026, 11, 28).toISOString() }, ...notee.reminderCycles],
};
assert.equal(overviewStatus(noteeAvecDette, now).kind, 'pending');

// --- Les derniers gestes --------------------------------------------------------------------
let gestures = recentGestures([voiture, voyage, libre, atteint]);
assert.deepEqual(
  gestures.map((g) => [g.key, g.kind, g.amount, g.parts.length]),
  [
    ['c-lw', 'withdrawal', 30, 1],
    ['split-1', 'deposit', 200, 2],
    ['c-w', 'withdrawal', 20, 1],
  ],
  'du plus récent au plus ancien, un geste réparti compte pour un, trois au plus'
);
assert.deepEqual(
  gestures[1].parts.map((p) => [p.goalId, p.name, p.amount]),
  [
    ['voiture', 'Voiture', 150],
    ['voyage', 'Prochain voyage', 50],
  ]
);
assert.equal(gestures[1].date, at(2026, 12, 20).toISOString());
assert.equal(recentGestures([voiture, voyage, libre, atteint], 10).length, 7, 'sept gestes en tout');
assert.deepEqual(recentGestures([voiture], 0), []);
assert.deepEqual(recentGestures([aVenir]), []);

// --- Tout l'historique (« Tout voir », annulation geste par geste) ------------------
const everyone = [voiture, voyage, libre, atteint];
const all = allGestures(everyone);
assert.deepEqual(
  all.map((g) => g.key),
  ['c-lw', 'split-1', 'c-w', 'c-a', 'c-l', 'c-nov', 'c-fini'],
  'tous les gestes, sans limite, du plus récent au plus ancien'
);
assert.deepEqual(
  allGestures(everyone, 'voyage').map((g) => [g.key, g.parts.length]),
  [['split-1', 2]],
  'filtré sur un projet : les gestes qui le servent, toutes parts comprises'
);
assert.deepEqual(allGestures(everyone, 'inconnu'), []);
assert.deepEqual(
  gesturesByMonth(all).map((m) => [m.key, m.gestures.length]),
  [['2026-12', 5], ['2026-11', 1], ['2026-06', 1]],
  'regroupés par mois, dans l’ordre reçu'
);
assert.equal(gesturesByMonth(all)[0].date, all[0].date);
assert.deepEqual(gesturesByMonth([]), []);
assert.equal(gestureTitle(all[0]), 'Imprévu');
assert.equal(gestureTitle(all[1]), 'Versement réparti');
assert.equal(gestureTitle(all[3]), 'Versement');
// Annulable tant qu'aucun solde réel confirmé depuis ne l'a absorbé.
assert.equal(gestureUndoable(everyone, all[1]), true, 'aucun solde confirmé : tout s’annule');
const confirmeeLe21 = { ...voiture, confirmedBalance: 500, balanceConfirmedAt: at(2026, 12, 21).toISOString() };
assert.equal(gestureUndoable([confirmeeLe21, voyage], all[1]), false, 'une part absorbée bloque tout le geste réparti');
assert.equal(gestureUndoable([confirmeeLe21], all[2]), false, 'l’imprévu du 12 est d’avant le 21');
const confirmeeLe11 = { ...voiture, confirmedBalance: 500, balanceConfirmedAt: at(2026, 12, 11).toISOString() };
assert.equal(gestureUndoable([confirmeeLe11], all[2]), true, 'l’imprévu du 12 est d’après le 11');
assert.equal(gestureUndoable([confirmeeLe11], all[3]), false, 'le versement du 10 est d’avant le 11');
// Le total que dirait « Annuler » : le vrai, recalculé sans le geste.
assert.equal(totalSaved(everyone), 450);
assert.equal(totalWithoutGesture(everyone, 'split-1'), 250, 'sans le geste réparti : 150 + 50 en moins');
assert.equal(totalWithoutGesture(everyone, 'c-lw'), 480, 'sans l’imprévu de 30 : 30 en plus');
assert.equal(totalWithoutGesture(everyone, 'inconnu'), 450);
const videApres = { ...libre, contributions: [withdrawal('c-only', 30, at(2026, 12, 22))] };
assert.equal(totalWithoutGesture([videApres], 'c-only'), 0, 'un projet ne descend jamais sous zéro');
// Un imprévu qui a changé un régime : le dialogue d'annulation dit que les rythmes reviennent.
assert.equal(gestureChangesPlan(everyone, 'split-1'), false, 'aucun geste n’a changé de régime');
assert.equal(gestureChangesPlan(everyone, 'c-lw'), false);
const planChange = {
  before: { targetDate: voiture.targetDate },
  after: { targetDate: at(2028, 4, 2).toISOString(), plannedMonthly: 139 },
};
const regimeChange = {
  ...voiture,
  contributions: [
    ...voiture.contributions,
    { ...withdrawal('c-regime', 20, at(2026, 12, 23)), splitId: 'event-9', planChange },
  ],
};
assert.equal(gestureChangesPlan([regimeChange, voyage], 'event-9'), true, 'par le splitId du geste');
assert.equal(gestureChangesPlan([{ ...regimeChange, contributions: [{ ...withdrawal('c-seul', 20, at(2026, 12, 23)), planChange }] }], 'c-seul'), true, 'par l’identifiant d’une ligne seule');
assert.equal(gestureChangesPlan([regimeChange, voyage], 'split-1'), false, 'les autres gestes ne sont pas touchés');

// --- La ligne budget du bandeau ---------------------------------------------------------
// Mesurée contre la capacité prudente, celle du diagnostic et de l'écran du budget.
const { prudentCapacity } = load('src/lib/plan.ts');
const large = { income: 2000, fixedCharges: 500, variableExpenses: 400 };
assert.equal(prudentCapacity(large), 880, 'reste à vivre 1 100, moins la marge de sécurité');
assert.equal(budgetLine([voiture, voyage], undefined, now), null, 'sans budget, rien');
assert.equal(budgetLine([libre, atteint], large, now), null, 'sans mensualité attendue, rien');
assert.deepEqual(budgetLine([voiture, voyage], large, now), { kind: 'margin', amount: 580 }, '880 − 300');
const serre = { income: 400, fixedCharges: 50, variableExpenses: 50 };
assert.equal(prudentCapacity(serre), 240);
assert.deepEqual(budgetLine([voiture, voyage], serre, now), { kind: 'over', amount: 60 }, '300 − 240');
const pile = { ...voiture, plannedMonthly: prudentCapacity(large) };
assert.deepEqual(budgetLine([pile], large, now), { kind: 'exact' });
assert.deepEqual(budgetLine([voiture, aVenir, atteint], large, now), { kind: 'margin', amount: 680 }, 'pas démarré et atteint n’attendent rien');

// --- Mon mois (D7) ------------------------------------------------------------------------
// Le montant de la personne face à ce que ses projets attendent (300 ici) ; rien
// sans montant, et « idle » quand aucun projet n'attend de mensualité.
assert.equal(monthlyLine([voiture, voyage], undefined, now), null);
assert.equal(monthlyLine([voiture, voyage], 0, now), null);
assert.deepEqual(monthlyLine([voiture, voyage], 350, now), { kind: 'margin', monthly: 350, amount: 50 });
assert.deepEqual(monthlyLine([voiture, voyage], 300, now), { kind: 'exact', monthly: 300 });
assert.deepEqual(monthlyLine([voiture, voyage], 280, now), { kind: 'over', monthly: 280, amount: 20 });
assert.deepEqual(monthlyLine([libre, atteint], 100, now), { kind: 'idle', monthly: 100 });
assert.deepEqual(monthlyLine([], 100, now), { kind: 'idle', monthly: 100 });

// --- Les lignes de « Mon budget » : une par projet, derrière le total attendu ------
// Mêmes règles que `expectedPerMonth` : la somme des lignes chiffrées est le total.
const { monthlyRows } = load('src/lib/overview.ts');
const rows = monthlyRows([voiture, voyage, libre, atteint, aVenir], now);
assert.deepEqual(
  rows.map((row) => row.kind),
  ['expected', 'expected', 'free', 'reached', 'upcoming']
);
assert.deepEqual(
  rows.map((row) => row.name),
  [voiture.name, voyage.name, libre.name, atteint.name, aVenir.name]
);
assert.equal(rows[0].amount, 200);
assert.equal(rows[1].amount, 100);
assert.equal(rows[4].at, aVenir.startDate);
assert.equal(
  rows.reduce((sum, row) => sum + (row.kind === 'expected' ? row.amount : 0), 0),
  expectedPerMonth([voiture, voyage, libre, atteint, aVenir], now)
);
assert.deepEqual(monthlyRows([], now), []);

console.log('Tests écran d’ensemble : mois, total, attendu, mois noté, états, derniers gestes, historique complet, changement de régime, ligne budget et Mon mois validés.');
