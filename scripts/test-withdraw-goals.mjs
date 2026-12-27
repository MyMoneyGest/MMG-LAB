import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le pont entre les projets et le moteur pour un imprévu (lot F, 26/12/2026).
// `withdraw-goals.ts` dépend de `plan.ts`, `split.ts` et `currency.ts` : on
// charge ces modules purs avec un petit résolveur, sans rien simuler.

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
  afterWithdrawal,
  choiceOffered,
  defaultChoice,
  planChangeFor,
  previewWithdrawal,
  recentBalanceConfirmation,
  withdrawCandidates,
  withdrawCapacity,
  withdrawExplanation,
  withdrawPresets,
  withdrawalEffect,
} = load('src/lib/withdraw-goals.ts');
const { projectedEndDate, suggestedAmount } = load('src/lib/plan.ts');
const { normalizeMoney } = load('src/lib/currency.ts');

const at = (year, month, day, hour = 9) => new Date(year, month - 1, day, hour, 0, 0, 0);
// Le 2 décembre 2026 à midi ; les rappels tombent le 28.
const now = at(2026, 12, 2, 12);
const deposit = (id, amount, when = at(2026, 11, 28)) => ({
  id,
  type: 'deposit',
  amount,
  date: when.toISOString(),
});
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
// Montant fixé : 200 par mois, 1 000 de côté.
const voiture = {
  ...base,
  id: 'voiture',
  name: 'Voiture',
  targetAmount: 5000,
  plannedMonthly: 200,
  contributions: [deposit('c-v', 1000)],
};
// Classique : la date borne, 500 de côté.
const voyage = { ...base, id: 'voyage', name: 'Prochain voyage', targetAmount: 5000, contributions: [deposit('c-y', 500)] };
const libre = {
  ...base,
  id: 'libre',
  name: 'Cadeaux',
  targetAmount: 1000,
  savingsMode: 'free',
  contributions: [deposit('c-l', 300)],
};
const vide = { ...base, id: 'vide', name: 'Rien de côté', targetAmount: 1000 };
// Atteint, et même au-delà : 150 pour 100.
const atteint = { ...base, id: 'atteint', name: 'Fini', targetAmount: 100, contributions: [deposit('c-f', 150, at(2026, 6, 1))] };
// Classique, financé, dont la date cible est passée.
const enRetard = {
  ...base,
  id: 'en-retard',
  name: 'Déjà passé',
  targetAmount: 1000,
  targetDate: at(2026, 6, 30).toISOString(),
  contributions: [deposit('c-r', 1000, at(2026, 5, 1))],
};

const byId = (preview, id) => preview.lines.find((line) => line.goalId === id);
const sumParts = (preview) => preview.lines.reduce((sum, line) => sum + line.part, 0);
const afterPart = (goal, part) => ({
  ...goal,
  contributions: [...goal.contributions, { id: 'x', type: 'withdrawal', amount: part, date: now.toISOString() }],
});

// --- Candidats -----------------------------------------------------------------
assert.deepEqual(withdrawCandidates([voiture, voyage, libre, vide, atteint]).map((g) => g.id), [
  'voiture',
  'voyage',
  'libre',
  'atteint',
]);
assert.equal(withdrawCapacity([voiture, voyage, libre, vide, atteint]), 1950);
assert.deepEqual(withdrawPresets('EUR'), [20, 50, 100, 200]);
assert.deepEqual(withdrawPresets('XAF'), [5000, 10000, 20000, 50000]);
assert.deepEqual(withdrawPresets('XOF'), withdrawPresets('XAF'));

// --- Au prorata de ce qui est de côté ----------------------------------------------
let p = previewWithdrawal([voiture, voyage], 300, {}, 'EUR', now);
assert.equal(p.problem, null);
assert.equal(p.total, 300);
assert.equal(p.capacity, 1500);
assert.deepEqual(p.lines.map((l) => [l.goalId, l.saved, l.part, l.after, l.locked]), [
  ['voiture', 1000, 200, 800, false],
  ['voyage', 500, 100, 400, false],
]);
assert.deepEqual(p.lines.map((l) => l.percent), [66.67, 33.33], 'les parts font 100 ensemble');
assert.equal(sumParts(p), 300);

