import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// L'écran « Mes projets » (26/12/2026) : un panneau par projet, l'anneau de la
// fiche et rien de plus, un toucher ouvre la fiche. Ce fichier verrouille ce
// que l'écran promet et les deux chemins qui y mènent, tous deux réservés aux
// personnes qui ont au moins deux projets.

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const screen = read('src/app/projects.tsx');
const menu = read('src/components/menu-modal.tsx');
const goal = read('src/app/goal/[id].tsx');

// La route existe et se tient : sans projet, retour à l'aiguillage de l'accueil.
assert.match(screen, /export default function ProjectsScreen\(\)/);
assert.match(screen, /if \(goals\.length === 0\) return <Redirect href="\/" \/>;/);
// Le même anneau que la fiche, avec les mêmes trois informations.
assert.match(screen, /<ProgressRing\s+pct=\{progressPct\(goal\)\}\s+pctText=\{pctLabel\}\s+amount=\{glance\(saved\)\}/);
// Sous l'anneau, les trois repères de la fiche, dans le même ordre : objectif,
// restant, échéance PRÉVUE (pas la date promise à la création).
assert.match(screen, /<Text style=\{styles\.statLabel\}>Objectif<\/Text>[\s\S]{0,200}\{glance\(goal\.targetAmount\)\}/);
assert.match(screen, /<Text style=\{styles\.statLabel\}>Restant<\/Text>[\s\S]{0,200}\{glance\(remaining\)\}/);
assert.match(screen, /<Text style=\{styles\.statLabel\}>Échéance<\/Text>[\s\S]{0,200}\{endDate\}/);
assert.match(screen, /const endDate = formatDate\(projectedEndDate\(goal\)\);/);
// Un panneau = un bouton qui ouvre la fiche, et son libellé dit tout ce que le panneau montre.
assert.match(screen, /onPress=\{\(\) => router\.push\(\{ pathname: '\/goal\/\[id\]', params: \{ id: goal\.id \} \}\)\}/);
assert.match(screen, /accessibilityLabel=\{`\$\{goal\.name\}, \$\{status\}, \$\{pctLabel\} % atteint, \$\{glance\(saved\)\} mis de côté, objectif \$\{glance\(goal\.targetAmount\)\}, restant \$\{glance\(remaining\)\}, échéance \$\{endDate\}`\}/);
// Le projet actif d'abord, comme dans le menu.
assert.match(screen, /const ordered = active \? \[active, \.\.\.goals\.filter\(\(goal\) => goal\.id !== active\.id\)\] : goals;/);
// Le nom du projet passe par l'échelle (serif italique), jamais un poids à côté.
assert.match(screen, /name: \{ \.\.\.type\.title/);
assert.doesNotMatch(screen, /fontWeight/);

// Deux chemins vers l'écran, tous deux à partir de deux projets.
assert.match(menu, /\{goals\.length >= 2 \? \(\s*<Pressable[\s\S]{0,200}accessibilityLabel="Voir tous mes projets"/);
assert.match(menu, /pathname === '\/projects' \? onClose\(\) : go\(\(\) => router\.push\('\/projects'\)\)/);
assert.match(goal, /\{goals\.length >= 2 \? \(\s*<Pressable[\s\S]{0,200}accessibilityLabel="Voir tous mes projets"/);
assert.match(goal, /onPress=\{\(\) => router\.push\('\/projects'\)\}/);

console.log('Tests Mes projets : route, anneau, trois repères, ouverture de la fiche, ordre et chemins validés.');
