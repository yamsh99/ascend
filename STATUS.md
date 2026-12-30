# Status

**Phase 1 plus difficulty, weekly bonuses and nutrition: built.** Not tested by the developer on a real iPhone.

## Done
- Player card, four stats, recurring and one-off quests, one-tap complete and undo
- Penalty Quest with editable task list, grace period until 12:00
- Quest difficulty, weekly bonus per stat, Vitality stat with clean-day tracking
- Automatic updates and upgrade of older data and backups
- Level-up animation, JSON export and import, offline use, home screen install

## Checked
- `npm test`: XP, streak, penalty, dates, grace period, one-offs, difficulty, weekly bonus, nutrition, data upgrade, backup
- By hand-run script in Chromium at iPhone size: main flows, import/export, offline, updating from the first release with its data

## Decisions
- If the Penalty Quest was already done when yesterday is fully marked, it is removed along with its 10 XP.
- The Penalty Quest stays until all of yesterday's missed quests are marked.
- The streak shows 0 after a miss until yesterday is marked.
- Quest edits apply from today; past days never change. A quest already completed keeps the XP and stat it earned.
- Weekly bonuses count scheduled occurrences, so one quest on three days is enough. One-off quests don't count.
- An earned bonus stays if quests are edited or added later that week. Only undoing a quest that earned it removes it.
- No bonuses are added for weeks before the update.
- Clean days are always out of 7, so the first partial week cannot earn the +50.
- Other Vitality quests count for streak and penalties, but Vitality's only weekly bonus is clean days.

## Not in Phase 1
Bosses, shop, notifications, sync, AI, bank data.
