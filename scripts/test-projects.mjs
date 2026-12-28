import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// L'écran « Mes projets » (26/12/2026) : l'écran d'ensemble, dans la forme de
// la maquette V02 (décision de Patrick : « je préfère celui de ChatGPT avec
// l'affichage du total des avoirs aussi, et garder l'affichage standard actuel
// pour voir le détail de chaque projet »). Le total mis de côté en tête avec le
// geste réparti (lot D), une ligne par projet, les dernières opérations ; un
// toucher ouvre la fiche. Ce fichier verrouille ce que l'écran promet, les deux
// chemins qui y mènent (réservés aux personnes qui ont au moins deux projets)
// et l'écran de répartition.

const read = (p) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const screen = read('src/app/projects.tsx');
const menu = read('src/components/menu-modal.tsx');
const goal = read('src/app/goal/[id].tsx');
const split = read('src/app/split.tsx');
const actions = read('src/lib/actions.ts');
const index = read('src/app/index.tsx');

// --- L'accueil dès deux projets (Patrick, 26/12 : « cet écran devrait devenir
// l'écran principal pour quelqu'un qui a au moins 2 projets, et l'autre,
// détaillé, quand on n'en a qu'un seul ») -------------------------------------
assert.match(index, /if \(goals\.length >= 2\) return <Redirect href="\/projects" \/>;/);
assert.match(index, /const target = goals\[0\];/);
assert.doesNotMatch(index, /hasPendingAction/, 'avec un seul projet, c’est lui quoi qu’il arrive');
// L'écran d'ensemble se tient : avec moins de deux projets, retour à l'aiguillage.
assert.match(screen, /export default function ProjectsScreen\(\)/);
assert.match(screen, /if \(goals\.length < 2\) return <Redirect href="\/" \/>;/);
// C'est un accueil : salutation, pas de retour.
assert.match(screen, /<AppHeader greeting title="Mes projets" \/>/);
assert.doesNotMatch(screen, /showBack/);
// Le mot d'accueil du deuxième projet a laissé la place aux étiquettes (test-tips.mjs).
assert.doesNotMatch(screen, /overviewIntroSeen|<AppDialog/);
const store = read('src/lib/store.ts');
// Et la fiche devient un détail dès deux projets : retour vers l'ensemble,
// salutation seulement quand elle est l'accueil.
assert.match(goal, /\{goals\.length >= 2 \? \(\s*<AppHeader showBack fallbackHref="\/projects" currentGoalId=\{goal\.id\} \/>\s*\) : \(\s*<AppHeader greeting currentGoalId=\{goal\.id\} title=\{goal\.name\} \/>\s*\)\}/);

// --- Le bandeau : le total des avoirs et le geste qui concerne tous les projets
assert.match(screen, /const total = totalSaved\(goals\);/);
assert.match(screen, /<Text style=\{styles\.heroLabel\}>Total mis de côté<\/Text>/);
// L'œil masque les montants partout, comme la case de la fiche.
assert.match(screen, /accessibilityLabel=\{hideAmounts \? 'Afficher les montants' : 'Masquer les montants'\}/);
assert.match(screen, /onPress=\{\(\) => setHideAmounts\(!hideAmounts\)\}/);
// Ce que les projets attendent par mois, et ce qui a été ajouté ce mois-ci.
assert.match(screen, /const expected = expectedPerMonth\(goals, now, currencyCode\);/);
assert.match(screen, /\? `\$\{glance\(expected\)\} prévus par mois`/);
assert.match(screen, /'Tous tes objectifs sont atteints'/);
assert.match(screen, /'À ton rythme, sans mensualité'/);
assert.match(screen, /` · \$\{glance\(added\)\} ajoutés ce mois-ci`/);
// Répartir n'existe qu'entre au moins deux projets qui peuvent recevoir ; avec
// un seul, le bandeau renvoie à sa fiche, où vit le geste simple.
assert.match(screen, /const candidates = splitCandidates\(goals\);\s*const canSplit = candidates\.length >= 2;/);
assert.match(screen, /<Button\s+variant="light-on-dark"\s+label="Répartir un versement"\s+onPress=\{\(\) => router\.push\('\/split'\)\}/);
assert.match(screen, /label="J'ai mis de côté"\s+onPress=\{\(\) => router\.push\(\{ pathname: '\/goal\/\[id\]', params: \{ id: single\.id \} \}\)\}/);

