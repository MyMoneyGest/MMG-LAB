import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Les montants que l'app PROPOSE sont ronds en francs CFA (Patrick, 27/12/2026) :
// « c'est pas objectif de se dire que quelqu'un va mettre de côté 152 francs ».
// Une somme SAISIE, elle, n'est jamais arrondie : un solde de mobile money
// tombe où il veut.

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
const { proposalStep, roundProposal } = load('src/lib/currency.ts');
const {
  buildRebalanceProposalForCapacity,
  peakScheduledAmount,
  plannedAmounts,
  remainingAmount,
  suggestedAmount,
  upcomingSchedule,
} = load('src/lib/plan.ts');
const { expectedPerMonth, monthlyRows, overviewStatus } = load('src/lib/overview.ts');
const { withdrawalEffect, previewWithdrawal } = load('src/lib/withdraw-goals.ts');
const sum = (list) => Math.round(list.reduce((a, b) => a + b, 0) * 100) / 100;

// --- L'exemple de Patrick -----------------------------------------------------------------------
assert.deepEqual(plannedAmounts(150000, 11, 'stable', 'XAF'), [
  14000, 14000, 14000, 13500, 13500, 13500, 13500, 13500, 13500, 13500, 13500,
]);
assert.deepEqual(plannedAmounts(150000, 12, 'stable', 'XAF'), Array(12).fill(12500));
assert.equal(plannedAmounts(150000, 130, 'stable', 'XAF')[0], 1200, 'plus de 1 153 francs');

// --- L'euro et la précision d'avant ne bougent pas --------------------------------------------
for (const rhythm of ['stable', 'progressive', 'regressive']) {
  for (const [total, months] of [[3500, 18], [1000, 7], [99.99, 4], [2400, 26]]) {
    assert.deepEqual(plannedAmounts(total, months, rhythm, 'EUR'), plannedAmounts(total, months, rhythm));
  }
}
assert.equal(proposalStep(112.31, 'EUR'), 0.01);
assert.equal(roundProposal(20, 'EUR', 'up'), 20, 'les flottants n’ajoutent pas un centime');

// --- Pour tous les plans : ronds, exacts, jamais vides ----------------------------------------
for (const code of ['XAF', 'XOF']) {
  for (const rhythm of ['stable', 'progressive', 'regressive']) {
    for (const total of [1200, 9999, 30000, 75000, 150000, 150350, 655957, 2000000, 12345678, 90000000]) {
      for (const months of [1, 2, 3, 5, 7, 8, 11, 12, 18, 24, 36, 60, 120]) {
        const where = `${total} en ${months} mois, ${rhythm}`;
        const step = proposalStep(total / months, code);
        const amounts = plannedAmounts(total, months, rhythm, code);
        assert.equal(amounts.length, months, where);
        assert.equal(sum(amounts), total, `${where} : la somme reste exacte`);
        assert.ok(amounts.every((amount) => amount > 0), `${where} : aucun mois vide`);
        assert.ok(amounts.slice(0, -1).every((amount) => amount % step === 0), `${where} : ronds avant le dernier`);
        if (rhythm === 'stable') {
          assert.ok(Math.max(...amounts) - total / months < step, `${where} : à une unité du compte exact`);
        }
      }
    }
  }
}

// --- La suite annoncée est celle que la personne vivra -----------------------------------------
// Après chaque versement au montant proposé, l'app recalcule : elle doit retomber
// sur la ligne suivante de l'échéancier, pas sur un autre chiffre.
for (const [total, months] of [[150000, 11], [500000, 7], [2000000, 18], [75000, 8], [655957, 24], [30000, 12]]) {
  const announced = plannedAmounts(total, months, 'stable', 'XAF');
  let left = total;
  announced.forEach((amount, index) => {
    assert.equal(plannedAmounts(left, months - index, 'stable', 'XAF')[0], amount, `${total} en ${months}, mois ${index + 1}`);
    left -= amount;
  });
  assert.equal(left, 0);
}

// --- Une vraie somme saisie reste ce qu'elle est ------------------------------------------------
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const now = at(2026, 12, 27);
const goal = {
  id: 'g', name: 'Moto', category: 'other', targetAmount: 150000, alreadyAvailable: 0,
  targetDate: at(2027, 11, 5).toISOString(), reminderDay: 5, createdAt: at(2026, 12, 1).toISOString(),
  nextReminderAt: at(2027, 1, 5, 9).toISOString(), contributions: [],
};
const verse = { ...goal, contributions: [{ id: 'c', type: 'deposit', amount: 13637, date: at(2026, 12, 20).toISOString() }] };
assert.equal(remainingAmount(verse), 136363, 'le versement noté n’est pas arrondi');
const rows = upcomingSchedule(verse, now, 600, 'XAF').map((row) => row.amount);
assert.ok(rows.slice(0, -1).every((amount) => amount % 500 === 0));
assert.equal(sum(rows), 136363, 'le dernier versement est ce qui reste vraiment');

