import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le solde réel (28/12/2026) : « l'objectif ne devrait pas changer, c'est juste le
// solde qui change ». La répartition, la question posée avant d'enregistrer, la ligne
// d'historique et le retour en arrière, testés sur le VRAI code.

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
  splitBalance,
  reviewBalance,
  reviewMessage,
  surplusOptions,
  balanceFeedback,
  balanceMoves,
  undoableBalance,
  withoutBalance,
} = load('balance');
const { savedTotal, remainingAmount, progressPct, estimatedGlobalBalance } = load('plan');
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
/** Ce que fait `reconcileGlobalBalance` aux données. */
const confirm = (goals, snapshots, id, amount, n, surplus = 'keep', code = 'EUR') => {
  const allocations = splitBalance(goals, amount, surplus, code);
  return {
    goals: goals.map((g) => ({
      ...g,
      confirmedBalance: allocations[g.id],
      balanceConfirmedAt: day(n),
    })),
    snapshots: [...snapshots, { id, amount, date: day(n), allocations, unallocatedAmount: 0 }],
  };
};

// --- L'objectif ne change jamais, le solde peut le dépasser -------------------------
{
  const solo = [goal('voyage', 430, 2000)];
  assert.deepEqual(splitBalance(solo, 5000, 'keep', 'EUR'), { voyage: 5000 }, 'rien ne disparaît au-delà');
  const after = confirm(solo, [], 'b1', 5000, 5).goals[0];
  assert.equal(after.targetAmount, 2000);
  assert.equal(savedTotal(after), 5000);
  assert.equal(remainingAmount(after), 0);
  assert.equal(progressPct(after), 100);
  assert.equal(balanceFeedback(after, 0, euros), 'Tu as 5 000 €, tu avais prévu 2 000 €.');
  assert.equal(
    balanceFeedback(confirm(solo, [], 'b1', 500, 5).goals[0], 125, euros),
    '« voyage » : 500 € sur 2 000 €. Ton rythme maintenant : 125 € par mois.'
  );
}

// --- La base : le dernier montant connu de chaque projet, pas celui de la création ---
{
  // Créés à 100 et 100, mais le premier a reçu 200 depuis : il pèse 300 sur 400.
  const goals = [goal('a', 100, 1000, { contributions: [deposit('c', 200, 3)] }), goal('b', 100, 1000)];
  assert.deepEqual(splitBalance(goals, 800, 'keep', 'EUR'), { a: 600, b: 200 }, 'plus');
  assert.deepEqual(splitBalance(goals, 200, 'keep', 'EUR'), { a: 150, b: 50 }, 'moins : même base');
  assert.deepEqual(splitBalance(goals, 400, 'keep', 'EUR'), { a: 300, b: 100 }, 'le même solde ne bouge rien');
  assert.deepEqual(splitBalance(goals, 0, 'keep', 'EUR'), { a: 0, b: 0 });
  // Rien nulle part : il ne reste que les objectifs.
  assert.deepEqual(splitBalance([goal('a', 0, 1000), goal('b', 0, 3000)], 400, 'keep', 'EUR'), { a: 100, b: 300 });
}

// --- L'argent en plus : laissé là, ou mis sur les autres ---------------------------
{
  const goals = [goal('voyage', 300, 400), goal('rentree', 100, 600)];
  assert.deepEqual(splitBalance(goals, 800, 'keep', 'EUR'), { voyage: 600, rentree: 200 });
  assert.deepEqual(splitBalance(goals, 800, 'share', 'EUR'), { voyage: 400, rentree: 400 });
  // Tous les projets remplis : le reste revient à ceux qui débordaient, il ne se perd pas.
  const full = splitBalance(goals, 5000, 'share', 'EUR');
  assert.equal(total(full), 5000);
  assert.ok(full.voyage >= 400 && full.rentree >= 600);
  // Deux autres projets : selon ce qu'il manque à chacun.
  const three = [goal('a', 900, 1000), goal('b', 50, 550), goal('c', 50, 250)];
  const shared = splitBalance(three, 1300, 'share', 'EUR');
  assert.equal(shared.a, 1000);
  assert.equal(total(shared), 1300);
  assert.ok(shared.b > shared.c, 'celui à qui il manque le plus reçoit le plus');
  assert.ok(shared.b <= 550 && shared.c <= 250);
}

// --- La somme est toujours exactement celle saisie, dans toutes les devises ---------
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
    for (const surplus of ['keep', 'share']) {
      const shares = splitBalance(goals, amount, surplus, code);
      assert.equal(total(shares), amount, `${code} ${surplus} ${amount}`);
      for (const value of Object.values(shares)) {
        assert.ok(value >= 0);
        if (xaf) assert.ok(Number.isInteger(value), 'pas de centimes en FCFA');
      }
    }
  }
  // Et des parts rondes en FCFA.
  const cfa = splitBalance([goal('a', 100000, 900000), goal('b', 200000, 900000)], 500000, 'keep', 'XAF');
  assert.equal(total(cfa), 500000);
  assert.ok(Object.values(cfa).some((value) => value % 500 === 0), JSON.stringify(cfa));
}

