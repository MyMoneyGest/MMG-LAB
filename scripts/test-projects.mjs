import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// L'écran « Mes projets » (26/12/2026) : un panneau par projet, l'anneau de la
// fiche, un toucher ouvre la fiche. Depuis le lot D, c'est aussi là que l'on
// met de côté une somme répartie entre tous les projets. Ce fichier verrouille
// ce que l'écran promet et les deux chemins qui y mènent, tous deux réservés
// aux personnes qui ont au moins deux projets.

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const screen = read('src/app/projects.tsx');
const menu = read('src/components/menu-modal.tsx');
const goal = read('src/app/goal/[id].tsx');
const split = read('src/app/split.tsx');
const actions = read('src/lib/actions.ts');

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

// --- Mettre de côté, réparti (lot D) -----------------------------------------
// Le bouton n'existe qu'entre au moins deux projets qui peuvent recevoir, il
// vit dans le pied de l'écran, et il ouvre l'écran de répartition.
assert.match(screen, /const candidates = splitCandidates\(goals\);\s*const canSplit = candidates\.length >= 2;/);
assert.match(screen, /footer=\{\s*canSplit \? \(\s*<Button label="Mettre de côté" onPress=\{\(\) => router\.push\('\/split'\)\} \/>/);
assert.doesNotMatch(screen, /fontWeight/);

// L'écran de répartition, dans la forme de la maquette V02 (décision de Patrick
// du 26/12 : « celui proposé par ChatGPT est meilleur ») : tout sur un écran.
assert.match(split, /export default function SplitScreen\(\)/);
assert.match(split, /if \(!done && splitCandidates\(goals\)\.length < 2\) return <Redirect href="\/projects" \/>;/);
// La somme en haut, avec des sommes en un geste dont celle des échéances du mois.
assert.match(split, /accessibilityLabel="Montant mis de côté"/);
assert.match(split, /const dues = monthDues\(lines\);/);
assert.match(split, /\.\.\.splitPresets\(currencyCode\), \.\.\.\(dues > 0 \? \[dues\] : \[\]\)/);
assert.match(split, /\.filter\(\(amount\) => amount <= preview\.capacity\)/);
// Automatique ou Personnalisée ; en Personnalisée, une somme par projet et un retour au calcul.
assert.match(split, /\['Automatique', false\],\s*\['Personnalisée', true\],/);
assert.match(split, /accessibilityLabel=\{`Montant pour \$\{line\.name\}`\}/);
assert.match(split, /<Text style=\{styles\.resetText\}>Réinitialiser<\/Text>/);
assert.match(split, /splitExplanation\(lines, custom\)/);
// Une ligne par projet, cochable ; décoché, le projet vaut zéro.
assert.match(split, /accessibilityRole="checkbox"/);
assert.match(split, /if \(excluded\[goal\.id\]\) \{\s*result\[goal\.id\] = 0;/);
// L'écran ne calcule rien : le pont, jamais le moteur.
assert.match(split, /previewSplit\(goals, total, numericLocks, currencyCode\)/);
assert.doesNotMatch(split, /splitDeposit|allocate\(/);
// Chaque ligne dit ce que l'échéance attend et ce que la part en fait, sans
// mentir sur le rappel (D1).
assert.match(split, /' · notée en avance'/);
assert.match(split, /' · rappel maintenu'/);
assert.match(split, /Rappel du \$\{formatDayMonth\(line\.dueAt\)\} en attente/);
assert.match(split, /Déjà couvert · prochaine le/);
assert.match(split, /'< 1 %'/, 'une part minuscule n’est pas « 0 % »');
assert.match(split, /return `Prévu \$\{money\(line\.due\)\}\$\{effect\}`;/);
// La barre des parts, le nouveau total, la note : on note, on ne déplace rien.
assert.match(split, /style=\{\{ flex: line\.part, backgroundColor: tone\(line\.category\) \}\}/);
assert.match(split, /Nouveau total <Text style=\{styles\.summaryStrong\}>\{money\(totalBefore \+ preview\.total\)\}<\/Text>/);
assert.match(split, /Tu notes ton épargne\. Aucun argent n'est déplacé\./);
// Enregistrer porte la somme, et reste fermé tant que ça ne passe pas.
assert.match(split, /label=\{preview\.total > 0 \? `Enregistrer \$\{money\(preview\.total\)\}` : 'Enregistrer'\}/);
assert.match(split, /const canSave = !saving && !invalidLock && preview\.problem === null && served\.length > 0;/);
assert.match(split, /case 'unallocated':/);
// Toutes les parts d'un coup, un seul identifiant de geste, seulement celles qui partent.
assert.match(split, /\.filter\(\(line\) => line\.intent\)/);
assert.match(split, /const splitId = await confirmSplitDeposit\(parts\);/);
// Puis l'écran dit ce qui a été noté, projet par projet, et laisse annuler
// l'opération après confirmation, par l'inverse du geste (lot C).
assert.match(split, /title="Versement enregistré"/);
assert.match(split, /Solde après ce versement · \{money\(row\.after\)\}/);
assert.match(split, /Total après l'opération/);
assert.match(split, /<Text style=\{styles\.undoLinkText\}>Annuler cette opération<\/Text>/);
assert.match(split, /title="Annuler cette opération \?"/);
assert.match(split, /await undoGesture\(done\.splitId\);/);
// Les montants sont visibles (`money`), jamais masqués : la personne est venue exprès.
assert.doesNotMatch(split, /glance\(/);
// Pas de Serif sur un chiffre, pas de poids sur une police.
assert.doesNotMatch(split, /fontWeight|serif/);

// Le geste réparti écrit une contribution par projet servi, toutes avec le même
// identifiant, par le chemin ordinaire d'un versement.
const splitAction = actions.match(/export async function confirmSplitDeposit[\s\S]*?\n}/)?.[0];
assert.ok(splitAction, 'confirmSplitDeposit doit exister');
assert.match(splitAction, /const splitId = `split-\$\{Date\.now\(\)\}-/);
assert.match(splitAction, /if \(!\(part\.amount > 0\)\) continue;/);
assert.match(splitAction, /await confirmContribution\(goal, part\.amount, 'split', part\.intent, splitId\);/);
assert.match(splitAction, /return splitId;/);

console.log('Tests Mes projets : route, anneau, trois repères, ouverture de la fiche, ordre, chemins, mettre de côté réparti et annulation validés.');
