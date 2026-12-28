import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// La cloche : ce qui est arrivé, ce qui a été manqué, et rien d'autre.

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
const { receivedNotices, unreadNotices, reminderNoticeId, nextReminder, noticeDate } = load('notices');

const now = new Date(2027, 1, 10, 12);
const at = (month, date, hour = 9) => new Date(2027, month - 1, date, hour).toISOString();
const cycle = (month, date, more = {}) => ({ id: `c-${month}-${date}`, anchorAt: at(month, date), ...more });
const goal = (id, reminderCycles, more = {}) => ({
  id, name: id, category: 'travel', targetAmount: 1000, alreadyAvailable: 0, targetDate: at(12, 1),
  reminderDay: 2, nextReminderAt: at(3, 2), createdAt: at(1, 1), contributions: [], reminderCycles, ...more,
});

const vacances = goal('Vacances', [
  cycle(1, 2, { settledAt: at(1, 3) }), // sonné, puis noté le lendemain
  cycle(2, 2), // sonné, rien de noté
  cycle(3, 2), // à venir
]);
const nudge = (id, month, date, more = {}) => ({ id, at: at(month, date), goalId: 'Vacances', step: 'where', body: 'Où est ton argent ?', ...more });

const notices = receivedNotices([vacances], [nudge('n1', 2, 6)], now);
assert.deepEqual(notices.map((n) => [n.kind, noticeDate(n.at, now), n.toNote]), [
  ['nudge', '6 février', false],
  ['reminder', '2 février', true],
  ['reminder', '2 janvier', false],
], 'du plus récent au plus ancien, sans celui qui est à venir');
assert.equal(notices[0].body, 'Où est ton argent ?', 'le texte exact qui est parti');

// Manqué : ni noté, ni déjà vu.
assert.deepEqual(unreadNotices(notices).map((n) => n.id), ['n1', reminderNoticeId('Vacances', vacances.reminderCycles[1])]);
assert.deepEqual(unreadNotices(notices, ['n1']).length, 1);
assert.deepEqual(unreadNotices(notices, notices.map((n) => n.id)), []);

// Noté avant l'heure : ce rappel n'a jamais sonné, la cloche n'en parle pas.
assert.deepEqual(receivedNotices([goal('a', [cycle(2, 2, { settledAt: at(1, 28) })])], [], now), []);
// Reporté : absent tant qu'il n'est pas revenu, neuf quand il revient.
const reported = cycle(2, 2, { postponedTo: at(2, 14) });
assert.deepEqual(receivedNotices([goal('a', [reported])], [], now), []);
const back = receivedNotices([goal('a', [reported])], [], new Date(2027, 1, 14, 10));
assert.equal(back.length, 1);
assert.notEqual(back[0].id, reminderNoticeId('a', cycle(2, 2)), "l'avoir vu avant le report ne l'éteint pas");
// Projet atteint, projet supprimé, message trop ancien ou sans texte : rien.
assert.deepEqual(receivedNotices([goal('a', [cycle(2, 2)], { alreadyAvailable: 1000 })], [], now), []);
assert.deepEqual(receivedNotices([], [nudge('n1', 2, 6)], now), []);
assert.deepEqual(receivedNotices([goal('Vacances', [])], [
  { ...nudge('vieux', 1, 1), at: new Date(2026, 10, 1).toISOString() },
  nudge('sans-texte', 2, 6, { body: undefined }),
], now), []);
// Un projet d'avant les cycles ne fait rien tomber.
assert.deepEqual(receivedNotices([goal('a', undefined)], [], now), []);

// Le prochain rappel, tous projets confondus.
assert.deepEqual(nextReminder([vacances, goal('b', [cycle(2, 20)])], now), { goalName: 'b', at: new Date(2027, 1, 20, 9) });
assert.equal(nextReminder([goal('a', [cycle(3, 2)], { alreadyAvailable: 1000 })], now), null);

assert.equal(noticeDate(at(2, 10), now), "Aujourd'hui à 9 h");
assert.equal(noticeDate(at(2, 9, 18), now), 'Hier à 18 h');
assert.equal(noticeDate(at(2, 1), now), '1er février');

// --- L'écran et la cloche ---------------------------------------------------------
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const header = read('src/components/app-header.tsx');
// Le menu est descendu dans la barre du bas : en haut, la cloche reste, le M s'efface.
assert.match(header, /<NoticeBell \/>\s*\{menuBelow \? null : \(\s*<TipTarget tip="menu">/, 'la cloche, puis le M seulement sans barre');
const screen = read('src/app/notifications.tsx');
// Deux rappels manqués ne font pas une dette : aucun montant, nulle part.
assert.doesNotMatch(screen + read('src/lib/notices.ts'), /useMoney|formatMoney|suggestedAmount/);
assert.match(screen, /markNoticesRead\(ids\)/, 'les avoir vues suffit');
const layout = read('src/app/_layout.tsx');
assert.equal((layout.match(/markNoticesRead\(/g) ?? []).length, 2, 'ouvert depuis le téléphone ou la fenêtre : déjà vu');
const store = read('src/lib/store.ts');
assert.match(store, /pastNudges: undefined,[\s\S]{0,200}readNotices: \(get\(\)\.readNotices \?\? \[\]\)\.filter\(\(id\) => id\.startsWith\('accueil:'\)\),/, "une sauvegarde n'apporte pas les messages d'un autre téléphone");
assert.doesNotMatch(read('src/lib/backup.ts'), /pastNudges|readNotices/);

// --- Changer de projet sans le supprimer --------------------------------------------
const dialog = read('src/components/delete-goal-dialog.tsx');
assert.match(dialog, /Tu veux juste changer de projet \?/);
assert.ok(dialog.indexOf('Tu veux juste changer') < dialog.indexOf("Que devient l'argent"), 'dit avant la question');
const adjust = read('src/app/adjust-goal.tsx');
assert.match(adjust, /name: cleanName,\s*category,/, "le type change avec le nom : l'icône et la couleur en viennent");
assert.match(adjust, /cleanName === CATEGORY_LABELS\[category\]/, "un nom choisi n'est jamais remplacé");

console.log('Tests cloche : reçus, manqués, reportés, notés, et changement de projet validés.');

// --- Les messages d'accueil : trois, à la création du compte, non lus tant qu'on ne les a pas vus ---
{
  const at = new Date('2027-01-05T10:00:00');
  const now = new Date('2027-01-05T10:05:00');
  const list = receivedNotices([], [], now, at.toISOString());
  assert.equal(list.length, 3);
  assert.ok(list.every((notice) => notice.kind === 'welcome' && notice.goalName && notice.body));
  assert.equal(unreadNotices(list, []).length, 3);
  assert.equal(unreadNotices(list, list.map((notice) => notice.id)).length, 0);
  // Sans compte créé ici : rien. Et deux mois plus tard, ils sont partis.
  assert.equal(receivedNotices([], [], now).length, 0);
  assert.equal(receivedNotices([], [], new Date('2027-04-01T10:00:00'), at.toISOString()).length, 0);
  assert.ok(!list.some((notice) => /banquier|compte bancaire MMG/i.test(notice.body)));
}
