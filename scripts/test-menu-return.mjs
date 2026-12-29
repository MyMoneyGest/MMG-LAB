import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le retour au menu (Patrick, 28/12/2026) : sans rien avoir changé, on retrouve le menu ;
// après un enregistrement, on voit le résultat.

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const { outputText } = ts.transpileModule(read('src/lib/menu-return.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const module = { exports: {} };
new Function('exports', 'module', outputText)(module.exports, module);
const { awaitMenuReturn, forgetMenuReturns, takeMenuReturn, pageRemoved } = module.exports;

// Rien n'a été ouvert depuis le menu : revenir sur un écran ne l'ouvre pas.
assert.equal(takeMenuReturn('a'), false);

// La flèche, le bouton du téléphone et le glissement : le menu se rouvre, une seule fois.
for (const back of ['GO_BACK', 'POP']) {
  awaitMenuReturn('a');
  pageRemoved(back);
  assert.equal(takeMenuReturn('b'), false, 'pas le menu d’un autre écran');
  assert.equal(takeMenuReturn('a'), true, back);
  assert.equal(takeMenuReturn('a'), false, 'le retour suivant est un retour ordinaire');
}

// Un projet créé (remplace la page), un plan ajusté ou un projet supprimé (remonte la pile).
for (const elsewhere of ['REPLACE', 'POP_TO', 'POP_TO_TOP', 'RESET', 'NAVIGATE']) {
  awaitMenuReturn('a');
  pageRemoved(elsewhere);
  assert.equal(takeMenuReturn('a'), false, elsewhere);
}

// Une page ouverte du menu d'une page ouverte du menu : chaque retour rouvre le sien.
awaitMenuReturn('ensemble');
awaitMenuReturn('budget');
pageRemoved('GO_BACK');
assert.equal(takeMenuReturn('budget'), true);
pageRemoved('GO_BACK');
assert.equal(takeMenuReturn('ensemble'), true);
// Et un enregistrement les oublie tous.
awaitMenuReturn('ensemble');
awaitMenuReturn('budget');
forgetMenuReturns();
assert.equal(takeMenuReturn('budget') || takeMenuReturn('ensemble'), false);

// --- Le branchement ----------------------------------------------------------------
assert.match(read('src/app/_layout.tsx'), /screenListeners=\{\{ beforeRemove: \(event\) => pageRemoved\(event\.data\.action\.type\) \}\}/);
const header = read('src/components/app-header.tsx');
assert.equal(header.match(/onReopen=\{\(\) => setMenuOpen\(true\)\}/g)?.length, 2, 'les deux en-têtes');

const menu = read('src/components/menu-modal.tsx');
// Une ligne qui ouvre une page y ramène ; celles qui n'ouvrent rien, non.
assert.match(menu, /go\(onPress, targetKey !== null\)/);
assert.match(menu, /go\(\(\) => router\.push\('\/onboarding\/new-goal'\), true\)/);
// Un projet est un endroit où l'on va : son retour reste ordinaire.
// D'un projet à un autre, la fiche remplace la précédente au lieu de s'empiler.
assert.match(menu, /pathname\.startsWith\('\/goal\/'\)\s*\? router\.replace\(\{ pathname: '\/goal\/\[id\]', params: \{ id: g\.id \} \}\)\s*: router\.push\(\{ pathname: '\/goal\/\[id\]', params: \{ id: g\.id \} \}\),/);
// La partie dépliée ne se referme pas quand le menu revient.
assert.match(menu, /if \(visible && !resumed\) setOpenGroup/);
// Prénom, sauvegarde, restauration, erreur : annuler ramène au menu. Confirmer, non.
assert.equal(menu.match(/onClose=\{\(\) => \{[^}]*?backToMenu\(\);\s*\}\}/g)?.length, 3);
// La page légale ramène au menu, comme les autres pages qu'il ouvre.
assert.match(menu, /go\(\(\) => router\.push\('\/legal'\), true\)/);
assert.match(menu, /onCancel=\{backToMenu\}/);
assert.match(menu, /if \(cancelled\) backToMenu\(\);/);

// Ces enregistrements reviennent par un simple « retour » : ils le disent eux-mêmes.
for (const [file, times] of [
  ['src/app/onboarding/country.tsx', 2],
  ['src/app/monthly-amount.tsx', 2],
  ['src/app/onboarding/budget.tsx', 1],
]) {
  assert.equal(read(file).match(/forgetMenuReturns\(\);/g)?.length, times, file);
}

console.log('Tests retour au menu : retour simple, enregistrement, menus superposés, fenêtres et branchement validés.');