// --- Parts fixées ------------------------------------------------------------------
// Une somme sur un projet : l'autre prend le reste.
p = previewWithdrawal([voiture, voyage], 300, { voyage: 250 }, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.part, l.locked]), [[50, false], [250, true]]);
// Préserver un projet (0) : tout sur l'autre, et rien ne lui arrive.
p = previewWithdrawal([voiture, voyage], 300, { voyage: 0 }, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.part, l.after]), [[300, 700], [0, 500]]);
assert.deepEqual(byId(p, 'voyage').effect, { kind: 'none' });
// Une part fixée au-delà de ce qui est de côté est ramenée à ce qui l'est.
p = previewWithdrawal([voiture, voyage], 1000, { voyage: 900 }, 'EUR', now);
assert.deepEqual(p.lines.map((l) => l.part), [500, 500]);

// --- Quand ça ne passe pas -----------------------------------------------------------
p = previewWithdrawal([voiture, voyage], 0, {}, 'EUR', now);
assert.equal(p.problem, 'nothing');
p = previewWithdrawal([vide], 100, {}, 'EUR', now);
assert.equal(p.problem, 'nothing');
assert.deepEqual(p.lines, []);
p = previewWithdrawal([voiture, voyage], 2000, {}, 'EUR', now);
assert.equal(p.problem, 'too_much');
assert.deepEqual(p.lines.map((l) => [l.part, l.effect.kind]), [[0, 'none'], [0, 'none']], 'rien n’est réparti tant que ça ne passe pas');
p = previewWithdrawal([voiture, voyage], 300, { voiture: 400 }, 'EUR', now);
assert.equal(p.problem, 'locks_exceed');
p = previewWithdrawal([voiture, voyage], 300, { voiture: 100, voyage: 100 }, 'EUR', now);
assert.equal(p.problem, 'unallocated');
p = previewWithdrawal([voiture, voyage], 300, { voiture: 0, voyage: 100 }, 'EUR', now);
assert.equal(p.problem, 'unallocated');

// --- Devise sans centimes ----------------------------------------------------------------
const voitureCfa = { ...voiture, targetAmount: 900000, plannedMonthly: 15000, contributions: [deposit('c-v', 100000)] };
const voyageCfa = { ...voyage, targetAmount: 600000, contributions: [deposit('c-y', 50000)] };
p = previewWithdrawal([voitureCfa, voyageCfa], 30001, {}, 'XAF', now);
assert.deepEqual(p.lines.map((l) => l.part), [20001, 10000], 'le franc n’a pas de centimes : l’unité impaire va au plus gros solde');
assert.ok(p.lines.every((l) => Number.isInteger(l.part) && Number.isInteger(l.after)));
assert.equal(sumParts(p), 30001);

// --- L'effet sur le rythme, selon le régime (D3) ---------------------------------------------
// Montant fixé : le montant tient, la date d'arrivée recule.
p = previewWithdrawal([voiture, voyage], 300, {}, 'EUR', now);
const fixe = byId(p, 'voiture').effect;
assert.equal(fixe.kind, 'fixed');
assert.equal(fixe.monthly, 200);
assert.equal(fixe.reopened, false);
assert.equal(fixe.endBefore, projectedEndDate(voiture, now).toISOString());
assert.equal(fixe.endAfter, projectedEndDate(afterPart(voiture, 200), now).toISOString());
assert.ok(new Date(fixe.endAfter) > new Date(fixe.endBefore), 'la date recule');
// Classique : la date tient, la mensualité monte.
const classique = byId(p, 'voyage').effect;
assert.equal(classique.kind, 'classic');
assert.equal(classique.end, voyage.targetDate);
assert.equal(classique.monthlyBefore, suggestedAmount(voyage, now));
assert.equal(classique.monthlyAfter, suggestedAmount(afterPart(voyage, 100), now));
assert.ok(classique.monthlyAfter > classique.monthlyBefore, 'la mensualité monte');
assert.equal(classique.reopened, false);
// Libre : rien à ajuster.
p = previewWithdrawal([libre], 100, {}, 'EUR', now);
assert.deepEqual(byId(p, 'libre').effect, { kind: 'free' });
// Atteint et au-delà : l'objectif tient encore.
assert.deepEqual(withdrawalEffect(atteint, 30, now), { kind: 'reached' });
// Atteint, mais plus après la part : le projet rouvre, et ses rappels reviennent.
const rouvert = withdrawalEffect(atteint, 100, now);
assert.equal(rouvert.kind, 'classic');
assert.equal(rouvert.reopened, true);
// Classique dont la date cible est passée : plus d'échéancier, à ajuster.
assert.deepEqual(withdrawalEffect(enRetard, 200, now), { kind: 'past_due', remaining: 200, reopened: true });
// La date cible dans le mois en cours, même passée de quelques jours, garde son échéancier.
assert.equal(withdrawalEffect({ ...voyage, targetDate: at(2026, 12, 1).toISOString() }, 100, now).kind, 'classic');
// Une part nulle ne fait rien.
assert.deepEqual(withdrawalEffect(voiture, 0, now), { kind: 'none' });

