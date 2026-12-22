# Repbook

A static workout logger. Run `python -m http.server 8000` in this folder and visit `http://localhost:8000/`. No build step or backend is needed.

## Local repositories

The framework is a separate repository in `../pwa-framework`. Repbook pins a commit of that repository in the `framework/` submodule. The current checkout uses the local sibling as its framework remote. The tracked relative URL resolves against the tracker clone source, so clone from the local tracker while the framework is unpublished.

For a trusted local copy, run the following from the directory containing both repositories. The file transport setting applies only to this command.

```sh
git -c protocol.file.allow=always clone --recurse-submodules ./workout_tracker ./tracker-copy
```

Avoid running `git submodule sync` in the original checkout while its origin is GitHub and the framework is local. It would replace the configured local source. Before publishing, publish the framework commit first, verify the submodule URL, and include the submodule in the Pages checkout. Neither repository needs a server at runtime beyond static file hosting.

## Update the framework

Make and commit shared changes in the sibling repository. From the tracker, fetch and pin the new commit, regenerate the offline manifest, and test before committing the updated pointer.

```sh
git -C framework fetch origin
git -C framework switch --detach origin/main
node framework/kit.mjs sync
node framework/kit.mjs check
node tests/smoke.cjs
git add framework pwa-release.js
```

To start another project, run `node ../pwa-framework/kit.mjs create ../my-notes`. The starter is copied only once. See [framework documentation](framework/README.md) for details.

## Overrides

- **Storage** is selected in pwa.config.js. The default local adapter uses the original repbook:v1 key scoped to the site path. Replace it with `PWA.storage.indexedDB('repbook')`, `PWA.storage.memory()` or an object providing asynchronous get, set and remove methods for string values. Repbook owns JSON serialization and queues writes. Export a backup before changing adapters and restore it afterward. Changing adapters does not migrate data.
- **Service worker** behavior belongs to sw.js. Change the caching strategy, specify excludedPaths or handleFetch, or replace the entire file. Registration is explicit in pwa.config.js. If the filename changes, also set worker in pwa.json. A custom worker can use the generated release manifest or handle its own updates.
- **Releases** require `node framework/kit.mjs sync` after changing offline assets, the worker or the submodule. List extra assets in pwa.json. The command writes only pwa-release.js. Commit this file alongside app changes. Run `node framework/kit.mjs check` to detect stale releases.

## Install

Open the published HTTPS URL in Safari and choose Share → Add to Home Screen. Launch the installed app online once before training offline. Use the installed app consistently because Safari and the installed app may have separate storage. When an update is ready, tap Reload now.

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
