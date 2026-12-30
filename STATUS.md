# Status

**Phase 1: built.** Not yet tried on a real iPhone.

## Done
- Player card, four stats, recurring and one-off quests, one-tap complete and undo
- Penalty Quest with editable task list, grace period until 12:00
- Level-up animation, JSON export and import, offline use, home screen install

## Checked
- `npm test`: XP, streak, penalty, dates, grace period, one-offs, backup
- By hand-run script in Chromium at iPhone size: main flows, import/export, offline

## Decisions
- If the Penalty Quest was already done when yesterday is fully marked, it is removed along with its 10 XP.
- The Penalty Quest stays until all of yesterday's missed quests are marked.
- The streak shows 0 after a miss until yesterday is marked.
- Quest edits apply from today; past days never change.

## Not in Phase 1
Bosses, shop, notifications, sync, AI, bank data.
