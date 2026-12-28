import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// L'anneau à l'ouverture et après un versement.

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const { outputText } = ts.transpileModule(read('src/lib/ring-move.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const module = { exports: {} };
new Function('exports', 'module', outputText)(module.exports, module);
const { ringMove, localDay } = module.exports;
const levels = (move) => move?.steps.map((step) => step.to);

// Un versement : de l'ancien niveau au nouveau, sans repasser par zéro.
assert.deepEqual(levels(ringMove(12, 28, false)), [28]);
assert.equal(ringMove(12, 28, false).restart, false);
assert.ok(ringMove(12, 13, false).steps[0].ms >= 1000, "même un petit pas prend le temps d'être vu");
// Un imprévu : l'anneau redescend.
assert.deepEqual(levels(ringMove(28, 12, false)), [12]);
// Rien n'a changé : rien ne bouge.
assert.equal(ringMove(28, 28, false), null);
assert.equal(ringMove(0, 0, true), null, 'un projet encore à zéro ne bouge pas');
// L'ouverture : de zéro au niveau réel, sans jamais le dépasser ni redescendre dessus.
for (const level of [0.4, 1, 28, 99]) {
  assert.deepEqual(levels(ringMove(0, level, false)), [level]);
  // Au premier retour du jour, l'anneau se vide puis remonte.
  assert.deepEqual(levels(ringMove(level, level, true)), [0, level]);
}
assert.ok(ringMove(28, 28, true).steps.reduce((ms, step) => ms + step.ms, 0) <= 1500, 'une seconde et demie au plus');
// Objectif atteint : un tour complet.
assert.deepEqual(ringMove(80, 100, false), { restart: true, steps: [{ to: 100, ms: 1400 }] });
assert.deepEqual(levels(ringMove(100, 100, true)), [0, 100]);
assert.equal(ringMove(100, 100, false), null);

// Le jour est celui du téléphone.
assert.equal(localDay(new Date(2026, 11, 28, 0, 5)), '2026-12-28');
assert.notEqual(localDay(new Date(2026, 11, 28, 23, 59)), localDay(new Date(2026, 11, 29, 0, 1)));

const goal = read('src/app/goal/[id].tsx');
const at = goal.indexOf('const closeConfirmation');
const closing = goal.slice(at, at + 600);
assert.match(goal, /onClose=\{closeConfirmation\}/);
assert.match(goal, /const showRing = \(\) => scrollRef\.current\?\.scrollTo\(\{ y: 0/, '« Continuer » ramène sur le cercle');
assert.match(goal, /onLeave=\{showRing\}/);
assert.match(closing, /setGain\(\{ amount: confirmation\.amount, from: ringBefore\.pct \}\)/);
assert.match(goal, /if \(!noted\) setRingBefore\(null\)/, "un versement qui échoue ne bloque pas l'anneau");
assert.match(goal, /text:\s*heldRing \|\| hideAmounts\s*\? undefined\s*: `\$\{gain\.amount < 0 \? '−' : '\+'\} /, "montants masqués : le gain ne s'écrit pas");
assert.match(read('src/components/ui.tsx'), /target > from && target < 100/, 'la part ajoutée, jamais une part retirée');
assert.match(read('src/components/ring-progress.ts'), /&& !reduced/, 'réduire les animations : rien ne se rejoue');

// « C'est noté » part en fondu enchaîné, et ne se ferme qu'une fois.
const overlay = read('src/components/confirmation-overlay.tsx');
assert.match(overlay, /if \(leaving \|\| !visible\) return;/, "ni deux fois, ni pendant l'enregistrement");
assert.match(overlay, /onShow=\{arrive\}/);
assert.match(overlay, /setTimeout\(arrive, SHOW_FALLBACK_MS\)/, 'jamais une fenêtre invisible qui bloque');
assert.match(overlay, /onRequestClose=\{leave\}/, 'le retour Android passe par le même fondu');
assert.match(overlay, /setTimeout\(onClose, LEAVE_MS\)/);

// Les deux questions d'avant : une seule fenêtre, et pas de double appui.
assert.equal((goal.match(/<QuestionModal/g) ?? []).length, 1);
assert.match(read('src/components/question-modal.tsx'), /pointerEvents=\{settled === step \? 'auto' : 'none'\}/);

console.log("Tests anneau : versement, imprévu, objectif atteint et ouverture validés.");
