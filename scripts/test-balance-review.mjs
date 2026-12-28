import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le solde réel (28/12/2026) : « l'objectif ne devrait pas changer, c'est juste le solde
// qui change », et « ça concerne que ce projet-là ». Le montant du cercle, la question
// posée avant d'enregistrer, la ligne d'historique et le retour en arrière, testés sur le
// VRAI code.

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const cache = {};
const load = (name) => {
  if (cache[name]) return cache[name];
  const { outputText } = ts.transpileModule(read(`src/lib/${name}.ts`), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loaded = { exports: {} };
  new Function('exports', 'module', 'require', outputText)(loaded.exports, loaded, (id) =>
    load(id.replace('./', ''))
  );
  return (cache[name] = loaded.exports);
};
const {
  balanceShares,
  reviewBalance,
  reviewMessage,
  surplusOptions,
  balanceFeedback,
  sharedElsewhere,
  balanceMoves,
  balanceUndoable,
  withoutBalance,
} = load('balance');
const { savedTotal, remainingAmount, progressPct } = load('plan');
const {
  allGestures,
  freedByBalanceUndo,
  gestureChangesPlan,
  gestureTitle,
  gestureUndoable,
  recentGestures,
  totalSaved,
  totalWithoutGesture,
} = load('overview');
const { convertFinancialData } = load('currency-conversion');

const day = (n) => new Date(2026, 11, n, 12).toISOString();
const goal = (id, saved, target, extra = {}) => ({
  id,
  name: id,
  category: 'autre',
  targetAmount: target,
  alreadyAvailable: saved,
  targetDate: new Date(2027, 11, 2, 12).toISOString(),
  reminderDay: 2,
  createdAt: day(1),
  contributions: [],
  ...extra,
});
const deposit = (id, amount, n) => ({ id, type: 'deposit', amount, date: day(n) });
const total = (shares) => Math.round(Object.values(shares).reduce((a, b) => a + b, 0) * 100) / 100;
const euros = (amount) => `${amount.toLocaleString('fr-FR').replace(/\s/g, ' ')} €`;
/** Ce que fait `confirmGoalBalance` aux données. */
const confirm = (goals, snapshots, id, goalId, amount, n, surplus = 'keep', code = 'EUR') => {
  const allocations = balanceShares(goals, goalId, amount, surplus, code);
  return {
    goals: goals.map((g) =>
      allocations[g.id] === undefined
        ? g
        : { ...g, confirmedBalance: allocations[g.id], balanceConfirmedAt: day(n) }
    ),
    snapshots: [
      ...snapshots,
      { id, amount: total(allocations), date: day(n), allocations, unallocatedAmount: 0 },
    ],
  };
};

// --- Le cercle affiche ce que la personne a écrit, et rien d'autre ne bouge ----------
{
  // Le cas de Patrick : 433 € écrits sur « Voiture » devenaient 135,90 €.
  const goals = [goal('vivre', 1524.6, 1234), goal('voiture', 697.4, 2235)];
  assert.deepEqual(balanceShares(goals, 'voiture', 433, 'keep', 'EUR'), { voiture: 433 });
  const { goals: after } = confirm(goals, [], 'b1', 'voiture', 433, 5);
  assert.equal(savedTotal(after[1]), 433, 'le montant écrit, tel quel');
  assert.equal(after[0], goals[0], 'l’autre projet n’est même pas touché');
  assert.equal(totalSaved(after), 1957.6, 'et le total suit');
  for (const amount of [0, 0.01, 12.34, 2235, 99999.99])
    assert.equal(savedTotal(confirm(goals, [], 'b', 'voiture', amount, 5).goals[1]), amount);
}

// --- L'objectif ne change jamais, le solde peut le dépasser -------------------------
{
  const solo = [goal('voyage', 430, 2000)];
  assert.deepEqual(balanceShares(solo, 'voyage', 5000, 'keep', 'EUR'), { voyage: 5000 }, 'rien ne disparaît au-delà');
  assert.deepEqual(balanceShares(solo, 'voyage', 5000, 'share', 'EUR'), { voyage: 5000 }, 'personne à qui donner');
  const after = confirm(solo, [], 'b1', 'voyage', 5000, 5).goals[0];
  assert.equal(after.targetAmount, 2000);
  assert.equal(savedTotal(after), 5000);
  assert.equal(remainingAmount(after), 0);
  assert.equal(progressPct(after), 100);
  assert.equal(balanceFeedback(after, 0, euros), 'Tu as 5 000 €, tu avais prévu 2 000 €.');
  assert.equal(
    balanceFeedback(confirm(solo, [], 'b1', 'voyage', 500, 5).goals[0], 125, euros),
    '« voyage » : 500 € sur 2 000 €. Ton rythme maintenant : 125 € par mois.'
  );
}

// --- L'argent en plus : laissé là, ou mis sur les autres ---------------------------
{
  const goals = [goal('voyage', 300, 400), goal('rentree', 100, 600)];
  assert.deepEqual(balanceShares(goals, 'voyage', 600, 'keep', 'EUR'), { voyage: 600 });
  assert.deepEqual(balanceShares(goals, 'voyage', 600, 'share', 'EUR'), { voyage: 400, rentree: 300 });
  // Tous les projets remplis : le reste demeure sur celui qu'on met à jour.
  assert.deepEqual(balanceShares(goals, 'voyage', 5000, 'share', 'EUR'), { voyage: 4500, rentree: 600 });
  // Rien en trop : « partager » n'a rien à partager.
  assert.deepEqual(balanceShares(goals, 'voyage', 350, 'share', 'EUR'), { voyage: 350 });
  // Deux autres projets : selon ce qu'il manque à chacun. Un projet déjà rempli ne bouge pas.
  const four = [goal('a', 900, 1000), goal('b', 50, 550), goal('c', 50, 250), goal('d', 80, 80)];
  const shared = balanceShares(four, 'a', 1350, 'share', 'EUR');
  assert.deepEqual(shared, { a: 1000, b: 300, c: 150 });
}

// --- Rien ne se perd et rien ne s'invente, dans toutes les devises -------------------
{
  let seed = 7;
  const rand = (max) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * max);
  };
  for (let i = 0; i < 3000; i++) {
    const xaf = i % 2 === 0;
    const code = xaf ? 'XAF' : 'EUR';
    const amountOf = (max) => (xaf ? rand(max) * 25 : rand(max * 100) / 100);
    const goals = Array.from({ length: 1 + rand(4) }, (_, k) => goal(`g${k}`, amountOf(3000), amountOf(4000) + 1));
    const amount = amountOf(20000);
    assert.deepEqual(balanceShares(goals, 'g0', amount, 'keep', code), { g0: amount });
    const shares = balanceShares(goals, 'g0', amount, 'share', code);
    const before = goals.filter((g) => g.id !== 'g0' && shares[g.id] !== undefined);
    const given = before.reduce((sum, g) => sum + shares[g.id] - g.alreadyAvailable, 0);
    assert.ok(Math.abs(shares.g0 + given - amount) < 0.005, `${code} ${amount}`);
    for (const g of before) {
      assert.ok(shares[g.id] > g.alreadyAvailable, 'les autres ne perdent jamais rien');
      assert.ok(shares[g.id] <= g.targetAmount + 0.005, 'ni ne dépassent leur objectif');
      if (xaf) assert.ok(Number.isInteger(shares[g.id]), 'pas de centimes en FCFA');
    }
  }
  // Et des sommes rondes en FCFA.
  const cfa = [goal('a', 0, 100000), goal('b', 0, 700000), goal('c', 0, 500000)];
  const shares = balanceShares(cfa, 'a', 300000, 'share', 'XAF');
  assert.equal(total(shares), 300000);
  assert.ok(shares.b % 1000 === 0 && shares.c % 1000 === 0, JSON.stringify(shares));
}

