// Screens. All rules live in logic.js.
import * as L from './logic.js';
import { load, save, onOtherTabChange, exportBackup } from './store.js';

const STAT_INFO = {
  strength: { name: 'Strength', hint: 'Workouts', weekly: 'Workouts' },
  wealth: { name: 'Wealth', hint: 'Money & saving', weekly: 'Money' },
  intellect: { name: 'Intellect', hint: 'Learning & career', weekly: 'Learning' },
  discipline: { name: 'Discipline', hint: 'Tasks & time', weekly: 'Tasks' },
  vitality: { name: 'Vitality', hint: 'Food & health', weekly: 'Clean days' },
};
const DIFFICULTY_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const $ = (id) => document.getElementById(id);
const main = $('main');
const dialog = $('dialog');

let state;
let tab = 'today';
let shownXpPct = 0;
let shownMoment = '';
let lastTap = { key: '', time: 0 };

// Builds an element. Text is always inserted as text, never as HTML.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const panel = (title, ...children) =>
  h('section', { class: 'panel' }, title && h('h2', {}, title), ...children);

// Changes when the game day or the grace period does.
const moment = (now) => `${L.gameDay(now)} ${L.inGrace(now)}`;

function commit() {
  if (!save(state)) toast('Could not save. Export a backup in Settings.');
}

function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- Today ----------

