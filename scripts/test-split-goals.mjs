import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le pont entre les projets et le moteur de répartition (lot D, 26/12/2026).
// `split-goals.ts` dépend de `plan.ts`, `split.ts` et `currency.ts` : on charge
// ces modules purs avec un petit résolveur, sans rien simuler.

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
  monthDues,
  previewSplit,
  splitCandidates,
  splitCapacity,
  splitExplanation,
  splitPresets,
} = load('src/lib/split-goals.ts');
const { contributionPlan, suggestedAmount, normalizedReminderCycles, settleReminderCycle } = load('src/lib/plan.ts');

const at = (year, month, day, hour = 9) => new Date(year, month - 1, day, hour, 0, 0, 0);
// Le 2 décembre 2026 à midi ; les rappels tombent le 28.
const now = at(2026, 12, 2, 12);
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
// Montant fixé : l'échéance attend exactement ce montant, les chiffres sont nets.
const voiture = { ...base, id: 'voiture', name: 'Voiture', targetAmount: 5000, plannedMonthly: 200 };
const voyage = { ...base, id: 'voyage', name: 'Prochain voyage', targetAmount: 5000, plannedMonthly: 100 };
const libre = { ...base, id: 'libre', name: 'Cadeaux', targetAmount: 1000, savingsMode: 'free' };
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
  contributions: [{ id: 'c-fini', type: 'deposit', amount: 100, date: at(2026, 6, 1).toISOString() }],
};
const dec28 = at(2026, 12, 28).toISOString();

const byId = (preview, id) => preview.lines.find((line) => line.goalId === id);
const sumParts = (preview) => preview.lines.reduce((sum, line) => sum + line.part, 0);

assert.equal(suggestedAmount(voiture, now), 200);
assert.equal(suggestedAmount(voyage, now), 100);

// --- Candidats ----------------------------------------------------------------
assert.deepEqual(splitCandidates([voiture, atteint, voyage]).map((g) => g.id), ['voiture', 'voyage']);
assert.equal(splitCapacity([voiture, atteint, voyage]), 10000);

// --- Deux projets guidés ---------------------------------------------------
// La somme couvre les deux échéances : les deux sont notées, rien de plus.
let p = previewSplit([voiture, voyage], 300, {}, 'EUR', now);
assert.equal(p.problem, null);
assert.equal(p.total, 300);
assert.deepEqual(p.lines.map((l) => [l.goalId, l.part, l.outcome, l.intent]), [
  ['voiture', 200, 'settle', 'settle_current'],
  ['voyage', 100, 'settle', 'settle_current'],
]);
assert.equal(byId(p, 'voiture').due, 200);
assert.equal(byId(p, 'voiture').dueAt, dec28, 'l’échéance que la part note est celle du 28 décembre');
assert.equal(byId(p, 'voiture').kind, 'planned');
assert.equal(byId(p, 'voiture').locked, false);

// Plus que les échéances : le reste suit les plans (200 contre 100).
p = previewSplit([voiture, voyage], 450, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => l.part), [300, 150]);
assert.deepEqual(p.lines.map((l) => l.outcome), ['settle', 'settle']);

// Moins que les échéances : chacun reçoit au prorata, aucune échéance n'est
// notée, les rappels restent (D1).
p = previewSplit([voiture, voyage], 150, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.part, l.outcome, l.intent]), [
  [100, 'surplus', 'keep_surplus'],
  [50, 'surplus', 'keep_surplus'],
]);
assert.equal(sumParts(p), 150);

// De quoi finir un seul mois, mais pas les deux : le moteur reste au prorata
// (il ne sature une part que si son quota dépasse son plafond), donc aucune
// échéance n'est notée. C'est à la personne de dire lequel finir, en fixant
// la part : voilà à quoi sert « Fixer ».
p = previewSplit([voiture, voyage], 250, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.part, l.outcome]), [[166.67, 'surplus'], [83.33, 'surplus']]);
p = previewSplit([voiture, voyage], 250, { voyage: 100 }, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.part, l.outcome, l.locked]), [[150, 'surplus', false], [100, 'settle', true]]);