// --- Quand demander : un gros écart, ou de l'argent en plus et un autre projet -------
{
  const solo = [goal('voyage', 430, 1200)];
  const ask = (amount, goals = solo) => reviewBalance(goals, goals[0].id, amount, 'EUR');
  assert.equal(ask(430), null);
  assert.equal(ask(300), null, 'un petit écart ne demande rien');
  assert.equal(ask(1200), null, 'atteindre son objectif non plus');
  assert.equal(ask(1289), null, 'le dépasser non plus : c’est une information');
  assert.equal(ask(1290).gap.kind, 'more', 'trois fois plus');
  assert.equal(ask(6000).gap.kind, 'more');
  assert.equal(ask(6000).surplus, null, 'aucun autre projet : pas de question sur l’argent en plus');
  assert.equal(ask(144), null);
  assert.equal(ask(143).gap.kind, 'less', 'trois fois moins');
  assert.equal(ask(0).gap.kind, 'empty');
  assert.equal(ask(500, [goal('neuf', 0, 1200)]), null, 'parti de zéro : rien à comparer');
  assert.equal(
    reviewMessage(ask(6000), euros),
    'MMG comptait 430 € de côté. Tu as écrit 6 000 €, environ 14 fois plus.'
  );
  assert.equal(
    reviewMessage(ask(1290), euros),
    'MMG comptait 430 € de côté. Tu as écrit 1 290 €, 3 fois plus.'
  );
  assert.equal(
    reviewMessage(ask(43), euros),
    'MMG comptait 430 € de côté. Tu as écrit 43 €, 10 fois moins.'
  );
  assert.match(reviewMessage(ask(0), euros), /il ne reste plus rien de côté\.$/);

  const two = [goal('voyage', 300, 400), goal('rentree', 100, 600)];
  assert.equal(ask(400, two), null, 'jusqu’à l’objectif : rien à demander');
  const extra = ask(600, two);
  assert.equal(extra.gap, null);
  assert.equal(extra.surplus.extra, 200);
  assert.equal(extra.estimated, 300, 'ce que CE projet avait');
  assert.deepEqual(extra.surplus.to, [{ id: 'rentree', name: 'rentree', missing: 500 }]);
  assert.equal(reviewMessage(extra, euros), '« voyage » aurait 200 € de plus que son objectif.');
  const options = surplusOptions(extra.surplus, euros);
  assert.equal(options.keep.title, 'Les laisser sur « voyage »');
  assert.equal(options.share.title, 'Les mettre sur « rentree »');
  assert.equal(options.share.body, 'Il lui manque 500 €.');
  const wayOver = ask(2000, two);
  assert.ok(wayOver.gap && wayOver.surplus, 'les deux questions dans la même fenêtre');
  // Déjà en trop, et pas davantage : la réponse a déjà été donnée.
  assert.equal(ask(600, [goal('voyage', 600, 400), goal('rentree', 100, 600)]), null);
  // Tout est rempli : l'argent en plus n'a nulle part où aller.
  assert.equal(ask(500, [goal('voyage', 400, 400), goal('rentree', 600, 600)]), null);
}

