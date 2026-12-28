import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (relativePath) => fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');

const analytics = read('src/lib/analytics.ts');
const actions = read('src/lib/actions.ts');
const goalScreen = read('src/app/goal/[id].tsx');
const budgetScreen = read('src/app/onboarding/budget.tsx');
const legal = read('src/app/legal.tsx');
const supabase = read('src/lib/supabase.ts');
const layout = read('src/app/_layout.tsx');
const retentionQueries = read('scripts/retention-queries.sql');
const notifications = read('src/lib/notifications.ts');

assert.match(analytics, /\| 'balance_confirmed'/);
assert.match(analytics, /\| 'rebalance_decided'/);
assert.match(analytics, /\.from\('events'\)\s*\.insert\(/s);
assert.doesNotMatch(analytics, /\.select\(/);
assert.doesNotMatch(supabase, /\.select\(/);

assert.match(
  actions,
  /rhythm: goal\.rhythm,[\s\S]*savingsMode: goal\.savingsMode \?\? 'guided',[\s\S]*activationDelayDays: goalActivationDelayDays\(goal\),[\s\S]*country: state\.country \?\? 'unknown',[\s\S]*currencyCode: state\.currencyCode/,
  'goal_created doit conserver rythme, mode, délai d’activation, pays et devise',
);
assert.match(layout, /const appOpenTracked = useRef\(false\)/);
assert.match(layout, /if \(!state\.country\) return/);
assert.match(
  layout,
  /track\('app_open', \{\s*metadata: \{\s*country: state\.country,\s*currencyCode: state\.currencyCode,\s*notifPermission,/s,
);
assert.match(layout, /appOpenTracked\.current = true/);

// ── Les deux angles morts fermés le 19/12, et les garde-fous qui les tiennent ──
//
// 1. SAVOIR QUI PEUT RECEVOIR UN RAPPEL. Sans cet état, une rétention basse est
//    illisible : impossible de dire si le rituel a échoué ou s'il n'a jamais eu
//    lieu. Lu sans JAMAIS redemander la permission — une demande surgie à
//    l'ouverture de l'app contredirait la règle « on ne la demande qu'à la
//    création du premier objectif ».
assert.match(
  notifications,
  /export async function notificationPermissionState\(\): Promise<NotificationPermissionState>/,
);
assert.doesNotMatch(
  notifications.match(
    /export async function notificationPermissionState[\s\S]*?\n}\n/,
  )?.[0] ?? '',
  /requestPermissionsAsync/,
  'lire l’état de la permission ne doit jamais la redemander',
);
assert.match(layout, /const notifPermission = await notificationPermissionState\(\)/);
assert.match(actions, /const notifPermission = await notificationPermissionState\(\)/);
assert.match(actions, /currencyCode: state\.currencyCode,\s*notifPermission,/);

// 2. COMPTER LES DEUX CHEMINS D'OUVERTURE D'UN RAPPEL. Celui qui passe par la
//    fenêtre affichée à l'ouverture de l'app ne produisait aucun événement : tout
//    l'usage passant par là était compté zéro. `source` les sépare, pour qu'on ne
//    les confonde pas une fois réunis sous le même nom d'événement.
assert.match(layout, /metadata: \{ goalId, source: 'notification' as const \}/);
assert.match(layout, /track\('reminder_opened', row\)/);
assert.match(layout, /track\('reminder_opened'[\s\S]{0,120}source: 'in_app'/);
// « Fermer pour le moment » est l'équivalent d'un balayage de notification : on
// enregistre l'engagement, jamais la simple exposition (même règle que nudge_shown).
assert.match(
  layout,
  /if \(choice === 'ignore'\) return;[\s\S]{0,420}?if \(!reminder\.isTest\) \{\s*track\('reminder_opened'/,
  'fermer la fenêtre sans agir ne doit pas compter comme un rappel ouvert',
);
assert.match(actions, /state\.addBalanceSnapshot\(snapshot\);\s*track\('balance_confirmed'\);/s);
assert.match(actions, /track\('rebalance_decided', \{ metadata: \{ choice \} \}\)/);
assert.match(
  actions,
  /track\('rebalance_decided', \{ metadata: \{ choice: 'applied' \} \}\)/,
);
assert.match(
  actions,
  /track\('balance_confirmed'\);/,
  'balance_confirmed doit rester sans métadonnée financière',
);

// Identité du build dans chaque ligne (chantiers `liv-version-visible` et
// `dette-flag-test`). Les deux pannes de mesure ont commencé par la même
// question sans réponse : sur quelle version est la personne qui signale ?
// ── L'entonnoir de création : savoir OÙ les gens s'arrêtent (19/12) ──
//
// Entre app_open et goal_created il n'y avait rien : 62 personnes entrées, 23
// projets créés, et aucune donnée pour dire où partaient les trente-neuf autres.
const country = read('src/app/onboarding/country.tsx');
const newGoal = read('src/app/onboarding/new-goal.tsx');
assert.match(analytics, /\| 'onboarding_step'/);
// Le piège de cette mesure est de la lire comme de l'activité : ouvrir un écran
// n'est pas revenir dans l'app. Même statut que nudge_shown, et la raison doit
// rester écrite là où quelqu'un la lira avant d'écrire une requête.
assert.match(analytics, /EXPOSITION[\s\S]{0,200}\| 'onboarding_step'/);
assert.match(retentionQueries, /onboarding_step = une étape du parcours de création a été ATTEINTE/);
assert.match(retentionQueries, /Ne JAMAIS le compter comme un retour/);
// Déduplication par SESSION : revenir à l'étape 1 ne doit pas gonfler le compte,
// mais retenter le lendemain est une information réelle. D'où count(distinct …).
assert.match(analytics, /const stepsSeenThisSession = new Set<OnboardingStep>\(\)/);
assert.match(analytics, /if \(stepsSeenThisSession\.has\(step\)\) return;/);
assert.match(retentionQueries, /count\(distinct install_id\), jamais en count\(\*\)/);
// `country` est le SEUL point du parcours antérieur à app_open, qui attend le
// pays : sans lui, celui qui renonce sur le premier écran n'existe nulle part.
assert.match(country, /if \(settings !== '1'\) trackOnboardingStep\('country'\)/);
// Les deux étapes du formulaire, suivies par l'état `step` lui-même : un seul
// point d'appel, donc rien à oublier si une étape est ajoutée un jour.
assert.match(newGoal, /trackOnboardingStep\(step === 1 \? 'goal_form' : 'goal_plan'\)/);
// Le budget est une étape partout SAUF depuis le menu : là c'est le geste d'un
// utilisateur installé, et le compter gonflerait l'entonnoir dans le sens
// flatteur. Écrit en excluant le menu, et surtout pas en exigeant `returnToGoal`
// — un troisième chemin vers cet écran serait alors muet, et l'entonnoir
// perdrait une marche sans que rien ne le signale. Première version de ce
// garde-fou : elle exigeait les deux absences, donc elle ne se déclenchait
// jamais, puisque toute entrée porte l'un ou l'autre.
assert.match(budgetScreen, /if \(standalone !== '1'\) trackOnboardingStep\('budget'\)/);
assert.doesNotMatch(budgetScreen, /returnToGoal === '1'[\s\S]{0,60}trackOnboardingStep/);

const buildInfo = read('src/lib/build-info.ts');
const menu = read('src/components/menu-modal.tsx');
const easJson = read('eas.json');
assert.match(analytics, /build: BUILD_CHANNEL/);
assert.match(analytics, /IS_TEST_BUILD \? \{ test_build: true \} : null/);
// ⚠️ L'invariant qui protège de vrais utilisateurs : `preview` est l'APK reçu
// par les personnes au Gabon, que le VPN prive du Play Store. Décision de
// Patrick du 16/09 : elles comptent. Si le drapeau de test se mettait à couvrir
// `preview`, elles disparaîtraient de la rétention sans un mot. Le drapeau est
// donc calqué sur TEST_TOOLS_ENABLED et sur rien d'autre.
assert.match(buildInfo, /export const IS_TEST_BUILD = TEST_TOOLS_ENABLED;/);
assert.doesNotMatch(buildInfo, /IS_TEST_BUILD[\s\S]{0,120}'preview'/);
// Chaque profil de build déclare son canal, sinon la métadonnée vaut « local »
// sur un vrai build et ne dit plus rien.
for (const channel of ['development', 'preview', 'preview-test', 'production']) {
  assert.match(
    easJson,
    new RegExp(`"EXPO_PUBLIC_MMG_CHANNEL": "${channel}"`),
    `le profil ${channel} doit déclarer son canal`,
  );
}
// Visible par tout le monde, pas seulement sur un build de test : c'est la
// personne qui dit « ça ne marche pas » qui doit pouvoir le lire, et elle n'a
// jamais un build de test.
assert.match(menu, /<Text selectable style=\{styles\.buildInfo\}>/);
assert.doesNotMatch(menu, /TEST_TOOLS_ENABLED && .{0,40}BUILD_LABEL/);
// Ce qui part de l'appareil doit rester énuméré sur l'écran Confidentialité.
assert.match(legal, /canal de distribution/);

assert.match(budgetScreen, /deferGlobalRebalance\('budget'\)/);
assert.match(goalScreen, /deferGlobalRebalance\(rebalanceReview\.reason, 'deferred'\)/);
assert.match(goalScreen, /rebalanceReason === 'review' \? 'deferred' : 'kept'/);
assert.match(legal, /Le solde réel n'est jamais\s+transmis/s);
assert.match(legal, /le pays et la devise\s+sélectionnés dans MMG/);
assert.match(legal, /le mode guidé ou libre choisis/);
assert.match(legal, /nombre de jours avant le démarrage/);
assert.match(legal, /jamais sa date exacte/);
assert.match(legal, /petit point affiché/);
// L'écran légal part tel quel à l'examen d'Apple : ni mention de version d'essai
// (règle 2.2), ni nom d'une autre plateforme ou d'un autre magasin (règle 2.3.10).
assert.doesNotMatch(
  legal,
  /phase de test|pendant le test|cadre d'un test|bêta|TestFlight|Play Store|Android/i,
  'l’écran légal ne doit parler ni de test ni d’une autre plateforme',
);
assert.match(retentionQueries, /Répartition des installations par pays choisi/);
assert.match(retentionQueries, /Même mesure, séparée par pays choisi/);
assert.match(retentionQueries, /group by c\.country/);
assert.match(retentionQueries, /activationDelayDays/);
assert.match(retentionQueries, /make_interval/);
assert.match(layout, /if \(await openedByMidCycleNudge\(\)\) return/);
assert.match(
  layout,
  /if \(reminderKind === 'mid_cycle_nudge'\)[\s\S]*?from: 'mid-cycle-nudge'[\s\S]*?return;/,
);
const nudgeAction = actions.match(
  /export async function changeNudgeRhythm[\s\S]*?\n}\n\n(?=\/\*\*[\s\S]*?\*\/\nexport async function removeGoal)/,
)?.[0];
assert.ok(nudgeAction, 'le choix du rythme des petits points doit exister');
assert.doesNotMatch(nudgeAction, /track\(/);
// Une petite somme est un versement comme un autre pour la mesure : même chemin, sa source à elle.
assert.match(goalScreen, /amount === pickedAmount\s*\? 'small_amount'\s*: 'custom_amount'/);
// notifications.ts ne trace QUE l'affichage d'un petit point, et jamais un signal
// de rétention (app_open / reminder_opened restent dans _layout).
assert.match(notifications, /track\('nudge_shown'/);
assert.doesNotMatch(notifications, /track\('reminder_opened'|track\('app_open'/);

// Gestes répartis (lot B, 26/12/2026) : un versement réparti ou un imprévu écrit
// une ligne par projet servi, toutes avec le même `splitId`. Le chemin part dans
// la mesure, l'identifiant de geste aussi, et toujours sans montant.
assert.match(actions, /export type ContributionSource =[\s\S]*?\| 'split'\n\s*\| 'event';/);
const confirmSource = actions.match(/export async function confirmContribution[\s\S]*?\n}/)?.[0];
assert.ok(confirmSource, 'confirmContribution doit exister');
// Depuis le 28/12/2026, le versement s'écrit d'abord (`recordDeposit`), la mesure suit.
const recordSource = actions.match(/function recordDeposit\([\s\S]*?\n}/)?.[0];
const afterSource = actions.match(/async function afterDeposit\([\s\S]*?\n}/)?.[0];
assert.ok(recordSource && afterSource, 'écrire puis tracer : deux temps distincts');
assert.doesNotMatch(recordSource, /await|track\(/, 'rien n’attend entre le versement et le mois qu’il solde');
assert.match(confirmSource, /splitId\?: string\n\)/, 'une part réparti porte l’identifiant de son geste');
assert.match(recordSource, /plan\.cycleId,\n\s*splitId\n\s*\)/, 'l’identifiant est posé sur la contribution');
assert.match(
  afterSource,
  /metadata: \{ type: 'deposit', goalId, source, \.\.\.\(splitId \? \{ splitId \} : \{\}\) \}/,
  'la mesure reçoit le chemin et l’identifiant de geste, jamais le montant',
);
assert.doesNotMatch(afterSource, /metadata: \{[^}]*amount/);
// Depuis le lot F, l'écriture d'un imprévu est dans `recordWithdrawal`, que
// `withdraw` (un projet) et `confirmSplitWithdrawal` (plusieurs) partagent.
const withdrawSource = actions.match(/function recordWithdrawal\([\s\S]*?\n}/)?.[0];
const afterWithdrawSource = actions.match(/async function afterWithdrawals\([\s\S]*?\n}/)?.[0];
assert.ok(withdrawSource && afterWithdrawSource, 'recordWithdrawal et afterWithdrawals doivent exister');
assert.doesNotMatch(afterWithdrawSource, /metadata: \{[^}]*amount/);
assert.match(actions, /export async function withdraw\(goal: Goal, amount: number, splitId\?: string\)/);
assert.match(afterWithdrawSource, /source: 'event'/, 'un imprévu est tracé comme tel');
assert.match(afterWithdrawSource, /\.\.\.\(splitId \? \{ splitId \} : \{\}\)/);
assert.match(withdrawSource, /normalizeMoney\(amount, state\.currencyCode\)/, 'un imprévu est arrondi à la devise comme un versement');
assert.match(retentionQueries, /contribution_logged  → type \('deposit'\/'withdrawal'\), source, splitId/);
assert.match(retentionQueries, /count\(distinct coalesce\(metadata->>'splitId', id::text\)\)/);
assert.match(retentionQueries, /-- 5\.e .*LES GESTES RÉPARTIS/);

console.log('Tests analytics : rythme, solde, décisions, gestes répartis et insert-only Supabase validés.');
