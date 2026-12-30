// Game rules. No DOM, storage or clock access: the current time is always passed in.
// A "day" is a 'YYYY-MM-DD' string. A game day runs from 03:00 to 03:00 local time.

export const DAY_START_HOUR = 3;
export const GRACE_END_HOUR = 12;
export const DIFFICULTY_XP = { easy: 10, medium: 20, hard: 40 };
export const WEEKLY_XP = 30;
export const WEEKLY_MIN = 3;
export const CLEAN_WEEK_XP = 50;
export const PENALTY_XP = 10;
export const PENALTY_ID = 'penalty';
export const CLEAN_ID = 'q-clean'; // the nutrition quest: optional, always daily, always Vitality
export const STATS = ['strength', 'wealth', 'intellect', 'discipline', 'vitality'];

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const RANKS = [[50, 'S'], [40, 'A'], [30, 'B'], [20, 'C'], [10, 'D'], [1, 'E']];

const DEFAULT_PENALTIES = [
  'Tidy your desk for 10 minutes',
  'Wash the dishes',
  'Clear 10 old emails',
  'Write a short plan for tomorrow',
  'Put away 10 things that are out of place',
  'Delete 20 photos you do not need',
];

// ---------- Dates ----------

const pad = (n) => String(n).padStart(2, '0');

