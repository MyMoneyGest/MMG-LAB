import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Ce que devient l'argent d'un projet qu'on supprime (27/12/2026). Demande de
// Patrick : une question, trois réponses que l'app sait appliquer, rien
// d'imposé. Deux niveaux : les comptes, purs ; puis la forme de la fenêtre et
// du chemin qui supprime.

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const compiled = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const req = (spec) => load(`src/lib/${spec.replace(/^\.\//, '')}.ts`);
  new Function('exports', 'module', 'require', compiled)(mod.exports, mod, req);
  return mod.exports;
}

const { carriedContribution, carryTargets, deletionMessage, moneyAnswers, withoutGoal } =
  load('src/lib/goal-money.ts');
const { oldestUnsettledDebt, recentDeposits, remainingAmount, savedTotal, surplusForCycle } =
  load('src/lib/plan.ts');
const { allGestures, gestureTitle, monthAdded, totalSaved } = load('src/lib/overview.ts');
const { convertFinancialData } = load('src/lib/currency-conversion.ts');
const { buildBackup, parseBackup } = load('src/lib/backup.ts');

const at = (year, month, day, hour = 9) => new Date(year, month - 1, day, hour, 0, 0, 0);
const now = at(2026, 12, 27, 12);
const base = {
  category: 'car',
  alreadyAvailable: 0,
  targetAmount: 5000,
  targetDate: at(2028, 12, 31).toISOString(),
  reminderDay: 20,
  rhythm: 'stable',
  nextReminderAt: at(2026, 12, 20).toISOString(),
  createdAt: at(2026, 1, 1).toISOString(),
  contributions: [],
};
const deposit = (id, amount, date) => ({ id, type: 'deposit', amount, date: date.toISOString() });
const vacances = {
  ...base,
  id: 'vacances',
  name: 'Vacances',
  alreadyAvailable: 100,
  contributions: [deposit('v1', 250, at(2026, 11, 20))],
};
const maison = { ...base, id: 'maison', name: 'Maison', contributions: [deposit('m1', 400, at(2026, 10, 20))] };
const atteint = { ...base, id: 'atteint', name: 'Vélo', targetAmount: 300, alreadyAvailable: 300 };
const vide = { ...base, id: 'vide', name: 'Idée' };

// --- La question ------------------------------------------------------------
// Un projet vide n'en pose aucune ; le dernier projet n'a nulle part où aller.
assert.deepEqual(moneyAnswers([vide, maison], vide), []);
assert.deepEqual(moneyAnswers([vacances, maison], vacances), ['realised', 'kept', 'dropped']);
assert.deepEqual(moneyAnswers([vacances], vacances), ['realised', 'dropped']);
// Jamais lui-même, et ceux qui en ont encore besoin d'abord.
assert.deepEqual(
  carryTargets([atteint, vacances, maison], 'vacances').map((goal) => goal.id),
  ['maison', 'atteint']
);

// --- Les comptes, sans solde réel confirmé -----------------------------------
const goals = [vacances, maison];
assert.equal(totalSaved(goals), 750);
// Réalisé ou plus suivi : la somme sort du total, l'autre projet ne bouge pas.
const sorti = withoutGoal(goals, [], 'vacances');
assert.equal(totalSaved(sorti.goals), 400);
assert.deepEqual(sorti.goals, [maison]);
// Gardé : le total est le même, la somme entière est sur l'autre projet.
const ligne = carriedContribution(vacances, savedTotal(vacances), now);
const garde = withoutGoal(goals, [], 'vacances', { goalId: 'maison', contribution: ligne });
assert.equal(garde.goals.length, 1);
assert.equal(totalSaved(garde.goals), 750);
assert.equal(savedTotal(garde.goals[0]), 750);
assert.equal(remainingAmount(garde.goals[0]), remainingAmount(maison) - 350);
assert.deepEqual(maison.contributions.length, 1, 'les données reçues ne sont pas modifiées');
// Un identifiant inconnu ne change rien.
assert.deepEqual(withoutGoal(goals, [], 'inconnu').goals, goals);
// Plus que nécessaire : le projet est atteint, le surplus reste compté.
const petit = { ...maison, targetAmount: 500 };
const deborde = withoutGoal([vacances, petit], [], 'vacances', { goalId: 'maison', contribution: ligne });
assert.equal(remainingAmount(deborde.goals[0]), 0);
assert.equal(savedTotal(deborde.goals[0]), 750);

// --- Ce n'est pas un versement ------------------------------------------------
const recu = garde.goals[0];
assert.equal(monthAdded([recu], now), 0, 'rien de neuf n’a été mis de côté ce mois-ci');
assert.deepEqual(recentDeposits(recu, now), [], 'pas d’alerte « deux versements proches »');
const cycle = { id: 'c', anchorAt: at(2027, 1, 20).toISOString() };
assert.equal(surplusForCycle(recu, cycle), 0, 'le prochain rappel ne le compte pas comme une avance');
// Un rappel passé et pas noté reste dû.
const enAttente = { ...maison, reminderCycles: [{ id: 'dec', anchorAt: at(2026, 12, 20).toISOString() }] };
const apres = withoutGoal([vacances, enAttente], [], 'vacances', { goalId: 'maison', contribution: ligne }).goals[0];
assert.equal(oldestUnsettledDebt(apres, now)?.id, 'dec');
// L'historique dit d'où elle vient.
const geste = allGestures([recu])[0];
assert.equal(gestureTitle(geste), 'Repris de « Vacances »');
assert.equal(geste.amount, 350);

