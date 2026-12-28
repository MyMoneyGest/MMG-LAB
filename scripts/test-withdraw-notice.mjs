import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// « C'est noté » au retour d'un imprévu (Patrick, 28/12/2026).

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const load = (file, modules = {}) => {
  const compiled = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = { exports: {} };
  new Function('exports', 'module', 'require', compiled)(loaded.exports, loaded, (id) => modules[id] ?? {});
  return loaded.exports;
};
const create = () => (init) => {
  let state;
  const set = (patch) => { state = { ...state, ...patch }; };
  state = init(set);
  return { getState: () => state };
};
const { useWithdrawNotice, withdrawNoticeMessage } = load('src/lib/withdraw-notice.ts', {
  zustand: { create },
  './format': load('src/lib/format.ts', { './currency': load('src/lib/currency.ts') }),
});

// --- Ce que dit la fenêtre, selon le rythme du projet --------------------------------
const money = (amount) => `${amount} €`;
const august = new Date(2027, 7, 15).toISOString();
const say = (effect) => withdrawNoticeMessage([{ name: 'Voyage', effect }], 50, money);
const start = "Ton imprévu de 50 € est bien noté sur « Voyage ».\n\nÇa arrive, et l'argent de côté sert aussi à ça.";

assert.equal(
  say({ kind: 'classic', monthlyBefore: 100, monthlyAfter: 105, end: august, reopened: false }),
  `${start} Ton projet continue : 105 € par mois, jusqu'en août 2027.`
);
assert.equal(
  say({ kind: 'fixed', monthly: 80, endBefore: august, endAfter: august, reopened: false }),
  `${start} Ton projet continue : 80 € par mois, jusqu'en août 2027.`
);
assert.equal(
  say({ kind: 'fixed', monthly: 80, endBefore: august, endAfter: august, reopened: true }),
  `${start} Ton projet reprend : 80 € par mois, jusqu'en août 2027.`
);
assert.equal(say({ kind: 'free' }), `${start} Ton projet continue, à ton rythme.`);
assert.equal(say({ kind: 'reached' }), `${start} Ton objectif reste atteint.`);
assert.match(say({ kind: 'past_due', remaining: 200, reopened: false }), /La date prévue est passée : tu peux en choisir une autre/);
assert.equal(say({ kind: 'none' }), start);
assert.equal(
  withdrawNoticeMessage([{ name: 'A', effect: { kind: 'free' } }, { name: 'B', effect: { kind: 'free' } }], 50, money),
  "Ton imprévu de 50 € est bien noté sur 2 projets.\n\nÇa arrive, et l'argent de côté sert aussi à ça. Tes projets continuent."
);
// La dépense est peut-être grave : on ne dit pas le contraire.
assert.doesNotMatch(read('src/lib/withdraw-notice.ts').split('export function withdrawNoticeMessage')[1], /pas grave/);

useWithdrawNotice.getState().show({ splitId: 's1', message: 'x', rings: {} });
assert.equal(useWithdrawNotice.getState().notice.splitId, 's1');
useWithdrawNotice.getState().clear();
assert.equal(useWithdrawNotice.getState().notice, null);

// --- Elle s'affiche au retour, une fois, et jamais pour un imprévu annulé --------------
const dialog = read('src/components/withdraw-notice.tsx');
assert.match(dialog, /if \(!focused \|\| !notice\) return;/);
assert.match(dialog, /if \(!contributionsOfGesture\(useStore\.getState\(\)\.goals, notice\.splitId\)\.length\) \{\s*clear\(\);/);
assert.match(dialog, /title="C'est noté"/);
const withdraw = read('src/app/withdraw.tsx');
assert.match(withdraw, /await confirmSplitWithdrawal\([\s\S]*?useWithdrawNotice\.getState\(\)\.show\(\{/);
for (const page of ['src/app/goal/[id].tsx', 'src/app/projects.tsx']) {
  assert.equal(read(page).match(/<WithdrawNoticeDialog/g)?.length, 1, page);
}
// L'anneau garde son niveau d'avant sous la fenêtre, puis recule : le même mouvement qu'un
// versement, sans rouge (« le but n'est pas de culpabiliser »).
const goalPage = read('src/app/goal/[id].tsx');
assert.match(goalPage, /if \(withdrawNotice\?\.rings\[id\]\) showRing\(\);/);
assert.match(goalPage, /const heldRing = ringBefore \?\? withdrawNotice\?\.rings\[goal\.id\];/);
assert.match(goalPage, /if \(before\) setGain\(\{ amount: -before\.part, from: before\.pct \}\);/);
assert.match(dialog, /if \(notice\) onRead\?\.\(notice\);\s*setTimeout\(clear, HOLD_MS\);/);
const ui = read('src/components/ui.tsx');
assert.match(ui, /ringLeft: \{ fontFamily: fonts\.sansBold, color: colors\.textSecondary \}/);
assert.match(ui, /\{target < from \? \(/);
// Les étiquettes attendent que la fenêtre soit lue.
assert.match(read('src/app/goal/[id].tsx'), /!withdrawNotice &&\s*gain === null;/);
assert.match(read('src/app/projects.tsx'), /ready=\{tab === 'projects' && !withdrawNotice\}/);

console.log("Tests du retour d'imprévu : texte, affichage unique et annulation validés.");