// --- Une ligne par projet -----------------------------------------------------------
// Le nombre de projets, et la création à portée de main.
assert.match(screen, /<Text style=\{styles\.count\}>\{goals\.length\}<\/Text>/);
assert.match(screen, /onPress=\{\(\) => router\.push\('\/onboarding\/new-goal'\)\}/);
// D'abord ce qui a besoin de la personne (rappel en attente, le plus ancien en
// premier), puis le projet actif, puis les autres : l'ordre de l'ancien aiguillage.
assert.match(screen, /const pending = goals\s*\.filter\(\(goal\) => hasPendingAction\(goal, now\)\)\s*\.sort\(\(a, b\) => new Date\(a\.nextReminderAt\)\.getTime\(\) - new Date\(b\.nextReminderAt\)\.getTime\(\)\);/);
assert.match(screen, /const ordered = \[\.\.\.pending, \.\.\.\(active \? \[active, \.\.\.calm\.filter\(\(goal\) => goal\.id !== active\.id\)\] : calm\)\];/);
// Mis de côté sur objectif, l'état du mois, le petit anneau à la teinte de la fiche.
assert.match(screen, /<Text style=\{styles\.rowSaved\}>\{glance\(saved\)\}<\/Text> sur \{glance\(goal\.targetAmount\)\}/);
assert.match(screen, /const status = statusLine\(overviewStatus\(goal, now, currencyCode\), glance\);/);
assert.match(screen, /<MiniRing\s+pct=\{withdrawNotice\?\.rings\[goal\.id\]\?\.pct \?\? progressPct\(goal\)\}\s+text=\{withdrawNotice\?\.rings\[goal\.id\]\?\.text \?\? pctLabel\}\s+refill=\{refill\}\s+paused=\{!ringsVisible\}/);
assert.match(screen, /const color = progressColor\(target\);/);
// Les six états, du plus pressant au plus calme, sans mentir sur le rappel.
assert.match(screen, /text: '✓ Objectif atteint', tone: colors\.success/);
assert.match(screen, /text: `Démarre le \$\{formatDayMonth\(status\.at\)\}`/);
assert.match(screen, /'Épargne libre'/);
assert.match(screen, /text: `Rappel en attente · \$\{formatDayMonth\(status\.at\)\} · \$\{glance\(status\.due\)\}`,\s*tone: colors\.accent/);
assert.match(screen, /`✓ Noté ce mois-ci · \$\{glance\(status\.added\)\}`/);
assert.match(screen, /text: `Rappel · \$\{formatDayMonth\(status\.at\)\} · \$\{glance\(status\.due\)\}`/);
// La ligne entière est UN bouton qui ouvre la fiche, et son libellé dit tout ce qu'elle montre.
assert.match(screen, /onPress=\{\(\) => router\.push\(\{ pathname: '\/goal\/\[id\]', params: \{ id: goal\.id \} \}\)\}/);
assert.match(screen, /accessibilityLabel=\{`\$\{goal\.name\}, \$\{status\.text\}, \$\{pctLabel\} % atteint, \$\{glance\(saved\)\} sur \$\{glance\(goal\.targetAmount\)\}`\}/);
// Le nom du projet, ce sont les mots de la personne : serif italique, jamais un poids.
assert.match(screen, /rowName: \{ fontFamily: fonts\.serifItalic/);
assert.doesNotMatch(screen, /fontWeight/);

// --- Les dernières opérations, tous projets confondus --------------------------------
assert.match(screen, /const gestures = recentGestures\(goals, 3, balanceSnapshots\);/);
// Le titre d'un geste vit dans le module pur, le même pour l'ensemble et l'historique.
const overviewLib = read('src/lib/overview.ts');
assert.match(overviewLib, /if \(gesture\.kind === 'withdrawal'\) return 'Imprévu';/);
assert.match(overviewLib, /return gesture\.parts\.length > 1 \? 'Versement réparti' : 'Versement';/);
assert.match(screen, /gestureTitle,\s*monthAdded,/);
assert.doesNotMatch(screen, /function gestureTitle/);
assert.match(screen, /gesture\.parts\.length > 1 \? `\$\{gesture\.parts\.length\} projets` : gesture\.parts\[0\]\.name/);
/** Un écran de saisie : [le récapitulatif après enregistrement, tout le reste]. */
function donePart(source) {
  const from = source.indexOf('  if (done) {');
  const to = source.indexOf('\n  }\n', from);
  assert.ok(from > 0 && to > from, 'le récapitulatif doit exister');
  return [source.slice(from, to), source.slice(0, from) + source.slice(to)];
}
// Tous les montants de l'écran passent par l'œil (`glance`), jamais en clair d'office.
assert.doesNotMatch(screen, /\bmoney\(/);

// Deux chemins vers l'écran, tous deux à partir de deux projets, et tous deux
// REVIENNENT à l'accueil déjà dans la pile (`dismissTo`) plutôt que d'en
// empiler une copie.
assert.match(menu, /\{goals\.length >= 2 \? \(\s*<Pressable[\s\S]{0,200}accessibilityLabel="Voir tous mes projets"/);
assert.match(menu, /pathname === '\/projects' \? onClose\(\) : go\(\(\) => router\.dismissTo\('\/projects'\)\)/);
assert.match(goal, /\{goals\.length >= 2 \? \(\s*<Pressable[\s\S]{0,200}accessibilityLabel="Voir tous mes projets"/);
assert.match(goal, /onPress=\{\(\) => router\.dismissTo\('\/projects'\)\}/);
assert.doesNotMatch(menu + goal, /router\.push\('\/projects'\)/);

// --- L'écran de répartition (lot D) ---------------------------------------------------
// Dans la forme de la maquette V02 (décision de Patrick du 26/12 : « celui
// proposé par ChatGPT est meilleur ») : tout sur un écran.
assert.match(split, /export default function SplitScreen\(\)/);
assert.match(split, /if \(!done && splitCandidates\(goals\)\.length < 2\) return <Redirect href="\/projects" \/>;/);
// La somme en haut, avec des sommes en un geste dont celle des échéances du mois.
assert.match(split, /<HeroAmountField\s+label="Montant mis de côté"/);
// La grande somme prend sa largeur d'un texte, jamais du champ : iOS mesure le
// champ sur « 3500 », avant l'espace des milliers, et « 3 500 » perdait la
// moitié de son premier chiffre (28/12/2026). Un seul champ pour les deux écrans.
const hero = read('src/components/hero-amount-field.tsx');
assert.match(hero, /style=\{\[styles\.amount, styles\.ruler\]\}>\s*\{value \|\| '0'\}\s*<\/Text>\s*<TextInput/);
assert.match(hero, /accessible=\{false\}\s*accessibilityElementsHidden\s*importantForAccessibility="no-hide-descendants"/);
assert.match(hero, /accessibilityLabel=\{label\}/);
assert.match(hero, /style=\{\[styles\.amount, styles\.input\]\}/);
assert.match(hero, /input: \{ \.\.\.StyleSheet\.absoluteFill, padding: 0 \}/);
assert.doesNotMatch(split, /styles\.amountInput/);
assert.match(split, /const dues = monthDues\(lines\);/);
assert.match(split, /\.\.\.splitPresets\(currencyCode\),\s*\.\.\.\(dues > 0 \? \[dues\] : \[\]\),\s*\.\.\.\(monthlyAmount \? \[monthlyAmount\] : \[\]\),/);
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
assert.match(split, /Solde après ce versement · \{glance\(row\.after\)\}/);
assert.match(split, /Total après l'opération/);
assert.match(split, /<Text style=\{styles\.undoLinkText\}>Annuler cette opération<\/Text>/);
assert.match(split, /title="Annuler cette opération \?"/);
assert.match(split, /await undoGesture\(done\.splitId\);/);
// La saisie reste lisible (`money`) : la personne est venue exprès. Le récapitulatif, une
// fois enregistré, suit l'œil comme le reste (Patrick, 28/12/2026).
const [splitDone, splitForm] = donePart(split);
assert.doesNotMatch(splitDone, /\bmoney\(/);
assert.doesNotMatch(splitForm, /glance\(/);
// Pas de Serif sur un chiffre, pas de poids sur une police.
assert.doesNotMatch(split, /fontWeight|serif/);

// Le geste réparti écrit une contribution par projet servi, toutes avec le même
// identifiant, par le chemin ordinaire d'un versement.
const splitAction = actions.match(/export async function confirmSplitDeposit[\s\S]*?\n}/)?.[0];
assert.ok(splitAction, 'confirmSplitDeposit doit exister');
assert.match(splitAction, /const splitId = `split-\$\{Date\.now\(\)\}-/);
assert.match(splitAction, /if \(!\(part\.amount > 0\)\) continue;/);
assert.match(splitAction, /recordDeposit\(goal, part\.amount, part\.intent, splitId\)/);
assert.match(splitAction, /await afterDeposit\(goalId, plan, 'split', splitId\)/);
assert.match(splitAction, /return splitId;/);

// --- Lot F : noter un imprévu ---------------------------------------------------
const withdraw = read('src/app/withdraw.tsx');
// Le bandeau : un second geste, en creux, dès qu'un projet a quelque chose de côté.
assert.match(screen, /const canWithdraw = withdrawCandidates\(goals\)\.length > 0;/);
assert.match(screen, /\{canWithdraw \? \(\s*<TipTarget tip="unexpected" style=\{styles\.heroSecond\}>\s*<Pressable[\s\S]{0,300}onPress=\{\(\) => router\.push\('\/withdraw'\)\}[\s\S]{0,200}<Text style=\{styles\.heroGhostText\}>Noter un imprévu<\/Text>/);
// La fiche : dès un seul projet (D6), l'écran s'ouvre sur ce projet, que
// l'objectif soit atteint ou non ; l'historique dit « Imprévu », comme l'ensemble.
assert.match(goal, /const canWithdraw = savedTotal\(goal\) > 0;/);
assert.match(goal, /const openWithdraw = \(\) => router\.push\(\{ pathname: '\/withdraw', params: \{ goalId: goal\.id \} \}\);/);
assert.match(goal, /canWithdraw\s+\? \[\s*\{\s*key: 'unexpected',[\s\S]{0,260}onPress: openWithdraw/);
assert.match(goal, /onPress=\{openWithdraw\}[\s\S]{0,200}>Noter un imprévu<\/Text>/);
assert.equal((goal.match(/\{withdrawLink\}/g) ?? []).length, 1, 'le lien seul reste au projet atteint');
assert.match(goal, /c\.type === 'deposit'\s+\? 'Versement'\s+: 'Imprévu'/);
// L'écran, en trois temps : la somme et sa répartition, l'impact, la confirmation.
assert.match(withdraw, /export default function WithdrawScreen\(\)/);
assert.match(withdraw, /useLocalSearchParams<\{ goalId\?: string \}>\(\)/);
assert.match(withdraw, /useState<'single' \| 'all'>\(goalId \? 'single' : 'all'\)/);
assert.match(withdraw, /if \(!done && !candidates\.length\) return <Redirect href="\/" \/>;/);
assert.match(withdraw, /title="Noter un imprévu"/);
assert.match(withdraw, /<HeroAmountField\s+label="Montant utilisé"/);
assert.doesNotMatch(withdraw, /styles\.amountInput/);
assert.match(withdraw, /\['Au prorata', false\],\s*\['Je choisis', true\]/);
assert.match(withdraw, /<Text style=\{styles\.allHereText\}>Tout ici<\/Text>/);
assert.match(withdraw, /Prendre aussi sur d'autres projets ›/);
assert.match(withdraw, /label="Voir l'impact"/);
assert.match(withdraw, /title="Impact sur mes projets" fallbackHref="\/" onBack=\{\(\) => setStep\('amount'\)\}/);
assert.match(withdraw, /label="Confirmer l'imprévu"/);
assert.match(withdraw, /Revoir la répartition/);
assert.match(withdraw, /Nouveau total <Text style=\{styles\.summaryStrong\}>\{money\(totalBefore - preview\.total\)\}<\/Text>/);
assert.match(withdraw, /Tu notes une dépense déjà faite\. Aucun argent n'est déplacé\./);
// D4 : un solde réel confirmé il y a peu, dit sans bloquer.
assert.match(withdraw, /const confirmedAt = recentBalanceConfirmation\(goals, lines\);/);
assert.match(withdraw, /Solde réel confirmé le \{formatDate\(confirmedAt\)\}\. S'il tenait déjà compte de cette dépense, ne la note pas une deuxième fois\./);
// D3 : l'effet suit le régime du projet, dit en une ligne, sans changer le projet.
assert.match(withdraw, /export function effectLine\(effect: WithdrawEffect/);
assert.match(withdraw, /'Épargne libre · rien à ajuster'/);
assert.match(withdraw, /'Objectif toujours atteint'/);
assert.match(withdraw, /par mois · \$\{end\}\$\{back\(effect\.reopened\)\}/);
assert.match(withdraw, /Date cible dépassée · /);
assert.match(withdraw, /« Annuler cette opération » rendra le plan d'avant\./);
// Puis la confirmation, et l'inverse du geste (lot C).
assert.match(withdraw, /await confirmSplitWithdrawal\(\s*impactRows\.map\(\(row\) => \(\{\s*goalId: row\.line\.goalId,\s*amount: row\.line\.part,\s*\.\.\.\(row\.plan \? \{ plan: row\.plan \} : \{\}\),\s*\}\)\),\s*note\s*\)/);
assert.match(withdraw, /title="Imprévu enregistré"/);
assert.match(withdraw, /Solde après cet imprévu · \{glance\(row\.after\)\}/);
assert.match(withdraw, /<Text style=\{styles\.undoLinkText\}>Annuler cette opération<\/Text>/);
assert.match(withdraw, /await undoGesture\(done\.splitId\);/);
assert.match(withdraw, /const closeLabel = fromGoal \? 'Retour au projet' : 'Voir mes projets';/);
// Lisible pendant la saisie, masqué au récapitulatif ; pas de Serif, pas de poids.
const [withdrawDone, withdrawForm] = donePart(withdraw);
assert.doesNotMatch(withdrawDone, /\bmoney\(/);
assert.doesNotMatch(withdrawForm, /glance\(/);
assert.doesNotMatch(withdraw, /fontWeight|serif/);
// Une ligne négative par projet servi, un seul identifiant, les rappels de
// chaque projet reprogrammés, les petits points une seule fois par geste.
const withdrawAction = actions.match(/export async function confirmSplitWithdrawal[\s\S]*?\n}/)?.[0];
assert.ok(withdrawAction, 'confirmSplitWithdrawal doit exister');
assert.match(withdrawAction, /const splitId = `event-\$\{Date\.now\(\)\}-/);
assert.match(withdrawAction, /if \(!\(part\.amount > 0\)\) continue;/);
assert.match(withdrawAction, /recordWithdrawal\(goal, part\.amount, splitId, part\.plan\);/);
assert.match(withdrawAction, /await afterWithdrawals\(served, splitId\);/);
assert.match(withdrawAction, /return splitId;/);
const afterAction = actions.match(/async function afterWithdrawals[\s\S]*?\n}/)?.[0];
assert.ok(afterAction, 'afterWithdrawals doit exister');
assert.equal((afterAction.match(/scheduleNudges\(\)/g) ?? []).length, 1);
assert.match(afterAction, /await syncGoalReminders\(goalId\);/);
const recordAction = actions.match(/function recordWithdrawal[\s\S]*?\n}/)?.[0];
assert.ok(recordAction, 'recordWithdrawal doit exister');
assert.doesNotMatch(recordAction, /await|scheduleNudges/, 'écrire d’abord, sans rien attendre');

// --- Changer de régime à un toucher après un imprévu (suite de D3) -------------------
// Le réglage du régime d'abord, l'autre à un toucher, un autre montant en
// troisième ; le projet change avec l'imprévu, et l'annulation rend le plan d'avant.
const types = read('src/lib/types.ts');
assert.match(types, /export interface PlanFields \{\s*targetDate: string;\s*plannedMonthly\?: number;\s*\}/);
assert.match(types, /planChange\?: \{ before: PlanFields; after: PlanFields \};/);
assert.match(withdraw, /const offered = choiceOffered\(goal, line\.part, today\);/);
assert.match(withdraw, /const fallback: WithdrawChoice = defaultChoice\(goal\) \?\? \{ mode: 'keep_date' \};/);
assert.match(withdraw, /const effect = customProblem\s*\? line\.effect\s*: withdrawalEffect\(goal, line\.part, today, choice, currencyCode\);/);
assert.match(withdraw, /const plan = customProblem \? null : planChangeFor\(goal, line\.part, choice, today, currencyCode\);/);
// Le montant tapé se met en forme comme les parts, dans la devise.
assert.match(withdraw, /setCustomText\(\(current\) => \(\{ \.\.\.current, \[line\.goalId\]: amountInput\(text\) \}\)\)/);
assert.match(withdraw, /label: 'Garder la mensualité'/);
assert.match(withdraw, /label: 'Garder la date'/);
assert.match(withdraw, /label: 'Autre montant'/);
assert.match(withdraw, /fallback\.mode === 'keep_monthly' \? \[keepMonthly, keepDate, custom\] : \[keepDate, keepMonthly, custom\]/);
assert.match(withdraw, /accessibilityLabel=\{`Montant par mois pour \$\{line\.name\}`\}/);
assert.match(withdraw, /'Indique un montant par mois\.'/);
assert.match(withdraw, /`Il reste \$\{money\(remainingAfter\)\} à mettre de côté\. Réduis le montant\.`/);
assert.match(withdraw, /disabled=\{!canContinue \|\| !choicesValid\}/);
assert.match(withdraw, /planChanged: impactRows\.some\(\(row\) => row\.plan !== null\)/);
assert.match(withdraw, /Les soldes\$\{done\.planChanged \? ', les rythmes' : ''\} et les rappels/);
// Les réglages vivent hors de l'élément accessible de la ligne : chacun reste un bouton.
assert.match(withdraw, /<View key=\{line\.goalId\} style=\{\[styles\.impactRow, index === 0 && styles\.rowFirst\]\}>\s*<View\s+accessible/);
// Dans les actions : le plan d'avant et le plan posé voyagent avec la ligne.
assert.match(actions, /export interface WithdrawPart \{\s*goalId: string;\s*amount: number;[\s\S]{0,120}plan\?: PlanFields;\s*\}/);
assert.match(recordAction, /plan\?: PlanFields/);
assert.match(recordAction, /c\.id === contribution\.id \? \{ \.\.\.c, planChange \} : c/);
assert.match(recordAction, /targetDate: plan\.targetDate,\s*plannedMonthly: plan\.plannedMonthly,/);
// L'annulation rend le plan d'avant, seulement si le plan posé est encore celui du projet.
const honest = actions.match(/function eraseContributions[\s\S]*?\n}/)?.[0];
assert.ok(honest, 'removeContributionsHonestly doit exister');
assert.match(honest, /goal\.targetDate === change\.after\.targetDate &&\s*goal\.plannedMonthly === change\.after\.plannedMonthly/);
assert.match(honest, /\{ targetDate: change\.before\.targetDate, plannedMonthly: change\.before\.plannedMonthly \}/);

// --- Lot G : le budget au deuxième projet ------------------------------------------
// L'écran de création connaissait déjà l'effort des autres projets et le mois
// le plus haut. Repris de la V02 : le cumul des mensualités à côté, et le
// bouton qui dit « Créer malgré l'écart » quand ça dépasse. Le diagnostic,
// lui, reste sur le mois le plus haut.
const newGoal = read('src/app/onboarding/new-goal.tsx');
assert.match(newGoal, /const existingMonthly = activeExistingGoals\.reduce\(\(sum, goal\) => sum \+ suggestedAmount\(goal, undefined, currencyCode\), 0\);/);
assert.match(newGoal, /const globalMonthly = preview \? existingMonthly \+ preview\.first : existingMonthly;/);
assert.match(newGoal, /const previewDiagnostic = preview \? diagnostic\(globalPeak, budget\) : null;/);
assert.match(newGoal, /\{money\(globalMonthly\)\} de mensualités cumulées,\{' '\}\s*\{money\(globalPeak\)\} au mois le plus élevé/);
// Les phrases de l'avis sont testées dans test-rebalance-text.mjs.
assert.match(newGoal, /monthly: globalMonthly,\s*peak: globalPeak,\s*capacity: prudentCapacity\(budget\),\s*others: activeExistingGoals\.length,/);
assert.match(newGoal, /previewDiagnostic === 'Trop serré'\s*\? "Créer malgré l'écart"\s*: 'Créer le plan'/);
assert.match(newGoal, /savingsMode === 'free'\s*\? 'Créer le projet'/, 'un projet libre n’a pas de plan à mesurer');

// --- L'historique tous projets (« Tout voir », annulation geste par geste) ----------
const history = read('src/app/history.tsx');
const historyList = read('src/components/history-list.tsx');
// Deux entrées : « Tout voir » sur l'ensemble (l'onglet Historique, depuis la
// structure à onglets), « Tout l'historique » sur la fiche (l'écran, ouvert sur
// ce seul projet, avec les autres à portée). La liste est la même.
assert.match(screen, /onPress=\{\(\) => setTab\('history'\)\}/);
assert.match(screen, /<Text style=\{styles\.link\}>Tout voir ›<\/Text>/);
assert.match(goal, /onPress=\{\(\) => router\.push\(\{ pathname: '\/history', params: \{ goalId: goal\.id \} \}\)\}[\s\S]{0,160}Tout l'historique ›/);
assert.match(history, /export default function HistoryScreen\(\)/);
assert.match(history, /useState<'single' \| 'all'>\(goalId \? 'single' : 'all'\)/);
assert.match(historyList, /const gestures = allGestures\(goals, filterGoal\?\.id, snapshots\);/);
assert.match(historyList, /const months = gesturesByMonth\(gestures\);/);
assert.match(historyList, /Voir tous les projets ›/);
// Un toucher ouvre le détail ; l'annulation défait le geste en entier, avec le vrai total d'après.
assert.match(historyList, /accessibilityState=\{\{ expanded: open \}\}/);
assert.match(historyList, /const undoable = gestureUndoable\(goals, gesture, snapshots\);/);
assert.match(historyList, /Solde réel confirmé depuis : cette opération ne peut plus être annulée\./);
assert.match(historyList, /await undoByKey\(undoAsk\.key\);/);
assert.match(historyList, /totalWithoutGesture\(goals, undoAsk\.key, snapshots\)/);
assert.match(historyList, /cancelLabel="Conserver"\s+confirmLabel="Annuler la saisie"/);
assert.match(historyList, /sera retiré de l'historique\. \$\{back\} retrouveront leur valeur d'avant\. Le total reviendra à/);
assert.match(historyList, /planChanged \? 'Les soldes, les rythmes et les rappels' : 'Les soldes et les rappels'/);
assert.match(historyList, /gestureChangesPlan\(goals, undoAsk\.key, snapshots\)/);
// Écran de lecture : l'œil s'applique, pas de poids ni de serif.
assert.doesNotMatch(history, /\bmoney\(/);
assert.doesNotMatch(history, /fontWeight|serif/);
assert.doesNotMatch(historyList, /\bmoney\(/);
assert.doesNotMatch(historyList, /fontWeight|serif/);
// L'annulation par clé : un geste réparti en entier, sinon la contribution seule.
assert.match(actions, /export async function undoByKey\(key: string\): Promise<void>/);
assert.match(actions, /if \(contributionsOfGesture\(goals, key\)\.length\) \{\s*await undoGesture\(key\);\s*return;\s*\}/);
assert.match(actions, /if \(goal\) await undoContribution\(goal, key\);/);

// --- La ligne budget sous le bandeau ---------------------------------------------------
// Seulement quand un budget est estimé et qu'un projet attend une mensualité ;
// elle ouvre l'écran du budget, comme l'entrée du menu.
assert.match(screen, /const budget = useStore\(\(s\) => s\.budget\);/);
assert.match(screen, /const budgetStatus = budgetLine\(goals, budget, now, currencyCode\);/);
assert.match(screen, /\{budgetStatus \? \(\s*<Pressable[\s\S]{0,200}onPress=\{\(\) => router\.push\(\{ pathname: '\/onboarding\/budget', params: \{ standalone: '1' \} \}\)\}/);
assert.match(screen, /accessibilityLabel=\{budgetLineText\(budgetStatus, glance\)\}/, 'le lecteur d’écran lit la phrase, pas le chevron');
assert.match(screen, /budgetStatus\.kind === 'over' && styles\.budgetLineOver/);
assert.match(screen, /return `Marge après tes projets · \$\{glance\(line\.amount\)\} par mois`;/);
assert.match(screen, /return 'Tes projets tiennent tout juste dans ton budget';/);
assert.match(screen, /return `Tes projets attendent \$\{glance\(line\.amount\)\} de plus par mois que ce que ton budget permet`;/);

// --- D5 : dès deux projets, une notification ouvre la fiche -----------------------
// L'ensemble est l'accueil dès deux projets, mais un rappel parle d'un projet :
// il ouvre sa fiche, par les trois chemins (toucher la notification, le petit
// point, la fenêtre des rappels en attente), et Retour revient sur l'ensemble.
const layout = read('src/app/_layout.tsx');
assert.match(index, /if \(goals\.length >= 2\) return <Redirect href="\/projects" \/>;/);
assert.match(layout, /addReminderOpenListener\(\(reminder\) => \{[\s\S]*?pathname: '\/goal\/\[id\]',\s*params: \{ id: goalId, from: 'mid-cycle-nudge' \}/);
assert.match(layout, /pathname: '\/goal\/\[id\]',\s*params: \{\s*id: goalId,\s*from: isTest \? 'test-reminder' : 'reminder'/);
assert.match(layout, /const handlePendingChoice = [\s\S]*?pathname: '\/goal\/\[id\]'/);
assert.doesNotMatch(layout, /router\.(push|replace)\(\s*['"]\/projects['"]/, 'aucun rappel ne mène sur l’ensemble');
assert.match(goal, /<AppHeader showBack fallbackHref="\/projects" currentGoalId=\{goal\.id\} \/>/);

// --- D7 : Mon mois, le montant que la personne met de côté chaque mois ------------
// Saisi une fois, gardé dans la sauvegarde ; il préremplit la répartition et
// l'ensemble le compare aux projets à la place de la capacité du budget. Quand
// les projets attendent plus, le réajustement global ramène leurs plans dedans,
// sur son accord seulement, sans relance programmée.
const monthly = read('src/app/monthly-amount.tsx');
assert.match(store, /monthlyAmount\?: number;/);
assert.match(store, /setMonthlyAmount: \(monthlyAmount\) => set\(\{ monthlyAmount \}\)/);
assert.match(store, /monthlyAmount: data\.monthlyAmount,/);
assert.match(screen, /const monthlyAmount = useStore\(\(s\) => s\.monthlyAmount\);/);
assert.match(screen, /const monthStatus = monthlyLine\(goals, monthlyAmount, now, currencyCode\);/);
assert.match(screen, /\{monthStatus \? \(\s*<Pressable[\s\S]*?onPress=\{\(\) => router\.push\('\/monthly-amount'\)\}/);
assert.match(screen, /Fixer ce que je mets de côté chaque mois/);
assert.match(screen, /case 'over':\s*return `Tes projets attendent \$\{glance\(line\.amount\)\} de plus que ton mois de \$\{glance\(line\.monthly\)\}`;/);
assert.match(split, /useState\(\s*monthlyAmount \? amountInput\(String\(monthlyAmount\)\) : ''\s*\)/);
assert.match(split, /amount === monthlyAmount \? ' · mon mois' : ''/);
assert.match(monthly, /Combien mets-tu de côté chaque mois \?/);
assert.match(monthly, /const next = buildRebalanceProposalForCapacity\(goals, amount, now, currencyCode\);/);
assert.match(monthly, /reason="monthly"/);
assert.match(monthly, /const expects = single \? 'Ton projet attend' : 'Tes projets attendent';/);
assert.match(monthly, /Retirer mon montant mensuel/);
assert.match(monthly, /setMonthlyAmount\(undefined\);/);
assert.doesNotMatch(monthly, /deferGlobalRebalance/, 'garder ses plans ne programme aucune relance');
assert.doesNotMatch(monthly, /fontWeight|glance\(/);
// « Mon mois » se rejoint par « Mon budget », dans le menu comme dans l'onglet (28/12/2026).
assert.match(menu, /action\('Mon budget', '\/budget', \(\) => router\.push\('\/budget'\)\)/);
assert.doesNotMatch(menu, /monthly-amount|onboarding\/budget/);
assert.match(read('src/app/budget.tsx'), /<Screen>\s*<BudgetHeader showBack \/>\s*<BudgetPage \/>\s*<\/Screen>/);

// --- Structure à onglets et glissement (Patrick, 26/12 : « il faudra permettre
// le swipe pour naviguer entre les écrans, le retour en arrière etc ») -------------
// L'ensemble, l'historique tous projets et « Mon budget » sont trois pages côte
// à côte, dans l'ordre de la maquette V02, barre d'onglets de la fiche en pied ;
// glisser change de page, l'onglet suit. Pas de librairie en plus : une liste
// horizontale qui s'arrête page par page. Le retour par le bord reste celui de
// la pile native.
const pager = read('src/components/tab-pager.tsx');
const budgetPage = read('src/components/budget-page.tsx');
assert.match(pager, /export function TabBar</);
assert.match(pager, /export function PagedScreen</);
assert.match(pager, /accessibilityRole="tablist"/);
assert.match(pager, /accessibilityRole="tab"/);
assert.match(pager, /accessibilityState=\{\{ selected: active \}\}/);
assert.match(pager, /<ScrollView\s+ref=\{pagerRef\}\s+horizontal\s+pagingEnabled/);
assert.match(pager, /onMomentumScrollEnd=\{settle\}/);
assert.match(pager, /const landed = Math\.round\(event\.nativeEvent\.contentOffset\.x \/ width\);/);
// Toucher un onglet fait glisser jusqu'à sa page, sans animation quand le téléphone demande moins de mouvement.
assert.match(pager, /const reduceMotion = useReducedMotion\(\);/);
assert.match(pager, /pagerRef\.current\?\.scrollTo\(\{ x: index \* width, y: 0, animated \}\);/);
// Les pages hors écran sont effacées pour le lecteur d'écran, qui change de page par la barre.
assert.match(pager, /accessibilityElementsHidden=\{i !== index\}/);
assert.match(pager, /importantForAccessibility=\{i === index \? 'auto' : 'no-hide-descendants'\}/);
// Chaque page défile pour son compte, avec la surface qui termine la saisie.
assert.match(pager, /<KeyboardSafeScrollView/);
assert.doesNotMatch(read('package.json'), /react-native-pager-view|react-native-tab-view/, 'pas de librairie en plus');
// L'ensemble : trois onglets dans l'ordre de la maquette, ouverture sur « Mes projets ».
assert.match(screen, /const \[tab, setTab\] = useState<OverviewTab>\('projects'\);/);
assert.match(
  screen,
  /\{ key: 'projects', label: 'Mes projets', Icon: GridIcon \},\s*\{ key: 'history', label: 'Historique', Icon: ClockIcon \},\s*\{ key: 'budget', label: 'Mon budget', Icon: WalletIcon \},/
);
assert.match(
  screen,
  /<PagedScreen\s+tabs=\{TABS\}\s+activeKey=\{tab\}\s+onChange=\{setTab\}\s+menuHere=\{tab === 'budget' \? '\/budget' : undefined\}\s+firstPageScrollRef=\{overviewScroll\}\s+pages=\{\[\s*overviewPage,\s*historyPage,\s*<Fragment key="budget">\s*<BudgetHeader \/>\s*<BudgetPage \/>\s*<\/Fragment>,\s*\]\}/
);
assert.doesNotMatch(screen, /<Screen>/, 'l’ensemble est un écran à pages');
assert.match(screen, /<AppHeader title="Historique" subtitle="Tous les projets" \/>\s*<HistoryList \/>/);
assert.doesNotMatch(screen, /router\.push\('\/history'\)/, '« Tout voir » mène à l’onglet, pas à un écran empilé');
// La fiche garde sa barre, partagée, sans pages : trois lectures d'un même projet.
assert.match(goal, /const tabBar = <TabBar tabs=\{TABS\} activeKey=\{tab\} onSelect=\{setTab\} menu=\{\{ currentGoalId: goal\.id \}\} \/>;/);
assert.match(goal, /<Screen\s+footer=\{tabBar\}[\s\S]{0,420}scrollRef=\{scrollRef\}>/);
assert.doesNotMatch(goal, /PagedScreen/);
// L'écran `/history` reste, pour la fiche.
assert.match(history, /<HistoryList goalId=\{filterGoal\?\.id\} onShowAll=\{\(\) => setScope\('all'\)\} \/>/);
// « Mon budget » : une page de lecture ; les deux formulaires s'ouvrent d'ici.
assert.match(budgetPage, /<AppHeader title="Mon budget" showBack=\{showBack\} menuKey="\/budget" \/>/);
assert.match(budgetPage, /Ton projet attend \$\{glance\(-gap\)\} de plus que \$\{what\}\./, 'un seul projet : au singulier');
assert.match(budgetPage, /\{goals\.length \? \(\s*<Card>\s*<Eyebrow>\{single/, 'aucun projet : pas de liste vide');
assert.match(budgetPage, /const rows = monthlyRows\(goals, now, currencyCode\);/);
assert.match(budgetPage, /onPress=\{\(\) => router\.push\('\/monthly-amount'\)\}/);
assert.match(budgetPage, /router\.push\(\{ pathname: '\/onboarding\/budget', params: \{ standalone: '1' \} \}\)/);
assert.doesNotMatch(budgetPage, /<Field|<TextInput|\bmoney\(|fontWeight/);
assert.match(budgetPage, /label=\{monthlyAmount \? 'Modifier mon mois' : 'Fixer mon mois'\}/);
assert.match(budgetPage, /label=\{budget \? 'Ajuster mon budget' : 'Remplir mon budget'\}/);
// La référence de l'écart : le montant de la personne d'abord, sinon la capacité.
assert.match(
  budgetPage,
  /monthlyAmount && monthlyAmount > 0\s*\? \{ kind: 'monthly', amount: monthlyAmount \}\s*: capacity !== null\s*\? \{ kind: 'capacity', amount: capacity \}\s*: null;/
);
assert.match(budgetPage, /return `Tes projets attendent \$\{glance\(-gap\)\} de plus que \$\{what\}\.`;/);
assert.match(budgetPage, /return `Il te reste \$\{glance\(gap\)\} par mois après tes projets, sur \$\{what\}\.`;/);
// Le nom d'un projet en serif, sans poids ; l'étiquette d'un montant en sans.
assert.match(budgetPage, /rowLabelSerif: \{ fontFamily: fonts\.serifItalic/);
assert.match(budgetPage, /case 'free':\s*return 'Montant libre';/);
assert.match(budgetPage, /case 'reached':\s*return 'Atteint';/);

console.log('Tests Mes projets : route, total des avoirs, œil, lignes par projet, états du mois, dernières opérations, chemins, répartition, imprévu, budget au deuxième projet, ligne budget, historique complet, annulation, notification vers la fiche, Mon mois, onglets et glissement validés.');
