import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

// 2026-03-01 is a Sunday, so the preloaded workout falls on Mar 1, 3, 5, 8, 10, 12...
const SUN = '2026-03-01', MON = '2026-03-02', TUE = '2026-03-03', WED = '2026-03-04', THU = '2026-03-05';
const W = 'q-workout';
const at = (day, time = '14:00') => new Date(`${day}T${time}:00`); // local time
const first = () => 0;

function daily(from = SUN) {
  const s = L.newState(from);
  s.quests = [];
  const id = L.saveQuest(s, { kind: 'recurring', title: 'Read', stat: 'intellect', days: [0, 1, 2, 3, 4, 5, 6] }, from);
  return { s, id };
}
const xp = (s) => L.totals(s).xp;

test('dates: the day changes at 03:00', () => {
  assert.equal(L.gameDay(at(MON, '02:59')), SUN);
  assert.equal(L.gameDay(at(MON, '03:00')), MON);
  assert.equal(L.gameDay(at('2026-01-01', '01:00')), '2025-12-31');
  assert.equal(L.gameDay(at(SUN, '00:30')), '2026-02-28');
});

test('dates: adding days crosses months, years and leap days', () => {
  assert.equal(L.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.addDays(SUN, -1), '2026-02-28');
  assert.equal(L.weekday(SUN), 0);
});

test('XP: approved curve and ranks', () => {
  assert.deepEqual([1, 2, 3].map(L.xpToNext), [50, 60, 70]);
  assert.deepEqual(L.levelInfo(0), { level: 1, into: 0, need: 50, rank: 'E' });
  assert.equal(L.levelInfo(49).level, 1);
  assert.equal(L.levelInfo(50).level, 2);
  assert.equal(L.levelInfo(109).level, 2);
  assert.equal(L.levelInfo(110).level, 3);
  const toReach = (n) => { let x = 0; for (let l = 1; l < n; l++) x += L.xpToNext(l); return x; };
  for (const [level, rank] of [[10, 'D'], [20, 'C'], [30, 'B'], [40, 'A'], [50, 'S']]) {
    assert.equal(L.levelInfo(toReach(level)).rank, rank);
    assert.notEqual(L.levelInfo(toReach(level) - 1).rank, rank);
  }
});

test('XP: a quest feeds the total and its stat, and undo takes it back', () => {
  const s = L.newState(SUN);
  assert.equal(L.toggle(s, W, SUN, at(SUN)), 'done');
  assert.deepEqual(L.totals(s), { xp: 20, stats: { strength: 20, wealth: 0, intellect: 0, discipline: 0, vitality: 0 } });
  assert.equal(L.streak(s, SUN), 1);
  assert.equal(L.toggle(s, W, SUN, at(SUN)), 'undone');
  assert.equal(xp(s), 0);
  assert.equal(L.streak(s, SUN), 0);
});

test('preloaded workout is scheduled on Sun, Tue and Thu only', () => {
  const s = L.newState(SUN);
  const days = Array.from({ length: 7 }, (_, i) => L.addDays(SUN, i));
  assert.deepEqual(days.filter((d) => L.requiredOn(s, d).length).map(L.weekday), [0, 2, 4]);
  assert.equal(L.toggle(s, W, MON, at(MON)), null);
});

test('streak: free days neither break nor extend it', () => {
  const s = L.newState(SUN);
  L.toggle(s, W, SUN, at(SUN));
  assert.equal(L.streak(s, MON), 1);
  L.toggle(s, W, TUE, at(TUE));
  assert.equal(L.streak(s, WED), 2);
  assert.equal(L.streak(s, THU), 2, 'today being unfinished does not break it');
  assert.equal(L.streak(s, '2026-03-06'), 0, 'a missed day does');
});

test('streak: every recurring quest of the day is needed', () => {
  const { s, id } = daily();
  L.toggle(s, id, SUN, at(SUN));
  const second = L.saveQuest(s, { kind: 'recurring', title: 'Budget', stat: 'wealth', days: [0] }, SUN);
  assert.equal(L.streak(s, MON), 0);
  L.toggle(s, second, SUN, at(SUN));
  assert.equal(L.streak(s, MON), 1);
});