// --- Les écrans et le rappel disent le même chiffre --------------------------------------------
const suggested = suggestedAmount(goal, now, 'XAF');
assert.equal(suggested, 14000);
assert.equal(overviewStatus(goal, now, 'XAF').due, suggested);
assert.equal(expectedPerMonth([goal], now, 'XAF'), suggested);
assert.equal(monthlyRows([goal], now, 'XAF')[0].amount, suggested);
assert.equal(peakScheduledAmount(goal, now, 'XAF'), suggested);

// --- Imprévu : les mensualités d'après sont rondes aussi --------------------------------------
const epargne = { ...goal, targetAmount: 600000, alreadyAvailable: 100000 };
const effect = withdrawalEffect(epargne, 31700, now, undefined, 'XAF');
assert.equal(effect.monthlyBefore % 1000, 0);
assert.equal(effect.monthlyAfter % 1000, 0);
const line = previewWithdrawal([epargne], 31700, {}, 'XAF', now).lines[0];
assert.equal(line.part, 31700, 'la somme prise est celle de la personne');
assert.deepEqual(line.effect, effect, 'le même chiffre sur l’aperçu et sur le réglage');

// --- Répartir un versement ou un imprévu : des parts rondes, le même total --------------------
const { roundShares } = load('src/lib/split.ts');
const { previewSplit } = load('src/lib/split-goals.ts');
const share = (part, extra = {}) => ({ part, cap: 10_000_000, locked: false, ...extra });
assert.deepEqual(roundShares([share(24463), share(110537)], 1000), [24000, 111000]);
assert.deepEqual(roundShares([share(24463), share(110537)], 1), [24463, 110537], 'euro : rien ne change');
assert.deepEqual(roundShares([share(24463, { locked: true }), share(110537)], 1000), [24463, 110537], 'une part fixée reste');
assert.deepEqual(roundShares([share(7343, { cap: 7343 }), share(42657)], 500), [7343, 42657], 'la part qui finit un projet reste');
assert.deepEqual(roundShares([share(13636, { due: 13636 }), share(36864)], 500), [13636, 36864], 'une échéance couverte le reste');
// Au hasard, mais toujours le même : somme, plafonds et échéances tiennent.
let seed = 7;
const random = (max) => ((seed = (seed * 16807) % 2147483647) % max);
for (let round = 0; round < 3000; round += 1) {
  const list = Array.from({ length: 1 + random(5) }, () => {
    const cap = 1 + random(400000);
    const part = random(cap + 1);
    return { part, cap, locked: random(5) === 0, due: random(2) ? random(part + 1) : 0 };
  });
  const unit = [5, 25, 50, 100, 500, 1000, 5000][random(7)];
  const out = roundShares(list, unit);
  assert.equal(sum(out), sum(list.map((item) => item.part)), 'le total ne bouge pas');
  out.forEach((part, i) => {
    assert.ok(part >= 0 && part <= list[i].cap, 'jamais plus que le plafond');
    if (list[i].locked) assert.equal(part, list[i].part);
    if (list[i].part >= list[i].due) assert.ok(part >= list[i].due, 'une échéance couverte le reste');
  });
}
const maison = { ...goal, id: 'm', targetAmount: 1574297, targetDate: at(2029, 2, 5).toISOString() };
const vacances = { ...goal, id: 'v', targetAmount: 655957, plannedMonthly: 13500 };
for (const total of [135000, 100000, 1000, 74500]) {
  const parts = previewSplit([maison, vacances], total, {}, 'XAF', now).lines.map((row) => row.part);
  assert.equal(sum(parts), total);
  assert.ok(parts.every((part) => part % 50 === 0), `${total} : ${parts}`);
}
const pris = previewWithdrawal(
  [{ ...maison, alreadyAvailable: 337000 }, { ...vacances, alreadyAvailable: 91000 }], 40000, {}, 'XAF', now
).lines.map((row) => row.part);
assert.equal(sum(pris), 40000);
assert.ok(pris.every((part) => part % 500 === 0), `${pris}`);

// --- Réajustement : des mensualités rondes, sans dépasser la capacité -------------------------
const fixe = { ...goal, id: 'f', targetAmount: 900000, plannedMonthly: 45000 };
for (const capacity of [40000, 57321, 98765, 152343]) {
  const proposal = buildRebalanceProposalForCapacity([epargne, fixe], capacity, now, 'XAF');
  assert.ok(proposal.possible, `${capacity} : une proposition existe`);
  const total = sum(proposal.goals.map((item) => item.proposedMonthly));
  assert.ok(total <= capacity + 0.02, `${capacity} : ${total} dépasse`);
  for (const item of proposal.goals) assert.equal(item.proposedMonthly % 500, 0, `${capacity} : ${item.proposedMonthly}`);
}

console.log('Tests montants ronds : FCFA par unités, euro inchangé, somme exacte, suite annoncée tenue.');
