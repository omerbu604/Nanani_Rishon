# נהנהני ראשון לציון – fan app

A Hebrew (RTL) fan app for Maccabi Rishon LeZion basketball, Israeli Winner League, season 2026–27. In the app the team is always called **נהנהני ראשון לציון**. It is an installable web app (PWA) with no database: all the data is written in `src/js/app.js`.

- Live site: <https://nahanani-app.vercel.app>
- **Every push to `main` is published automatically** by the GitHub action `.github/workflows/publish.yml`, which sends it to Vercel. Vercel builds it with `npm run verify`; if that fails, the site keeps the previous version. `npm run live` tells whether the site picked a push up. If it did not, the action's run at <https://github.com/omerbu604/Nanani_Rishon/actions> says why (most likely the repository secret `VERCEL_TOKEN` is missing or expired); the owner can always publish by hand with `npm run deploy`.

## If you are a scheduled update run

Your job is in **`docs/updates.md`** – follow the section your prompt names (DAILY or GAME-DAY CHECK). A GAME-DAY CHECK first runs `node scripts/status.mjs` and stops right there when it says STOP. In short: change data only, use verified numbers only, `npm run verify` must pass, push to `main`, report in Hebrew.

## Layout

| Path | What it is |
|---|---|
| `src/` | The source of truth. `index.html`, `css/`, `js/app.js` (the app and all its data), `js/pwa.js` (install, offline, updates), `sw.js`, `manifest.json`, icons, fonts, media |
| `www/` | Build output, not in git |
| `scripts/` | `build.mjs`, `check-data.mjs`, `smoke.mjs`, `status.mjs`, `boxscore.mjs`, `live.mjs`, `icons.mjs`, `serve.mjs`; `lib/data.mjs` reads the app's data, `lib/league.mjs` reads the league site |
| `docs/updates.md` | The playbook for the automatic data updates |
| `.github/workflows/publish.yml` | The GitHub action that publishes every push to `main` |
| `android/`, `ios/` | Capacitor projects for the app stores |
| `index.artifact.html` | The original single-file version the app was made from. Kept as a record; nothing reads it |

## Commands

```bash
npm ci               # install (needed before the checks)
npm run status       # where things stand: time in Israel, next game, what is missing
npm run box          # full statistics tables of both teams, read from the league's game pages into FB
npm run verify       # build + data check + screen check – must pass before every push
npm run live         # after a push: wait until the site shows the new version
npm run serve        # preview www/ at http://localhost:5173
```

## Rules

- `src/js/app.js` is one block of plain JavaScript with the data first and the code after it. `scripts/lib/data.mjs` reads the data literals by name (`G`, `P`, `TT`, `OT`, `TB`, `M`, `BX`, `XN`, `FB`, `PV`), so keep those names and keep them as plain literals.
- `FB` (the full statistics tables on the game pages) is written by `npm run box` from the league's game page and is never edited by hand. `scripts/boxscore.mjs` rewrites the whole `const FB={…};` block, so keep that block in the shape it writes.
- `scripts/check-data.mjs` holds the rules the data must obey (scores add up to totals, the table matches the results, box scores add up to the final score, `FB` agrees with `G` and `BX`). When a check fails, the data is wrong – fix the data, not the check.
- Dates and times in the data are Israel time.
- Do not edit `www/`, `android/app/src/main/assets/` or `ios/App/App/public/` by hand; they are copies made by the build.
