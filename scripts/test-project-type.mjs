import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Créer un projet : le type choisi dans la liste suit le nom, ou s'annule avec lui.

const root = process.cwd();
const cache = new Map();
const load = (name) => {
  if (cache.has(name)) return cache.get(name).exports;
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(root, 'src/lib', `${name}.ts`), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  cache.set(name, module);
  new Function('exports', 'module', 'require', outputText)(module.exports, module, (s) => load(s.slice(2)));
  return module.exports;
};
const { typeForName } = load('project-type');
const { CATEGORY_LABELS } = load('types');

// Le cas de Patrick : Voiture choisie par erreur, effacée, autre chose écrit.
assert.equal(typeForName('Voiture', 'car', false), 'car');
assert.equal(typeForName('', 'car', false), 'other');
assert.equal(typeForName('Mariage de Léa', 'car', false), 'other');
assert.equal(typeForName('   ', 'car', true), 'other', 'un champ vide ne garde rien');

// Le nom proposé, précisé : le type reste.
for (const name of ['Voiture de maman', 'Ma voiture', 'voiture', ' VOITURE ', 'Voitures']) {
  assert.equal(typeForName(name, 'car', false), 'car', name);
}
assert.equal(typeForName('Rentrée de Léa', 'school', false), 'school');
assert.equal(typeForName('Demenagement a Noel', 'moving', false), 'moving');
assert.equal(typeForName('Fonds d’urgence', 'emergency', false), 'emergency', "l'apostrophe du clavier de l'iPhone");
// Quelques lettres en commun ne suffisent pas.
for (const [name, picked] of [['Vélo', 'car'], ['Voyage', 'car'], ['Marathon', 'wedding'], ['Vaccins', 'travel']]) {
  assert.equal(typeForName(name, picked, false), 'other', name);
}
// Corriger en route ne fait rien perdre : tout effacer puis réécrire le même nom.
assert.deepEqual(['V', 'Voi', 'Voit', 'Voiture'].map((name) => typeForName(name, 'car', false)), ['other', 'other', 'car', 'car']);
// Type choisi après avoir écrit son nom : c'est une réponse, elle tient.
assert.equal(typeForName('Golf', 'car', true), 'car');
// Chaque nom proposé garde son propre type.
for (const [category, label] of Object.entries(CATEGORY_LABELS)) {
  assert.equal(typeForName(label, category, false), category);
}

const form = fs.readFileSync(path.join(root, 'src/app/onboarding/new-goal.tsx'), 'utf8');
assert.match(form, /const category = typeForName\(name, pickedCategory, typePinned\);/);
assert.match(form, /if \(!t\.trim\(\)\) setTypePinned\(false\);/, 'tout effacer annule le choix');
assert.match(form, /if \(!ownName\) setName\(/, "la liste n'efface pas un nom écrit par la personne");
assert.match(form, /\{CATEGORY_EMOJI\[category\]\}/, "l'icône se voit avant de créer");

console.log('Tests type de projet : suivi, annulé, précisé et choisi après coup validés.');