// --- Quand demander : un gros écart, ou de l'argent en plus et un autre projet -------
{
  const solo = [goal('voyage', 430, 1200)];
  const ask = (amount, goals = solo) => reviewBalance(goals, totalSaved(goals), amount, 'EUR');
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
  assert.equal(ask(500, two), null, 'sous les objectifs : rien à demander');
  const extra = ask(800, two);
  assert.equal(extra.gap, null);
  assert.equal(extra.surplus.extra, 200);
  assert.deepEqual(extra.surplus.to, [{ id: 'rentree', name: 'rentree', missing: 400 }]);
  assert.equal(reviewMessage(extra, euros), '« voyage » dépasserait son objectif de 200 €.');
  const options = surplusOptions(extra.surplus, euros);
  assert.equal(options.keep.title, 'Les laisser sur « voyage »');
  assert.equal(options.share.title, 'Les mettre sur « rentree »');
  assert.equal(options.share.body, 'Il lui manque 400 €.');
  const wayOver = ask(2000, two);
  assert.ok(wayOver.gap && wayOver.surplus, 'les deux questions dans la même fenêtre');
  // Déjà en trop, et pas davantage : la réponse a déjà été donnée.
  assert.equal(ask(700, [goal('voyage', 600, 400), goal('rentree', 100, 600)]), null);
  // Tout est rempli : l'argent en plus n'a nulle part où aller.
  assert.equal(ask(1100, [goal('voyage', 400, 400), goal('rentree', 600, 600)]), null);
}

// --- La ligne d'historique et le retour en arrière -----------------------------------
{
  const start = [
    goal('voyage', 300, 1200, { contributions: [deposit('c1', 130, 3)] }),
    goal('rentree', 70, 600),
  ];
  const { goals, snapshots } = confirm(start, [], 'b1', 6000, 5);
  const moves = balanceMoves(goals, snapshots);
  assert.equal(moves[0].before, 500);
  assert.equal(moves[0].after, 6000);
  assert.deepEqual(moves[0].parts.map((p) => p.before), [430, 70]);

  const gesture = recentGestures(goals, 3, snapshots)[0];
  assert.equal(gestureTitle(gesture), 'Solde réel');
  assert.equal(gesture.kind, 'balance');
  assert.equal(gesture.before, 500);
  assert.equal(allGestures(goals, 'rentree', snapshots).length, 1, 'visible sur chaque projet concerné');
  assert.equal(recentGestures(goals, 3).length, 1, 'sans les soldes, rien ne change');

  // Un versement noté après le solde reste compté une fois le solde annulé.
  const later = goals.map((g) =>
    g.id === 'voyage' ? { ...g, contributions: [...g.contributions, deposit('c2', 50, 8)] } : g
  );
  assert.equal(gestureUndoable(later, gesture, snapshots), true);
  assert.equal(totalWithoutGesture(later, 'b1', snapshots), 550);
  const undone = withoutBalance(later, snapshots, 'b1');
  assert.deepEqual(undone.goals.map(savedTotal), [480, 70], 'chacun retrouve le sien, plus ce qui a suivi');
  assert.deepEqual(undone.balanceSnapshots, []);
  assert.equal(undone.goals[0].balanceConfirmedAt, undefined);
  assert.equal(estimatedGlobalBalance(undone.goals, undone.balanceSnapshots), 550);

  // Le versement d'avant est bloqué par le solde, mais l'annuler le débloquerait.
  const old = allGestures(goals, undefined, snapshots).find((g) => g.key === 'c1');
  assert.equal(gestureUndoable(goals, old, snapshots), false);
  assert.equal(freedByBalanceUndo(goals, old, snapshots), true);

  // Deux soldes : seul le dernier s'annule, et on retombe sur le premier.
  const second = confirm(later, snapshots, 'b2', 900, 10);
  assert.equal(undoableBalance(second.goals, second.snapshots).id, 'b2');
  assert.equal(withoutBalance(second.goals, second.snapshots, 'b1'), null);
  assert.equal(balanceMoves(second.goals, second.snapshots)[0].before, 6050);
  const back = withoutBalance(second.goals, second.snapshots, 'b2');
  assert.equal(totalSaved(back.goals), 6050);
  assert.deepEqual(back.balanceSnapshots.map((s) => s.id), ['b1']);

  // Un projet supprimé depuis : sa somme a pu passer ailleurs, on ne la rend plus.
  assert.equal(undoableBalance(goals.slice(0, 1), snapshots), null);
  assert.equal(balanceMoves(goals.slice(0, 1), snapshots)[0].before, null);
  // Un projet créé depuis n'y change rien.
  const withNew = [...goals, goal('neuf', 40, 100, { createdAt: day(9) })];
  assert.equal(withoutBalance(withNew, snapshots, 'b1').goals[2], withNew[2]);
}

// --- L'échéancier changé à cause du solde revient aussi ------------------------------
{
  const { goals, snapshots } = confirm([goal('voyage', 300, 1200)], [], 'b1', 100, 5);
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
assert.match(actions, /confirmedBalance: allocations\[goal\.id\] \?\? 0/);
assert.doesNotMatch(actions, /reconcileGlobalBalance[\s\S]{0,900}targetAmount/, 'l’objectif n’est jamais touché');
assert.match(actions, /else await undoBalance\(key\);/);
assert.match(store, /removeBalanceSnapshot: \(id\) =>\s*set\(\(s\) => withoutBalance\(/);
assert.match(fiche, /\{extra > 0 \? 'En plus' : 'Restant'\}/);
assert.match(fiche, /Tu avais prévu \{glance\(goal\.targetAmount\)\}, tu as \{glance\(saved\)\}\./);
assert.match(list, /'Annuler ce solde'/);
assert.match(list, /annule d'abord ce solde/);
assert.match(overview, /recentGestures\(goals, 3, balanceSnapshots\)/);

console.log('Tests solde réel : OK');
