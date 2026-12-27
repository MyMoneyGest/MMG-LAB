import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Après une création ou un changement de nom, la fiche ne promet un rappel que
// si le téléphone peut en envoyer (28/12/2026). Sans permission, elle affichait
// « Le premier rappel a été programmé » juste au-dessus de « Rappels impossibles ».

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const mod = { exports: {} };
new Function(
  'exports',
  'module',
  ts.transpileModule(read('src/lib/goal-feedback.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
)(mod.exports, mod);
const { createdMessage, renamedMessage } = mod.exports;

assert.equal(createdMessage(true).detail, 'Le premier rappel a été programmé.');
assert.equal(
  createdMessage(true, '3 Mars 2027').detail,
  'Il démarrera le 3 Mars 2027. Aucun rappel ne partira avant.'
);
assert.equal(renamedMessage(true).detail, 'Tes prochains rappels porteront ce nom.');
assert.equal(createdMessage(false, '3 Mars 2027').detail, 'Il démarrera le 3 Mars 2027.');
for (const message of [createdMessage(false), createdMessage(false, '3 Mars 2027'), renamedMessage(false)]) {
  assert.doesNotMatch(message.detail, /rappel/i, 'sans permission, aucun rappel promis');
}

// La fiche lit la permission avant de parler, et se tait sur les rappels si la lecture échoue.
const goal = read('src/app/goal/[id].tsx');
assert.match(goal, /void hasNotificationPermission\(\)\s*\.catch\(\(\) => false\)\s*\.then\(\(remindersOn\) =>/);
assert.match(goal, /createdMessage\(remindersOn, startsOn\)/);
assert.match(goal, /renamedMessage\(remindersOn\)/);
assert.doesNotMatch(goal, /Le premier rappel a été programmé/);

// La fenêtre d'attente s'affiche avant que la réponse soit connue : elle non plus n'en parle pas.
const newGoal = read('src/app/onboarding/new-goal.tsx');
assert.match(newGoal, /'Préparation de ton objectif\.'\s*: 'Calcul de l’échéancier\.'/);
assert.doesNotMatch(newGoal, /programmation du premier rappel/);

console.log('Messages de la fiche : aucun rappel promis sans permission.');
