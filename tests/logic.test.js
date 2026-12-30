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
  assert.deepEqual(L.totals(s), { xp: 20, stats: { strength: 20, wealth: 0, intellect: 0, discipline: 0 } });
  assert.equal(L.streak(s, SUN), 1);
  assert.equal(L.toggle(s, W, SUN, at(SUN)), 'undone');
  assert.equal(xp(s), 0);
  assert.equal(L.streak(s, SUN), 0);
});

test('preloaded workout is scheduled on Sun, Tue and Thu only', () => {
  const s = L.newState(SUN);
  const days = Array.from({ length: 7 }, (_, i) => L.addDays(SUN, i));
  assert.deepEqual(days.filter((d) => L.scheduledOn(s, d).length).map(L.weekday), [0, 2, 4]);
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
  assert.deepEqual(L.totals(s), { xp: 20, stats: { strength: 0, wealth: 0, intellect: 20, discipline: 0 } });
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
  assert.equal(L.graceList(s, at(TUE, '09:00')).length, 0);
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
    broken((c) => { c.version = 2; }),
    broken((c) => { c.quests[0].versions[0].from = '2026-02-31'; }),
    broken((c) => { c.quests[1].stat = 'luck'; }),
    broken((c) => { c.completions[SUN][id].xp = '20'; }),
    broken((c) => { c.quests.push(c.quests[0]); }),
  ]) assert.throws(() => L.parseBackup(text), /not a valid Ascend backup/);
});
