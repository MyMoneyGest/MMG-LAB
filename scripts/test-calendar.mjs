import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Le calendrier avance d'un mois par flèche. Pour une date à trois ans, cela
// faisait trente-six touches : l'intitulé « Décembre 2026 » ouvre depuis le
// 26/12/2026 un choix du mois et de l'année. Ce fichier verrouille les bornes
// de ce second niveau (un mois ou une année grisés quand aucun de leurs jours
// n'est choisissable) et la présence des commandes dans le composant.

const source = fs.readFileSync(
  path.join(process.cwd(), 'src/components/calendar-modal.tsx'),
  'utf8'
);

// Les deux fonctions de bornes sont pures : on les extrait du composant pour
// les exécuter sans React ni react-native.
const start = source.indexOf('export function monthOutOfRange');
const end = source.indexOf('export function CalendarModal');
assert.ok(start > 0 && end > start, 'les fonctions de bornes précèdent le composant');
const compiled = ts.transpileModule(source.slice(start, end), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const exportsObject = {};
new Function('exports', compiled)(exportsObject);
const { monthOutOfRange, yearOutOfRange } = exportsObject;

const min = new Date(2026, 11, 27); // 27 décembre 2026, premier jour choisissable
const max = new Date(2029, 2, 15); // 15 mars 2029, dernier jour choisissable

// Un mois est inerte seulement quand il est entièrement hors bornes.
assert.equal(monthOutOfRange(2026, 11, min, max), false, 'décembre 2026 garde ses derniers jours');
assert.equal(monthOutOfRange(2026, 10, min, max), true, 'novembre 2026 est passé');
assert.equal(monthOutOfRange(2029, 2, min, max), false, 'mars 2029 garde ses premiers jours');
assert.equal(monthOutOfRange(2029, 3, min, max), true, 'avril 2029 dépasse');
assert.equal(monthOutOfRange(2027, 5, min, max), false, 'juin 2027 est libre');
// Les flèches passent au composant mois -1 et mois 12 : Date les replie.
assert.equal(monthOutOfRange(2027, -1, min, max), false, 'mois -1 = décembre 2026');
assert.equal(monthOutOfRange(2026, 12, min, max), false, 'mois 12 = janvier 2027');
assert.equal(monthOutOfRange(2026, 9, null, null), false, 'sans bornes, tout est libre');
assert.equal(monthOutOfRange(2026, 11, min, null), false, 'borne basse seule');
assert.equal(monthOutOfRange(2029, 3, null, max), true, 'borne haute seule');

// Une année est inerte seulement quand aucun de ses jours ne tient.
assert.equal(yearOutOfRange(2026, min, max), false, '2026 garde cinq jours');
assert.equal(yearOutOfRange(2025, min, max), true, '2025 est passée');
assert.equal(yearOutOfRange(2029, min, max), false, '2029 garde deux mois et demi');
assert.equal(yearOutOfRange(2030, min, max), true, '2030 dépasse');
assert.equal(yearOutOfRange(2040, min, null), false, 'sans borne haute, on avance autant qu’on veut');

// Le composant expose bien le second niveau et ses commandes.
assert.match(source, /accessibilityHint=\{\s*monthsMode \? 'Revient aux jours du mois' : 'Ouvre le choix du mois et de l’année'/);
assert.match(source, /accessibilityLabel=\{monthsMode \? 'Année précédente' : 'Mois précédent'\}/);
assert.match(source, /accessibilityLabel=\{monthsMode \? 'Année suivante' : 'Mois suivant'\}/);
assert.match(source, /onPress=\{\(\) => \(monthsMode \? shiftYear\(1\) : shiftMonth\(1\)\)\}/);
assert.match(source, /MONTH_INDEXES\.map\(/);
// Rouvrir la feuille revient toujours aux jours, jamais sur un choix de mois oublié.
assert.match(source, /setCursor\(new Date\(anchor\.getFullYear\(\), anchor\.getMonth\(\), 1\)\);\n\s*setMode\('days'\);/);
// Un mois choisi ramène aux jours de ce mois, sans valider de date par lui-même.
assert.match(source, /setCursor\(first\);\n\s*setMode\('days'\);/);

console.log('Tests calendrier : bornes des mois et des années, commandes du second niveau validés.');
