import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Les sept étiquettes et l'écran d'accueil (Patrick, 28/12/2026). Trois niveaux :
// les règles, pures ; ce que le téléphone retient ; la forme des écrans.

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const mod = { exports: {} };
new Function(
  'exports',
  'module',
  ts.transpileModule(read('src/lib/tips.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
)(mod.exports, mod);
const { SCREEN_TIPS, TIPS, pendingTips, scrollDelta, tipSide, withSeenTips } = mod.exports;

// --- Les règles --------------------------------------------------------------------
// Six validées par Patrick, puis celle de « Où ? » à sa demande. En ajouter une se décide.
assert.deepEqual(Object.keys(TIPS), ['amounts', 'where', 'deposit', 'menu', 'split', 'unexpected', 'tabs']);
assert.deepEqual(
  [...SCREEN_TIPS.goal, ...SCREEN_TIPS.projects].sort(),
  Object.keys(TIPS).sort(),
  'chaque étiquette a son écran, et un seul'
);
for (const [key, { name, text }] of Object.entries(TIPS)) {
  assert.ok(name && text, key);
  assert.ok(text.length <= 60, `${key} : une phrase qui se lit d'un coup d'œil`);
  assert.doesNotMatch(text, /—/);
}
const all = { amounts: true, where: true, deposit: true, menu: true, split: true, unexpected: true, tabs: true };
assert.deepEqual(pendingTips('goal', undefined, all), ['amounts', 'where', 'deposit', 'menu'], 'nouvel utilisateur comme ancien : aucune vue');
assert.deepEqual(pendingTips('goal', ['amounts'], all), ['where', 'deposit', 'menu']);
assert.deepEqual(pendingTips('goal', ['amounts', 'deposit', 'menu'], all), ['where'], 'qui a vu les autres ne voit que la nouvelle');
assert.deepEqual(pendingTips('projects', ['amounts', 'deposit', 'menu'], all), ['split', 'unexpected', 'tabs']);
assert.deepEqual(pendingTips('projects', SCREEN_TIPS.projects, all), [], 'jamais deux fois');
// Un bouton absent attend, sans être perdu ni montré dans le vide.
assert.deepEqual(pendingTips('projects', [], { ...all, unexpected: false }), ['split', 'tabs']);
assert.deepEqual(pendingTips('projects', ['split', 'tabs'], all), ['unexpected']);
assert.deepEqual(withSeenTips(undefined, ['menu']), ['menu']);
assert.deepEqual(withSeenTips(['menu'], ['menu', 'tabs']), ['menu', 'tabs']);

// Le défilement ne bouge que s'il le faut, et amène le bouton au milieu.
const button = (y) => ({ x: 20, y, width: 300, height: 50 });
assert.equal(scrollDelta(button(200), 60, 700), 0);
assert.equal(scrollDelta(button(900), 60, 700), 925 - 380);
assert.ok(scrollDelta(button(-300), 60, 700) < 0);
assert.equal(tipSide(button(100), 60, 800), 'below');
assert.equal(tipSide(button(700), 60, 800), 'above');

// --- Ce que le téléphone retient ----------------------------------------------------
const store = read('src/lib/store.ts');
assert.match(store, /seenTips\?: TipKey\[\];/);
assert.match(store, /replayTips: \(\) => set\(\{ seenTips: \[\] \}\)/);
// Toucher l'œil vaut l'étiquette : sinon elle surgirait en masquant ses montants.
assert.match(store, /hideAmounts,\s*hideChosen: hideAmounts,\s*seenTips: withSeenTips\(s\.seenTips, \['amounts'\]\),/);
assert.doesNotMatch(read('src/lib/backup.ts'), /seenTips/, 'réglage de ce téléphone, hors sauvegarde');

// --- La forme -----------------------------------------------------------------------
const tips = read('src/components/screen-tips.tsx');
assert.match(tips, />Passer</);
assert.match(tips, />Compris</);
assert.match(tips, /const skip = \(\) => markTipsSeen\(SCREEN_TIPS\[screen\]\);/);
assert.match(tips, /hardwareBackPress/, 'le retour d’Android range les étiquettes');
assert.match(tips, /accessibilityViewIsModal/);
assert.match(tips, /importantForAccessibility=\{running \? 'no-hide-descendants' : 'auto'\}/);
assert.doesNotMatch(tips, /<Modal/, 'le voile et le bouton se mesurent dans le même repère');

const goal = read('src/app/goal/[id].tsx');
const screen = read('src/app/projects.tsx');
const header = read('src/components/app-header.tsx');
assert.match(goal, /<ScreenTips\s+screen="goal"\s+ready=\{tipsReady\}/);
// Un rappel ouvert ou un message en cours passent avant.
assert.match(goal, /const calm =\s*!arriving &&\s*!feedbackMessage/);
assert.match(goal, /const tipsReady = calm && \(!from \|\| tipsAsked\);/);
assert.match(goal, /if \(!replaying\) return;\s*setTipsAsked\(true\);\s*setTab\('today'\);/, 'revoir les explications marche partout');
assert.match(goal, /amounts: hideAmounts,\s*where: !goal\.savingsLocation,\s*deposit: tab === 'today' && !reached && !waitingToStart,/);
// L'œil et « Où ? » agissent quand on les touche : rien ne s'enregistre par surprise.
assert.match(
  goal,
  /onTarget=\{\{\s*amounts: \(\) => setHideAmounts\(false\),\s*where: \(\) => setSavingsLocationOpen\(true\),\s*\}\}/
);
assert.doesNotMatch(screen, /onTarget=/);
assert.equal((goal.match(/<TipTarget tip="deposit">/g) ?? []).length, 2, 'plan guidé et épargne libre');
assert.match(goal, /<TipTarget tip="where"/);
assert.match(goal, /<TipTarget tip="amounts"/);
assert.equal((header.match(/<TipTarget tip="menu">/g) ?? []).length, 2, 'le M et les trois points');
assert.match(screen, /available=\{\{ split: canSplit, unexpected: canWithdraw, tabs: true \}\}/);
assert.match(read('src/components/tab-pager.tsx'), /<TipTarget tip="tabs">/);
const menu = read('src/components/menu-modal.tsx');
assert.match(menu, /goals\.length \? nested\('Revoir les explications', null, showTipsAgain\) : null/);

// --- L'écran d'accueil ----------------------------------------------------------------
const welcome = read('src/app/onboarding/welcome.tsx');
assert.match(read('src/app/index.tsx'), /if \(!country\) return <Redirect href="\/onboarding\/welcome" \/>;/);
// Ce que fait MMG se lit sur la page du pays : la connexion ne porte que la connexion.
assert.doesNotMatch(welcome, /MMG te dit combien/);
assert.match(read('src/app/onboarding/country.tsx'), /Tu mets l'argent de côté toi-même, là où tu veux\. MMG te dit combien, te le rappelle et\s+garde le fil\./);
// Au premier lancement seulement : quelqu'un de déjà installé retourne droit à ses projets.
assert.match(welcome, /else router\.push\(\{ pathname: '\/example', params: \{ from: 'welcome' \} \}\);/);
assert.doesNotMatch(welcome, /onboarding\/country'\)/, "l'exemple passe avant le pays");
assert.match(welcome, /'Continuer sans compte' : 'Commencer'/);
assert.match(welcome, /<AccountPasswordForm onCreatingChange=\{setCreating\} \/>/);
// La page de création est allégée : ni « Continuer sans compte », ni « Se souvenir de moi ».
assert.match(welcome, /\{creating \? null : \(\s+<Button/);
assert.match(welcome, /trackOnboardingStep\('welcome'\)/);
assert.equal((welcome.match(/<Button/g) ?? []).length, 1, 'un seul bouton hors du formulaire de connexion');
// L'exemple s'ouvre avant le pays : sa devise vient du téléphone, son bouton mène
// au pays, et son menu ne laisse pas créer un projet sans devise.
const example = read('src/app/example.tsx');
assert.match(example, /const currencyCode = country \? savedCurrency : \(suggested \?\? savedCurrency\);/);
assert.match(example, /else if \(!country\) \{[\s\S]{0,200}router\.replace\('\/onboarding\/country'\);/);
// Ses chiffres tombent juste, et ne découragent pas un petit budget.
for (const [name, ceiling] of [['EUR_FIGURES', 100], ['FCFA_FIGURES', 50000]]) {
  const block = example.match(new RegExp(`const ${name}: ExampleFigures = \\{([^}]*)\\}`))[1];
  const f = Object.fromEntries([...block.matchAll(/(\w+): (\d+)/g)].map(([, k, v]) => [k, Number(v)]));
  assert.equal(f.target - f.available, f.remaining, name);
  assert.equal(f.monthly * 5, f.remaining, name);
  assert.ok(f.monthly <= f.capacity && f.monthly <= ceiling, name);
}
assert.doesNotMatch(example, /targetDate="/, 'une date écrite en dur finit par être passée');
assert.match(header, /\{hasCountry && !menuBelow \? \(\s*<TipTarget tip="menu">/);
// Le menu vit dans la barre du bas, sous le pouce : c'est là que le guide le montre.
assert.match(read('src/components/tab-pager.tsx'), /<TipTarget tip="menu" style=\{styles\.menuSlot\}>/);
// À part des onglets : un trait le sépare, et la pastille ne compte que les onglets.
assert.match(read('src/components/tab-pager.tsx'), /const tabWidth = width \/ tabs\.length;/);
assert.match(read('src/components/tab-pager.tsx'), /styles\.menuRule/);
assert.match(read('scripts/retention-queries.sql'), /\(0, 'welcome'\), \(1, 'country'\)/);

console.log('Étiquettes et accueil : règles, mémoire du téléphone, écrans et premier lancement vérifiés.');
