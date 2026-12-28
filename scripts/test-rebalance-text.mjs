import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// La fenêtre « On ajuste ton rythme ? » (28/12/2026), lue situation par situation sur de
// VRAIES propositions : une phrase juste dans un cas peut être fausse dans l'autre.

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
const { rebalanceText } = load('rebalance-text');
const { buildRebalanceProposalForCapacity } = load('plan');
const { formatLongDate } = load('format');

assert.equal(formatLongDate(new Date(2028, 1, 1, 9)), '1er février 2028');
assert.equal(formatLongDate(new Date(2027, 7, 28, 9)), '28 août 2027');

const now = new Date(2026, 11, 28, 12);
const goal = (id, saved, target, extra = {}) => ({
  id,
  name: id,
  category: 'autre',
  targetAmount: target,
  alreadyAvailable: saved,
  targetDate: new Date(2027, 7, 28, 9).toISOString(),
  reminderDay: 1,
  rhythm: 'stable',
  savingsMode: 'guided',
  nextReminderAt: new Date(2027, 0, 1, 9).toISOString(),
  createdAt: new Date(2026, 10, 2, 9).toISOString(),
  contributions: [],
  ...extra,
});
const euros = (amount) =>
  `${amount.toLocaleString('fr-FR', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).replace(/\s/g, ' ')} €`;
const text = (goals, capacity, reason = 'balance') =>
  rebalanceText(buildRebalanceProposalForCapacity(goals, capacity, now, 'EUR'), reason, euros);

// --- Le texte validé par Patrick, mot pour mot -------------------------------------
const approved = text([goal('voyage', 90, 1200)], 80);
assert.equal(approved.title, 'On ajuste ton rythme ?');
assert.equal(
  approved.body,
  "Pour garder ta date, il faudrait 138,75 € par mois. D'après ton budget, 80 € serait plus confortable. En repoussant au 1er février 2028, tu serais à environ 79 € par mois."
);
assert.equal(approved.eyebrow, 'Solde enregistré');
assert.equal(approved.canApply, true);
assert.deepEqual(approved.rows, [], 'un seul projet : tout est dans la phrase');

// --- Selon ce qui a ouvert la fenêtre ----------------------------------------------
assert.equal(text([goal('voyage', 90, 1200)], 80, 'budget').eyebrow, 'Budget enregistré');
assert.match(text([goal('voyage', 90, 1200)], 80, 'review').body, /^La dernière fois, tu as gardé ta date\. Pour la garder, il faudrait/);
const monthly = text([goal('voyage', 90, 1200)], 80, 'monthly');
assert.equal(monthly.eyebrow, 'Montant enregistré');
assert.match(monthly.body, /Tu mets 80 € de côté par mois\. En repoussant au/);
assert.doesNotMatch(monthly.body, /budget/, 'son montant à elle, pas un budget');

// --- Selon le projet ------------------------------------------------------------------
// Un montant fixé : c'est la date qui bouge toute seule, on ne parle pas de la garder.
const fixed = text([goal('voyage', 90, 1200, { plannedMonthly: 150 })], 80);
assert.match(fixed.body, /^Ton plan demande 150 € par mois\. D'après ton budget, 80 €/);
assert.doesNotMatch(fixed.body, /garder ta date/);
// Des mensualités qui changent en route : un maximum et un début, pas un montant unique.
const varying = text([goal('voyage', 90, 1200, { rhythm: 'progressive' })], 80);
assert.match(varying.body, /il faudrait jusqu'à \d/);
assert.match(varying.body, /tu commencerais à environ/);
// Plusieurs projets : le total est dit « en tout », et chacun a sa ligne.
const several = text([goal('voyage', 90, 1200), goal('rentree', 60, 600)], 100);
assert.match(several.body, /^Pour garder tes dates, il faudrait environ \d+ € par mois en tout\. D'après ton budget, 100 € en tout serait/);
assert.match(several.body, /Voici ce que ça donnerait :$/);
assert.equal(several.rows.length, 2);
assert.match(several.rows[0].dates, /^28 août 2027 → 1er \S+ 20\d\d$/);
assert.match(several.rows[0].monthly, /^environ \d+ € par mois$/);

// --- Quand tout va bien, ou quand rien ne tient -----------------------------------------
const faster = text([goal('voyage', 300, 1200)], 200);
assert.equal(faster.title, 'Tu peux aller plus vite');
assert.match(faster.body, /^Ton plan demande 112,50 € par mois\. D'après ton budget, tu pourrais aller jusqu'à 200 €\. En avançant au 1er \S+ 2027, .* Rien ne t'y oblige\.$/);
const steady = text([goal('voyage', 300, 1200)], 118);
assert.equal(steady.title, 'Ton rythme tient');
assert.equal(steady.body, 'Ton plan demande 112,50 € par mois. Ton budget le permet : rien à changer.');
assert.equal(steady.canApply, false);
const nothing = text([goal('voyage', 90, 1200)], 0);
assert.equal(nothing.title, "On garde ta date pour l'instant");
assert.match(nothing.body, /il ne reste rien à mettre de côté pour le moment\. Tu pourras ajuster ton budget ou ton projet quand tu voudras\.$/);
assert.equal(nothing.canApply, false);
assert.match(text([goal('voyage', 0, 1200)], 1).body, /Aucune autre date ne tient dans ce montant\./);

// --- Jamais les mots d'avant, dans aucune situation ---------------------------------------
const all = [];
for (const reason of ['budget', 'balance', 'review', 'monthly'])
  for (const capacity of [0, 1, 40, 118, 300, 2000])
    for (const goals of [
      [goal('a', 90, 1200)],
      [goal('a', 90, 1200, { plannedMonthly: 150 })],
      [goal('a', 90, 1200, { rhythm: 'progressive' })],
      [goal('a', 90, 1200), goal('b', 60, 600, { plannedMonthly: 50 })],
    ]) {
      const { eyebrow, title, body, rows, canApply } = text(goals, capacity, reason);
      const said = [eyebrow, title, body, ...rows.flatMap((row) => [row.dates, row.monthly])].join(' ');
      assert.doesNotMatch(said, /capacité|prudente|effort|exigeant|enveloppe|réaliste|undefined|NaN|Invalid/i, said);
      assert.ok(canApply || !rows.length);
      if (goals.length > 1) assert.doesNotMatch(body, /\bta date\b|\bton plan\b/i, body);
      all.push(said);
    }
assert.ok(all.length === 96);

const modal = read('src/components/rebalance-modal.tsx');
assert.match(modal, /label="Garder mes plans"/);
assert.match(modal, /\{text\.canApply \? \(/);

console.log('Tests ajustement du rythme : OK');
