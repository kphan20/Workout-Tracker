# Repbook

A static workout logger that runs offline. No backend is needed.

## Test and deploy

Install Git, Node.js 20 or newer with npm, and Google Chrome. GitHub Actions uses Node.js 22. [Clone with the framework](#clone-with-the-framework) and run the following from the tracker directory.

```sh
npm ci
npm test
```

Run `npm ci` once per checkout and again when the lockfile changes. It installs the pinned Playwright dependency locally. No global Playwright installation or `NODE_PATH` setting is needed.

| Command | What it does |
| --- | --- |
| `npm run build` | Generates and checks the offline manifest. |
| `npm run dev` | Builds and serves the app at [127.0.0.1:8000](http://127.0.0.1:8000/). Set `PORT` to change ports. |
| `npm run test:framework` | Runs shared framework tests and verifies mobile layout and offline reloads. |
| `npm run test:app` | Runs Repbook's app, automation and browser tests. |
| `npm test` | Generates and checks the offline manifest, runs the tracker and framework tests, then starts a temporary local server for Chrome. Covers migrations, storage, offline updates, logging, reordering and progress. |
| `npm run deploy -- --dry-run` | Previews the push of the current commit to `origin/main` without publishing. Uncommitted files are excluded. |
| `npm run deploy` | Pushes the current commit from the checked-out branch to `origin/main`. A new commit there triggers the Pages workflow. |
| `npm run test:live` | Prints the cache version and tests the [live site](https://kphan20.github.io/Workout-Tracker/) in disposable Chrome profiles. Covers migrations, rollback, restore, offline reloads, reordering and Progress. The URL comes from the GitHub origin unless you set `PWA_LIVE_URL`. |
| `npm run setup:github -- OWNER/REPO --publish` | One-time repository setup and publication. Requires GitHub CLI and administrator access. |

### Publishing a change

1. Run `npm test` and review `git status`. Stage the intended files and commit them. Leave the generated `pwa-release.js` and `node_modules/` ignored.
2. Run `npm run deploy -- --dry-run` to check the destination. Run `npm run deploy` to push. The command requires a clean working tree and GitHub write access. It never stages files, creates commits, force-pushes or publishes the framework repository. If the framework pin changed, publish that framework commit first.
3. Wait for both jobs in [Publish Repbook](https://github.com/kphan20/Workout-Tracker/actions/workflows/pages.yml) to succeed. The deploy command returns after the Git push. GitHub Actions runs `npm test` before publishing. An up-to-date push does not trigger a build.
4. Run `npm run test:live`. It tests the version currently served, which may differ from your checkout. Compare its printed version with the version in your generated `pwa-release.js` when verifying a specific release.

Restart `npm run dev` after editing offline assets to regenerate the release and refresh the file list. The existing kit sync and check commands, `node tests/smoke.cjs`, `node tests/smoke.cjs --live` and `node scripts/deploy.mjs` remain available.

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

The tracker already points to `https://github.com/kphan20/Workout-Tracker.git`. Change that origin before pushing if you use another URL. The final sync applies the framework URL from .gitmodules to the local checkout. For a different framework repository, update .gitmodules, both workflow checkout targets and the comparison link in .github/scripts/framework-update.mjs.

After pushing both workflows to main, you can automate the GitHub settings with `npm run setup:github -- OWNER/REPO --publish`. Use the exact app repository name. This authorizes Actions to create and approve PRs, switches Pages to Actions, sets PAGES_ENABLED and requests a deployment. The manual settings below remain available. Repbook is already configured.

### Reviewing updates

[Propose framework update](.github/workflows/framework-update.yml) checks the framework's main branch at 00:23, 06:23, 12:23 and 18:23 UTC. Use **Actions → Propose framework update → Run workflow** on the default branch to check immediately. An up-to-date tracker exits without a PR. GitHub can delay scheduled runs.

On a newer descendant commit, a read-only job regenerates the manifest, checks the release, runs automation tests and exercises the app in Chrome. A separate job proposes only the tested submodule commit in a draft PR. Review the framework diff and test run, mark the PR ready, then merge manually. A failed test or diverged history stops the update. There is no automatic merge.

Only one framework proposal is open at a time. A newer release waits until you merge or close the open PR. Closing declines that particular commit. Reopen the original PR to reconsider it. Re-run the workflow if access or permissions prevented creation. The workflow preserves existing branch edits.

### Optional Pages deployment

Select **Settings → Pages → Source → GitHub Actions**, then set a repository Actions **variable** named `PAGES_ENABLED` to `true`. Run **Actions → Publish Repbook** once for the first deployment. Subsequent pushes to main, including manual PR merges, run [Publish Repbook](.github/workflows/pages.yml). It checks out the exact reviewed framework commit, repeats the checks, and publishes just the static files from pwa.json plus the worker and release manifest. The browser receives the normal service worker update after deployment. Client-side framework files are visible to site visitors even if the source repository is private.

Run `node --test tests/framework-update.test.mjs` locally to exercise the proposal logic without GitHub access. The browser suite requires Chrome and Playwright.

## Clone with the framework

Repbook pins a commit of [pwa-framework](https://github.com/kphan20/pwa-framework) in the `framework/` submodule. The absolute URL in .gitmodules keeps the same framework source when you fork the tracker.

```sh
git clone --recurse-submodules https://github.com/kphan20/Workout-Tracker.git
cd Workout-Tracker
```

For an existing checkout, run `git submodule sync -- framework` followed by `git submodule update --init framework`.

## Update the framework manually

Commit and push shared changes in the framework repository. From the tracker, fetch and pin the new commit, regenerate the offline manifest, and test before committing the updated pointer.

```sh
git -C framework fetch origin
git -C framework switch --detach origin/main
npm test
git add framework
```

To start another project, run `npm run create -- ../my-notes` from the standalone framework checkout. The starter is copied once. Shared command implementations update through the framework pin. See [framework documentation](framework/README.md) for details.

## Overrides

- **Storage** is selected in pwa.config.js. The `createRepbookStorage()` factory passes two adapters to `repbookDatabase`. The `database` adapter handles current data in IndexedDB. The `legacy` adapter reads v1 and v2 localStorage snapshots for migration and backup downloads. Repbook also accepts a string adapter such as `PWA.storage.memory()` or `PWA.storage.indexedDB('custom')`. String adapters use the path-scoped `repbook:v3` key and look for v2 and v1 in that adapter. Export a backup before switching adapters and restore it afterward.
- **Service worker** behavior belongs to sw.js. Change the caching strategy, specify excludedPaths or handleFetch, or replace the entire file. Registration is explicit in pwa.config.js. If the filename changes, also set worker in pwa.json. A custom worker can use the generated release manifest or handle its own updates.
- **Releases** are generated by GitHub Actions. Push app changes to main or merge a framework PR. Both the candidate check and the Pages build run `node framework/kit.mjs sync` and `check` before testing. Pages includes the generated pwa-release.js in the deployed site. Git ignores it. List any added offline assets in pwa.json. To test offline changes locally, rerun `node framework/kit.mjs sync` after editing assets, the worker or the submodule.

## Install

Open the published HTTPS URL in Safari and choose Share → Add to Home Screen. Launch the installed app online once before training offline. Use the installed app consistently because Safari and the installed app may have separate storage. When an update is ready, tap Reload now.

## Data

The app saves edits in IndexedDB on this device. The database name includes the site path. Other scripts on the same origin can access browser storage. No workout data is sent to a server. Clearing site data, device storage eviction or changing the site URL can make records unavailable. Export JSON backups regularly from Settings and keep them private. Restoring replaces the entire local dataset, including the current workout.

Repbook declares its schema in database.js and uses the framework's portable transactions. The default in pwa.config.js is `PWA.storage.indexedDB(name, repbookSchema)`. For a small JSON-backed database use `PWA.storage.local(name, repbookSchema)`. For a disposable session use `PWA.storage.memory(name, repbookSchema)`. Keep the separate legacy reader for v1 and v2 recovery. Each backend has its own data. Switching backends does not copy existing v3 records. Export the current backup before switching and restore it in the new backend.

Repbook stores custom exercises in `exercises`, finished sessions in `workouts`, scheduled sessions in `plans`, active sessions and history edits in `drafts`, and settings, record order and a revision counter in `meta`. Each session keeps its exercises and sets in order. Typing updates the changed draft and revision. A stale tab cannot overwrite a newer revision. Reload before continuing if another window changed the database.

Built-in exercises and routine membership are defined in exercise-store.js. Keep their IDs stable across releases, including when renaming or reordering exercises. Time, rest and tempo are in seconds. RIR means reps in reserve. Each chart point represents the highest value for the selected metric in one workout. Weight charts convert to the current unit.

## Logging sets

**Add set** copies the last set of the current exercise, including notes. Edit the new set independently. Expand **Previous workout** under an exercise to see its sets from the most recent earlier session in the original units. The first set stays blank when you add a new exercise. The dropdown is hidden when there is no earlier session.

## Custom exercises

In **Exercise library**, tap a custom exercise. During a workout, choose **Add exercise** and tap **Edit** beside its name. Built-in exercises are read-only.

- **Save changes** corrects a name everywhere. Custom exercises use permanent UUIDs. All names, including built-ins and archived exercises, must be unique after trimming, collapsing whitespace and ignoring case. UUID collisions are rejected. Tracking type can change only while all results are blank.
- **Archive exercise** hides it from the active library. Existing plans, workouts and progress remain intact. Choose **Archived** in the library and select the exercise to restore it.
- **Transfer data** moves every reference to another active exercise of the same tracking type, or to a new exercise. Review the counts before confirming. They include draft copies as well as saved sessions. When the two exercises occur in one session their sets are combined in the original order. Export a backup first if you might need to undo this.
- **Delete exercise** appears only for custom exercises with no references in history, plans, active sessions or history edits. Transferring keeps the source entry until you decide to delete it. Deletion releases its name.

## Progress

Choose **Exercise** or **Muscle group** on the Progress screen. The date range applies to both views for the current session. **All time** shows your personal best. Other ranges show your best within that period. **1 week** includes today and the previous six local dates. **1 month** and **1 year** start on the matching calendar date, or the last day of that month when needed. **Year to date** starts on January 1. Repbook uses the workout's local start date.

Select a muscle to see completed workouts, primary and secondary set counts, and a breakdown by exercise. Each matching set counts once for that muscle, including repeated exercises. A set can contribute to multiple muscles, so adding counts across muscles can double-count work. Tap an exercise to open its reps or time chart for the same period. Expand a workout to see the matching sets and notes.

Muscle reports use the current exercise definitions, including archived exercises. Assigning muscles to a custom exercise includes its earlier sessions in the report. Plans and unsaved edits are excluded.

## Muscle group definitions

Open **Exercise library** and select a built-in exercise to see its typical primary and secondary muscles. These are defaults for common variations. For a different emphasis, create a custom variation with a distinct name.

When creating or editing a custom exercise, expand **Primary muscles** or **Secondary muscles**. Tap a muscle to select it, tap again to remove it, or select it in the other list to move it. Both lists are optional. Exercises from older backups start unassigned. Editing these labels changes the exercise definition for all sessions without modifying the sets. When transferring to a new exercise, the form starts with the source exercise's selections.

The offline catalog in `muscle-groups.js` exposes `MuscleGroups.all` for display, `MuscleGroups.find('front-delts')` for lookup and `MuscleGroups.has(id)` for validation. Each group has a permanent ID, a display name and a region. Use IDs for exercise references. Names and regions can change without breaking those references. The catalog ships with the app and requires no database or backup changes.

## Database upgrade

The synthetic backups in `tests/fixtures` document the historical formats. Keep them frozen when the current model changes. Version 1 uses exercise names and includes a deleted exercise. Version 2 uses exercise IDs and array indexes for plan and history drafts. The browser suite loads each file in an isolated profile, checks migration and reloads offline. Run `node tests/frozen.cjs https://kphan20.github.io/Workout-Tracker/` to repeat those checks against Pages with Playwright and Chrome. The fixtures stay out of the published site.

Before updating, export a backup and close other copies of Repbook. On first launch in each installation, Repbook reads the path-scoped v2 localStorage snapshot, or v1 if v2 is absent. An invalid v2 stops the migration. Version 1 names and tracking types map to stable exercise IDs. Deleted exercises return as archived entries and conflicting names receive numbered suffixes. Check the library after upgrading.

Repbook assigns UUIDs to workouts and plans and resolves draft references before splitting the records. It reads back and verifies the converted records in the same transaction. If migration fails, Repbook stops before accepting edits and offers any readable original for download. Reload to retry. After a successful migration, only IndexedDB receives updates. The unchanged localStorage snapshots remain available under **Settings → Download pre-migration backup**. These snapshots exclude later changes. Use **Export backup** for current data. New exports use version 3 and the app accepts versions 1, 2 and 3.

## Browser checks

Run `node --test tests/exercises.test.cjs` for just the exercise migration, identity, validation and transfer tests. Use `npm test` for the full suite.

## Past and planned workouts

When a workout has multiple exercises, tap the up or down arrow beside an exercise to move it with all its sets and notes. This works in plans, active workouts, past entries and history edits. Changing the order while running a plan leaves the saved plan intact until you finish. Canceling a history edit preserves the original order.

Choose **Log past workout** to enter a session for today or a previous date. Duration is optional. Older sessions are placed at local noon on the chosen date and appear in chronological order on charts.

Choose **Plan workout** to schedule a single session for today or later. Add exercises and any target values. Save the plan to see it on the Workout screen. Expand it to edit or delete it. Starting a plan copies the targets into the workout so you can adjust them to match what you did. Discarding that session preserves the plan. Finishing it removes the plan and records the actual session in history.

Only completed workouts contribute to progress. New sets start with zero seconds for each tempo phase.

## Correct a finished workout

In History, expand the workout and choose **Edit workout**. Change the date, duration, name, exercises or sets. **Save** updates the original entry and recalculates progress. **Cancel edits** keeps the original. A draft survives a reload and is separate from any workout in progress.
