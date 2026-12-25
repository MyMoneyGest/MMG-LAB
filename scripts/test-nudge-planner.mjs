import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/nudge-planner.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = { exports: {} };
new Function('exports', 'module', compiled)(loaded.exports, loaded);

const {
  nudgeSteps,
  planNudges,
  NUDGE_MAX_UNANSWERED,
  NUDGE_MIN_DAYS_FROM_REMINDER,
  NUDGE_SHORT_INTERVAL_DAYS,
  SEASONS,
  seasonId,
} = loaded.exports;

// Dates LOCALES : l'app raisonne en jours de calendrier du téléphone.
// Le printemps, loin des grandes dates, qui ont leurs propres tests plus bas.
const START = new Date(2026, 2, 11, 21, 40); // le 11 mars à 21 h 40
const day = (n, hour = 21, minute = 40) => new Date(2026, 2, 11 + n, hour, minute).getTime();
const calendarDay = (at) => {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
};
const since = (at, from = START.getTime()) => calendarDay(at) - calendarDay(from);

const goal = (over = {}) => ({
  goalId: 'g1',
  nudgeEnabled: true,
  reached: false,
  activationAt: START.getTime(),
  lastTouchedAt: START.getTime(),
  hour: 9,
  reminderAts: [],
  steps: ['first_amount', 'budget', 'progress'],
  ...over,
});
const cfg = (over = {}) => ({
  now: START.getTime(),
  lastAppOpenAt: START.getTime(),
  rhythm: 'weekly',
  ...over,
});
const days = (out) => out.map((n) => since(n.at));

// 1. Rien à dire : aucun projet, projet atteint, messages éteints, ou rappel du mois seul.
assert.deepEqual(planNudges([], cfg()), []);
assert.deepEqual(planNudges([goal({ reached: true })], cfg()), []);
assert.deepEqual(planNudges([goal({ nudgeEnabled: false })], cfg()), []);
assert.deepEqual(planNudges([goal()], cfg({ rhythm: 'monthly_only' })), []);

// 2. Le rythme validé par Patrick : tous les trois jours pendant deux semaines, puis
//    une fois par semaine, et silence après huit messages sans visite.
{
  const out = planNudges([goal()], cfg());
  assert.deepEqual(days(out), [3, 6, 9, 12, 19, 26, 33, 40]);
  assert.equal(out.length, NUDGE_MAX_UNANSWERED);
  assert.deepEqual(
    out.map((n) => n.trigger),
    [...Array(4).fill('first_weeks'), ...Array(4).fill('weekly')]
  );
  // À l'heure choisie pour le projet, pas à celle de la dernière ouverture (21 h 40).
  assert.ok(out.every((n) => new Date(n.at).getHours() === 9 && new Date(n.at).getMinutes() === 0));
}

// 3. Un projet installé depuis longtemps ne reçoit qu'un message par semaine.
{
  const old = goal({ activationAt: day(-100) });
  assert.deepEqual(days(planNudges([old], cfg())).slice(0, 3), [7, 14, 21]);
  // … sauf si la personne a choisi tous les trois jours.
  const out = planNudges([old], cfg({ rhythm: 'three_days' }));
  assert.deepEqual(days(out).slice(0, 4), [3, 6, 9, 12]);
  assert.ok(out.every((n) => n.trigger === 'three_days'));
  assert.equal(out.length, NUDGE_MAX_UNANSWERED);
}

// 4. Jamais de message à quelqu'un qui vient de venir : chaque ouverture repousse tout.
//    On rejoue deux mois d'ouvertures à des jours quelconques.
for (const visits of [[0, 1, 2, 3, 4, 5], [0, 2, 9, 10, 31], [0, 5, 13, 14, 15, 40, 59]]) {
  for (const visit of visits) {
    const out = planNudges(
      [goal({ reminderAts: [day(20, 9, 0), day(51, 9, 0)] })],
      cfg({ now: day(visit), lastAppOpenAt: day(visit) })
    );
    assert.ok(out.length > 0);
    assert.ok(since(out[0].at, day(visit)) >= NUDGE_SHORT_INTERVAL_DAYS, `visite du jour ${visit}`);
  }
}

