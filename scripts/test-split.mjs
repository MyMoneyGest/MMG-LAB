import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le moteur de répartition (`src/lib/split.ts`) partage une somme entre des
// projets, en unités entières, dans les deux sens : versement et imprévu. Il
// vient de la maquette V02 de ChatGPT du 26 décembre 2026 ; cette suite reprend
// ses cas (`Tests/repartition.cjs`, `Tests/engine-tests.cjs`) et y ajoute les
// deux règles tranchées par Patrick le même jour : D1 (une part sous le prévu
// reste un surplus) et D2 (finir d'abord ce qui peut l'être). Un cas de la
// maquette change d'attendu à cause de D2, il est signalé. Non repris : le mode
// pourcentages (reporté), le budget et le total du mois (l'app a les siens).

const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/split.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'module', compiled)(loaded.exports, loaded);
const {
  NO_CAP,
  allocate,
  splitDeposit,
  splitWithdrawal,
  withdrawalImpact,
  cycleOutcome,
  toUnits,
  fromUnits,
} = loaded.exports;

let count = 0;
const check = (name, actual, expected) => {
  assert.deepEqual(actual, expected, name);
  count++;
};
const sum = (values) => values.reduce((acc, value) => acc + value, 0);

// Les cas de la maquette sont écrits en tableaux parallèles ; le moteur de
// l'app prend une ligne par projet. Ce pont garde les cas lisibles tels quels.
const generous = [NO_CAP, NO_CAP, NO_CAP];
const deposit = (total, plans, caps, locks = [], outstanding = plans) =>
  splitDeposit(
    total,
    plans.map((plan, i) => ({ plan, cap: caps[i], lock: locks[i], outstanding: outstanding[i] }))
  );

// --- Partage de base (les 14 cas de `repartition.cjs`) -----------------------
{
  const plans = [13500, 10500, 6000];
  const caps = [275000, 140000, 21000];
  const cases = [
    ['200 EUR au prorata', 20000, plans, caps, [], [9000, 7000, 4000]],
    ['20 EUR au prorata', 2000, plans, caps, [], [900, 700, 400]],
    ['12 EUR réservés à la rentrée', 2000, plans, caps, [null, null, 1200], [450, 350, 1200]],
    ['5 000 FCFA au prorata', 5000, [67500, 52500, 30000], [1375000, 700000, 105000], [], [2250, 1750, 1000]],
    ['trois parts égales en FCFA', 5000, [1, 1, 1], [5000, 5000, 5000], [], [1667, 1667, 1666]],
    ['une ligne exclue', 20000, plans, caps, [0], [0, 12727, 7273]],
    ['une cible presque atteinte', 2000, [1, 1, 1], [100, 2000, 2000], [], [100, 950, 950]],
    ['deux cibles atteintes', 1200, [2, 2, 1], [0, 0, 1200], [], [0, 0, 1200]],
    ['total impossible', 101, [1, 2], [60, 40], [], null],
    ['parts imposées au-dessus du total', 100, [1, 1], [200, 200], [60, 50], null],
    ['parts imposées sous le total', 100, [1, 1], [200, 200], [40, 50], null],
    ['une unité seulement', 1, [45, 35, 20], caps, [], [1, 0, 0]],
    ['part à zéro imposée', 2000, plans, caps, [null, null, 0], [1125, 875, 0]],
    ['répartition en pourcentages', 20000, [50, 30, 20], caps, [], [10000, 6000, 4000]],
  ];
  for (const [name, total, weights, limits, locks, expected] of cases) {
    const actual = allocate(total, weights, limits, locks);
    check(name, actual, expected);
    if (actual) assert.equal(sum(actual), total, name);
  }
  check('poids tous nuls : parts égales', allocate(10, [0, 0, 0], [100, 100, 100]), [4, 3, 3]);
  check('poids décimal refusé', allocate(10, [0.5, 1], [100, 100]), null);
  check('plus de verrous que de lignes', allocate(10, [1], [100], [null, 5]), null);
}