test('penalty: appears the day after a miss, and only then', () => {
  const s = L.newState(SUN);
  assert.equal(L.ensurePenalty(s, SUN, first), false);
  assert.equal(L.ensurePenalty(s, MON, first), true);
  assert.equal(L.activePenalty(s, MON), s.penaltyTasks[0]);
  assert.equal(L.ensurePenalty(s, TUE, first), false, 'nothing was scheduled on Monday');
  assert.equal(L.activePenalty(s, TUE), null);
});

test('penalty: one per day, no stacking, same task all day', () => {
  const { s } = daily();
  L.saveQuest(s, { kind: 'recurring', title: 'Budget', stat: 'wealth', days: [0, 1, 2, 3] }, SUN);
  L.ensurePenalty(s, THU, first); // away since Sunday
  assert.deepEqual(Object.keys(s.penalties), [THU]);
  assert.equal(L.ensurePenalty(s, THU, () => 0.99), false);
  assert.equal(L.activePenalty(s, THU), s.penaltyTasks[0]);
});

test('penalty: gives 10 Discipline XP, can be undone, does not repair the streak', () => {
  const { s } = daily();
  L.ensurePenalty(s, MON, first);
  assert.equal(L.toggle(s, L.PENALTY_ID, MON, at(MON)), 'done');
  assert.equal(L.totals(s).stats.discipline, 10);
  assert.equal(L.streak(s, MON), 0);
  assert.equal(L.toggle(s, L.PENALTY_ID, MON, at(MON)), 'undone');
  assert.equal(xp(s), 0);
});

test('penalty: an empty task list gives no penalty', () => {
  const { s } = daily();
  s.penaltyTasks = [];
  assert.equal(L.ensurePenalty(s, MON), false);
  assert.equal(L.activePenalty(s, MON), null);
});

test('grace: marking yesterday restores XP and streak and removes the penalty', () => {
  const { s, id } = daily();
  L.toggle(s, id, SUN, at(SUN));
  L.ensurePenalty(s, TUE, first); // Monday missed
  assert.equal(L.streak(s, TUE), 0);
  assert.ok(L.activePenalty(s, TUE));

  assert.equal(L.toggle(s, id, MON, at(TUE, '11:59')), 'done');
  assert.equal(xp(s), 40);
  assert.equal(L.streak(s, TUE), 2);
  assert.equal(L.activePenalty(s, TUE), null);
  L.toggle(s, id, TUE, at(TUE));
  assert.equal(L.streak(s, TUE), 3);
});

test('grace: open from 03:00 until just before 12:00', () => {
  for (const [time, open] of [['03:00', true], ['11:59', true], ['12:00', false], ['23:00', false]]) {
    const { s, id } = daily();
    assert.equal(L.toggle(s, id, SUN, at(MON, time)), open ? 'done' : null, time);
    assert.equal(L.graceList(s, at(MON, time)).length, open ? 1 : 0, time);
  }
  // At 01:00 on Tuesday the game day is still Monday, so Sunday is long closed.
  const { s, id } = daily();
  assert.equal(L.toggle(s, id, SUN, at(TUE, '01:00')), null);
  assert.equal(L.toggle(s, id, SUN, at(TUE, '09:00')), null, 'two days back is locked');
});

test('grace: the penalty stays until every missed quest is marked', () => {
  const { s, id } = daily();
  const b = L.saveQuest(s, { kind: 'recurring', title: 'Budget', stat: 'wealth', days: [0] }, SUN);
  L.ensurePenalty(s, MON, first);
  L.toggle(s, id, SUN, at(MON, '09:00'));
  assert.ok(L.activePenalty(s, MON));
  assert.equal(L.streak(s, MON), 0);
  L.toggle(s, b, SUN, at(MON, '09:01'));
  assert.equal(L.activePenalty(s, MON), null);
  assert.equal(L.streak(s, MON), 1);
});