// --- Avec un solde réel confirmé ----------------------------------------------
// Un solde d'avant le 28/12/2026, partagé : 300 pour Vacances, 600 pour Maison, 100 non
// affectés. Depuis, 50 versés sur chacun.
const confirmedAt = at(2026, 12, 1).toISOString();
const snapshot = { id: 's', amount: 1000, date: confirmedAt, allocations: { vacances: 300, maison: 600 }, unallocatedAmount: 100 };
const vConfirme = { ...vacances, confirmedBalance: 300, balanceConfirmedAt: confirmedAt, contributions: [...vacances.contributions, deposit('v2', 50, at(2026, 12, 10))] };
const mConfirme = { ...maison, confirmedBalance: 600, balanceConfirmedAt: confirmedAt, contributions: [...maison.contributions, deposit('m2', 50, at(2026, 12, 10))] };
const confirmes = [vConfirme, mConfirme];
assert.equal(savedTotal(vConfirme), 350);
const sortiConfirme = withoutGoal(confirmes, [snapshot], 'vacances');
assert.equal(sortiConfirme.goals.reduce((sum, g) => sum + savedTotal(g), 0), 650);
assert.equal(sortiConfirme.balanceSnapshots[0].amount, 700, 'la ligne de l’historique ne compte plus sa part');
const gardeConfirme = withoutGoal(confirmes, [snapshot], 'vacances', { goalId: 'maison', contribution: ligne });
assert.equal(gardeConfirme.goals.reduce((sum, g) => sum + savedTotal(g), 0), 1000, 'ni perdue ni comptée deux fois');
// Le solde d'un autre projet ne change pas quand celui-ci part.
const autre = { ...snapshot, id: 'autre', allocations: { maison: 640 }, amount: 640, date: at(2026, 12, 15).toISOString() };
assert.equal(withoutGoal(confirmes, [snapshot, autre], 'vacances').balanceSnapshots[1], autre);
// Seul le dernier solde du projet est corrigé, et sa date ne bouge pas.
const ancien = { ...snapshot, id: 'vieux', date: at(2026, 6, 1).toISOString(), amount: 500 };
const deux = withoutGoal(confirmes, [ancien, snapshot], 'vacances').balanceSnapshots;
assert.deepEqual(deux[0], ancien);
assert.deepEqual({ ...deux[1], amount: 1000 }, snapshot);

// --- Devise et sauvegarde -------------------------------------------------------
const converti = convertFinancialData({ goals: [recu], balanceSnapshots: [] }, 2, 'EUR');
const reprise = converti.goals[0].contributions.find((c) => c.carriedFrom);
assert.equal(reprise.amount, 700);
assert.equal(reprise.carriedFrom, 'Vacances');
const relue = parseBackup(JSON.stringify(buildBackup({ currencyCode: 'EUR', goals: [recu], balanceSnapshots: [] })));
assert.equal(relue.ok, true);
assert.equal(relue.backup.data.goals[0].contributions.at(-1).carriedFrom, 'Vacances');

// --- Le message d'après ----------------------------------------------------------
assert.equal(deletionMessage('Vacances', 'realised').title, 'Projet réalisé, bravo !');
assert.equal(deletionMessage('Vacances', 'dropped').title, 'Projet supprimé');
assert.match(deletionMessage('Vacances', 'kept', 'Maison').detail, /maintenant sur « Maison »/);
assert.match(deletionMessage('Idée').detail, /son historique ont été supprimés/);

// --- La fenêtre -------------------------------------------------------------------
const dialog = read('src/components/delete-goal-dialog.tsx');
assert.match(dialog, /Que devient l'argent mis de côté \?/);
assert.match(dialog, /title: "J'ai réalisé ce projet"/);
assert.match(dialog, /'Je le garde pour un autre projet'/);
assert.match(dialog, /title: 'Ne plus en tenir compte'/);
// Rien d'imposé : aucune réponse cochée, et « Supprimer » attend la sienne.
assert.match(dialog, /useState<MoneyAnswer \| null>\(null\)/);
assert.match(dialog, /confirmDisabled=\{asking && !choice\}/);
// Aucun montant à saisir : la somme entière suit la réponse.
assert.doesNotMatch(dialog, /TextInput|AmountModal|<Field/);
// La question défile quand elle dépasse (grands caractères, petit téléphone),
// les boutons restent. Le fond qui ferme est à côté de la carte : autour, il
// retenait le geste et rien ne défilait (constaté au simulateur le 27/12).
const appDialog = read('src/components/app-dialog.tsx');
assert.match(appDialog, /<ScrollView style=\{styles\.scroll\}/);
assert.match(appDialog, /style=\{StyleSheet\.absoluteFill\}[\s\S]*?\/>\s*<Animated\.View/);

// --- Le chemin qui supprime --------------------------------------------------------
const actions = read('src/lib/actions.ts');
const removeGoal = actions.slice(actions.indexOf('export async function removeGoal'));
assert.match(removeGoal, /state\.deleteGoal\(goal\.id, carry\);/, 'suppression et reprise en un seul temps');
assert.match(removeGoal, /if \(carry\) await syncGoalReminders\(carry\.goalId\);/);
assert.doesNotMatch(removeGoal, /contribution_logged/, 'une reprise n’est pas un versement pour la mesure');
assert.match(
  removeGoal,
  /track\('goal_deleted', \{ goalId: goal\.id, metadata: \{ goalId: goal\.id \} \}\);/,
  'la réponse reste sur le téléphone'
);
assert.match(read('src/lib/store.ts'), /\.\.\.withoutGoal\(s\.goals, s\.balanceSnapshots \?\? \[\], id, carry\)/);

console.log('Argent d’un projet supprimé : question, comptes, historique et chemin vérifiés.');
