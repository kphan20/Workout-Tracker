# Working guidelines

## Reusable practices

- Check the working tree before editing. Preserve unrelated changes.
- Search for relevant symbols, callers and tests first. Read surrounding code as needed and avoid rereading unchanged files.
- Prefer existing scripts and conventions. Keep changes focused on the requested behavior.
- Keep search results and successful test output brief. Preserve exit codes and inspect full diagnostics when a check fails.
- For behavior changes, add or update tests. Run focused checks while iterating and broader checks when shared behavior may be affected.
- Review the final diff. Summarize what changed, what you verified and any remaining uncertainty.

## Repbook

- Start in `app.js` for workouts, plans, history and Progress. Search for `exerciseProgress` or `muscleProgress` for the two Progress views.
- Use `exercise-store.js` for exercise identity, validation and backup migration, `muscle-groups.js` for the muscle catalog and `database.js` for persisted records and transactions. Keep exercise and muscle IDs stable.
- Preserve historical backups in `tests/fixtures/`. Add new examples separately. See the README's Database upgrade section for compatibility rules.
- Keep `pwa.json` in sync with offline assets. Use `npm run build` to generate and verify `pwa-release.js`. Leave it untracked. Use `npm run dev` for a local preview.
- Treat `framework/` as a pinned Git submodule. Check app configuration in `pwa.config.js` before changing shared behavior.
- Shared command implementations live in `framework/scripts/`. Keep app-specific scenarios in `tests/smoke.cjs` and its helpers. Update the framework starter and Repbook package scripts together when adding command names.
- Use `node --test tests/exercises.test.cjs` for focused exercise checks, `npm run test:app` or `npm run test:framework` for a single suite, and `npm test` for full local validation. Use `npm run test:live` against the published site and `npm run deploy -- --dry-run` to preview a push. See the README for setup and publishing.