test('grace: a penalty already completed is removed with its XP', () => {
  const { s, id } = daily();
  L.ensurePenalty(s, MON, first);
  L.toggle(s, L.PENALTY_ID, MON, at(MON, '08:00'));
  assert.equal(xp(s), 10);
  L.toggle(s, id, SUN, at(MON, '09:00'));
  assert.deepEqual(L.totals(s), { xp: 20, stats: { strength: 0, wealth: 0, intellect: 20, discipline: 0, vitality: 0 } });
});

test('grace: a late mark can be undone until noon, on-time ones are locked', () => {
  const { s, id } = daily();
  L.ensurePenalty(s, MON, first);
  L.toggle(s, id, SUN, at(MON, '09:00'));
  assert.equal(L.graceList(s, at(MON, '09:01'))[0].done, true);
  assert.equal(L.toggle(s, id, SUN, at(MON, '12:00')), null);
  assert.equal(L.toggle(s, id, SUN, at(MON, '11:00')), 'undone');
  assert.ok(L.activePenalty(s, MON), 'the same penalty is back');

  const t = daily();
  L.toggle(t.s, t.id, SUN, at(SUN));
  assert.equal(L.toggle(t.s, t.id, SUN, at(MON, '09:00')), null);
});

test('one-offs: never cause a penalty or touch the streak', () => {
  const s = L.newState(MON); // workout next due Tuesday
  const id = L.saveQuest(s, { kind: 'oneoff', title: 'Call bank', stat: 'wealth' }, MON);
  L.ensurePenalty(s, TUE, first);
  assert.equal(L.activePenalty(s, TUE), null);
  L.toggle(s, W, TUE, at(TUE));
  assert.equal(L.streak(s, WED), 1);
  assert.ok(!L.graceList(s, at(TUE, '09:00')).some((q) => q.id === id));
  assert.equal(L.toggle(s, id, MON, at(TUE, '09:00')), null, 'the grace period is for recurring quests');
});

test('one-offs: stay listed until completed or deleted', () => {
  const s = L.newState(SUN);
  s.quests = [];
  const a = L.saveQuest(s, { kind: 'oneoff', title: 'A', stat: 'wealth' }, SUN);
  const b = L.saveQuest(s, { kind: 'oneoff', title: 'B', stat: 'wealth' }, SUN);
  const later = '2026-05-20';
  const ids = (day) => L.todayList(s, day).map((q) => q.id);
  assert.deepEqual(ids(later), [a, b]);
  L.toggle(s, a, later, at(later));
  assert.deepEqual(ids(later), [a, b], 'done today: still shown so it can be undone');
  const next = L.addDays(later, 1);
  assert.deepEqual(ids(next), [b]);
  assert.equal(L.toggle(s, a, next, at(next)), null, 'cannot be completed twice');
  L.deleteQuest(s, b, next);
  assert.deepEqual(ids(next), []);
  assert.equal(xp(s), 20);
});

test('editing or deleting a quest leaves past days alone', () => {
  const { s, id } = daily();
  L.toggle(s, id, SUN, at(SUN));
  L.toggle(s, id, MON, at(MON));
  L.saveQuest(s, { id, title: 'Save', stat: 'wealth', days: [6] }, TUE);
  assert.equal(L.streak(s, TUE), 2);
  assert.equal(L.scheduledOn(s, MON).length, 1);
  assert.equal(L.scheduledOn(s, TUE).length, 0);
  assert.equal(L.totals(s).stats.intellect, 40);
  L.deleteQuest(s, id, WED);
  assert.equal(L.streak(s, '2026-03-20'), 2);
  assert.equal(xp(s), 40);
});

test('deleting a missed quest does not erase yesterday\'s miss', () => {
  const { s, id } = daily();
  L.deleteQuest(s, id, MON);
  L.ensurePenalty(s, MON, first);
  assert.ok(L.activePenalty(s, MON));
  assert.equal(L.toggle(s, id, SUN, at(MON, '09:00')), 'done');
  assert.equal(L.activePenalty(s, MON), null);
});

