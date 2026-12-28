import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// L'inverse d'un geste (lot C, 26/12/2026). Deux niveaux : le comportement pur
// de `plan.ts` (cycles rouverts, parts d'un geste), puis la forme du chemin
// d'orchestration dans `actions.ts`, épinglée sur la source parce qu'il touche
// le magasin et les notifications.

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const source = read('src/lib/plan.ts');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'module', 'require', compiled)(loaded.exports, loaded, () => ({}));

const {
  contributionPlan,
  contributionsOfGesture,
  nextReminderFromCycles,
  normalizedReminderCycles,
  oldestUnsettledDebt,
  reopenCyclesSettledBy,
  settleReminderCycle,
} = loaded.exports;

const at = (year, month, day, hour = 9) => new Date(year, month - 1, day, hour, 0, 0, 0);
const goal = {
  id: 'goal-1',
  name: 'Voiture',
  category: 'car',
  targetAmount: 5000,
  alreadyAvailable: 0,
  targetDate: at(2027, 12, 31).toISOString(),
  reminderDay: 28,
  rhythm: 'stable',
  nextReminderAt: at(2026, 11, 28).toISOString(),
  createdAt: at(2026, 1, 1).toISOString(),
  contributions: [],
};

// --- Rouvrir un cycle soldé -------------------------------------------------
// Le 2 décembre, le rappel du 28 novembre n'est pas encore noté : c'est une dette.
const dec2 = at(2026, 12, 2, 12);
const cycles = normalizedReminderCycles(goal, dec2);
const novembre = cycles.find((cycle) => new Date(cycle.anchorAt).getTime() === at(2026, 11, 28).getTime());
assert.ok(novembre, 'le cycle de novembre doit exister');
assert.equal(oldestUnsettledDebt(goal, dec2).id, novembre.id);

// Un versement le solde : plus de dette, le prochain rappel est celui de décembre.
const soldes = settleReminderCycle(cycles, novembre.id, 'contrib-a', dec2);
const goalSolde = { ...goal, reminderCycles: soldes, contributions: [
  { id: 'contrib-a', type: 'deposit', amount: 200, date: dec2.toISOString(), allocation: 'cycle', cycleId: novembre.id },
] };
assert.equal(oldestUnsettledDebt(goalSolde, dec2), null);
assert.deepEqual(nextReminderFromCycles(soldes), at(2026, 12, 28));

// L'annulation rouvre ce cycle et lui seul : la dette revient, le prochain
// rappel redevient novembre, le prochain versement ira d'abord là.
const rouverts = reopenCyclesSettledBy(soldes, ['contrib-a']);
assert.equal(rouverts.length, soldes.length, 'aucun cycle ne disparaît');
assert.deepEqual(rouverts.map((c) => c.id), soldes.map((c) => c.id), 'l’ordre est gardé');
const novembreRouvert = rouverts.find((c) => c.id === novembre.id);
assert.equal(novembreRouvert.settledAt, undefined);
assert.equal(novembreRouvert.settledByContributionId, undefined);
assert.equal('settledAt' in novembreRouvert, false, 'la clé est retirée, pas mise à undefined');
const goalRouvert = { ...goal, reminderCycles: rouverts };
assert.equal(oldestUnsettledDebt(goalRouvert, dec2).id, novembre.id, 'la dette est de retour');
assert.deepEqual(nextReminderFromCycles(rouverts), at(2026, 11, 28));
assert.deepEqual(contributionPlan(goalRouvert, 'surplus', dec2), {
  allocation: 'cycle',
  cycleId: novembre.id,
  cycleAnchorAt: novembre.anchorAt,
  forcedDebt: true,
});
// Les autres cycles sont rendus tels quels, même référence.
for (const [i, cycle] of rouverts.entries()) {
  if (cycle.id !== novembre.id) assert.equal(cycle, soldes[i]);
}

// Un report posé sur le cycle survit à la réouverture : on défait le versement,
// pas le choix de date de la personne.
const reporte = soldes.map((c) => (c.id === novembre.id ? { ...c, postponedTo: at(2026, 12, 5).toISOString() } : c));
const reporteRouvert = reopenCyclesSettledBy(reporte, ['contrib-a']).find((c) => c.id === novembre.id);
assert.equal(reporteRouvert.postponedTo, at(2026, 12, 5).toISOString());
assert.equal(reporteRouvert.settledAt, undefined);

// Un identifiant qui n'a rien soldé ne change rien ; une liste vide non plus.
assert.deepEqual(reopenCyclesSettledBy(soldes, ['contrib-z']), soldes);
assert.deepEqual(reopenCyclesSettledBy(soldes, []), soldes);
assert.deepEqual(reopenCyclesSettledBy([], ['contrib-a']), []);