// --- Versement : la règle en trois étapes (cas de `engine-tests.cjs`) --------
const planned = [13500, 10500, 6000];
const mixed = [13500, 10500, 0];
check('Complément sans doubler une échéance déjà couverte', deposit(2000, mixed, generous, [], [0, 1000, 0]), [0, 1000, 1000]);
check('Complément libre après deux versements complets', deposit(1000, mixed, generous, [], [0, 0, 0]), [0, 0, 1000]);
check('Plans déjà couverts sans projet libre', deposit(2000, planned, generous, [], [0, 0, 0]), [900, 700, 400]);
check('300 € dont 60 € en épargne libre', deposit(30000, mixed, generous), [13500, 10500, 6000]);
check('240 € couvrent exactement le prévu', deposit(24000, mixed, generous), [13500, 10500, 0]);
check('Sous le prévu, priorité aux projets planifiés', deposit(800, mixed, generous), [450, 350, 0]);
check('20 € selon les trois mensualités', deposit(2000, planned, generous), [900, 700, 400]);
check('5 000 FCFA entre projets libres', deposit(5000, [0, 0, 0], generous), [1667, 1667, 1666]);
check('1 FCFA à parts égales, ordre stable', deposit(1, [0, 0, 0], generous), [1, 0, 0]);
check('Deux projets libres se partagent les 5 FCFA restants', deposit(10, [5, 0, 0], generous), [5, 3, 2]);
check('Un projet libre plafonné redistribue à l’autre', deposit(10, [5, 0, 0], [20, 1, 20]), [5, 1, 4]);
check('Surplus sans libre', deposit(140, [40, 60], [500, 500]), [56, 84]);
check('Surplus après plafonnement du libre', deposit(150, [40, 60, 0], [500, 500, 10]), [56, 84, 10]);
check('Surplus limité aux capacités restantes', deposit(150, [40, 60, 0], [41, 500, 10]), [41, 99, 10]);
check('Montant réservé avant le calcul', deposit(2000, mixed, generous, [null, null, 1200]), [450, 350, 1200]);
check('Zéro imposé à un projet libre', deposit(30000, mixed, generous, [null, null, 0]), [16875, 13125, 0]);
check('Zéro imposé à un projet planifié', deposit(30000, mixed, generous, [0]), [0, 10500, 19500]);
check('Montant imposé supérieur au plan mais sous la cible', deposit(300, [10, 40, 0], generous, [150]), [150, 40, 110]);
check('Tous les montants fixés', deposit(100, [10, 0], [99, 100], [25, 75]), [25, 75]);
check('Tout est fixé mais la somme ne correspond pas', deposit(100, [10, 0], [99, 100], [25, 70]), null);
check('Réservation supérieure au total', deposit(20, [10, 0], [99, 100], [25]), null);
check('Réservation supérieure à la capacité', deposit(20, [10, 0], [5, 100], [8]), null);
check('Capacité totale insuffisante', deposit(10, [3, 0], [3, 6]), null);
check('Aucune unité à répartir', deposit(0, [0, 1], [1, 2]), [0, 0]);
check('Plafond négatif', deposit(10, [0], [-1]), null);
check('Demi-centime refusé', deposit(1.5, [20], [50]), null);
check('Réservation négative', deposit(10, [0], [10], [-1]), null);
check('Pas de destination', splitDeposit(1, []), null);
check('Rien à répartir vers personne', splitDeposit(0, []), []);
check('Prévu restant décimal refusé', deposit(10, [10], [50], [], [2.5]), null);

// --- D2 : finir d'abord ce qui peut l'être ----------------------------------
// Dans la maquette, ce cas donnait [5, 50] : le poids du premier projet était
// ramené à son reste à atteindre (10), et il ne finissait pas. Avec D2, son
// poids reste sa mensualité : il reçoit ses 10 et le second prend le reste.
check('D2 · un projet presque fini reçoit son reste en premier', deposit(55, [100, 100], [10, 500]), [10, 45]);
check('D2 · 20 € avec une voiture à 5 € de la fin : 5 € puis 15 €', deposit(2000, [13500, 10500], [500, 500000]), [500, 1500]);
check('D2 · le reste redistribué respecte encore les cibles', deposit(2000, [13500, 10500], [500, 1000]), null);
check('D2 · trois projets, deux presque finis', deposit(3000, [10000, 10000, 10000], [200, 300, NO_CAP]), [200, 300, 2500]);
// Limite assumée de D2 : si aucun reste ne tient dans sa part, personne ne
// finit, même quand le total aurait suffi à terminer l'un des deux. Départager
// (date cible la plus proche) demanderait une règle explicite, non tranchée.
check('D2 · deux projets finissables, un seul total : aucun ne finit', deposit(10, [100, 100], [6, 6]), [5, 5]);

