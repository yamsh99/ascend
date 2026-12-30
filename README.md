# Ascend

A personal life-RPG for iPhone: complete daily quests, earn XP, level up. It is a static web app with no backend, accounts or dependencies. Data stays on the device.

## Publish with GitHub Pages

1. On GitHub, open this repository, then **Settings → Pages**.
2. Under **Source**, choose **Deploy from a branch**.
3. Choose branch **main** and folder **/ (root)**, then tap **Save**.
4. After a minute or two the app is live at `https://yamsh99.github.io/ascend/`.

Later changes to `main` are published automatically.

## Install on iPhone

1. Open the address above in **Safari**.
2. Tap **Share**, then **Add to Home Screen** (you may need to scroll or tap "More"), then **Add**. If you see **Open as Web App**, leave it on.
3. Always open Ascend from the new icon. The icon and Safari keep **separate data**, so install before you start.

## Backup

**Settings → Export backup**, then **Save to Files**. **Import backup** replaces everything on the device with the file. Deleting the app deletes its data, so export first.

## Rules

- A quest gives 20 XP and a Penalty Quest 10 XP. Going from level L to L+1 takes 50 + 10 × (L − 1) XP.
- Ranks start at these levels: E 1, D 10, C 20, B 30, A 40, S 50.
- A new day starts at 03:00 local time.
- Yesterday's recurring quests can be marked until 12:00.

## Development

Needs Node 22 and Python 3.

- `npm test` runs the rule tests.
- `npm start` serves the app at <http://localhost:8000>.
- `js/logic.js` holds the rules, `js/app.js` the screens, `js/store.js` saving and backup, and `sw.js` offline support. If you add a file the app needs, list it in `sw.js`.
