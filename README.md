# Repbook

A static workout logger. Run `python -m http.server 8000` in this folder and visit `http://localhost:8000/`. No build step or backend is needed.

## Semi-automatic updates with GitHub Actions

Both workflows live in the tracker. The framework repository needs no workflow, webhook or permission to write to the tracker. The default setup assumes two repositories under the same owner, a framework named **pwa-framework**, and **main** as the default branch of both.

### First publish

1. Create empty repositories on GitHub. Push the sibling framework first so the tracked commit exists before the tracker runs. The example uses the owner already configured in the tracker.
2. In the tracker, go to **Settings → Actions → General → Workflow permissions** and enable **Allow GitHub Actions to create and approve pull requests**. The update job creates drafts and never approves or merges them.
3. For a private framework, add a tracker Actions secret named `FRAMEWORK_READ_TOKEN`. Use a fine-grained token limited to the framework with read access to Contents. No extra token is needed for a public framework.
4. From this tracker directory, after creating the empty repositories, run the following. Skip the first command if the framework already has the correct origin.

```sh
git -C ../pwa-framework remote add origin https://github.com/kphan20/pwa-framework.git
git -C ../pwa-framework push -u origin main
git remote -v
git push -u origin main
git submodule sync -- framework
```

The tracker already points to `https://github.com/kphan20/Workout-Tracker.git`. Change that origin before pushing if you use another URL. The final sync changes this checkout's local submodule remote to the GitHub sibling. For a different framework name update .gitmodules, both workflow checkout targets and the comparison link in .github/scripts/framework-update.mjs.

### Reviewing updates

[Propose framework update](.github/workflows/framework-update.yml) checks the framework's main branch at 00:23, 06:23, 12:23 and 18:23 UTC. Use **Actions → Propose framework update → Run workflow** on the default branch to check immediately. An up-to-date tracker exits without a PR. GitHub can delay scheduled runs.

On a newer descendant commit, a read-only job regenerates the manifest, checks the release, runs automation tests and exercises the app in Chrome. A separate job proposes the tested submodule commit and manifest in a draft PR. Review the framework diff and test run, mark the PR ready, then merge manually. A failed test or diverged history stops the update. There is no automatic merge.

Only one framework proposal is open at a time. A newer release waits until you merge or close the open PR. Closing declines that particular commit. Reopen the original PR to reconsider it. Re-run the workflow if access or permissions prevented creation. The workflow preserves existing branch edits. If the integration changes the release manifest format itself, update the validator and tests manually.

### Optional Pages deployment

Select **Settings → Pages → Source → GitHub Actions**, then set a repository Actions **variable** named `PAGES_ENABLED` to `true`. Run **Actions → Publish Repbook** once for the first deployment. Subsequent pushes to main, including manual PR merges, run [Publish Repbook](.github/workflows/pages.yml). It checks out the exact reviewed framework commit, repeats the checks, and publishes just the static files from pwa.json plus the worker and release manifest. The browser receives the normal service worker update after deployment. Client-side framework files are visible to site visitors even if the source repository is private.

Run `node --test tests/framework-update.test.mjs` locally to exercise the proposal logic without GitHub access. The browser suite requires Chrome and Playwright.

## Local repositories

The framework is a separate repository in `../pwa-framework`. Repbook pins a commit of that repository in the `framework/` submodule. The current checkout uses the local sibling as its framework remote. The tracked relative URL resolves against the tracker clone source, so clone from the local tracker while the framework is unpublished.

For a trusted local copy, run the following from the directory containing both repositories. The file transport setting applies only to this command.

```sh
git -c protocol.file.allow=always clone --recurse-submodules ./workout_tracker ./tracker-copy
```

Avoid running `git submodule sync` in the original checkout while its origin is GitHub and the framework is local. It would replace the configured local source. Before publishing, publish the framework commit first, verify the submodule URL, and include the submodule in the Pages checkout. Neither repository needs a server at runtime beyond static file hosting.

## Update the framework manually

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

Built-in exercises and routine membership are defined in exercise-store.js. Keep their IDs stable across releases, including when renaming or reordering exercises. Time, rest and tempo are in seconds. RIR means reps in reserve. Each chart point represents the highest value for the selected metric in one workout. Weight charts convert to the current unit.

## Custom exercises

In **Exercise library**, tap a custom exercise. During a workout, choose **Add exercise** and tap **Edit** beside its name. Built-in exercises are read-only.

- **Save changes** corrects a name everywhere. Custom exercises use permanent UUIDs. All names, including built-ins and archived exercises, must be unique after trimming, collapsing whitespace and ignoring case. UUID collisions are rejected. Tracking type can change only while all results are blank.
- **Archive exercise** hides it from the active library. Existing plans, workouts and progress remain intact. Choose **Archived** in the library and select the exercise to restore it.
- **Transfer data** moves every reference to another active exercise of the same tracking type, or to a new exercise. Review the counts before confirming. They include draft copies as well as saved sessions. When the two exercises occur in one session their sets are combined in the original order. Export a backup first if you might need to undo this.
- **Delete exercise** appears only for custom exercises with no references in history, plans, active sessions or history edits. Transferring keeps the source entry until you decide to delete it. Deletion releases its name.

## Database upgrade

On first launch with version 1 data, Repbook builds and validates a separate version 2 database on that device. It maps exact legacy names and tracking types to stable IDs, recovers previously deleted exercises as archived entries, and adds numbered suffixes to distinguish names that would now collide. It does not merge these histories automatically. Check the library after upgrading.

The original remains available in **Settings → Download pre-migration backup**. If storage is full or migration fails, the app stops before accepting edits and offers the original data for download. Both copies are local, so export a file before clearing browser storage. Version 1 backup files can still be restored. Version 2 imports reject duplicate IDs, duplicate normalized names and missing exercise references before replacement.

## Browser checks

Run `node --test tests/exercises.test.cjs` for migration, identity, validation and transfer tests. With Playwright available to Node and Chrome installed, run `node tests/smoke.cjs` from the project root. The test starts its own loopback server, uses a disposable browser context and simulates a new worker version.

## Past and planned workouts

Choose **Log past workout** to enter a session for today or a previous date. Duration is optional. Older sessions are placed at local noon on the chosen date and appear in chronological order on charts.

Choose **Plan workout** to schedule a single session for today or later. Add exercises and any target values. Save the plan to see it on the Workout screen. Expand it to edit or delete it. Starting a plan copies the targets into the workout so you can adjust them to match what you did. Discarding that session preserves the plan. Finishing it removes the plan and records the actual session in history.

Only completed workouts contribute to progress. New sets start with zero seconds for each tempo phase.

## Correct a finished workout

In History, expand the workout and choose **Edit workout**. Change the date, duration, name, exercises or sets. **Save** updates the original entry and recalculates progress. **Cancel edits** keeps the original. A draft survives a reload and is separate from any workout in progress.
