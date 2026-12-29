import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (relativePath) => fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');

const ui = read('src/components/ui.tsx');
const amountModal = read('src/components/amount-modal.tsx');
const reportModal = read('src/components/report-modal.tsx');
const newGoal = read('src/app/onboarding/new-goal.tsx');
const adjustGoal = read('src/app/adjust-goal.tsx');
const goalScreen = read('src/app/goal/[id].tsx');
const recentContributionModal = read('src/components/recent-contribution-sheet.tsx');
const contributionChoiceModal = read('src/components/contribution-choice-sheet.tsx');
const reminderDayModal = read('src/components/reminder-day-modal.tsx');
const balanceModal = read('src/components/balance-modal.tsx');
const rebalanceModal = read('src/components/rebalance-modal.tsx');
const budgetScreen = read('src/app/onboarding/budget.tsx');
const expenseEstimateModal = read('src/components/expense-estimate-modal.tsx');
const savingsLocationModal = read('src/components/savings-location-modal.tsx');
const nameModal = read('src/components/name-modal.tsx');
const menuModal = read('src/components/menu-modal.tsx');

// Sur iPhone, un Pressable cache au lecteur d'écran tout ce qu'il contient. Dans
// chaque fenêtre, le fond qui ferme et la feuille qui retient le toucher doivent
// donc s'effacer, sinon VoiceOver ne lit aucun bouton (25/12/2026).
const surfaces = [
  ...fs
    .readdirSync(path.join(process.cwd(), 'src/components'))
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => `src/components/${file}`),
  'src/app/onboarding/new-goal.tsx',
];
// Une feuille retient le toucher par un bouton muet ; quand elle porte un
// champ, ce bouton termine la saisie (`dismissKeyboard`, 26/12/2026), sinon
// la barre clignotante restait après un toucher sur son texte.
let sheets = 0;
let dismissingSheets = 0;
for (const file of surfaces) {
  const source = read(file);
  const holdsField = /<Field\b|<TextInput\b|<CountryList\b/.test(source);
  for (const [tag] of source.matchAll(/<Pressable\b(?:=>|[^>])*>/g)) {
    const mute = /onPress=\{\(\) => \{\}\}/.test(tag);
    const dismissing = /onPress=\{dismissKeyboard\}/.test(tag);
    const sheet = mute || dismissing;
    if (!sheet && !/[bB]ackdrop\b/.test(tag)) continue;
    assert.match(tag, /accessible=\{false\}/, `${file} : fenêtre muette pour VoiceOver`);
    if (sheet) sheets += 1;
    if (dismissing) dismissingSheets += 1;
    if (sheet && holdsField && !/new-goal/.test(file)) {
      assert.ok(dismissing, `${file} : la feuille d'une fenêtre à champ doit terminer la saisie`);
    }
  }
}
// 14 depuis la porte de l'app (`lock-gate`, 29/12/2026), dont le fond termine la saisie ;
// 15 avec « Ranger mes projets ».
assert.equal(sheets, 15, 'toutes les fenêtres à feuille doivent être contrôlées');
// La fenêtre commune n'enferme plus sa carte : son fond est à côté, muet pour
// VoiceOver, et la carte n'a rien à retenir (27/12/2026, sinon la question
// qu'elle porte ne défilait pas).
const appDialogSource = read('src/components/app-dialog.tsx');
assert.equal((appDialogSource.match(/<Pressable\b/g) ?? []).length, 1);
assert.match(
  appDialogSource,
  /<Pressable\s+accessible=\{false\}\s+style=\{StyleSheet\.absoluteFill\}[\s\S]*?\/>\s*<Animated\.View\s+accessibilityViewIsModal/
);
assert.equal(dismissingSheets, 9, 'les fenêtres à champ terminent la saisie');
assert.match(ui, /export const dismissKeyboard = \(\) => Keyboard\.dismiss\(\);/);
assert.match(ui, /export function Button\([\s\S]*?<Pressable\s+accessibilityRole="button"/);

assert.match(ui, /<KeyboardAvoidingView/);
assert.match(ui, /keyboardDismissMode=/);
// Toucher ailleurs que dans un champ termine la saisie (26/12/2026) : le contenu
// de chaque écran et de chaque fenêtre à champ est posé sur une surface qui
// rend le clavier, effacée pour VoiceOver, et qui reçoit le style du contenu.
assert.match(
  ui,
  /<Pressable\s+accessible=\{false\}\s+onPress=\{\(\) => Keyboard\.dismiss\(\)\}\s+style=\{\[\s*styles\.dismissArea,\s*contentContainerStyle,\s*pinnedHeader \? \{ paddingTop: headerHeight \} : null,\s*\]\}>/,
);
assert.match(ui, /contentContainerStyle=\{styles\.dismissContainer\}/);
assert.match(ui, /dismissContainer: \{ flexGrow: 1 \}/);
assert.match(ui, /dismissArea: \{ flexGrow: 1 \}/);
// La police du champ est nommée : en graisse système, un champ vidé grandissait,
// barre en haut et exemple en bas.
assert.match(ui, /fieldInput: \{[^}]*fontFamily: fonts\.sansSemiBold/);
assert.doesNotMatch(ui, /fieldInput: \{[^}]*fontWeight/);
// L'exemple d'un champ vide est dessiné par nous, hors toucher, dans la police
// du champ : le placeholder natif d'iPhone se posait plus bas que le texte.
// Champ touché, l'exemple s'efface : on vient écrire, pas relire une suggestion.
assert.match(ui, /const showPlaceholder = Boolean\(placeholder\) && inputProps\.value === '' && !focused;/);
assert.match(ui, /placeholder=\{inputProps\.value === undefined && !focused \? placeholder : undefined\}/);
assert.match(
  ui,
  /<View\s+pointerEvents="none"\s+accessibilityElementsHidden\s+importantForAccessibility="no-hide-descendants"\s+style=\{styles\.fieldPlaceholderWrap\}>/,
);
assert.match(
  ui,
  /<Text\s+style=\{\[\s*styles\.fieldInput,\s*styles\.fieldPlaceholder,[\s\S]{0,220}?style,\s*\]\}\s+numberOfLines=\{1\}>/
);
// Un mot libre : crayon et exemple léger, décalés ensemble pour que le texte tapé prenne sa place.
assert.match(ui, /style=\{\[styles\.fieldInput, written && styles\.fieldInputWritten, freeText && styles\.fieldInputFree, style\]\}/);
assert.match(ui, /<View pointerEvents="none" style=\{styles\.fieldPencil\}>\s*<PencilIcon/);
// Le nom d'un projet est nettoyé comme le prénom : sans blanc autour, un seul
// espace entre les mots, même collé avec des sauts de ligne.
assert.match(newGoal, /name: tidyText\(name\)/);
assert.match(newGoal, /if \(!tidyText\(name\)\) return 'Donne un nom à ton projet\.';/);
assert.match(adjustGoal, /const cleanName = tidyText\(name\);/);
assert.match(adjustGoal, /name: cleanName,/);
assert.doesNotMatch(adjustGoal, /name\.trim\(\)/);
// La recherche de pays est bornée comme les autres saisies libres.
assert.match(read('src/components/country-list.tsx'), /maxLength=\{40\}/);
assert.match(ui, /scrollResponderScrollNativeHandleToKeyboard/);
assert.match(ui, /KEYBOARD_FIELD_GAP = 64/);
assert.match(ui, /revealFocusedField\(event\.nativeEvent\.target\)/);
assert.match(ui, /fieldWrapFocused/);
assert.match(ui, /Boolean\(error\) && styles\.fieldWrapError/);
// Les dates se choisissent au calendrier : plus de saisie JJ/MM/AAAA, donc
// plus de masque ni de date impossible à valider côté frappe.
assert.match(ui, /export function DatePickerField/);
assert.doesNotMatch(ui, /export function DateField/);
const calendar = read('src/components/calendar-modal.tsx');
assert.match(calendar, /export function CalendarModal/);
assert.match(calendar, /const WEEKDAYS = \['L', 'M', 'M', 'J', 'V', 'S', 'D'\]/);
// Grille lundi→dimanche : getDay() renvoie 0 le dimanche, d'où le décalage.
assert.match(calendar, /const lead = \(first\.getDay\(\) \+ 6\) % 7;/);
assert.match(calendar, /disabled=\{disabled\}/);

for (const [name, source] of [
  ['amount-modal', amountModal],
]) {
  assert.match(source, /<KeyboardAvoidingView/, `${name} doit éviter le clavier`);
  assert.match(source, /<KeyboardSafeScrollView/, `${name} doit rester défilable avec le clavier`);
  assert.match(
    source,
    /style={styles\.backdrop} onPress={onClose}/,
    `${name} doit rester fermable par appui sur l'arrière-plan`,
  );
}

// Même règle pour le report, qui confirme dans sa fenêtre : une fois noté, fermer vaut « Compris »,
// et rien ne se ferme pendant l'enregistrement.
assert.match(reportModal, /<KeyboardAvoidingView/);
assert.match(reportModal, /<KeyboardSafeScrollView/);
assert.match(reportModal, /style=\{styles\.backdrop\} onPress=\{dismiss\}/);
assert.match(reportModal, /onRequestClose=\{dismiss\}/);
assert.match(reportModal, /if \(noted\) onDone\(\);\s*else if \(!saving\) onClose\(\);/);
// Les dates proposées ne bougent pas pendant l'enregistrement.
assert.match(reportModal, /if \(visible\) setGoal\(currentGoal\);/);
assert.match(reportModal, /canPostponeReminderTo\(goal, date\)/);
assert.match(reportModal, /\.filter\(\(option\) => canPostponeReminderTo\(goal, option\.date\)\)/);
assert.match(reportModal, /postponeIsNearNextAnchor\(goal, selectedDate\)/);
assert.doesNotMatch(reportModal, /Alert\.alert/);
assert.match(reportModal, /Votre prochain rappel régulier reste prévu/);
assert.match(reportModal, /loadingLabel="Programmation…"/);
assert.match(reportModal, /waitForMinimumLoading\(loadingStartedAt, MIN_INLINE_LOADING_MS\)/);
assert.doesNotMatch(reportModal, /Garder le rappel du/);
// Le calendrier ne doit jamais proposer une date que le validateur refusera :
// ses bornes suivent le plancher et la limite, pas « demain » en dur.
assert.match(reportModal, /minDate=\{earliestDate > inDays\(1\) \? earliestDate : inDays\(1\)\}/);
assert.match(reportModal, /const earliestDate = postponeDateFloor\(goal\);/);
assert.match(reportModal, /Tu peux le décaler jusqu'au \$\{formatDayMonth\(latestDate\)\}/);
// Les raccourcis partent du rappel, jamais d'aujourd'hui : comptés depuis
// aujourd'hui ils proposaient des dates antérieures au rappel qu'ils reportent.
assert.match(reportModal, /const afterReminder = \(n: number\) => \{/);
assert.match(reportModal, /date: afterReminder\(7\)/);
assert.doesNotMatch(reportModal, /date: inDays\(3\)|date: inDays\(7\)/);
assert.match(goalScreen, /Jour de rappel : le \{formatReminderDay\(goal\.reminderDay\)\} à\{' '\}/);
// Toute saisie libre de l'app est bornée. Le nom de projet était le seul à ne
// pas l'être, et le montant cible n'avait aucun plafond — un zéro de trop
// traversait tout le calcul de plan.
assert.match(newGoal, /maxLength=\{MAX_GOAL_NAME_LENGTH\}/);
assert.match(newGoal, /parsedTarget > maxAmountFor\(currencyCode\)/);
assert.match(newGoal, /Montant trop élevé/);
assert.match(goalScreen, /setReminderDayOpen\(true\)/);
assert.doesNotMatch(goalScreen, /pathname: '\/onboarding\/new-goal'.*editId/);
assert.match(reminderDayModal, /Jour du mois \(1 à 28\)/);
assert.match(reminderDayModal, /day < 1 \|\| day > 28/);
assert.match(reminderDayModal, /loadingLabel="Mise à jour…"/);
assert.match(goalScreen, /Mettre à jour le solde réel/);
assert.match(goalScreen, /On refait le point \?/);
assert.match(goalScreen, /label="Dans 14 jours"/);
assert.match(goalScreen, /rebalanceReviewDue\(rebalanceReview\)/);
assert.doesNotMatch(goalScreen, /label="Retrait"/);
assert.match(balanceModal, /'Solde réel de ce projet' : 'Solde réel'/);
assert.match(balanceModal, /Estimation actuelle/);
assert.match(balanceModal, /loadingLabel="Recalcul…"/);
for (const [name, source] of [
  ['budget', budgetScreen],
  ['new-goal', newGoal],
  ['adjust-goal', adjustGoal],
  ['amount-modal', amountModal],
  ['balance-modal', balanceModal],
  ['expense-estimate-modal', expenseEstimateModal],
]) {
  assert.match(source, /amountInput/, `${name} doit grouper les grandes saisies monétaires`);
}
assert.match(savingsLocationModal, /<KeyboardAvoidingView/);
assert.match(savingsLocationModal, /<KeyboardSafeScrollView/);
assert.match(savingsLocationModal, /Compte ou support/);

// Le prénom se saisit au premier lancement et n'était plus modifiable ensuite :
// l'écran d'accueil ne se revoit pas, et « Pays et devise » ne propose pas le
// champ. Il se règle donc depuis le menu.
const profile = read('src/components/profile-settings.tsx');
assert.match(profile, /'Mon prénom'/);
assert.match(profile, /setNameOpen\(true\)/);
assert.match(profile, /<NameModal/);
// La ligne du menu affiche la valeur courante : on lit son prénom sans ouvrir.
assert.match(profile, /userName \?\? 'Non renseigné'/);
assert.match(nameModal, /Prénom ou pseudo/);
assert.match(nameModal, /<KeyboardAvoidingView/);
assert.match(nameModal, /<KeyboardSafeScrollView/);
// Un champ vidé retire le prénom plutôt que d'enregistrer une chaîne vide —
// l'accueil repasse alors à « Bonjour ✨ ».
assert.match(nameModal, /value\.trim\(\)\.replace\(\/\\s\+\/g, ' '\) \|\| undefined/);
// Et la consigne n'apparaît que s'il y a quelque chose à retirer.
assert.match(nameModal, /currentName \? \(\s*<Text style=\{styles\.note\}>/);
assert.match(budgetScreen, /M’aider à estimer mes dépenses/);
assert.match(budgetScreen, /<ExpenseEstimateModal/);
assert.match(expenseEstimateModal, /Estime tes dépenses du mois/);
// L'aide couvre les deux lignes du budget, pas seulement le variable.
assert.match(expenseEstimateModal, /Charges fixes/);
assert.match(expenseEstimateModal, /Loyer ou prêt immobilier/);
assert.match(expenseEstimateModal, /Électricité, eau, gaz/);
assert.match(expenseEstimateModal, /Téléphone et internet/);
assert.match(expenseEstimateModal, /Crédits et assurances/);
assert.match(expenseEstimateModal, /Autres charges fixes/);
assert.match(expenseEstimateModal, /Dépenses variables/);
assert.match(expenseEstimateModal, /Alimentation et courses/);
assert.match(expenseEstimateModal, /Transport/);
assert.match(expenseEstimateModal, /Santé et soins/);
assert.match(expenseEstimateModal, /Loisirs et sorties/);
assert.match(expenseEstimateModal, /Autres dépenses variables/);
assert.match(expenseEstimateModal, /<KeyboardAvoidingView/);
assert.match(expenseEstimateModal, /<KeyboardSafeScrollView/);
// Une section vide vaut null, et l'écran budget ne touche alors pas au champ :
// sans ça, venir estimer ses courses écraserait des charges fixes déjà saisies.
assert.match(expenseEstimateModal, /fixedCharges: fixed\.filled \? fixed\.total : null/);
assert.match(
  expenseEstimateModal,
  /variableExpenses: variable\.filled \? variable\.total : null/
);
assert.match(budgetScreen, /if \(fixedCharges !== null\) setFixed\(/);
assert.match(budgetScreen, /if \(variableExpenses !== null\) setVariable\(/);
assert.match(rebalanceModal, /Garder mes plans/);
assert.match(rebalanceModal, /Appliquer/);
// Les phrases de cette fenêtre sont testées dans test-rebalance-text.mjs.
assert.match(rebalanceModal, /rebalanceText\(proposal, reason, money\)/);
assert.match(rebalanceModal, /loadingLabel="Application…"/);
assert.match(budgetScreen, /buildGlobalRebalanceProposal\(goals, draft, undefined, currencyCode\)/);
assert.match(budgetScreen, /<RebalanceModal/);
assert.match(budgetScreen, /deferGlobalRebalance\('budget'\)/);
assert.match(budgetScreen, /pas aux entrées d'un compte ou portefeuille particulier/);
// Depuis le lot G, le cumul des mensualités est dit à côté du mois le plus haut.
assert.match(newGoal, /de mensualités cumulées/);
assert.match(newGoal, /au mois le plus élevé/);
assert.match(adjustGoal, /<DatePickerField/);
assert.match(adjustGoal, /minDate=\{minTargetDate\}/);
assert.match(adjustGoal, /label="Jour de rappel \(1 à 28\)"/);
assert.match(adjustGoal, /savedTotal\(goal\)/);
assert.match(adjustGoal, /parsedTarget < saved/);
assert.match(adjustGoal, /await syncGoalReminders\(goal\.id\)/);
assert.match(goalScreen, /recentDeposits\(currentGoal\)/);
assert.doesNotMatch(goalScreen, /Ignorer ce rappel/);
assert.match(goalScreen, /contributionPlan\(currentGoal\)/);
assert.match(contributionChoiceModal, /C’est un extra/);
assert.match(contributionChoiceModal, /C’est mon versement de/);
assert.match(contributionChoiceModal, /intent: ContributionIntent/);
assert.match(recentContributionModal, /contributions\.map/);
assert.match(recentContributionModal, /glance\(contribution\.amount\)/);
assert.match(recentContributionModal, /formatDate\(contribution\.date\)/);

assert.match(newGoal, /<DatePickerField/);
assert.match(newGoal, /minDate=\{calendar === 'start' \? minStartDate : minTargetDate\}/);
assert.match(newGoal, /label="Date de démarrage"/);
assert.match(reportModal, /<DatePickerField/);
assert.match(reportModal, /maxDate=\{latestDate\}/);
assert.doesNotMatch(newGoal, /placeholder="JJ\/MM\/AAAA"/);
assert.doesNotMatch(reportModal, /placeholder="JJ\/MM\/AAAA"/);

console.log('Tests saisie : focus, erreurs, calendrier, clavier et défilement protégés.');