// 5. Le rappel du mois compte comme un rendez-vous : rien la veille, le jour même ni
//    le lendemain, et le décompte repart de lui.
{
  const reminder = 10;
  const out = planNudges([goal({ reminderAts: [day(reminder, 9, 0)] })], cfg());
  assert.deepEqual(days(out).slice(0, 4), [3, 6, 13, 20]);
  // En rythme hebdomadaire aussi : une semaine pleine après le rappel, pas deux jours
  // (vu dans le simulateur le 25/12/2026 : rappel le 25, message le 27).
  const old = planNudges([goal({ activationAt: day(-100), reminderAts: [day(12, 9, 0)] })], cfg());
  assert.deepEqual(days(old).slice(0, 3), [7, 19, 26]);
  // Vrai pour toutes les positions du rappel, à tout âge du projet, aux deux rythmes.
  for (let at = 1; at <= 40; at += 1) {
    for (const age of [0, 5, 100]) {
      for (const rhythm of ['weekly', 'three_days']) {
        const planned = planNudges(
          [goal({ activationAt: day(-age), reminderAts: [day(at, 9, 0), day(at + 30, 9, 0)] })],
          cfg({ rhythm })
        );
        const contacts = planned.map((n) => since(n.at));
        for (const r of [at, at + 30]) {
          assert.ok(
            contacts.every((d) => Math.abs(d - r) >= NUDGE_MIN_DAYS_FROM_REMINDER),
            `rappel au jour ${r} : ${contacts}`
          );
        }
        // Au moins trois jours après le contact précédent, quel qu'il soit, et sept
        // quand le projet n'est plus en démarrage.
        for (const [i, contact] of contacts.entries()) {
          const before = [0, at, at + 30, ...contacts.slice(0, i)].filter((d) => d < contact);
          const gap = contact - Math.max(...before);
          assert.ok(gap >= (planned[i].trigger === 'weekly' ? 7 : 3), `${contacts} / rappel ${at}`);
        }
      }
    }
  }
}

// 6. Le rappel d'un AUTRE projet compte aussi, même si ses messages sont éteints.
{
  const muted = goal({ goalId: 'muet', nudgeEnabled: false, reminderAts: [day(3, 9, 0)] });
  const out = planNudges([goal(), muted], cfg());
  assert.equal(since(out[0].at), 6);
  assert.ok(out.every((n) => n.goalId === 'g1'));
}

// 7. Démarrage différé : l'app a promis « aucun rappel ne partira avant ».
{
  const out = planNudges([goal({ activationAt: day(10, 0, 0) })], cfg());
  assert.equal(since(out[0].at), 13);
  // Avec un projet déjà lancé à côté, seul celui-là parle avant la date.
  const both = planNudges(
    [goal({ goalId: 'lance' }), goal({ goalId: 'plus-tard', activationAt: day(10, 0, 0) })],
    cfg()
  );
  assert.ok(both.filter((n) => since(n.at) <= 10).every((n) => n.goalId === 'lance'));
  assert.ok(both.some((n) => n.goalId === 'plus-tard'));
}

// 8. Plusieurs projets : un seul message à la fois, et chacun son tour.
{
  const out = planNudges(
    [goal({ goalId: 'a' }), goal({ goalId: 'b' }), goal({ goalId: 'c' })],
    cfg()
  );
  assert.equal(new Set(out.map((n) => since(n.at))).size, out.length, 'un seul message par jour');
  assert.deepEqual(new Set(out.map((n) => n.goalId)), new Set(['a', 'b', 'c']));
}

// 9. Les petites choses tournent : deux messages de suite ne demandent pas la même.
{
  const out = planNudges([goal()], cfg());
  assert.deepEqual(
    out.slice(0, 4).map((n) => n.step),
    ['first_amount', 'budget', 'progress', 'first_amount']
  );
  // Quand une étape revient, son texte a changé.
  for (const step of new Set(out.map((n) => n.step))) {
    const rounds = out.filter((n) => n.step === step).map((n) => n.round);
    assert.equal(new Set(rounds).size, rounds.length, `${step} se répète : ${rounds}`);
  }
  // Et revenir dans l'app ne ramène pas toujours au premier message.
  const later = planNudges([goal()], cfg({ now: day(4), lastAppOpenAt: day(4) }));
  assert.equal(later[0].step, 'budget');
}

// 10. Le changement d'heure ne décale pas l'heure du message.
{
  const autumn = new Date(2026, 9, 20, 18, 0).getTime();
  const out = planNudges(
    [goal({ activationAt: autumn, lastTouchedAt: autumn, hour: 20 })],
    { now: autumn, lastAppOpenAt: autumn, rhythm: 'weekly' }
  );
  assert.ok(out.every((n) => new Date(n.at).getHours() === 20));
}

// 11. Ce qu'on propose dépend de ce qui manque, et ne redemande jamais ce qui est fait.
const steps = (over = {}) =>
  nudgeSteps({ hasSaved: false, hasLocation: false, hasBudget: false, isFree: false, ...over });
assert.deepEqual(steps(), ['first_amount', 'budget', 'progress']);
assert.deepEqual(steps({ hasSaved: true }), ['where', 'budget', 'small_amount', 'progress']);
assert.deepEqual(steps({ hasSaved: true, hasLocation: true, hasBudget: true }), [
  'small_amount',
  'progress',
]);
assert.ok(!steps({ isFree: true }).includes('budget'), "l'épargne libre ne demande aucun budget");
assert.ok(!steps().includes('where'), "pas de « où » tant qu'il n'y a rien");