// --- Un projet libre reçoit ce qui reste ------------------------------------
p = previewSplit([voiture, voyage, libre], 500, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.goalId, l.part, l.outcome]), [
  ['voiture', 200, 'settle'],
  ['voyage', 100, 'settle'],
  ['libre', 200, 'settle'],
]);
const ligneLibre = byId(p, 'libre');
assert.equal(ligneLibre.kind, 'free');
assert.equal(ligneLibre.due, 0, 'rien n’est attendu d’un projet libre');
assert.equal(ligneLibre.intent, 'settle_current', 'en mode libre, la moindre part note l’échéance');
assert.equal(ligneLibre.dueAt, dec28);
// Sans reste, le projet libre ne reçoit rien et n'est pas « noté ».
p = previewSplit([voiture, voyage, libre], 300, {}, 'EUR', now);
assert.deepEqual(byId(p, 'libre'), { ...byId(p, 'libre'), part: 0, outcome: 'none', intent: undefined });
// Le projet libre est plafonné par ce qu'il lui reste : au-delà, le surplus
// revient aux plans.
p = previewSplit([voiture, voyage, libre], 1600, {}, 'EUR', now);
assert.equal(byId(p, 'libre').part, 1000);
assert.deepEqual([byId(p, 'voiture').part, byId(p, 'voyage').part], [400, 200]);
assert.equal(sumParts(p), 1600);

// --- Un projet pas encore démarré ---------------------------------------------
p = previewSplit([voiture, aVenir], 300, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.goalId, l.part, l.outcome, l.intent]), [
  ['voiture', 266.67, 'settle', 'settle_current'],
  ['a-venir', 33.33, 'surplus', 'keep_surplus'],
]);
const ligneAVenir = byId(p, 'a-venir');
assert.equal(ligneAVenir.kind, 'upcoming');
assert.equal(ligneAVenir.due, 0, 'rien n’est dû avant le démarrage');
assert.equal(ligneAVenir.dueAt, undefined);
assert.equal(sumParts(p), 300);

// --- Un projet atteint n'apparaît pas -------------------------------------------
p = previewSplit([voiture, atteint, voyage], 300, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => l.goalId), ['voiture', 'voyage']);

// --- Parts fixées ----------------------------------------------------------------
// Exclure un projet : sa part est zéro, l'autre reçoit tout.
p = previewSplit([voiture, voyage], 300, { voyage: 0 }, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.part, l.outcome, l.locked]), [[300, 'settle', false], [0, 'none', true]]);
assert.equal(byId(p, 'voyage').intent, undefined);
// Fixer une part plus petite que l'échéance : elle la note quand même, la
// personne l'a choisie, comme sur la fiche (approuvé par Patrick le 26/12) ;
// le reste va à l'autre. D1 ne vaut que pour une part calculée.
p = previewSplit([voiture, voyage], 300, { voiture: 50 }, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.part, l.outcome, l.locked]), [[50, 'settle', true], [250, 'settle', false]]);
assert.equal(byId(p, 'voiture').intent, 'settle_current');
// Même chose face à une dette : la part fixée la solde, comme le ferait la fiche.
p = previewSplit([{ ...voiture, nextReminderAt: at(2026, 11, 28).toISOString() }, voyage], 150, { voiture: 50 }, 'EUR', now);
assert.deepEqual(byId(p, 'voiture'), { ...byId(p, 'voiture'), part: 50, outcome: 'settle', intent: 'settle_current', locked: true });
// Un projet pas encore démarré fixé reste de l'avance : rien n'est dû.
p = previewSplit([voiture, aVenir], 300, { 'a-venir': 50 }, 'EUR', now);
assert.deepEqual([byId(p, 'a-venir').outcome, byId(p, 'a-venir').intent], ['surplus', 'keep_surplus']);
// Une part fixée au-delà de ce qu'il reste est ramenée au reste.
p = previewSplit([voiture, { ...voyage, targetAmount: 120 }], 300, { voyage: 500 }, 'EUR', now);
assert.equal(byId(p, 'voyage').part, 120);
assert.equal(byId(p, 'voiture').part, 180);