// --- Changer de régime à un toucher (suite de D3) -------------------------------------------------
// Le réglage proposé en premier est celui du régime ; libre : rien à régler.
assert.deepEqual(defaultChoice(voiture), { mode: 'keep_monthly' });
assert.deepEqual(defaultChoice(voyage), { mode: 'keep_date' });
assert.equal(defaultChoice(libre), null);
assert.equal(choiceOffered(voiture, 200, now), true);
assert.equal(choiceOffered(voyage, 100, now), true);
assert.equal(choiceOffered(libre, 100, now), false);
assert.equal(choiceOffered(atteint, 30, now), false, 'toujours atteint : rien à régler');
assert.equal(choiceOffered(enRetard, 200, now), false, 'date passée : la fiche d’abord');
// Le réglage du régime ne change rien au projet.
assert.equal(planChangeFor(voiture, 200, { mode: 'keep_monthly' }, now), null);
assert.equal(planChangeFor(voyage, 100, { mode: 'keep_date' }, now), null);
assert.equal(planChangeFor(libre, 100, { mode: 'keep_monthly' }, now), null);
assert.equal(planChangeFor(atteint, 30, { mode: 'keep_date' }, now), null);
assert.equal(planChangeFor(voiture, 200, { mode: 'custom', monthly: 200 }, now), null, 'le même montant fixé');
assert.equal(planChangeFor(voiture, 200, { mode: 'custom', monthly: 0 }, now), null);
assert.deepEqual(withdrawalEffect(voiture, 200, now, { mode: 'keep_monthly' }), withdrawalEffect(voiture, 200, now));
// Montant fixé, « Garder la date » : la date promise devient la cible, plus de montant fixé.
const keepDate = planChangeFor(voiture, 200, { mode: 'keep_date' }, now);
assert.deepEqual(keepDate, { targetDate: projectedEndDate(voiture, now).toISOString() });
let eff = withdrawalEffect(voiture, 200, now, { mode: 'keep_date' });
assert.equal(eff.kind, 'classic');
assert.equal(eff.monthlyBefore, 200);
assert.equal(eff.end, keepDate.targetDate);
assert.ok(eff.monthlyAfter > 200, 'la mensualité monte pour tenir la date');
const voitureClassique = { ...afterPart(voiture, 200), targetDate: keepDate.targetDate, plannedMonthly: undefined };
assert.equal(eff.monthlyAfter, suggestedAmount(voitureClassique, now));
// Classique, « Garder la mensualité » : la mensualité du moment devient le montant fixé, la date recule.
const keepMonthly = planChangeFor(voyage, 100, { mode: 'keep_monthly' }, now);
assert.equal(keepMonthly.plannedMonthly, normalizeMoney(suggestedAmount(voyage, now), 'EUR'));
const voyageFixe = { ...afterPart(voyage, 100), plannedMonthly: keepMonthly.plannedMonthly };
assert.equal(keepMonthly.targetDate, projectedEndDate(voyageFixe, now).toISOString());
assert.ok(new Date(keepMonthly.targetDate) > new Date(voyage.targetDate), 'la date recule');
eff = withdrawalEffect(voyage, 100, now, { mode: 'keep_monthly' });
assert.equal(eff.kind, 'fixed');
assert.equal(eff.monthly, keepMonthly.plannedMonthly);
assert.equal(eff.monthlyBefore, keepMonthly.plannedMonthly, 'le même montant : la ligne ne dira pas de flèche');
assert.equal(eff.endBefore, voyage.targetDate);
assert.equal(eff.endAfter, keepMonthly.targetDate);
// Un autre montant : montant fixé à ce montant, d'où qu'on parte.
const autre = planChangeFor(voyage, 100, { mode: 'custom', monthly: 300 }, now);
assert.equal(autre.plannedMonthly, 300);
eff = withdrawalEffect(voyage, 100, now, { mode: 'custom', monthly: 300 });
assert.equal(eff.kind, 'fixed');
assert.equal(eff.monthly, 300);
assert.equal(eff.monthlyBefore, normalizeMoney(suggestedAmount(voyage, now), 'EUR'));
// Le montant fixé s'écrit dans la devise : en FCFA, pas de centimes (vu dans le simulateur : 138,64).
const enFcfa = planChangeFor(voyage, 100, { mode: 'keep_monthly' }, now, 'XOF');
assert.ok(Number.isInteger(enFcfa.plannedMonthly), 'FCFA : un entier');
assert.equal(enFcfa.plannedMonthly, suggestedAmount(voyage, now, 'XOF'), 'le montant rond déjà affiché');
assert.equal(enFcfa.plannedMonthly % 50, 0);
const effFcfa = withdrawalEffect(voyage, 100, now, { mode: 'keep_monthly' }, 'XOF');
assert.equal(effFcfa.monthlyBefore, effFcfa.monthly, 'arrondi des deux côtés : pas de flèche');
assert.equal(planChangeFor(voyage, 100, { mode: 'custom', monthly: 0.4 }, now, 'XOF'), null, 'arrondi à zéro : rien');
const moins = withdrawalEffect(voiture, 200, now, { mode: 'custom', monthly: 100 });
assert.equal(moins.monthlyBefore, 200);
assert.equal(moins.monthly, 100);
assert.ok(new Date(moins.endAfter) > new Date(withdrawalEffect(voiture, 200, now).endAfter), 'à 100 au lieu de 200, la date recule davantage');
// Le projet simulé après la part sert à tout cela.
assert.equal(afterWithdrawal(voyage, 100, now).contributions.at(-1).amount, 100);