function playerCard(today) {
  const { xp, stats } = L.totals(state);
  const info = L.levelInfo(xp);
  const days = L.streak(state, today);
  const pct = (info.into / info.need) * 100;
  const fill = h('div', { class: 'fill' });
  fill.style.width = `${shownXpPct}%`;
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${pct}%`; }));
  shownXpPct = pct;

  return panel('Status',
    h('div', { class: 'player' },
      h('div', { class: `rank rank-${info.rank}` }, h('small', {}, 'Rank'), h('b', {}, info.rank)),
      h('div', { class: 'level' }, h('small', {}, 'Level'), h('b', {}, String(info.level))),
      h('div', { class: 'streak' }, h('small', {}, 'Streak'), h('b', {}, String(days)), h('small', {}, days === 1 ? 'day' : 'days'))),
    h('div', {
      class: 'bar', role: 'progressbar', 'aria-label': 'Experience',
      'aria-valuemin': 0, 'aria-valuemax': info.need, 'aria-valuenow': info.into,
    }, fill),
    h('p', { class: 'xp' }, `${info.into} / ${info.need} XP`),
    h('div', { class: 'stats' }, L.STATS.map((s) => {
      const i = L.levelInfo(stats[s]);
      const mini = h('div', { class: 'fill' });
      mini.style.width = `${(i.into / i.need) * 100}%`;
      return h('div', { class: `stat ${s}` },
        h('span', {}, STAT_INFO[s].name), h('b', {}, String(i.level)),
        h('div', { class: 'bar mini' }, mini));
    })));
}

function weekPanel(today) {
  const start = L.weekStart(today);
  const rows = L.STATS.map((s) => ({ s, p: L.weekProgress(state, s, start) }))
    .filter(({ p }) => p.eligible || p.earned);
  if (!rows.length) return null;
  return panel('This week', h('div', { class: 'weeks' }, rows.map(({ s, p }) => {
    const fill = h('div', { class: 'fill' });
    fill.style.width = `${(p.done / p.total) * 100}%`;
    return h('div', { class: `stat ${s}` },
      h('span', {}, `${STAT_INFO[s].weekly} ${p.done}/${p.total}`),
      h('b', {}, p.earned ? `✓ +${p.xp} XP earned` : `+${p.xp} XP`),
      h('div', { class: 'bar mini' }, fill));
  })));
}

// Compares bonuses before and after a change and describes any new one.
function bonusMessage(before) {
  const earned = L.bonusKeys(state).filter((key) => !before.includes(key));
  if (!earned.length) return '';
  return earned.map((key) => {
    const [week, stat] = key.split('/');
    const p = L.weekProgress(state, stat, week);
    return `Weekly bonus! ${STAT_INFO[stat].weekly} ${p.done}/${p.total} · +${p.xp} XP`;
  }).join(' ');
}

function questButton(q) {
  const key = `${q.day}/${q.id}`;
  return h('button', {
    class: `quest ${q.stat}`, 'data-key': key, 'aria-pressed': String(q.done),
    onclick: () => tapQuest(q, key),
  },
    h('span', { class: 'tick', 'aria-hidden': 'true' }),
    h('span', { class: 'title' }, q.title,
      h('small', {}, STAT_INFO[q.stat].name, q.kind === 'oneoff' ? ' · one-off' : '')),
    h('span', { class: 'gain' }, `+${q.xp}`));
}

function todayScreen(now) {
  const today = L.gameDay(now);
  if (L.ensurePenalty(state, today)) commit();
  const items = L.todayList(state, today);
  const grace = L.graceList(state, now);
  const penalty = L.activePenalty(state, today);
  const date = new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return [
    playerCard(today),
    grace.length > 0 && panel('Yesterday',
      h('p', { class: 'note' }, 'Did it but forgot to tap? You can still mark it until 12:00.'),
      grace.map(questButton)),
    penalty && h('section', { class: 'panel penalty' },
      h('h2', {}, 'Penalty Quest'),
      h('p', { class: 'note' }, 'A quest was missed yesterday. One light task, gone by tomorrow.'),
      questButton({
        id: L.PENALTY_ID, day: today, title: penalty, stat: 'discipline', xp: L.PENALTY_XP,
        done: Boolean(L.completionOf(state, L.PENALTY_ID, today)),
      })),
    panel("Today's quests",
      h('p', { class: 'note' }, date),
      items.length ? items.map(questButton)
        : h('p', { class: 'empty' }, 'Nothing scheduled. Your streak is safe.')),
    weekPanel(today),
  ];
}

function tapQuest(q, key) {
  // Ignore an accidental double tap, which would undo straight away.
  if (lastTap.key === key && Date.now() - lastTap.time < 450) return;
  lastTap = { key, time: Date.now() };

  const before = L.levelInfo(L.totals(state).xp);
  const bonuses = L.bonusKeys(state);
  const result = L.toggle(state, q.id, q.day, new Date());
  if (result) commit();
  render();
  if (!result) return toast('That day is closed. The list has been refreshed.');
  if (result === 'undone') {
    const lost = L.bonusKeys(state).length < bonuses.length;
    return toast(lost ? 'Quest reopened · weekly bonus removed' : 'Quest reopened');
  }
  const bonus = bonusMessage(bonuses);
  const after = L.levelInfo(L.totals(state).xp);
  if (after.level > before.level) showLevelUp(before, after, bonus);
  else toast(bonus || `+${q.xp} XP · tap again to undo`);
}

function showLevelUp(before, after, bonus) {
  const el = $('levelup');
  const close = () => { clearTimeout(timer); el.hidden = true; el.replaceChildren(); };
  const timer = setTimeout(close, 3600);
  el.onclick = close;
  el.replaceChildren(
    h('div', { class: 'ring' }), h('div', { class: 'ring two' }),
    h('div', { class: 'burst', role: 'alert' },
      h('p', {}, 'Level up'),
      h('b', {}, String(after.level)),
      after.rank !== before.rank && h('p', { class: 'newrank' }, `Rank ${after.rank} reached`),
      bonus && h('p', { class: 'newrank' }, bonus)));
  el.hidden = false;
}

// ---------- Quests ----------

function questsScreen() {
  const today = L.gameDay(new Date());
  const row = (q, v, sub) => h('button', { class: `row ${v.stat}`, onclick: () => editQuest(q, v) },
    h('span', { class: 'title' }, v.title, h('small', {}, `${STAT_INFO[v.stat].name} · ${DIFFICULTY_NAMES[v.difficulty]}${sub}`)),
    h('span', { class: 'edit' }, 'Edit'));
  const recurring = state.quests.filter((q) => q.kind === 'recurring' && !q.versions.at(-1).deleted);
  const oneOff = state.quests.filter((q) => q.kind === 'oneoff' && !L.oneOffDoneOn(state, q.id));
  const saveTasks = () => { commit(); render(); };
  const newTask = h('input', { placeholder: 'Add a light task', maxlength: 100, 'aria-label': 'New penalty task', enterkeyhint: 'done' });

  return [
    h('button', { class: 'primary', onclick: () => editQuest() }, 'New quest'),
    panel('Recurring', recurring.length
      ? recurring.map((q) => {
        const v = q.versions.at(-1);
        return row(q, v, ` · ${v.days.length === 7 ? 'Every day' : v.days.map((d) => DAY_NAMES[d]).join(', ')}`);
      })
      : h('p', { class: 'empty' }, 'No recurring quests yet.')),
    panel('One-off', oneOff.length
      ? oneOff.map((q) => row(q, q, ''))
      : h('p', { class: 'empty' }, 'No open one-off quests.')),
    panel('Penalty tasks',
      h('p', { class: 'note' }, 'One is picked at random the day after a missed recurring quest. Keep them light.'),
      state.penaltyTasks.map((task, i) => h('div', { class: 'task' },
        h('input', {
          value: task, maxlength: 100, 'aria-label': 'Penalty task', enterkeyhint: 'done',
          onchange: (e) => {
            const text = e.target.value.trim();
            if (text) state.penaltyTasks[i] = text;
            else e.target.value = state.penaltyTasks[i];
            commit();
          },
        }),
        h('button', {
          class: 'icon', 'aria-label': `Delete ${task}`,
          onclick: () => { state.penaltyTasks.splice(i, 1); saveTasks(); },
        }, '×'))),
      h('form', {
        class: 'task',
        onsubmit: (e) => {
          e.preventDefault();
          const text = newTask.value.trim();
          if (!text) return;
          state.penaltyTasks.push(text);
          saveTasks();
        },
      }, newTask, h('button', { class: 'icon', 'aria-label': 'Add task' }, '+')),
      !state.penaltyTasks.length && h('p', { class: 'empty' }, 'With no tasks here, no Penalty Quest will appear.')),
  ];

  function editQuest(quest, current = { title: '', stat: 'strength', difficulty: 'medium', days: [] }) {
    const radio = (name, value, label, checked, small) => h('label', { class: 'choice' },
      h('input', { type: 'radio', name, value, checked }), h('span', {}, label, small && h('small', {}, small)));
    const days = h('fieldset', { class: 'days' }, h('legend', {}, 'Weekdays'),
      DAY_NAMES.map((d, i) => h('label', { class: 'choice' },
        h('input', { type: 'checkbox', name: 'days', value: i, checked: current.days.includes(i) }), h('span', {}, d))));
    const error = h('p', { class: 'error', role: 'alert' });
    const clean = quest?.id === L.CLEAN_ID; // its stat and days are fixed
    let kind = quest?.kind ?? 'recurring';
    days.hidden = kind !== 'recurring' || clean;

    const form = h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const data = new FormData(form);
        const title = data.get('title').trim();
        const picked = data.getAll('days').map(Number);
        if (!title) { error.textContent = 'Give the quest a title.'; return; }
        if (kind === 'recurring' && !picked.length) { error.textContent = 'Pick at least one weekday.'; return; }
        const bonuses = L.bonusKeys(state);
        L.saveQuest(state, { id: quest?.id, kind, title, stat: data.get('stat'), difficulty: data.get('difficulty'), days: picked }, L.gameDay(new Date()));
        finish(bonuses);
      },
    },
      h('h2', {}, quest ? 'Edit quest' : 'New quest'),
      h('label', { class: 'field' }, 'Title', h('input', { name: 'title', value: current.title, maxlength: 100, autocomplete: 'off', enterkeyhint: 'done' })),
      !quest && h('fieldset', {
        class: 'two',
        onchange: (e) => { kind = e.target.value; days.hidden = kind !== 'recurring'; },
      }, h('legend', {}, 'Type'), radio('kind', 'recurring', 'Recurring', true), radio('kind', 'oneoff', 'One-off')),
      h('fieldset', { class: 'three' }, h('legend', {}, 'Difficulty'),
        Object.entries(L.DIFFICULTY_XP).map(([d, xp]) =>
          radio('difficulty', d, DIFFICULTY_NAMES[d], d === current.difficulty, `${xp} XP`))),
      h('fieldset', { class: 'two', hidden: clean }, h('legend', {}, 'Stat'),
        L.STATS.map((s) => radio('stat', s, STAT_INFO[s].name, s === current.stat, STAT_INFO[s].hint))),
      days,
      error,
      h('button', { class: 'primary' }, 'Save'),
      h('button', { type: 'button', class: 'plain', onclick: () => dialog.close() }, 'Cancel'),
      quest && h('button', {
        type: 'button', class: 'plain danger',
        onclick: () => {
          if (!confirm(`Delete "${current.title}"? XP you already earned stays.${clean ? ' Clean-day tracking stops and cannot be added back.' : ''}`)) return;
          const bonuses = L.bonusKeys(state);
          L.deleteQuest(state, quest.id, L.gameDay(new Date()));
          finish(bonuses);
        },
      }, 'Delete quest'));
    dialog.replaceChildren(form);
    dialog.showModal();

    function finish(bonuses) {
      commit();
      dialog.close();
      render();
      const bonus = bonusMessage(bonuses);
      if (bonus) toast(bonus);
    }
  }
}

// ---------- Settings ----------

function settingsScreen() {
  const file = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async () => {
      const chosen = file.files[0];
      file.value = '';
      if (!chosen) return;
      try {
        const next = L.parseBackup(await chosen.text(), L.gameDay(new Date()));
        const level = (s) => L.levelInfo(L.totals(s).xp).level;
        if (!confirm(`Replace everything on this device (level ${level(state)}) with this backup (level ${level(next)})?`)) return;
        state = next;
        commit();
        tab = 'today';
        render();
        toast('Backup restored');
      } catch (e) {
        alert(e.message);
      }
    },
  });
  return [
    panel('Backup',
      h('p', { class: 'note' }, 'Your data is stored only on this device. Export a copy now and then, and before deleting the app or changing phones.'),
      h('button', {
        class: 'primary',
        onclick: async () => { if (await exportBackup(state, L.gameDay(new Date()))) toast('Backup exported'); },
      }, 'Export backup'),
      h('button', { class: 'plain', onclick: () => file.click() }, 'Import backup'),
      file),
    panel('Rules',
      h('ul', {},
        h('li', {}, 'Each quest gives XP to your level and its stat: Easy 10, Medium 20, Hard 40.'),
        h('li', {}, 'A new day starts at 03:00.'),
        h('li', {}, "Finish all of a day's recurring quests to extend your streak. Days without any don't count against you."),
        h('li', {}, "Yesterday's recurring quests can be marked until 12:00. That restores the streak and removes the Penalty Quest."),
        h('li', {}, `Weeks run Sunday to Saturday. Complete all of a stat's recurring quests in a week, at least ${L.WEEKLY_MIN}, for +${L.WEEKLY_XP} XP.`),
        h('li', {}, `The clean-eating quest is optional: missing it costs nothing. Seven clean days in a week give +${L.CLEAN_WEEK_XP} XP.`),
        h('li', {}, 'One-off quests stay until you complete or delete them.'))),
  ];
}