test('backup: round trip keeps everything, bad files are refused', () => {
  const { s, id } = daily();
  L.saveQuest(s, { kind: 'oneoff', title: 'Call bank', stat: 'wealth' }, SUN);
  L.ensurePenalty(s, MON, first);
  L.toggle(s, id, SUN, at(MON, '09:00'));
  L.deleteQuest(s, id, TUE);
  assert.deepEqual(L.parseBackup(JSON.stringify(s)), s);

  const broken = (change) => { const c = structuredClone(s); change(c); return JSON.stringify(c); };
  for (const text of ['', 'hello', 'null', '[]', '{}',
    broken((c) => { c.version = 3; }),
    broken((c) => { c.quests[0].versions[0].from = '2026-02-31'; }),
    broken((c) => { c.quests[1].stat = 'luck'; }),
    broken((c) => { c.completions[SUN][id].xp = '20'; }),
    broken((c) => { c.quests[0].versions[0].difficulty = 'epic'; }),
    broken((c) => { c.bonuses = { [SUN]: { strength: { xp: 30, needs: ['x'] } } }; }),
    broken((c) => { c.quests.push(c.quests[0]); }),
  ]) assert.throws(() => L.parseBackup(text), /not a valid Ascend backup/);
});

// ---------- Difficulty ----------

const day = (n) => L.addDays(SUN, n);
const SAT = day(6), NEXT_SUN = day(7);
const mark = (s, id, d) => L.toggle(s, id, d, at(d));
const clean = L.CLEAN_ID;

test('difficulty: 10, 20 or 40 XP for recurring and one-off quests', () => {
  for (const kind of ['recurring', 'oneoff']) {
    for (const [difficulty, gain] of [['easy', 10], ['medium', 20], ['hard', 40]]) {
      const s = L.newState(SUN);
      const id = L.saveQuest(s, { kind, title: 'X', stat: 'wealth', difficulty, days: [0] }, SUN);
      assert.equal(L.todayList(s, SUN).find((q) => q.id === id).xp, gain);
      mark(s, id, SUN);
      assert.equal(xp(s), gain);
    }
  }
});

test('difficulty: editing never changes XP already earned', () => {
  const s = L.newState(SUN);
  mark(s, W, SUN);
  L.saveQuest(s, { id: W, title: 'Workout', stat: 'wealth', difficulty: 'hard', days: [0, 2, 4] }, SUN);
  assert.equal(L.totals(s).stats.strength, 20);
  assert.equal(L.todayList(s, SUN)[0].xp, 20);
  mark(s, W, TUE);
  assert.equal(L.totals(s).stats.wealth, 40);
});

test('difficulty: marking yesterday uses yesterday\'s difficulty', () => {
  const { s, id } = daily();
  L.saveQuest(s, { id, title: 'Read', stat: 'intellect', difficulty: 'hard', days: [1] }, MON);
  L.toggle(s, id, SUN, at(MON, '09:00'));
  assert.equal(xp(s), 20);
});

// ---------- Weekly bonus ----------

test('weekly: weeks run Sunday to Saturday', () => {
  assert.equal(L.weekStart(SUN), SUN);
  assert.equal(L.weekStart(SAT), SUN);
  assert.equal(L.weekStart(NEXT_SUN), NEXT_SUN);
  assert.equal(L.weekStart('2027-01-01'), '2026-12-27');
});

test('weekly: all workouts give +30 once, undo removes it', () => {
  const s = L.newState(SUN);
  mark(s, W, SUN); mark(s, W, TUE);
  const p = L.weekProgress(s, 'strength', SUN);
  assert.deepEqual([p.done, p.total, p.earned], [2, 3, false]);
  assert.equal(xp(s), 40);
  mark(s, W, THU);
  assert.equal(xp(s), 90);
  assert.equal(L.totals(s).stats.strength, 90);
  assert.deepEqual(L.bonusKeys(s), [`${SUN}/strength`]);
  mark(s, W, THU);
  assert.equal(xp(s), 40);
  assert.deepEqual(s.bonuses, {});
  mark(s, W, THU);
  assert.equal(xp(s), 90);
  assert.equal(L.weekProgress(s, 'strength', NEXT_SUN).done, 0);
});