// --- La ligne d'historique et le retour en arrière -----------------------------------
{
  const start = [
    goal('voyage', 300, 1200, { contributions: [deposit('c1', 130, 3)] }),
    goal('rentree', 70, 600),
  ];
  const { goals, snapshots } = confirm(start, [], 'b1', 'voyage', 900, 5);
  const moves = balanceMoves(goals, snapshots);
  assert.equal(moves[0].before, 430);
  assert.equal(moves[0].after, 900);
  assert.deepEqual(moves[0].parts.map((p) => p.goalId), ['voyage'], 'une ligne pour ce projet-là');

  const gesture = recentGestures(goals, 3, snapshots)[0];
  assert.equal(gestureTitle(gesture), 'Solde réel');
  assert.equal(gesture.kind, 'balance');
  assert.equal(gesture.before, 430);
  assert.equal(allGestures(goals, 'voyage', snapshots).length, 2);
  assert.equal(allGestures(goals, 'rentree', snapshots).length, 0, 'rien dans l’historique de l’autre');
  assert.equal(recentGestures(goals, 3).length, 1, 'sans les soldes, rien ne change');

  // Un versement noté après le solde reste compté une fois le solde annulé.
  const later = goals.map((g) =>
    g.id === 'voyage' ? { ...g, contributions: [...g.contributions, deposit('c2', 50, 8)] } : g
  );
  assert.equal(gestureUndoable(later, gesture, snapshots), true);
  assert.equal(totalWithoutGesture(later, 'b1', snapshots), 550);
  const undone = withoutBalance(later, snapshots, 'b1');
  assert.deepEqual(undone.goals.map(savedTotal), [480, 70], 'il retrouve le sien, plus ce qui a suivi');
  assert.deepEqual(undone.balanceSnapshots, []);
  assert.equal(undone.goals[0].balanceConfirmedAt, undefined);

  // Le versement d'avant est bloqué par le solde, mais l'annuler le débloquerait.
  const old = allGestures(goals, undefined, snapshots).find((g) => g.key === 'c1');
  assert.equal(gestureUndoable(goals, old, snapshots), false);
  assert.equal(freedByBalanceUndo(goals, old, snapshots), true);
  // Le solde d'un projet ne bloque pas les versements d'un autre.
  const other = confirm(start, [], 'b9', 'rentree', 90, 5);
  assert.equal(gestureUndoable(other.goals, old, other.snapshots), true);

  // Deux soldes du même projet : le dernier s'annule, et on retombe sur le premier.
  const second = confirm(later, snapshots, 'b2', 'voyage', 700, 10);
  assert.equal(balanceUndoable(second.goals, second.snapshots, 'b2'), true);
  assert.equal(balanceUndoable(second.goals, second.snapshots, 'b1'), false);
  assert.equal(withoutBalance(second.goals, second.snapshots, 'b1'), null);
  assert.equal(balanceMoves(second.goals, second.snapshots)[0].before, 950);
  const back = withoutBalance(second.goals, second.snapshots, 'b2');
  assert.deepEqual(back.goals.map(savedTotal), [950, 70]);
  assert.deepEqual(back.balanceSnapshots.map((s) => s.id), ['b1']);

  // Un solde sur chaque projet : chacun s'annule sans défaire l'autre.
  const both = confirm(later, snapshots, 'b3', 'rentree', 200, 10);
  assert.equal(balanceUndoable(both.goals, both.snapshots, 'b1'), true);
  assert.equal(balanceMoves(both.goals, both.snapshots)[0].before, 70);
  assert.deepEqual(withoutBalance(both.goals, both.snapshots, 'b1').goals.map(savedTotal), [480, 200]);
  assert.deepEqual(withoutBalance(both.goals, both.snapshots, 'b3').goals.map(savedTotal), [950, 70]);

  // L'argent en plus donné à un autre : une seule ligne, et les deux reviennent.
  const gift = confirm(start, [], 'b4', 'voyage', 1500, 5, 'share');
  assert.deepEqual(gift.goals.map(savedTotal), [1200, 370]);
  assert.equal(balanceMoves(gift.goals, gift.snapshots)[0].parts.length, 2);
  assert.equal(sharedElsewhere(gift.goals, gift.snapshots, 'voyage', euros), ' Et 300 € de plus sur « rentree ».');
  assert.equal(sharedElsewhere(goals, snapshots, 'voyage', euros), '', 'rien à dire quand rien n’est parti');
  assert.deepEqual(withoutBalance(gift.goals, gift.snapshots, 'b4').goals.map(savedTotal), [430, 70]);

  // Un projet supprimé depuis : sa somme a pu passer ailleurs, on ne la rend plus.
  assert.equal(balanceUndoable(gift.goals.slice(0, 1), gift.snapshots, 'b4'), false);
  assert.equal(balanceMoves(gift.goals.slice(0, 1), gift.snapshots)[0].before, null);
}