// ---------- Shell ----------

function render() {
  const now = new Date();
  const focused = document.activeElement?.dataset?.key;
  shownMoment = moment(now);
  const screen = { today: todayScreen, quests: questsScreen, settings: settingsScreen }[tab](now);
  main.replaceChildren(...screen.filter(Boolean));
  if (focused) main.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

// iPhone keeps the app open in the background, so check whether the day has moved on.
function refreshIfStale() {
  if (tab === 'today' && moment(new Date()) !== shownMoment) render();
}

function start() {
  const loaded = load(L.gameDay(new Date()));
  state = loaded.state;
  commit(); // fixes the start date on first launch
  render();
  if (loaded.damaged) toast('Saved data could not be read. Import a backup in Settings.');

  for (const b of document.querySelectorAll('nav button')) {
    b.addEventListener('click', () => { tab = b.dataset.tab; render(); scrollTo(0, 0); });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshIfStale(); });
  setInterval(refreshIfStale, 30000);
  onOtherTabChange(() => {
    dialog.close();
    state = load(L.gameDay(new Date())).state;
    render();
  });
  navigator.storage?.persist?.();
  keepUpdated();
}

// Checks for a new version at launch and whenever the app is reopened, then reloads into it.
async function keepUpdated() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  let ready = Boolean(sw.controller); // false on the very first visit, which needs no reload
  sw.addEventListener('controllerchange', () => {
    if (!ready) { ready = true; return; }
    // Do not interrupt someone filling in a quest.
    if (dialog.open) dialog.addEventListener('close', () => location.reload(), { once: true });
    else location.reload();
  });
  try {
    const registration = await sw.register('./sw.js');
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) registration.update().catch(() => {});
    });
  } catch { /* offline or unsupported: the app still works */ }
}

start();