// --- Quand ça ne passe pas ---------------------------------------------------------
p = previewSplit([voiture, voyage], 20000, {}, 'EUR', now);
assert.equal(p.problem, 'too_much');
assert.deepEqual(p.lines.map((l) => [l.part, l.outcome]), [[0, 'none'], [0, 'none']], 'rien n’est réparti tant que ça ne passe pas');
p = previewSplit([voiture, voyage], 300, { voiture: 400 }, 'EUR', now);
assert.equal(p.problem, 'locks_exceed');
p = previewSplit([voiture, voyage], 0, {}, 'EUR', now);
assert.equal(p.problem, 'nothing');
p = previewSplit([atteint], 100, {}, 'EUR', now);
assert.equal(p.problem, 'nothing');
assert.deepEqual(p.lines, []);

// --- Devise sans centimes ------------------------------------------------------------
const voitureCfa = { ...voiture, targetAmount: 900000, plannedMonthly: 15000 };
const voyageCfa = { ...voyage, targetAmount: 600000, plannedMonthly: 10000 };
p = previewSplit([voitureCfa, voyageCfa], 30001, {}, 'XAF', now);
assert.deepEqual(p.lines.map((l) => l.part), [18001, 12000], 'le franc n’a pas de centimes : l’unité impaire va au plus gros plan');
assert.ok(p.lines.every((l) => Number.isInteger(l.part)));
assert.equal(sumParts(p), 30001);
// En euros, le centime impair aussi.
p = previewSplit([voiture, { ...voyage, plannedMonthly: 200 }], 100.01, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => l.part), [50.01, 50]);

// --- Avec une dette ----------------------------------------------------------------
// Le rappel du 28 novembre n'a pas été noté : c'est lui que la part note.
const enDette = { ...voiture, nextReminderAt: at(2026, 11, 28).toISOString() };
const nov28 = at(2026, 11, 28).toISOString();
p = previewSplit([enDette, voyage], 300, {}, 'EUR', now);
assert.equal(byId(p, 'voiture').dueAt, nov28);
assert.equal(byId(p, 'voiture').outcome, 'settle');
// Une part trop petite n'efface PAS la dette (D1) : `keep_surplus` passe
// devant la règle « n'importe quel montant solde une dette ».
p = previewSplit([enDette, voyage], 150, {}, 'EUR', now);
assert.equal(byId(p, 'voiture').intent, 'keep_surplus');
assert.deepEqual(contributionPlan(enDette, 'keep_surplus', now), { allocation: 'surplus', forcedDebt: false });
assert.equal(contributionPlan(enDette, 'surplus', now).forcedDebt, true, 'le geste sur un seul projet garde sa règle');
assert.equal(contributionPlan(enDette, 'settle_current', now).cycleAnchorAt, nov28);

// --- Échéance du mois déjà notée --------------------------------------------------------
// Le 28 décembre est soldé : la prochaine échéance est celle de janvier, et une
// part suffisante la note en avance.
const cycles = normalizedReminderCycles(voiture, now);
const decembre = cycles.find((c) => c.anchorAt === dec28);
const dejaNote = {
  ...voiture,
  reminderCycles: settleReminderCycle(cycles, decembre.id, 'c-dec', now),
  contributions: [{ id: 'c-dec', type: 'deposit', amount: 200, date: now.toISOString(), allocation: 'cycle', cycleId: decembre.id }],
};
p = previewSplit([dejaNote, voyage], 300, {}, 'EUR', now);
assert.equal(byId(p, 'voiture').dueAt, at(2027, 1, 28).toISOString());
assert.equal(byId(p, 'voiture').outcome, 'settle');