// Plusieurs identifiants d'un coup : deux mois soldés, les deux rouverts.
const decembre = soldes.find((c) => new Date(c.anchorAt).getTime() === at(2026, 12, 28).getTime());
const deuxSoldes = settleReminderCycle(soldes, decembre.id, 'contrib-b', dec2);
const deuxRouverts = reopenCyclesSettledBy(deuxSoldes, ['contrib-a', 'contrib-b']);
assert.equal(deuxRouverts.filter((c) => c.settledAt).length, 0);
// Et seulement le second : novembre reste soldé.
const unSeul = reopenCyclesSettledBy(deuxSoldes, ['contrib-b']);
assert.equal(unSeul.find((c) => c.id === novembre.id).settledByContributionId, 'contrib-a');
assert.equal(unSeul.find((c) => c.id === decembre.id).settledAt, undefined);

// --- Les parts d'un geste ---------------------------------------------------
const voiture = { ...goal, id: 'g-voiture', contributions: [
  { id: 'c1', type: 'deposit', amount: 100, date: dec2.toISOString() },
  { id: 'c2', type: 'deposit', amount: 60, date: dec2.toISOString(), splitId: 'split-1' },
] };
const voyage = { ...goal, id: 'g-voyage', contributions: [
  { id: 'c3', type: 'deposit', amount: 40, date: dec2.toISOString(), splitId: 'split-1' },
  { id: 'c4', type: 'withdrawal', amount: 30, date: dec2.toISOString(), splitId: 'split-2' },
] };
const ecole = { ...goal, id: 'g-ecole', contributions: [] };
const parts = contributionsOfGesture([voiture, voyage, ecole], 'split-1');
assert.deepEqual(
  parts.map(({ goalId, contribution }) => [goalId, contribution.id]),
  [['g-voiture', 'c2'], ['g-voyage', 'c3']],
  'toutes les parts, dans l’ordre des projets, et rien d’autre',
);
assert.deepEqual(contributionsOfGesture([voiture, voyage, ecole], 'split-2').map((p) => p.contribution.id), ['c4']);
assert.deepEqual(contributionsOfGesture([voiture, voyage, ecole], 'split-inconnu'), []);
assert.deepEqual(contributionsOfGesture([], 'split-1'), []);
// Un versement sans identifiant de geste n'appartient à aucun geste, même si on
// cherche une valeur vide.
assert.deepEqual(contributionsOfGesture([voiture], ''), []);

// --- Le chemin d'orchestration (forme de la source) -------------------------
const actions = read('src/lib/actions.ts');
const store = read('src/lib/store.ts');

// Un seul chemin pour effacer un versement, et il rouvre les cycles. Tous les projets
// d'abord, les rappels ensuite : un geste s'annule en entier ou pas du tout.
const erase = actions.match(/function eraseContributions[\s\S]*?\n}/)?.[0];
assert.ok(erase, 'le retrait d’un projet doit exister');
const honest = actions.match(/async function removeContributionsHonestly[\s\S]*?\n}/)?.[0];
assert.ok(honest, 'le chemin unique de retrait doit exister');
assert.match(honest, /eraseContributions\(goalId, ids\)/);
assert.match(erase, /reopenCyclesSettledBy\(goal\.reminderCycles, contributionIds\)/);
assert.match(honest, /await syncGoalReminders\(goalId\)/, 'les rappels sont reprogrammés depuis l’état rouvert');
assert.doesNotMatch(honest + erase, /track\(/, 'rien n’est tracé : le geste a été compté quand il a été noté');
assert.match(erase, /if \(contributions\.length === goal\.contributions\.length\) return false;/, 'un identifiant inconnu ne fait rien');
// Pas de liste vide inventée aux anciens projets sans cycles.
assert.match(erase, /goal\.reminderCycles\n\s*\? \{ reminderCycles/);

// Le magasin n'offre plus de retrait brut : il mentirait.
assert.doesNotMatch(store, /removeContribution/, 'le retrait brut a quitté le magasin');
assert.doesNotMatch(actions, /removeContribution\(/, 'personne ne contourne le chemin honnête');

// Une part seule ne s'annule pas : le geste entier, sur tous les projets.
const gesture = actions.match(/export async function undoGesture\(splitId: string\)[\s\S]*?\n}/)?.[0];
assert.ok(gesture, 'undoGesture doit exister');
assert.match(gesture, /contributionsOfGesture\(useStore\.getState\(\)\.goals, splitId\)/);
assert.match(gesture, /if \(!parts\.length\) return;/);
assert.match(gesture, /await removeContributionsHonestly\(byGoal\)/);
assert.match(gesture, /await scheduleNudges\(\);/);

const single = actions.match(/export async function undoContribution\([\s\S]*?\n}/)?.[0];
assert.ok(single, 'undoContribution doit exister');
assert.match(single, /removeContributionsHonestly\(new Map\(\[\[goal\.id, \[contributionId\]\]\]\)\)/);

// Une petite somme est un versement comme un autre : elle s'annule depuis l'historique, par le même chemin.
assert.doesNotMatch(actions, /undoSmallAmount|logSmallAmount/, 'plus de raccourci à part pour les petites sommes');

console.log('Tests annulation : cycles rouverts, dette de retour, report gardé, parts d’un geste et chemin unique validés.');