// 12. Les grandes dates : un mot aux fêtes, au Nouvel An et à la rentrée.
const at = (y, m, d, h = 21) => new Date(y, m - 1, d, h).getTime();
const label = (n) => `${new Date(n.at).getDate()}/${new Date(n.at).getMonth() + 1} ${n.step}`;
const winter = (visit, over = {}, config = {}) =>
  planNudges(
    [goal({ activationAt: at(2026, 3, 1), lastTouchedAt: at(2026, 3, 1), ...over })],
    { now: visit, lastAppOpenAt: visit, rhythm: 'weekly', ...config }
  );
const seasons = (out) => out.filter((n) => n.trigger === 'season').map(label);
assert.deepEqual(seasons(winter(at(2026, 12, 10))), ['25/12 holidays', '1/1 new_year']);
assert.deepEqual(seasons(winter(at(2026, 8, 20))), ['1/9 back_to_school']);
// Toujours à l'heure choisie pour le projet.
assert.ok(winter(at(2026, 12, 10), { hour: 19 }).every((n) => new Date(n.at).getHours() === 19));
// Une visite repousse le mot de trois jours, tant qu'il a encore un sens…
assert.deepEqual(seasons(winter(at(2026, 12, 24))), ['27/12 holidays', '1/1 new_year']);
assert.deepEqual(seasons(winter(at(2026, 12, 25))), ['28/12 holidays', '1/1 new_year']);
// … et au-delà, rien : « Joyeuses fêtes » ne part pas le 30.
assert.deepEqual(seasons(winter(at(2026, 12, 26))), ['1/1 new_year']);
assert.deepEqual(seasons(winter(at(2027, 1, 3))), []);
// Le mot déjà reçu ne revient pas, même si la personne ouvre l'app le jour même.
assert.deepEqual(
  seasons(winter(at(2026, 12, 25), {}, { lastSeason: seasonId('holidays', at(2026, 12, 25)) })),
  ['1/1 new_year']
);
assert.equal(seasonId('holidays', at(2026, 12, 25)), 'holidays-2026');
// … mais celui de l'année suivante, oui.
assert.deepEqual(seasons(winter(at(2027, 12, 10), {}, { lastSeason: 'holidays-2026' })), [
  '25/12 holidays',
  '1/1 new_year',
]);
// Un rappel du mois le 25 ou le 1er passe d'abord, et le mot part trois jours après.
assert.deepEqual(seasons(winter(at(2026, 12, 10), { reminderAts: [at(2026, 12, 25, 9)] })), [
  '28/12 holidays',
  '1/1 new_year',
]);
assert.deepEqual(seasons(winter(at(2026, 12, 10), { reminderAts: [at(2027, 1, 1, 9)] })), [
  '25/12 holidays',
  '4/1 new_year',
]);
// Rien pour qui n'a pas voulu de messages, ni avant qu'un projet ait démarré.
assert.deepEqual(winter(at(2026, 12, 10), {}, { rhythm: 'monthly_only' }), []);
assert.deepEqual(winter(at(2026, 12, 10), { nudgeEnabled: false }), []);
assert.deepEqual(seasons(winter(at(2026, 12, 10), { activationAt: at(2027, 1, 20, 0) })), []);
// Aucune fenêtre à cheval sur deux années : `seasonId` se lit sur la date du message.
for (const { month, day: first, days: length } of SEASONS) {
  assert.equal(new Date(2026, month, first + length - 1).getFullYear(), 2026);
}
// Sur une année entière d'ouvertures quelconques : jamais deux messages rapprochés,
// jamais plus de huit, chaque mot une seule fois et dans ses dates.
for (let offset = 0; offset < 365; offset += 1) {
  for (const rhythm of ['weekly', 'three_days']) {
    for (const reminderDay of [1, 5, 25, 28]) {
      const visit = at(2026, 1, 1 + offset);
      const from = new Date(visit);
      const reminderAts = [0, 1, 2].map((n) =>
        new Date(from.getFullYear(), from.getMonth() + n, reminderDay, 9).getTime()
      ).filter((r) => r > visit);
      const out = winter(visit, { reminderAts, activationAt: at(2025, 6, 1) }, { rhythm });
      assert.ok(out.length <= NUDGE_MAX_UNANSWERED);
      const contacts = [visit, ...reminderAts, ...out.map((n) => n.at)].map((c) => since(c, visit));
      for (const n of out) {
        const d = since(n.at, visit);
        const gap = d - Math.max(...contacts.filter((c) => c < d));
        assert.ok(gap >= NUDGE_SHORT_INTERVAL_DAYS, `${label(n)} : ${gap} j`);
        assert.ok(reminderAts.every((r) => since(r, visit) !== d && since(r, visit) !== d + 1));
      }
      const words = out.filter((n) => n.trigger === 'season').map((n) => seasonId(n.step, n.at));
      assert.equal(new Set(words).size, words.length);
    }
  }
}

console.log('Tests planificateur : rythme, visites, rappels du mois, tour de rôle et petites choses et grandes dates validés.');