test('weekly: fewer than 3 scheduled quests, or a missed one, gives nothing', () => {
  const s = L.newState(MON); // only Tue and Thu are left this week
  mark(s, W, TUE); mark(s, W, THU);
  assert.equal(L.weekProgress(s, 'strength', SUN).eligible, false);
  assert.equal(xp(s), 40);
  const t = L.newState(SUN);
  mark(t, W, SUN); mark(t, W, THU);
  assert.equal(xp(t), 40);
});

test('weekly: several quests of one stat count together, stats are separate', () => {
  const s = L.newState(SUN);
  const run = L.saveQuest(s, { kind: 'recurring', title: 'Walk', stat: 'strength', days: [5] }, SUN);
  const one = L.saveQuest(s, { kind: 'oneoff', title: 'Gym bag', stat: 'strength' }, SUN);
  const save = L.saveQuest(s, { kind: 'recurring', title: 'Budget', stat: 'wealth', days: [0, 1, 2] }, SUN);
  for (const d of [SUN, TUE, THU]) mark(s, W, d);
  assert.equal(L.weekProgress(s, 'strength', SUN).total, 4, 'one-offs are not counted');
  assert.deepEqual(L.bonusKeys(s), []);
  mark(s, run, day(5));
  assert.deepEqual(L.bonusKeys(s), [`${SUN}/strength`]);
  mark(s, one, day(5));
  for (const d of [SUN, MON, TUE]) mark(s, save, d);
  assert.equal(L.totals(s).stats.wealth, 90);
});

test('weekly: Saturday can still earn it in the grace period on Sunday', () => {
  const s = L.newState(SUN);
  const id = L.saveQuest(s, { kind: 'recurring', title: 'Read', stat: 'intellect', days: [4, 5, 6] }, SUN);
  mark(s, id, day(4)); mark(s, id, day(5));
  assert.equal(L.toggle(s, id, SAT, at(NEXT_SUN, '12:00')), null);
  L.toggle(s, id, SAT, at(NEXT_SUN, '11:59'));
  assert.deepEqual(L.bonusKeys(s), [`${SUN}/intellect`]);
  assert.equal(L.totals(s).stats.intellect, 90);
  L.toggle(s, id, SAT, at(NEXT_SUN, '11:59'));
  assert.equal(L.totals(s).stats.intellect, 40);
});

test('weekly: later edits do not take back an earned bonus', () => {
  const s = L.newState(SUN);
  for (const d of [SUN, TUE, THU]) mark(s, W, d);
  const extra = L.saveQuest(s, { kind: 'recurring', title: 'Swim', stat: 'strength', days: [4, 5] }, THU);
  assert.equal(xp(s), 90);
  mark(s, extra, THU); mark(s, extra, THU);
  assert.equal(xp(s), 90, 'undoing an unrelated quest keeps it');
  L.deleteQuest(s, W, THU);
  assert.equal(xp(s), 90);
});

// ---------- Nutrition ----------

test('nutrition: missing it has no effect on XP, penalty or streak', () => {
  const s = L.newState(SUN);
  mark(s, W, SUN);
  assert.equal(L.ensurePenalty(s, MON, first), false);
  assert.equal(L.streak(s, MON), 1);
  assert.equal(xp(s), 20);
  mark(s, clean, MON);
  assert.equal(L.streak(s, MON), 1, 'doing it does not extend the streak either');
  assert.deepEqual(L.graceList(s, at(MON, '09:00')).map((q) => q.id), [clean]);
});

