# Workflow and traps
- Branch: `claude/upbeat-gates-mkbevl`, PRs squash-merged into `main` after Raghav says "merge it". Open PRs as **draft**, flip to ready, then merge.
- After a squash merge, restart the branch from main: `git fetch origin main && git checkout -B claude/upbeat-gates-mkbevl origin/main`. Force-push is denied, so push with `git merge -s ours origin/<branch>` first to make a fast-forward. **That makes the next push replace the PR content with your tree: make sure unmerged work is in your tree.**
- Commit trailers: Co-Authored-By and Claude-Session lines (see session reminder). PR bodies end with the generated-with line.
- GitHub: `gh api` REST only (GraphQL porcelain like `gh pr` fails); the GitHub MCP tools are retired.
- Never `sleep` in Bash waiting; use `until` loops with run_in_background, and never pipe long test output through `tail` (buffers).
- `pkill -f name` kills your own shell if the command line contains the name. Use a script file.
- Screenshots: Playwright is preinstalled; scripts used `/…/scratchpad/shot.js` (modes mid, draw, big, watch, menu). Recreate if lost.
- Before a PR that touches the table, cards or a screen, run [[Polish Checklist]].
- Always bump `sw.js` CACHE and tell Raghav to reload once after a deploy.
- Run `node test/engine-smoke.js 20` and `node test/online-rooms.js` (about 3 min, run in background) before a PR; `npm run test:online` adds `relay.js` and `room-signin.js` (for the relay-only join, `npm i node-turn` in the scratchpad and pass `TURN_MODULE=<scratchpad>/node_modules/node-turn`). Table or screen-reader changes: `node test/a11y-table.js`. Saving or resuming a game on the phone, quitting, ranked losses: `node test/local-resume.js` (about 40 s). Computer-player changes: `node test/bot-eval.js 1600 <level> <level> '<paramsA>' '<paramsB>'` and read the decisive % and the extra-deck line. If accounts, settings or the shop changed: `node test/accounts-ui.js` (about 30 s) and `node test/server-sql.js` (needs Postgres 16 in the container; runs it as the postgres user on a throwaway folder). After a schema change is run on the live project: `node test/live-server.js <email> <code>` with a code sent to the game's Gmail (Raghav reads it out); it deletes its test account.
- A new test on random deals (most engine tests set a few cards and deal the rest at random): run its scenario a few hundred times before pushing, not once. The publish workflow runs the tests on main and skips the deploy on any failure (#39's test failed 1 time in 25 and held back the site).
- Usage counts (`js/metrics.js`, new moments to count, the Settings switch): `node test/metrics.js` (about 1 min, fakes the server) and `node test/server-sql.js`. A new count name goes in three places: `js/metrics.js` callers, the list in `log_usage` (a new migration) and `NAMES` in `test/metrics.js`.
- After a visible change, refresh the Claude preview (Open Items 8): `node tools/build-preview.js <scratchpad>/preview`, then publish `index.html` to https://claude.ai/artifact/3GCRtJhYkp8ArtqYMycgYF with the folder's other files as supporting files.
- Store builds need **Node 24+** (Capacitor 9). Here, a Node 24 binary can come from npm (`npm i node-linux-x64@24` in the scratchpad) and the Android SDK from dl.google.com (`./gradlew bundleRelease` builds the unsigned bundle). Signing and uploading stay with Raghav.
- Store kit: `npm run store:kit` (screenshots, icons, texts, `START HERE.html`); send `store-kit/Limpa store kit.zip` with SendUserFile.
- New site files (js, css, fonts, pages) go in three lists: `sw.js` FILES, `.github/workflows/pages.yml` copy step, `tools/build-www.js` FILES.
- `privacy.html` and `terms.html` are read inside the app (Settings > About) by taking their `<main>`; keep links between them as plain `privacy.html`/`terms.html` (the app turns them into in-app buttons) and keep the support email as the `data-support-email` span.
- When the app starts collecting something new, change `privacy.html` (version and date), `docs/store/privacy-answers.md` and the store forms together.

## Release checklist (each store upload)
1. `main` has everything: the last PR is merged and the site serves its `sw.js` CACHE (`curl https://raghavsamodia1.github.io/limpa/sw.js`).
2. Tests: `npm test`, `node test/engine-smoke.js 20`, `npm run test:online`, `node test/local-resume.js`, `node test/accounts-ui.js`, and `npm run test:store` (builds `www/`, the folder the store apps are made from, and plays a game against Expert and one against Smart on it with the real config: no page errors, no missing files).
3. Server: `curl <supabaseUrl>/auth/v1/health -H "apikey: <key>"` answers 200 (a free project pauses after a week with no traffic; wake it in the Supabase dashboard).
4. Store kit: `npm run store:kit`, then send `store-kit/Limpa store kit.zip`; its `START HERE.html` is the upload guide.
5. A later version (not the first upload): bump `LIMPA_VERSION` in `js/config.js`, `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` in the Xcode project and `versionName`/`versionCode` in `android/app/build.gradle`.
6. On the Mac: `git pull`, `npm install`, `npm run cap:ios` / `npm run cap:android` (they copy `www/` into the apps), then archive, upload, submit.