export function gameDay(now) {
  // Going through calendar fields (not "minus 3 hours") keeps this right on clock-change days.
  const back = now.getHours() < DAY_START_HOUR ? 1 : 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday

export const weekStart = (day) => addDays(day, -weekday(day)); // the Sunday

// Yesterday's recurring quests can be marked from 03:00 until 12:00.
export function inGrace(now) {
  const h = now.getHours();
  return h >= DAY_START_HOUR && h < GRACE_END_HOUR;
}

// ---------- XP ----------

export const xpToNext = (level) => 50 + 10 * (level - 1);

export function levelInfo(xp) {
  let level = 1;
  let into = xp;
  while (into >= xpToNext(level)) into -= xpToNext(level++);
  return { level, into, need: xpToNext(level), rank: RANKS.find(([min]) => level >= min)[1] };
}

// ---------- State ----------
// quests:      recurring { id, kind, versions: [{ from, title, stat, difficulty, days, deleted? }] }
//              one-off   { id, kind, title, stat, difficulty }
// completions: { day: { questId: { xp, stat, late? } } }
// penalties:   { day: text } the task picked for that day
// bonuses:     { week: { stat: { xp, needs } } } needs lists the 'day/questId' completions that earned it

const cleanQuest = (today) => ({
  id: CLEAN_ID,
  kind: 'recurring',
  versions: [{ from: today, title: 'Ate clean today', stat: 'vitality', difficulty: 'easy', days: [...EVERY_DAY] }],
});

export function newState(today) {
  return {
    version: 2,
    quests: [{
      id: 'q-workout',
      kind: 'recurring',
      versions: [{ from: today, title: 'Workout', stat: 'strength', difficulty: 'medium', days: [0, 2, 4] }],
    }, cleanQuest(today)],
    completions: {},
    penalties: {},
    bonuses: {},
    penaltyTasks: [...DEFAULT_PENALTIES],
  };
}

export const completionOf = (state, id, day) => state.completions[day]?.[id];

// A recurring quest as it was on a given day, so edits never rewrite the past.
export function versionOn(quest, day) {
  return quest.versions.findLast((v) => v.from <= day);
}

export function scheduledOn(state, day) {
  const wd = weekday(day);
  return state.quests.filter((q) => {
    if (q.kind !== 'recurring') return false;
    const v = versionOn(q, day);
    return Boolean(v && !v.deleted && v.days.includes(wd));
  });
}

// Quests that count for the streak and penalties: all but the optional nutrition quest.
export const requiredOn = (state, day) => scheduledOn(state, day).filter((q) => q.id !== CLEAN_ID);

export const missedOn = (state, day) =>
  requiredOn(state, day).filter((q) => !completionOf(state, q.id, day));

// Only yesterday counts, so penalties can never stack.
export const penaltyDue = (state, day) => missedOn(state, addDays(day, -1)).length > 0;

// Picks today's penalty task once, so it stays the same all day. Returns true if it changed state.
export function ensurePenalty(state, today, random = Math.random) {
  if (!penaltyDue(state, today) || state.penalties[today] || !state.penaltyTasks.length) return false;
  state.penalties[today] = state.penaltyTasks[Math.floor(random() * state.penaltyTasks.length)];
  return true;
}

export const activePenalty = (state, day) =>
  (penaltyDue(state, day) && state.penalties[day]) || null;

export function totals(state) {
  const stats = Object.fromEntries(STATS.map((s) => [s, 0]));
  let xp = 0;
  for (const [day, done] of Object.entries(state.completions)) {
    for (const [id, c] of Object.entries(done)) {
      // Catching up on yesterday cancels the penalty, together with any XP it gave.
      if (id === PENALTY_ID && !activePenalty(state, day)) continue;
      xp += c.xp;
      stats[c.stat] += c.xp;
    }
  }
  for (const week of Object.values(state.bonuses)) {
    for (const [stat, b] of Object.entries(week)) {
      xp += b.xp;
      stats[stat] += b.xp;
    }
  }
  return { xp, stats };
}

export function streak(state, today) {
  const starts = state.quests.filter((q) => q.kind === 'recurring').map((q) => q.versions[0].from);
  if (!starts.length) return 0;
  let count = 0;
  for (let day = starts.sort()[0]; day <= today; day = addDays(day, 1)) {
    if (!requiredOn(state, day).length) continue;
    if (!missedOn(state, day).length) count++;
    else if (day < today) count = 0; // today is still in progress
  }
  return count;
}

// ---------- Weekly bonus ----------

// How a stat is doing in the week starting on Sunday `start`. For Vitality only clean days count.
export function weekProgress(state, stat, start) {
  const clean = stat === 'vitality';
  const needs = [];
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const scheduled = scheduledOn(state, day);
    for (const q of state.quests) {
      if (q.kind !== 'recurring' || clean !== (q.id === CLEAN_ID)) continue;
      const done = completionOf(state, q.id, day);
      // A completed quest counts as it was when completed, even if edited or deleted later that day.
      if (done ? done.stat !== stat : !scheduled.includes(q) || versionOn(q, day).stat !== stat) continue;
      total++;
      if (done) needs.push(`${day}/${q.id}`);
    }
  }
  if (clean) total = total && 7;
  const min = clean ? 7 : WEEKLY_MIN;
  return {
    done: needs.length, total, needs,
    eligible: total >= min,
    met: total >= min && needs.length === total,
    xp: clean ? CLEAN_WEEK_XP : WEEKLY_XP,
    earned: Boolean(state.bonuses[start]?.[stat]),
  };
}

// Drops bonuses whose completions were undone and adds newly earned ones, at most one per stat per week.
// An earned bonus is stored, so adding another quest later in the week does not take it away.
function settleWeek(state, start) {
  const week = { ...state.bonuses[start] };
  for (const stat of STATS) {
    const intact = week[stat]?.needs.every((key) => {
      const [day, id] = key.split('/');
      return completionOf(state, id, day);
    });
    if (intact) continue;
    delete week[stat];
    const p = weekProgress(state, stat, start);
    if (p.met) week[stat] = { xp: p.xp, needs: p.needs };
  }
  if (Object.keys(week).length) state.bonuses[start] = week;
  else delete state.bonuses[start];
}

export const bonusKeys = (state) =>
  Object.entries(state.bonuses).flatMap(([week, b]) => Object.keys(b).map((stat) => `${week}/${stat}`));

// ---------- Actions ----------

