import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function load(file) {
  const compiled = ts.transpileModule(fs.readFileSync(path.join(process.cwd(), file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const req = (spec) => (spec === './gesture-note' ? load('src/lib/gesture-note.ts').exports : {});
  new Function('exports', 'module', 'require', compiled)(mod.exports, mod, req);
  return mod;
}
const loaded = load('src/lib/backup.ts');

const {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  buildBackup,
  backupFileName,
  parseBackup,
  describeBackup,
} = loaded.exports;

const goal = {
  id: 'goal-1',
  name: 'Voiture',
  category: 'car',
  targetAmount: 3500,
  alreadyAvailable: 0,
  targetDate: '2027-05-11T07:00:00.000Z',
  reminderDay: 11,
  rhythm: 'stable',
  nextReminderAt: '2026-12-11T08:00:00.000Z',
  createdAt: '2026-11-11T07:00:00.000Z',
  contributions: [
    { id: 'c1', type: 'deposit', amount: 583.34, date: '2026-11-11T07:30:00.000Z' },
  ],
  // Identifiants natifs : ils ne désignent rien sur un autre téléphone.
  notificationId: 'notif-abc',
  followingNotificationId: 'notif-def',
  reminderCycles: [
    {
      id: 'cycle-2026-11-11',
      anchorAt: '2026-11-11T08:00:00.000Z',
      settledAt: '2026-11-11T07:30:00.000Z',
      anchorNotificationId: 'notif-ghi',
      midCycleNotificationId: 'notif-jkl',
    },
  ],
};

const data = {
  country: 'FR',
  currencyCode: 'EUR',
  userName: 'Chris',
  goals: [goal],
  balanceSnapshots: [],
};

// --- Construction -----------------------------------------------------------
const exportedAt = new Date(2026, 10, 11, 9, 5);
const backup = buildBackup(data, { exportedAt, appVersion: '2.1.0' });
assert.equal(backup.format, BACKUP_FORMAT);
assert.equal(backup.version, BACKUP_VERSION);
assert.equal(backup.appVersion, '2.1.0');
assert.equal(backup.exportedAt, exportedAt.toISOString());

// Les identifiants de notification ne partent JAMAIS dans le fichier : ils ne
// valent que sur le téléphone qui les a créés, et les laisser ferait croire
// qu'un rappel est programmé alors qu'il ne l'est pas.
const exported = backup.data.goals[0];
assert.equal(exported.notificationId, undefined);
assert.equal(exported.followingNotificationId, undefined);
assert.equal(exported.reminderCycles[0].anchorNotificationId, undefined);
assert.equal(exported.reminderCycles[0].midCycleNotificationId, undefined);
// Mais tout le reste survit, y compris ce qui dit qu'un cycle est soldé.
assert.equal(exported.reminderCycles[0].settledAt, '2026-11-11T07:30:00.000Z');
assert.equal(exported.contributions.length, 1);
assert.equal(exported.name, 'Voiture');
// L'objet d'origine n'est pas modifié au passage.
assert.equal(goal.notificationId, 'notif-abc');

// --- Masquage des montants : une préférence de personne, pas d'appareil -----
// Quelqu'un qui tient à la discrétion y tient encore sur son téléphone suivant,
// donc le réglage voyage. Mais il doit voyager dans le sens SÛR : en cas de
// doute on masque. Révéler des montants que quelqu'un avait cachés serait une
// faute qu'il ne découvrirait qu'une fois son écran lu par un autre.
const reveleAller = buildBackup({ ...data, hideAmounts: false }, { exportedAt });
assert.equal(reveleAller.data.hideAmounts, false);
const reveleRetour = parseBackup(JSON.stringify(reveleAller));
assert.equal(reveleRetour.ok, true);
assert.equal(reveleRetour.backup.data.hideAmounts, false, 'un choix explicite de révéler survit');

const masqueAller = buildBackup({ ...data, hideAmounts: true }, { exportedAt });
assert.equal(parseBackup(JSON.stringify(masqueAller)).backup.data.hideAmounts, true);
// Cachés par choix : le nouveau téléphone les tait aussi sur l'écran verrouillé.
const choisi = buildBackup({ ...data, hideAmounts: true, hideChosen: true }, { exportedAt });
assert.equal(parseBackup(JSON.stringify(choisi)).backup.data.hideChosen, true);
assert.equal(parseBackup(JSON.stringify(masqueAller)).backup.data.hideChosen, undefined);

// Tout ce qui n'est pas explicitement `false` laisse le masquage actif :
// sauvegarde d'avant la fonctionnalité, clé absente, nulle, ou abîmée.
for (const valeurDouteuse of [undefined, null, 'false', 0, '', 'oui', {}]) {
  const bancal = JSON.parse(JSON.stringify(buildBackup(data, { exportedAt })));
  if (valeurDouteuse !== undefined) bancal.data.hideAmounts = valeurDouteuse;
  const relu = parseBackup(JSON.stringify(bancal));
  assert.equal(relu.ok, true, `une valeur douteuse ne doit pas faire échouer la restauration`);
  assert.equal(
    relu.backup.data.hideAmounts,
    true,
    `hideAmounts=${JSON.stringify(valeurDouteuse)} doit retomber sur « masqué »`,
  );
}

// --- Aller-retour complet ---------------------------------------------------
const roundTrip = parseBackup(JSON.stringify(backup));
assert.equal(roundTrip.ok, true);
assert.equal(roundTrip.backup.data.goals[0].name, 'Voiture');
assert.equal(roundTrip.backup.data.goals[0].contributions[0].amount, 583.34);
assert.equal(roundTrip.backup.data.userName, 'Chris');
assert.equal(roundTrip.backup.data.currencyCode, 'EUR');

// --- Gestes répartis et imprévus (lot B, 26/12/2026) ------------------------
// Une part d'un versement réparti porte un `splitId`, un imprévu est un
// `withdrawal`. Les deux doivent traverser l'aller-retour sans changer de
// version de format : un build qui les ignore lit encore le fichier, et un
// historique d'avant (sans `splitId`) ne s'en voit pas attribuer un.
const partagee = {
  id: 'c2',
  type: 'deposit',
  amount: 9,
  date: '2026-12-26T09:00:00.000Z',
  allocation: 'surplus',
  splitId: 'split-2026-12-26-a',
};
const imprevu = {
  id: 'c3',
  type: 'withdrawal',
  amount: 30,
  date: '2026-12-26T10:00:00.000Z',
  splitId: 'split-2026-12-26-b',
  note: 'Réparation du téléphone',
};
const avecGestes = buildBackup(
  { ...data, goals: [{ ...goal, contributions: [...goal.contributions, partagee, imprevu] }] },
  { exportedAt }
);
assert.equal(avecGestes.version, BACKUP_VERSION, 'les gestes répartis ne changent pas la version du format');
const gestesRelus = parseBackup(JSON.stringify(avecGestes));
assert.equal(gestesRelus.ok, true);
const [ancienne, part, retrait] = gestesRelus.backup.data.goals[0].contributions;
assert.equal(ancienne.splitId, undefined, 'un versement d’avant reste sans identifiant de geste');
assert.equal(part.splitId, 'split-2026-12-26-a');
assert.equal(part.allocation, 'surplus');
assert.equal(retrait.type, 'withdrawal');
assert.equal(retrait.amount, 30);
assert.equal(retrait.splitId, 'split-2026-12-26-b');
assert.equal(retrait.note, 'Réparation du téléphone', 'la note voyage avec la sauvegarde');
assert.equal('note' in part, false);

// --- Nom de fichier ---------------------------------------------------------
// Daté à la minute : deux sauvegardes du même jour ne s'écrasent pas.
assert.equal(backupFileName(new Date(2026, 10, 11, 9, 5)), 'mmg-sauvegarde-2026-11-11-09h05.json');
assert.notEqual(
  backupFileName(new Date(2026, 10, 11, 9, 5)),
  backupFileName(new Date(2026, 10, 11, 9, 6))
);

// --- Refus ------------------------------------------------------------------
// Une restauration écrase TOUT : mieux vaut refuser un fichier douteux que
// d'écraser deux ans d'historique avec des données à moitié lues.
const refuse = (text, extrait) => {
  const result = parseBackup(text);
  assert.equal(result.ok, false, `aurait dû être refusé : ${text.slice(0, 60)}`);
  assert.match(result.reason, extrait);
};

refuse('pas du json', /n'est pas lisible/);
refuse('[]', /ne contient pas une sauvegarde/);
refuse('{"format":"autre-app","version":1,"data":{}}', /ne vient pas de MMG/);
refuse(`{"format":"${BACKUP_FORMAT}","version":0,"data":{}}`, /version .* illisible/);
// Une sauvegarde plus récente est refusée plutôt que lue de travers.
refuse(
  `{"format":"${BACKUP_FORMAT}","version":${BACKUP_VERSION + 1},"data":{"currencyCode":"EUR","goals":[]}}`,
  /version plus récente/
);
refuse(`{"format":"${BACKUP_FORMAT}","version":1}`, /aucune donnée/);
refuse(
  `{"format":"${BACKUP_FORMAT}","version":1,"data":{"currencyCode":"BTC","goals":[]}}`,
  /devise .* n'est pas reconnue/
);
refuse(
  `{"format":"${BACKUP_FORMAT}","version":1,"data":{"currencyCode":"EUR"}}`,
  /pas de liste de projets/
);

const withGoals = (goals) =>
  JSON.stringify({
    format: BACKUP_FORMAT,
    version: 1,
    data: { currencyCode: 'XAF', goals, balanceSnapshots: [] },
  });

refuse(withGoals([{ ...goal, name: '' }]), /n'a pas de nom/);
refuse(withGoals([{ ...goal, targetAmount: 'beaucoup' }]), /montant cible valide/);
refuse(withGoals([{ ...goal, targetAmount: Number.POSITIVE_INFINITY }]), /montant cible valide/);
refuse(withGoals([{ ...goal, reminderDay: 31 }]), /jour de rappel hors des 1 à 28/);
refuse(withGoals([{ ...goal, contributions: undefined }]), /historique de versements/);
refuse(
  withGoals([{ ...goal, contributions: [{ id: 'x', amount: 10 }] }]),
  /versement .* n'a pas de date/
);
// Le message nomme le projet fautif : avec plusieurs projets, « le n°2 » ne
// suffit pas à savoir lequel rouvrir.
const deux = parseBackup(withGoals([goal, { ...goal, id: 'goal-2', name: 'Vacances', reminderDay: 40 }]));
assert.equal(deux.ok, false);
assert.match(deux.reason, /Vacances/);

// Un fichier vide mais valide passe : quelqu'un qui n'a pas encore de projet
// doit pouvoir sauvegarder sa devise et son prénom.
const vide = parseBackup(withGoals([]));
assert.equal(vide.ok, true);
assert.equal(vide.backup.data.goals.length, 0);
assert.equal(vide.backup.data.currencyCode, 'XAF');

// --- Résumé affiché avant d'écraser ----------------------------------------
assert.match(describeBackup(backup), /11\/11\/2026/);
assert.match(describeBackup(backup), /1 projet, 1 versement/);
const troisProjets = buildBackup(
  { currencyCode: 'EUR', goals: [goal, { ...goal, id: 'g2' }, { ...goal, id: 'g3' }], balanceSnapshots: [] },
  { exportedAt }
);
assert.match(describeBackup(troisProjets), /3 projets, 3 versements/);
assert.match(describeBackup(buildBackup({ currencyCode: 'EUR', goals: [], balanceSnapshots: [] }, { exportedAt })), /aucun projet, aucun versement/);

// Rythme des petits points : il suit la personne d'un téléphone à l'autre…
for (const nudgeRhythm of ['weekly', 'three_days', 'monthly_only']) {
  const relu = parseBackup(JSON.stringify(buildBackup({ ...data, nudgeRhythm }, { exportedAt })));
  assert.equal(relu.backup.data.nudgeRhythm, nudgeRhythm);
}
// … mais une sauvegarde plus ancienne, ou une valeur inconnue, ne décide de rien : la
// restauration garde le réglage du téléphone au lieu de rallumer des messages coupés.
for (const douteux of [undefined, null, 'daily', 3]) {
  const ancien = buildBackup(data, { exportedAt });
  if (douteux !== undefined) ancien.data.nudgeRhythm = douteux;
  assert.equal(parseBackup(JSON.stringify(ancien)).backup.data.nudgeRhythm, undefined);
}
assert.match(
  fs.readFileSync(path.join(process.cwd(), 'src/lib/store.ts'), 'utf8'),
  /\.\.\.\(data\.nudgeRhythm \? \{ nudgeRhythm: data\.nudgeRhythm \} : null\)/,
);

// Les deux lignes du menu expliquent avant d'ouvrir la feuille du système
// (26/12/2026) : ni la sauvegarde ni la restauration ne partent directement
// dans un écran de l'appareil, et la restauration garde sa confirmation.
const menu = fs.readFileSync(path.join(process.cwd(), 'src/components/menu-modal.tsx'), 'utf8');
assert.match(menu, /nested\('Sauvegarder mes données', null, \(\) => setBackupIntro\('export'\)\)/);
assert.match(menu, /nested\('Restaurer une sauvegarde', null, \(\) => setBackupIntro\('import'\)\)/);
assert.doesNotMatch(menu, /nested\('Sauvegarder mes données', null, \(\) => void runExport/);
// Avec un compte, la sauvegarde est automatique : les deux lignes de fichiers disparaissent.
assert.match(menu, /\{accountLinked\s*\? null\s*: group\(\s*'data',/);
assert.match(menu, /visible=\{backupIntro === 'import' \|\| pendingRestore !== null\}/);
assert.match(menu, /tone=\{pendingRestore \? 'danger' : 'info'\}/);
assert.match(menu, /confirmLabel=\{pendingRestore \? 'Restaurer' : BACKUP_INTRO\.import\.confirmLabel\}/);
// L'explication dit où va le fichier et ce que la restauration remplace.
assert.match(menu, /Fichiers, un espace en ligne, ou un e-mail à toi-même/);
assert.match(menu, /Rien n'est remplacé tout de suite/);

// Mon mois (D7) : le montant que la personne met de côté chaque mois voyage avec
// la sauvegarde, sans changement de version du format…
const avecMois = parseBackup(JSON.stringify(buildBackup({ ...data, monthlyAmount: 300 }, { exportedAt })));
assert.equal(avecMois.ok, true);
assert.equal(avecMois.backup.data.monthlyAmount, 300);
// … et une clé absente, abîmée, nulle ou négative n'en fixe aucun.
for (const douteux of [undefined, null, '300', 0, -5, Number.NaN]) {
  const ancien = buildBackup(data, { exportedAt });
  if (douteux !== undefined) ancien.data.monthlyAmount = douteux;
  const relu = parseBackup(JSON.stringify(ancien));
  assert.equal(relu.ok, true);
  assert.equal(relu.backup.data.monthlyAmount, undefined);
}
assert.match(
  fs.readFileSync(path.join(process.cwd(), 'src/lib/store.ts'), 'utf8'),
  /monthlyAmount: data\.monthlyAmount,/,
);
assert.match(
  fs.readFileSync(path.join(process.cwd(), 'src/lib/backup-io.ts'), 'utf8'),
  /monthlyAmount: state\.monthlyAmount,/,
);

console.log('Tests sauvegarde : format, aller-retour, nommage, refus, résumé, explications du menu et Mon mois validés.');

// L'état du compte se lit en haut du menu, sans rien déplier.
assert.match(menu, /accountEmail \? 'Compte connecté' : 'Pas de compte'/);
assert.match(menu, /'Me connecter ›'/);