// --- Les soldes d'avant, partagés entre tous les projets, restent lisibles ------------
{
  // Tels qu'ils sont enregistrés sur les téléphones : un total, et la part de chacun.
  const old = { id: 'v1', amount: 433, date: day(5), allocations: { vivre: 297.1, voiture: 135.9 }, unallocatedAmount: 0 };
  const goals = [
    { ...goal('vivre', 0, 1234), confirmedBalance: 297.1, balanceConfirmedAt: day(5) },
    { ...goal('voiture', 0, 2235), confirmedBalance: 135.9, balanceConfirmedAt: day(5) },
  ];
  assert.equal(balanceMoves(goals, [old])[0].after, 433);
  const next = confirm(goals, [old], 'b1', 'voiture', 433, 8);
  assert.deepEqual(next.goals.map(savedTotal), [297.1, 433]);
  assert.equal(balanceMoves(next.goals, next.snapshots)[0].before, 135.9);
  assert.deepEqual(withoutBalance(next.goals, next.snapshots, 'b1').goals.map(savedTotal), [297.1, 135.9]);
}

// --- L'échéancier changé à cause du solde revient aussi ------------------------------
{
  const { goals, snapshots } = confirm([goal('voyage', 300, 1200)], [], 'b1', 'voyage', 100, 5);
  const before = { targetDate: goals[0].targetDate, plannedMonthly: undefined };
  const after = { targetDate: new Date(2028, 3, 2, 12).toISOString(), plannedMonthly: 70 };
  const planned = [{ ...snapshots[0], plans: { voyage: { before, after } } }];
  const applied = [{ ...goals[0], ...after }];
  assert.equal(withoutBalance(applied, planned, 'b1').goals[0].targetDate, before.targetDate);
  assert.equal(withoutBalance(applied, planned, 'b1').goals[0].plannedMonthly, undefined);
  assert.equal(gestureChangesPlan(applied, 'b1', planned), true, 'l’annulation annonce l’échéance');
  assert.equal(gestureChangesPlan(goals, 'b1', snapshots), false);
  // Réglé à la main depuis : sa décision reste.
  const his = [{ ...applied[0], plannedMonthly: 90 }];
  assert.equal(withoutBalance(his, planned, 'b1').goals[0].plannedMonthly, 90);

  // « Appliquer » a pu changer aussi l'échéance d'un projet dont le montant n'a pas bougé.
  const other = { ...goal('rentree', 70, 600), ...after };
  const wide = [{ ...snapshots[0], plans: { voyage: { before, after }, rentree: { before, after } } }];
  const restored = withoutBalance([applied[0], other], wide, 'b1').goals[1];
  assert.equal(restored.targetDate, before.targetDate);
  assert.equal(savedTotal(restored), 70, 'son montant, lui, ne change pas');

  // Une conversion entre-temps ne casse pas ce retour.
  const converted = convertFinancialData({ goals: applied, balanceSnapshots: planned }, 655.957, 'XAF');
  assert.equal(
    withoutBalance(converted.goals, converted.balanceSnapshots, 'b1').goals[0].targetDate,
    before.targetDate
  );
}

