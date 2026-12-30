// Game rules. No DOM, storage or clock access: the current time is always passed in.
// A "day" is a 'YYYY-MM-DD' string. A game day runs from 03:00 to 03:00 local time.

export const DAY_START_HOUR = 3;
export const GRACE_END_HOUR = 12;
export const QUEST_XP = 20;
export const PENALTY_XP = 10;
export const PENALTY_ID = 'penalty';
export const STATS = ['strength', 'wealth', 'intellect', 'discipline'];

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
// quests:      recurring { id, kind, versions: [{ from, title, stat, days, deleted? }] }
//              one-off   { id, kind, title, stat }
// completions: { day: { questId: { xp, stat, late? } } }
// penalties:   { day: text } the task picked for that day

export function newState(today) {
  return {
    version: 1,
    quests: [{
      id: 'q-workout',
      kind: 'recurring',
      versions: [{ from: today, title: 'Workout', stat: 'strength', days: [0, 2, 4] }],
    }],
    completions: {},
    penalties: {},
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

export const missedOn = (state, day) =>
  scheduledOn(state, day).filter((q) => !completionOf(state, q.id, day));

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
  return { xp, stats };
}

export function streak(state, today) {
  const starts = state.quests.filter((q) => q.kind === 'recurring').map((q) => q.versions[0].from);
  if (!starts.length) return 0;
  let count = 0;
  for (let day = starts.sort()[0]; day <= today; day = addDays(day, 1)) {
    if (!scheduledOn(state, day).length) continue;
    if (!missedOn(state, day).length) count++;
    else if (day < today) count = 0; // today is still in progress
  }
  return count;
}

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
      entry = { xp: QUEST_XP, stat: quest.stat };
    } else {
      if (!scheduledOn(state, day).includes(quest)) return null;
      entry = { xp: QUEST_XP, stat: versionOn(quest, day).stat };
      if (late) entry.late = true;
    }
  }
  (state.completions[day] ??= {})[id] = entry;
  return 'done';
}

export const oneOffDoneOn = (state, id) =>
  Object.keys(state.completions).find((day) => state.completions[day][id]);

export function saveQuest(state, { id, kind, title, stat, days }, today) {
  const quest = state.quests.find((q) => q.id === id);
  if (!quest) {
    const newId = `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    state.quests.push(kind === 'recurring'
      ? { id: newId, kind, versions: [{ from: today, title, stat, days }] }
      : { id: newId, kind, title, stat });
    return newId;
  }
  if (quest.kind === 'recurring') addVersion(quest, { from: today, title, stat, days });
  else Object.assign(quest, { title, stat });
  const done = completionOf(state, id, today);
  if (done) done.stat = stat;
  return id;
}

export function deleteQuest(state, id, today) {
  const quest = state.quests.find((q) => q.id === id);
  if (!quest) return;
  if (quest.kind === 'oneoff') state.quests = state.quests.filter((q) => q !== quest);
  else addVersion(quest, { ...quest.versions.at(-1), from: today, deleted: true });
}

function addVersion(quest, version) {
  quest.versions = [...quest.versions.filter((v) => v.from < version.from), version];
}

// ---------- Lists for the screens ----------

export function todayList(state, today) {
  const scheduled = scheduledOn(state, today);
  const items = [];
  for (const q of state.quests) {
    const done = Boolean(completionOf(state, q.id, today));
    if (q.kind === 'recurring') {
      if (!done && !scheduled.includes(q)) continue;
      const { title, stat } = versionOn(q, today);
      items.push({ id: q.id, day: today, kind: q.kind, title, stat, done, xp: QUEST_XP });
    } else if (done || !oneOffDoneOn(state, q.id)) {
      items.push({ id: q.id, day: today, kind: q.kind, title: q.title, stat: q.stat, done, xp: QUEST_XP });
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
    .map(({ q, c }) => {
      const { title, stat } = versionOn(q, day);
      return { id: q.id, day, kind: q.kind, title, stat, done: Boolean(c), xp: QUEST_XP };
    });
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

// Copies only known, checked fields. Throws if the data is not a usable backup.
export function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { check(false, 'not JSON'); }
  check(isObject(raw) && raw.version === 1, 'wrong version');
  check(Array.isArray(raw.quests) && isObject(raw.completions)
    && isObject(raw.penalties) && Array.isArray(raw.penaltyTasks), 'missing data');

  const ids = new Set();
  const quests = raw.quests.map((q) => {
    check(isObject(q) && /^q[\w-]{1,63}$/.test(q.id) && !ids.has(q.id), 'bad quest');
    ids.add(q.id);
    if (q.kind === 'oneoff') {
      return { id: q.id, kind: q.kind, title: checkText(q.title), stat: checkStat(q.stat) };
    }
    check(q.kind === 'recurring' && Array.isArray(q.versions) && q.versions.length, 'bad quest');
    const versions = q.versions.map((v) => {
      check(isObject(v) && Array.isArray(v.days)
        && v.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), 'bad weekdays');
      const out = { from: checkDay(v.from), title: checkText(v.title), stat: checkStat(v.stat), days: [...v.days] };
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

  return { version: 1, quests, completions, penalties, penaltyTasks: raw.penaltyTasks.map(checkText) };
}
