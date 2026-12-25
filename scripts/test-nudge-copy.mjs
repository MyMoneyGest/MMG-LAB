import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/nudge-copy.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'module', compiled)(loaded.exports, loaded);

const { nudgeMessage, nudgeTitle, hashSeed } = loaded.exports;

const NAME = 'Rentrée des enfants';
const SEASONS = ['holidays', 'new_year', 'back_to_school'];
const STEPS = ['first_amount', 'small_amount', 'where', 'budget', 'progress', ...SEASONS];
const pool = (step, hasSaved) => [
  ...new Set(
    Array.from({ length: 30 }, (_, i) => nudgeMessage({ goalName: NAME, step, hasSaved }, i))
  ),
];
const all = STEPS.flatMap((step) => [...pool(step, true), ...pool(step, false)]);

// Chaque étape a de la variété, et le nom du projet est toujours là, jamais le token brut.
for (const step of STEPS) {
  assert.ok(pool(step, true).length >= 3, `${step} doit offrir au moins trois textes`);
}
for (const message of all) {
  assert.ok(message.includes(NAME), `le nom doit apparaître : "${message}"`);
  assert.doesNotMatch(message, /\{name\}/, 'le token ne doit jamais rester brut');
  // Deux lignes de notification environ, nom compris : au-delà, la fin est coupée.
  assert.ok(message.length <= 125, `trop long (${message.length}) : "${message}"`);
}

// Garde-fous de contenu, sur TOUS les textes.
for (const message of all) {
  assert.doesNotMatch(message, /\bverse\b|\bajoute\b|\bmets\b/i, `on ne réclame pas : "${message}"`);
  assert.doesNotMatch(message, /il te reste|restant|manque/i, `pas de pointage du restant : "${message}"`);
  assert.doesNotMatch(message, /\d|€|\$|FCFA/, `aucun montant : "${message}"`);
  assert.doesNotMatch(message, /oubli|abandonn|absent|longtemps|en retard/i, `aucun reproche : "${message}"`);
  assert.doesNotMatch(message, /gratuit|garanti/i, `aucune promesse : "${message}"`);
}

// Rien de noté encore : on ne parle pas de chemin parcouru.
for (const message of pool('progress', false)) {
  assert.doesNotMatch(message, /déjà fait pour|se remplit|tu as déjà fait/, `sonne faux : "${message}"`);
}

// Déterminisme : même index, même message.
const context = { goalName: NAME, step: 'progress', hasSaved: true };
assert.equal(nudgeMessage(context, 3), nudgeMessage(context, 3));
assert.equal(typeof nudgeMessage(context, Number.NaN), 'string');

// Titres : dans le set attendu, jamais « Coucou » (l'effet que Patrick voulait fuir).
for (let i = 0; i < 30; i++) {
  const title = nudgeTitle(i);
  assert.match(title, /^MMG — /, `titre attendu : "${title}"`);
  assert.doesNotMatch(title, /coucou/i, 'pas de « Coucou » en titre');
}

// Aux grandes dates, le titre porte le vœu, toujours le même.
assert.equal(nudgeTitle(7, 'holidays'), 'MMG — joyeuses fêtes');
assert.equal(nudgeTitle(8, 'new_year'), 'MMG — bonne année');
assert.equal(nudgeTitle(9, 'back_to_school'), "MMG — c'est la rentrée");
assert.equal(nudgeTitle(4, 'budget'), nudgeTitle(4));
for (const message of SEASONS.flatMap((step) => pool(step, true))) {
  assert.doesNotMatch(message, /noël/i, 'tout le monde ne fête pas Noël');
}

// hashSeed : déterministe, positif, et sensible à la graine.
assert.equal(hashSeed('install-1:24312'), hashSeed('install-1:24312'));
assert.ok(hashSeed('install-1:24312') >= 0);
assert.notEqual(hashSeed('install-1:24312'), hashSeed('install-1:24313'));

console.log('Tests petits points : nom du projet, garde-fous, longueur, titres et hash validés.');