// Completes a quest, or undoes it. Returns 'done', 'undone', or null if that day is locked.
export function toggle(state, id, day, now) {
  const today = gameDay(now);
  const late = day === addDays(today, -1) && inGrace(now);
  if (day !== today && !late) return null;

  const existing = completionOf(state, id, day);
  if (existing) {
    if (late && !existing.late) return null;
    delete state.completions[day][id];
    if (!Object.keys(state.completions[day]).length) delete state.completions[day];
    settleWeek(state, weekStart(day));
    return 'undone';
  }

  let entry;
  if (id === PENALTY_ID) {
    if (late || !activePenalty(state, day)) return null;
    entry = { xp: PENALTY_XP, stat: 'discipline' };
  } else {
    const quest = state.quests.find((q) => q.id === id);
    if (!quest) return null;
    if (quest.kind === 'oneoff') {
      if (late || oneOffDoneOn(state, id)) return null;
      entry = { xp: DIFFICULTY_XP[quest.difficulty], stat: quest.stat };
    } else {
      if (!scheduledOn(state, day).includes(quest)) return null;
      const v = versionOn(quest, day);
      entry = { xp: DIFFICULTY_XP[v.difficulty], stat: v.stat };
      if (late) entry.late = true;
    }
  }
  (state.completions[day] ??= {})[id] = entry;
  settleWeek(state, weekStart(day));
  return 'done';
}

export const oneOffDoneOn = (state, id) =>
  Object.keys(state.completions).find((day) => state.completions[day][id]);

