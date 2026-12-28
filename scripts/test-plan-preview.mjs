import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le plan annoncé à la création est celui que la fiche demande ensuite.
// Constaté le 28/12/2026 : 600 € annoncés à 85,72 € par mois sur 7 mois, puis
// 100 € demandés sur la fiche. Le formulaire comptait les mois du calendrier, la
// fiche les rappels qui tombent avant la date cible : dans près d'un cas sur deux
// (date choisie au calendrier), un mois de trop, donc un montant annoncé trop bas.

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const compiled = ts.transpileModule(fs.readFileSync(path.join(process.cwd(), file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const req = (spec) => load(`src/lib/${spec.replace(/^\.\//, '')}.ts`);
  new Function('exports', 'module', 'require', compiled)(mod.exports, mod, req);
  return mod.exports;
}
const { nextReminderAfter, plannedAmounts, scheduledMonths, upcomingSchedule } =
  load('src/lib/plan.ts');

/** Ce que le formulaire annonce, et ce que la fiche affiche juste après la création. */
function compare({ now, start, reminderDay, target, amount = 600, currency = 'EUR', rhythm = 'stable' }) {
  const reference = start ?? now;
  const first = nextReminderAfter(reference, reminderDay);
  if (target <= reference || first > target) return null;
  const announced = plannedAmounts(amount, scheduledMonths(first, target), rhythm, currency);
  const goal = {
    id: 'g',
    name: 'Projet',
    category: 'other',
    targetAmount: amount,
    alreadyAvailable: 0,
    targetDate: target.toISOString(),
    reminderDay,
    rhythm,
    savingsMode: 'guided',
    startDate: start?.toISOString(),
    nextReminderAt: first.toISOString(),
    createdAt: now.toISOString(),
    contributions: [],
  };
  const real = upcomingSchedule(goal, now, 600, currency).map((row) => row.amount);
  return { announced, real };
}
const monthsLater = (from, months) => {
  const date = new Date(from);
  date.setMonth(date.getMonth() + months);
  if (date.getDate() !== from.getDate()) date.setDate(0);
  return date;
};

// --- Le cas vu à l'écran : créé à 2 h du matin, rappel le jour même -------------------
const seen = compare({
  now: new Date(2026, 11, 28, 2, 5),
  reminderDay: 28,
  target: new Date(2027, 5, 28, 2, 5),
});
assert.deepEqual(seen.announced, [100, 100, 100, 100, 100, 100]);
assert.deepEqual(seen.announced, seen.real);

// Une date au milieu du mois, un rappel à la fin : le rappel de ce mois-là arrive
// trop tard, il ne compte pas.
const calendar = compare({
  now: new Date(2026, 11, 28, 15, 5),
  reminderDay: 28,
  target: new Date(2027, 5, 10),
});
assert.equal(calendar.announced.length, 5);
assert.deepEqual(calendar.announced, calendar.real);

// --- Toutes les façons de créer un projet ---------------------------------------------
let cases = 0;
const check = (input) => {
  const result = compare(input);
  if (!result) return;
  cases += 1;
  assert.deepEqual(result.announced, result.real, JSON.stringify(input));
};
for (let day = 0; day < 365; day += 9) {
  for (const hour of [0, 8, 9, 15, 23]) {
    const now = new Date(2026, 11, 28 + day, hour, 5);
    for (const reminderDay of [1, 5, 10, 15, 20, 25, 28, Math.min(28, now.getDate())]) {
      for (const months of [3, 6, 12, 24]) check({ now, reminderDay, target: monthsLater(now, months) });
      for (const days of [35, 64, 100, 181, 300]) {
        const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
        check({ now, reminderDay, target });
        // Démarrage plus tard : tout se compte à partir de cette date-là.
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 20);
        check({ now, start, reminderDay, target });
      }
    }
  }
}
assert.ok(cases > 10000, `${cases} cas comparés`);
for (const rhythm of ['stable', 'progressive', 'regressive']) {
  for (const currency of ['EUR', 'XAF']) {
    check({
      now: new Date(2026, 11, 28, 15, 5),
      reminderDay: 25,
      target: new Date(2027, 7, 12),
      amount: currency === 'XAF' ? 300000 : 600,
      currency,
      rhythm,
    });
  }
}

// Même quand aucun rappel ne tient avant la date, il y a au moins un versement.
assert.equal(scheduledMonths(new Date(2027, 0, 28, 9), new Date(2027, 0, 10)), 1);

console.log(`Plan annoncé = plan réel : ${cases} créations comparées.`);