test('nutrition: 7 clean days give +50 in place of +30, undo removes it', () => {
  const s = L.newState(SUN);
  for (let i = 0; i < 6; i++) mark(s, clean, day(i));
  const p = L.weekProgress(s, 'vitality', SUN);
  assert.deepEqual([p.done, p.total], [6, 7]);
  assert.equal(L.totals(s).stats.vitality, 60);
  L.toggle(s, clean, SAT, at(NEXT_SUN, '09:00')); // Saturday, marked late
  assert.equal(L.totals(s).stats.vitality, 120);
  assert.equal(xp(s), 120);
  L.toggle(s, clean, SAT, at(NEXT_SUN, '09:01'));
  assert.equal(xp(s), 60);
});

test('nutrition: a week it joined late is out of 7, so it gives no bonus', () => {
  const s = L.newState(MON);
  for (let i = 1; i < 7; i++) mark(s, clean, day(i));
  assert.equal(L.weekProgress(s, 'vitality', SUN).total, 7);
  assert.equal(xp(s), 60);
});

test('nutrition: other Vitality quests behave normally but give no weekly bonus', () => {
  const s = L.newState(SUN);
  const id = L.saveQuest(s, { kind: 'recurring', title: 'Sleep early', stat: 'vitality', days: [0, 1, 2] }, SUN);
  for (const d of [SUN, MON, TUE]) mark(s, id, d);
  assert.equal(xp(s), 60);
  assert.equal(L.missedOn(L.newState(SUN), MON).length, 0);
  mark(s, id, TUE);
  assert.equal(L.penaltyDue(s, WED), true);
});

test('nutrition: its stat and days cannot be changed', () => {
  const s = L.newState(SUN);
  L.saveQuest(s, { id: clean, title: 'Good food', stat: 'wealth', difficulty: 'easy', days: [1] }, MON);
  const v = s.quests.find((q) => q.id === clean).versions.at(-1);
  assert.deepEqual([v.title, v.stat, v.days.length], ['Good food', 'vitality', 7]);
});

// ---------- Upgrade ----------

// Exactly what the first release saved.
const oldData = () => JSON.stringify({
  version: 1,
  quests: [
    { id: W, kind: 'recurring', versions: [{ from: SUN, title: 'Workout', stat: 'strength', days: [0, 2, 4] }] },
    { id: 'qabc', kind: 'oneoff', title: 'Call bank', stat: 'wealth' },
  ],
  completions: { [SUN]: { [W]: { xp: 20, stat: 'strength' } }, [TUE]: { [W]: { xp: 20, stat: 'strength', late: true } } },
  penalties: { [WED]: 'Wash the dishes' },
  penaltyTasks: ['Wash the dishes'],
});

test('upgrade: old data keeps its XP and streak, quests become Medium', () => {
  const s = L.parseBackup(oldData(), WED);
  assert.equal(xp(s), 40);
  assert.equal(L.streak(s, WED), 2);
  assert.equal(s.quests[0].versions[0].difficulty, 'medium');
  assert.equal(s.quests[1].difficulty, 'medium');
  mark(s, W, THU);
  assert.equal(xp(s), 90, 'the current week can still earn its bonus');
});

test('upgrade: the nutrition quest is added once and stays deleted', () => {
  let s = L.parseBackup(oldData(), WED);
  const count = () => s.quests.filter((q) => q.id === clean).length;
  assert.equal(count(), 1);
  assert.ok(!L.graceList(s, at(WED, '09:00')).some((q) => q.id === clean), 'it starts today, not yesterday');
  s = L.parseBackup(JSON.stringify(s), THU);
  assert.equal(count(), 1);
  L.deleteQuest(s, clean, THU);
  s = L.parseBackup(JSON.stringify(s), day(5));
  assert.ok(!L.todayList(s, day(5)).some((q) => q.id === clean));
});

test('upgrade: a backup with bonuses round trips', () => {
  const s = L.newState(SUN);
  for (const d of [SUN, TUE, THU]) mark(s, W, d);
  assert.deepEqual(L.parseBackup(JSON.stringify(s), day(5)), s);
});