// --- D4 : un solde réel confirmé il y a peu -------------------------------------------------------
const confirmee = {
  ...voiture,
  confirmedBalance: 1000,
  balanceConfirmedAt: at(2026, 12, 1, 12).toISOString(),
};
p = previewWithdrawal([confirmee, voyage], 300, {}, 'EUR', now);
assert.equal(recentBalanceConfirmation([confirmee, voyage], p.lines, now), confirmee.balanceConfirmedAt);
// Trop ancien : rien à dire.
const ancienne = { ...confirmee, balanceConfirmedAt: at(2026, 11, 20).toISOString() };
p = previewWithdrawal([ancienne, voyage], 300, {}, 'EUR', now);
assert.equal(recentBalanceConfirmation([ancienne, voyage], p.lines, now), null);
// Projet préservé : sa confirmation ne compte pas.
p = previewWithdrawal([confirmee, voyage], 300, { voiture: 0 }, 'EUR', now);
assert.equal(recentBalanceConfirmation([confirmee, voyage], p.lines, now), null);

// --- Les phrases ----------------------------------------------------------------------------------
assert.equal(withdrawExplanation(false), 'Les parts suivent ce que chaque projet a de côté. Décoche un projet pour le préserver.');
assert.equal(withdrawExplanation(true), 'Indique une somme par projet, ou « Tout ici » pour tout prendre sur un seul.');

// --- La somme des parts fait toujours le total, jamais plus que ce qui est de côté --------------------
let seed = 26122026;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
for (let i = 0; i < 300; i += 1) {
  const goals = [voiture, voyage, libre, atteint].filter(() => rand() > 0.3);
  if (!goals.length) continue;
  const total = Math.round(rand() * 2500 * 100) / 100;
  const locks = {};
  if (rand() > 0.6) locks[goals[0].id] = Math.round(rand() * 200);
  const preview = previewWithdrawal(goals, total, locks, 'EUR', now);
  if (preview.problem) continue;
  assert.equal(Math.round(sumParts(preview) * 100), Math.round(total * 100), `scénario ${i}`);
  const percent = preview.lines.reduce((sum, line) => sum + line.percent, 0);
  assert.ok(Math.abs(percent - 100) < 0.02, `scénario ${i} : les parts font 100 ensemble`);
  for (const line of preview.lines) {
    assert.ok(line.part >= 0 && line.part <= line.saved + 1e-9, `scénario ${i} : part dans les bornes`);
    assert.equal(Math.round((line.saved - line.part) * 100), Math.round(line.after * 100), `scénario ${i} : le reste`);
    assert.equal(line.part > 0, line.effect.kind !== 'none', `scénario ${i} : un effet par part qui part`);
  }
}

console.log('Tests imprévu par projets : candidats, prorata, parts fixées, refus, devises, effets par régime, changement de régime, solde réel et phrases validés.');
