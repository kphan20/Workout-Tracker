# Repbook

A static workout logger. Run `python -m http.server 8000` in this folder and visit `http://localhost:8000/`. No build step or backend is needed.

## Reuse the PWA kit

From this repository with Node 20, create a sibling app in a new folder.

```sh
node kit.mjs create ../my-notes
```

The new folder is a standalone static Notes app with no workout code. Customize the name in index.html and manifest.webmanifest, replace the placeholder icons, and edit app.js and style.css. Set theme overrides in style.css after pwa.css. Each app needs its own URL path. Keep the ID in pwa.json and the storage key stable after launch.

### Roll out changes

Edit pwa.css, pwa.js or pwa-worker.js in this repository. From here, list each local checkout you want to update. Include the dot to update Repbook too.

```sh
node kit.mjs check . ../my-notes ../another-app
node kit.mjs sync . ../my-notes ../another-app
node kit.mjs check . ../my-notes ../another-app
```

Check prints files that would change and returns a nonzero exit code for changes or conflicts. Sync checks all destinations first. It updates shared JS and CSS, generates sw.js and records managed file hashes in each child's pwa-lock.json. Commit the lock file with each app. If sync detects a hand edit to a managed file, move it to app code or the shared source and restore the managed file from version control before retrying. Run sync for an individual app after local changes too.

Review, test and publish each changed repository. Sync does not push or deploy. Each installed app gets the update from its own host. Existing apps continue working with their last published kit until you update them.

| Files | Ownership |
| --- | --- |
| pwa.css, pwa.js | Shared theme, components, navigation, storage key helper, notifications and worker registration |
| pwa-worker.js | Shared offline logic embedded in each generated sw.js |
| starter/ | Starting files copied only when creating a new app |
| index.html, manifest.webmanifest, icons, app.js, style.css, pwa.json | Owned by each app, preserved during sync |

Keep the nav, main, aside and #toast elements in the shell. Use PWA.navigation with an array of tab IDs, PWA.toast for short messages and PWA.storageKey for path-scoped local storage. Changes to the starter HTML or manifest only affect new projects. Document any markup requirements for existing apps when making a breaking kit change.

Run `node tests/kit.cjs` to test propagation and conflict detection in temporary projects.

## Publish and install

Push the project to GitHub and configure Pages to serve the root of main over HTTPS. Open the published URL in Safari and use Share -> Add to Home Screen. Launch the installed app online once before training offline. Use the installed app consistently, as Safari and the installed app may have separate storage.

## Updates

Run `node kit.mjs sync` before publishing. This regenerates sw.js with a content-based cache version. List additional offline files in pwa.json. Run `node kit.mjs check` to detect stale output. Push the changes together. On launch or return to the foreground, the browser checks the worker. Once the new files are cached, tap Reload now to activate them. With all app windows closed, the waiting worker can activate automatically. Keep the local storage key stable across releases and migrate the data if the schema changes.

## Data

The app saves each edit in browser localStorage, scoped by site and path. No workout data is sent to a server. Clearing site data, device storage eviction or changing the site URL can make records unavailable. Other scripts on the same origin can access localStorage. Export JSON backups regularly from Settings and keep them private. Restoring replaces the entire local dataset, including the current workout.

Edit routines, timed and exercises near the top of app.js to change the defaults. Exercise names link history across workouts. Time, rest and tempo are in seconds. RIR means reps in reserve. Each chart point represents the highest value for the selected metric in one workout. Weight charts convert to the current unit.

## Browser checks

With Playwright available to Node and Chrome installed, run `node tests/smoke.cjs` from the project root. The test starts its own loopback server, uses a disposable browser context and simulates a new worker version.

## Past and planned workouts

Choose **Log past workout** to enter a session for today or a previous date. Duration is optional. Older sessions are placed at local noon on the chosen date and appear in chronological order on charts.

Choose **Plan workout** to schedule a single session for today or later. Add exercises and any target values. Save the plan to see it on the Workout screen. Expand it to edit or delete it. Starting a plan copies the targets into the workout so you can adjust them to match what you did. Discarding that session preserves the plan. Finishing it removes the plan and records the actual session in history.

Only completed workouts contribute to progress. New sets start with zero seconds for each tempo phase.

## Correct a finished workout

In History, expand the workout and choose **Edit workout**. Change the date, duration, name, exercises or sets. **Save** updates the original entry and recalculates progress. **Cancel edits** keeps the original. A draft survives a reload and is separate from any workout in progress.