// --- Ce que l'écran lit en plus ------------------------------------------------------------
p = previewSplit([voiture, voyage], 300, {}, 'EUR', now);
assert.equal(p.capacity, 10000);
assert.deepEqual(p.lines.map((l) => l.percent), [66.67, 33.33], 'les parts font 100 ensemble');
assert.deepEqual(p.lines.map((l) => l.dueState), ['this_month', 'this_month']);
assert.deepEqual(p.lines.map((l) => l.category), ['car', 'car']);
assert.equal(monthDues(p.lines), 300, 'la somme « du mois » : ce que les échéances attendent');
assert.equal(splitExplanation(p.lines, false), 'Les parts suivent ce que chaque échéance attend ce mois-ci.');
assert.match(splitExplanation(p.lines, true), /^Fixe une somme ou décoche un projet/);
assert.match(splitExplanation(p.lines, true), /Une somme que tu fixes note son échéance, même plus petite\.$/);
// En retard, ce mois-ci, déjà couvert : trois états, et la somme du mois compte
// le retard mais pas ce qui est déjà couvert.
p = previewSplit([enDette, dejaNote, libre, aVenir], 10, {}, 'EUR', now);
assert.deepEqual(p.lines.map((l) => [l.goalId, l.dueState]), [
  ['voiture', 'late'],
  ['voiture', 'covered'],
  ['libre', 'none'],
  ['a-venir', 'none'],
]);
assert.equal(monthDues(p.lines), 200);
assert.equal(splitExplanation(p.lines, false), "D'abord ce que chaque échéance attend ce mois-ci. Le reste va aux projets libres.");
assert.equal(splitExplanation([p.lines[2]], false), 'À parts égales entre les projets libres, dans la limite de leurs objectifs.');
assert.equal(splitExplanation([p.lines[1]], false), 'Ce mois est couvert. Le complément suit les mensualités.');
assert.equal(splitExplanation([], false), '');
// Toutes les parts fixées, et moins que le total : il reste à répartir.
p = previewSplit([voiture, voyage], 300, { voiture: 100, voyage: 100 }, 'EUR', now);
assert.equal(p.problem, 'unallocated');
p = previewSplit([voiture, voyage], 300, { voiture: 0, voyage: 100 }, 'EUR', now);
assert.equal(p.problem, 'unallocated');
// Les sommes en un geste suivent la devise.
assert.deepEqual(splitPresets('EUR'), [20, 100, 200, 300]);
assert.deepEqual(splitPresets('XAF'), [1000, 5000, 10000, 30000]);
assert.deepEqual(splitPresets('XOF'), splitPresets('XAF'));

// --- La somme des parts fait toujours le total ------------------------------------------
let seed = 26122026;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
for (let i = 0; i < 500; i += 1) {
  const goals = [voiture, voyage, libre, aVenir].filter(() => rand() > 0.3);
  if (goals.length < 2) continue;
  const total = Math.round(rand() * 2000 * 100) / 100;
  const locks = {};
  if (rand() > 0.6) locks[goals[0].id] = Math.round(rand() * 100);
  const preview = previewSplit(goals, total, locks, 'EUR', now);
  if (preview.problem) continue;
  assert.equal(Math.round(sumParts(preview) * 100), Math.round(total * 100), `scénario ${i}`);
  for (const line of preview.lines) {
    assert.ok(line.part >= 0 && line.part <= line.remaining + 1e-9, `scénario ${i} : part dans les bornes`);
    assert.equal(line.part > 0, line.intent !== undefined, `scénario ${i} : une intention par part qui part`);
    if (line.kind === 'planned' && line.part > 0) {
      assert.equal(
        line.outcome,
        line.locked || line.part >= line.due ? 'settle' : 'surplus',
        `scénario ${i} : D1 pour une part calculée, choix de la personne pour une part fixée`
      );
    }
  }
}

console.log('Tests répartition par projets : échéances, plans, libre, à venir, atteint, parts fixées, refus, devises, dette et D1 validés.');
