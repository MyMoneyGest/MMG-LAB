import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// La petite note d'un imprévu (Patrick, 28/12/2026). Le comportement pur de
// `gesture-note.ts`, puis ce qu'on a promis : facultative, modifiable après
// coup, et jamais envoyée hors du téléphone.

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const compiled = ts.transpileModule(read('src/lib/gesture-note.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'module', 'require', compiled)(loaded.exports, loaded, () => ({}));
const { NOTE_LABEL, NOTE_MAX, cleanNote, noteWithdrawal, readNotes, withNote } = loaded.exports;

// --- Une ligne courte, ou rien ---------------------------------------------------
assert.equal(NOTE_LABEL, "C'était pour quoi ?");
assert.equal(cleanNote('  Réparation \n du   téléphone '), 'Réparation du téléphone');
for (const empty of [undefined, '', '   ', '\n']) assert.equal(cleanNote(empty), undefined);
assert.equal(cleanNote('a'.repeat(200)).length, NOTE_MAX);
assert.equal([...cleanNote('🎁'.repeat(80))].length, NOTE_MAX, 'un emoji ne se coupe pas en deux');

const spent = (id, extra = {}) => ({ id, type: 'withdrawal', amount: 30, date: '2026-12-28T10:00:00.000Z', ...extra });
assert.deepEqual(withNote(spent('a'), 'Garage'), spent('a', { note: 'Garage' }));
assert.deepEqual(withNote(spent('a', { note: 'Garage' }), '  '), spent('a'), 'vider le champ retire la note');

// --- Toutes les parts du geste, et elles seules ------------------------------------
const goal = {
  id: 'g',
  contributions: [
    spent('a', { splitId: 's1' }),
    spent('b'),
    { id: 'c', type: 'deposit', amount: 5, date: '2026-12-28T10:00:00.000Z', splitId: 's1' },
  ],
};
const notes = (g) => g.contributions.map((c) => c.note);
assert.deepEqual(notes(noteWithdrawal(goal, 's1', 'Santé')), ['Santé', undefined, undefined], 'jamais un versement');
assert.deepEqual(notes(noteWithdrawal(goal, 'b', 'Santé')), [undefined, 'Santé', undefined], 'un imprévu d’avant, sans identifiant de geste');
assert.deepEqual(notes(goal), [undefined, undefined, undefined], 'le projet reçu ne bouge pas');

// --- Un fichier abîmé ne casse pas l'historique ------------------------------------
const broken = { ...goal, contributions: [spent('a', { note: { x: 1 } }), spent('b', { note: 'x'.repeat(500) }), spent('d')] };
const repaired = readNotes(broken);
assert.equal('note' in repaired.contributions[0], false);
assert.equal(repaired.contributions[1].note.length, NOTE_MAX);
assert.equal('note' in repaired.contributions[2], false, 'aucune note inventée');

// --- L'écran : facultative, sans rien bloquer --------------------------------------
const withdraw = read('src/app/withdraw.tsx');
assert.match(withdraw, /label=\{NOTE_LABEL\}\s+labelAccessory=\{<Text style=\{styles\.optional\}>Facultatif<\/Text>\}/);
assert.match(withdraw, /maxLength=\{NOTE_MAX\}/);
// Patrick, 28/12 : le champ se fondait dans la carte beige, « on ne sait même pas si on peut écrire ».
assert.match(withdraw, /freeText\s+wrapStyle=\{styles\.noteWrap\}/);
assert.match(withdraw, /noteWrap: \{ backgroundColor: colors\.card \}/);
assert.doesNotMatch(withdraw.match(/const canContinue = .*/)[0], /note/);
assert.match(withdraw, /\{done\.note \? <Text style=\{styles\.doneNote\}>/);

// --- L'historique : la note se lit, s'ajoute et se change après coup ----------------
const history = read('src/components/history-list.tsx');
assert.match(history, /\{gesture\.note \? 'Modifier la note' : 'Ajouter une note'\}/);
assert.match(history, /Sur un imprévu, tu peux aussi laisser une petite note\./);
assert.match(history, /if \(noteFor\) setWithdrawalNote\(noteFor\.key, text\);/);
assert.match(read('src/app/projects.tsx'), /style=\{styles\.opNote\}>\s*\{gesture\.note\}/);
assert.match(read('src/app/goal/[id].tsx'), /c\.type === 'withdrawal' && c\.note \? \(\s*<Text style=\{styles\.historyNote\}>/);

// --- Elle reste sur le téléphone ---------------------------------------------------
const actions = read('src/lib/actions.ts');
const setNote = actions.match(/export function setWithdrawalNote[\s\S]*?\n}/)?.[0];
assert.ok(setNote);
assert.doesNotMatch(setNote, /track\(|schedule|sync/, 'ni mesure, ni notification');
for (const call of actions.match(/track\([^;]*;/g)) assert.doesNotMatch(call, /note/i);
for (const file of ['src/lib/analytics.ts', 'src/lib/notifications.ts', 'src/lib/nudge-copy.ts']) {
  assert.doesNotMatch(read(file), /gesture-note|\.note\b/, `${file} ne connaît pas les notes`);
}
assert.match(read('src/lib/crash-report.ts'), /flatMap\(\(c\) => \[c\.note, c\.carriedFrom\]\)/);
assert.match(read('src/app/legal.tsx'), /les petites notes de tes imprévus sont stockés/);

console.log('Tests note d’un imprévu : saisie, parts du geste, fichier abîmé, historique et vie privée validés.');