export function saveQuest(state, { id, kind, title, stat, difficulty = 'medium', days }, today) {
  if (id === CLEAN_ID) { stat = 'vitality'; days = [...EVERY_DAY]; }
  const quest = state.quests.find((q) => q.id === id);
  if (!quest) {
    const newId = `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    state.quests.push(kind === 'recurring'
      ? { id: newId, kind, versions: [{ from: today, title, stat, difficulty, days }] }
      : { id: newId, kind, title, stat, difficulty });
    settleWeek(state, weekStart(today));
    return newId;
  }
  if (quest.kind === 'recurring') addVersion(quest, { from: today, title, stat, difficulty, days });
  else Object.assign(quest, { title, stat, difficulty });
  // Completions keep the XP and stat they were earned with.
  settleWeek(state, weekStart(today));
  return id;
}

export function deleteQuest(state, id, today) {
  const quest = state.quests.find((q) => q.id === id);
  if (!quest) return;
  if (quest.kind === 'oneoff') state.quests = state.quests.filter((q) => q !== quest);
  else addVersion(quest, { ...quest.versions.at(-1), from: today, deleted: true });
  settleWeek(state, weekStart(today));
}

function addVersion(quest, version) {
  quest.versions = [...quest.versions.filter((v) => v.from < version.from), version];
}

// ---------- Lists for the screens ----------

// Completed quests show the XP and stat they actually earned.
const listItem = (q, v, day, done) => ({
  id: q.id, day, kind: q.kind, title: v.title,
  stat: done ? done.stat : v.stat,
  xp: done ? done.xp : DIFFICULTY_XP[v.difficulty],
  done: Boolean(done),
});

export function todayList(state, today) {
  const scheduled = scheduledOn(state, today);
  const items = [];
  for (const q of state.quests) {
    const done = completionOf(state, q.id, today);
    if (q.kind === 'recurring' ? done || scheduled.includes(q) : done || !oneOffDoneOn(state, q.id)) {
      items.push(listItem(q, q.kind === 'recurring' ? versionOn(q, today) : q, today, done));
    }
  }
  return items;
}

// Yesterday's missed quests, plus those already caught up on (so they can be undone).
export function graceList(state, now) {
  if (!inGrace(now)) return [];
  const day = addDays(gameDay(now), -1);
  return scheduledOn(state, day)
    .map((q) => ({ q, c: completionOf(state, q.id, day) }))
    .filter(({ c }) => !c || c.late)
    .map(({ q, c }) => listItem(q, versionOn(q, day), day, c));
}

// ---------- Backup ----------

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function check(ok, what) {
  if (!ok) throw new Error(`This is not a valid Ascend backup (${what}).`);
}

function checkDay(day) {
  const ok = typeof day === 'string' && /^20\d\d-\d\d-\d\d$/.test(day)
    && !Number.isNaN(Date.parse(day)) && addDays(day, 0) === day;
  check(ok, 'bad date');
  return day;
}

function checkText(s) {
  check(typeof s === 'string' && s.trim() && s.length <= 200, 'bad text');
  return s;
}

function checkStat(s) {
  check(STATS.includes(s), 'unknown stat');
  return s;
}

// Data from before difficulty existed has none: those quests are Medium.
function checkDifficulty(d = 'medium') {
  check(Object.hasOwn(DIFFICULTY_XP, d), 'unknown difficulty');
  return d;
}

// Copies only known, checked fields and upgrades version 1 data. Throws if the data is not a usable backup.
export function parseBackup(text, today) {
  let raw;
  try { raw = JSON.parse(text); } catch { check(false, 'not JSON'); }
  check(isObject(raw) && (raw.version === 1 || raw.version === 2), 'wrong version');
  check(Array.isArray(raw.quests) && isObject(raw.completions)
    && isObject(raw.penalties) && Array.isArray(raw.penaltyTasks), 'missing data');

  const ids = new Set();
  const quests = raw.quests.map((q) => {
    check(isObject(q) && /^q[\w-]{1,63}$/.test(q.id) && !ids.has(q.id), 'bad quest');
    ids.add(q.id);
    if (q.kind === 'oneoff') {
      return { id: q.id, kind: q.kind, title: checkText(q.title), stat: checkStat(q.stat), difficulty: checkDifficulty(q.difficulty) };
    }
    check(q.kind === 'recurring' && Array.isArray(q.versions) && q.versions.length, 'bad quest');
    const versions = q.versions.map((v) => {
      check(isObject(v) && Array.isArray(v.days)
        && v.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), 'bad weekdays');
      const out = { from: checkDay(v.from), title: checkText(v.title), stat: checkStat(v.stat), difficulty: checkDifficulty(v.difficulty), days: [...v.days] };
      if (v.deleted) out.deleted = true;
      return out;
    });
    check(versions.every((v, i) => !i || versions[i - 1].from < v.from), 'bad quest history');
    return { id: q.id, kind: q.kind, versions };
  });

  const completions = {};
  for (const [day, done] of Object.entries(raw.completions)) {
    check(isObject(done), 'bad history');
    completions[checkDay(day)] = Object.fromEntries(Object.entries(done).map(([id, c]) => {
      check((id === PENALTY_ID || /^q[\w-]{1,63}$/.test(id)) && isObject(c)
        && Number.isInteger(c.xp) && c.xp >= 0 && c.xp <= 1000, 'bad history');
      const out = { xp: c.xp, stat: checkStat(c.stat) };
      if (c.late) out.late = true;
      return [id, out];
    }));
  }

  const penalties = {};
  for (const [day, t] of Object.entries(raw.penalties)) penalties[checkDay(day)] = checkText(t);

  const bonuses = {};
  if (raw.version === 2) {
    check(isObject(raw.bonuses), 'missing data');
    for (const [week, stats] of Object.entries(raw.bonuses)) {
      check(isObject(stats), 'bad bonus');
      bonuses[checkDay(week)] = Object.fromEntries(Object.entries(stats).map(([stat, b]) => {
        check(isObject(b) && Number.isInteger(b.xp) && b.xp >= 0 && b.xp <= 1000 && Array.isArray(b.needs)
          && b.needs.every((n) => /^20\d\d-\d\d-\d\d\/q[\w-]{1,63}$/.test(n)), 'bad bonus');
        return [checkStat(stat), { xp: b.xp, needs: [...b.needs] }];
      }));
    }
  }

  const state = { version: 2, quests, completions, penalties, bonuses, penaltyTasks: raw.penaltyTasks.map(checkText) };
  if (raw.version === 1) {
    // Happens once: from here on the data is version 2, so a deleted nutrition quest stays deleted.
    state.quests.push(cleanQuest(today));
    settleWeek(state, weekStart(today));
  }
  return state;
}