// --- Imprévu : au prorata des soldes --------------------------------------------
check('Imprévu de la maquette', splitWithdrawal(30000, [45000, 35000, 20000]), [13500, 10500, 6000]);
check('Tout sur la voiture', splitWithdrawal(30000, [45000, 35000, 20000], [30000]), [30000, 0, 0]);
check('La rentrée ne peut couvrir la totalité', splitWithdrawal(30000, [20000]), null);
check('Déduire 30 000 FCFA de 100 000 au prorata', splitWithdrawal(30000, [50000, 30000, 20000]), [15000, 9000, 6000]);
check('Déduction avec montant réservé', splitWithdrawal(30000, [50000, 30000, 20000], [10000]), [10000, 12000, 8000]);
check('Déduction de tout l’encours', splitWithdrawal(100000, [0, 40000, 60000]), [0, 40000, 60000]);
check('Encours insuffisant', splitWithdrawal(100001, [50000, 30000, 20000]), null);
check('Encours individuel insuffisant', splitWithdrawal(2000, [1000, 5000], [1001]), null);
check('Égalité de restes en déduction', splitWithdrawal(1, [3, 3]), [1, 0]);
check('Encours nul', splitWithdrawal(1, [0]), null);

// --- Impact d'un imprévu sur le rythme ---------------------------------------
const impact = (remaining, monthly, withdrawn, months) => {
  const result = withdrawalImpact(remaining, monthly, withdrawn, months);
  return result && [result.monthlyToKeepDate, result.monthsToKeepMonthly];
};
check('Voiture si elle absorbe tout', impact(135000, 13500, 30000, 10), [16500, 13]);
check('Voiture si les trois projets contribuent', impact(135000, 13500, 13500, 10), [14850, 11]);
check('Impact d’une déduction de 30 000 FCFA', impact(100000, 25000, 30000, 4), [32500, 6]);
check('Arrondis au-dessus en centimes et en mois', impact(1000, 500, 1, 3), [334, 3]);
check('Date passée ramenée à un mois', impact(20, 5, 3, -1), [23, 5]);
check('Objectif atteint puis rouvert', impact(0, 7, 20, 0), [20, 3]);
check('Aucun échéancier pour l’épargne libre', impact(20, 0, 3, 4), null);

// --- D1 : une part sous le prévu reste un surplus ----------------------------
check('D1 · part nulle : rien', cycleOutcome(0, 13500), 'none');
check('D1 · part égale au prévu restant : le mois est soldé', cycleOutcome(13500, 13500), 'settle');
check('D1 · part au-dessus du prévu : soldé', cycleOutcome(20000, 13500), 'settle');
check('D1 · 9 € sur 135 € : surplus, le rappel tient', cycleOutcome(900, 13500), 'surplus');
check('D1 · cycle déjà soldé : surplus', cycleOutcome(900, 0), 'surplus');
check('D1 · part invalide : rien', cycleOutcome(-1, 13500), 'none');

// --- Unités ----------------------------------------------------------------------
check('12,34 € en centimes', toUnits(12.34), 1234);
check('0,1 + 0,2 € en centimes', toUnits(0.1 + 0.2), 30);
check('5 000 FCFA restent 5 000', toUnits(5000, 0), 5000);
check('1 234 centimes en euros', fromUnits(1234), 12.34);
check('1 667 francs restent 1 667', fromUnits(1667, 0), 1667);

// --- Série reproductible : les invariants tiennent quoi qu'on tire ---------
// Même générateur et même graine que la maquette ; seules les répartitions de
// versement et d'imprévu sont tirées (pas de mode pourcentages).
let seed = 26122026;
const draw = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed * n) / 4294967296);
};
const verify = (shares, total, caps, locks) => {
  const valid = locks.every((value, i) => value == null || value <= caps[i]);
  const min = sum(locks.map((value) => value ?? 0));
  const max = sum(caps.map((cap, i) => locks[i] ?? cap));
  if (!valid || total < min || total > max) {
    assert.equal(shares, null);
    return;
  }
  assert.ok(Array.isArray(shares));
  assert.equal(shares.length, caps.length);
  assert.equal(sum(shares), total);
  shares.forEach((value, i) => {
    assert.ok(Number.isSafeInteger(value) && value >= 0 && value <= caps[i]);
    if (locks[i] != null) assert.equal(value, locks[i]);
  });
};
const scenarios = 5000;
for (let s = 0; s < scenarios; s++) {
  const n = draw(4) + 1;
  const array = (make) => Object.freeze(Array.from({ length: n }, (_, j) => make(j)));
  const caps = array(() => draw(200));
  const plans = array(() => (draw(3) ? draw(100) : 0));
  const locks = array((j) => (draw(4) ? null : draw(caps[j] + 2)));
  const total = draw(sum(caps) + 20);
  verify(deposit(total, plans, caps, locks), total, caps, locks);
  verify(splitWithdrawal(total, caps, locks), total, caps, locks);
}

console.log(
  `Tests répartition : ${count} cas ciblés et ${scenarios} scénarios reproductibles (versement et imprévu) validés.`
);