// --- Les écrans ------------------------------------------------------------------------
const modal = read('src/components/balance-modal.tsx');
const actions = read('src/lib/actions.ts');
const store = read('src/lib/store.ts');
const fiche = read('src/app/goal/[id].tsx');
const list = read('src/components/history-list.tsx');
const overview = read('src/app/projects.tsx');
assert.match(modal, /'On vérifie ensemble \?' : "Où va l'argent en plus \?"/);
assert.match(modal, /label="Corriger"/);
assert.match(modal, /"Oui, c'est bien ça"/);
assert.match(modal, /Cet objectif ne change pas\./);
assert.match(modal, /disabled=\{waiting\}/, 'le bouton attend la réponse, rien n’est coché d’avance');
assert.match(modal, /useState<SurplusChoice \| null>\(null\)/);
assert.match(actions, /for \(const \[id, confirmedBalance\] of Object\.entries\(allocations\)\) \{\s*state\.updateGoal\(id, \{ confirmedBalance, balanceConfirmedAt: snapshot\.date \}\);/);
assert.doesNotMatch(actions, /confirmGoalBalance[\s\S]{0,900}targetAmount/, 'l’objectif n’est jamais touché');
// La fenêtre dit de quel projet elle parle, et n'annonce plus un total.
assert.match(modal, /`Combien as-tu réellement de côté pour « \$\{goal\.name\} » \?`/);
assert.match(modal, /Seulement pour ce projet : le cercle affichera ce montant\./);
assert.doesNotMatch(modal, /tous projets confondus|global/i);
assert.match(fiche, /goalId=\{goal\.id\}/);
assert.match(fiche, /confirmGoalBalance\(goal\.id, amount, surplus\)/);
assert.doesNotMatch(fiche, /tous projets confondus/);
assert.match(actions, /else await undoBalance\(key\);/);
assert.match(store, /removeBalanceSnapshot: \(id\) =>\s*set\(\(s\) => withoutBalance\(/);
assert.match(fiche, /\{extra > 0 \? 'En plus' : 'Restant'\}/);
assert.match(fiche, /Tu avais prévu \{glance\(goal\.targetAmount\)\}, tu as \{glance\(saved\)\}\./);
assert.match(list, /'Annuler ce solde'/);
assert.match(list, /annule d'abord ce solde/);
assert.match(overview, /recentGestures\(goals, 3, balanceSnapshots\)/);

console.log('Tests solde réel : OK');
