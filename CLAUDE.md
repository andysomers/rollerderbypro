# rollerderbypro

Django REST backend + Angular frontend. Read README.md only if you need deployment or Keycloak details.

## Layout
- `backend/apps/{authentication,courses,learning,stats,users}`: each app has `models.py`, `serializers.py`, `views.py`, `urls.py`, `tests*.py`. Settings in `backend/config/settings/` (`dev` uses SQLite).
- `frontend/src/app/{components,services,models,pipes,directives,interceptors,tools}`: Angular, specs sit next to the code (`*.spec.ts`).
- `whatsnew.md`: user-facing changelog.
- `ROADMAP.md`: planned work.
- `manage.py purge_planning_contacts`: removes officials' emails after the retention weeks (planning). The app runs it itself daily from a background thread started in each gunicorn worker (`PLANNING_SCHEDULER=off` disables it); listing events also runs it hourly.
- `frontend/src/app/components/planning*`: planning screens (events, games, charters, rosters); service `planning.service.ts`.
- `backend/apps/planning`: game and officials planning (separate from live tracking; scopes `planning-read/write` for league managers).

## Scripts (prefer these over raw commands)
All in `scripts/`; they print a one-line summary on success and only the failures otherwise (`VERBOSE=1` streams everything, failures also point to a full log file).
They are bash scripts. On a Windows PC use Git Bash (in PowerShell, plain `bash` is WSL and fails: `& "C:\Program Files\Git\bin\bash.exe" scripts/app.sh status`). Where Python or Node 22+ is missing, they run in Docker by themselves.
- `scripts/test-backend.sh [app ...|dotted.test.label] [--coverage] [-- extra manage.py args]`: backend tests (whole suite runs with `--parallel`), e.g. `scripts/test-backend.sh courses`.
- `scripts/test-frontend.sh [src/app/path/x.spec.ts ...] [--coverage]`: Vitest, runs `npm ci` when `node_modules` is missing.
- `scripts/test-e2e.sh [name-filter ...] [-- playwright args]`: Playwright end-to-end tests (`e2e/`, one scenario per big non-admin feature: live game, courses, rules tests, roster, profile, planning) against the running app on port 8080 (`scripts/app.sh start` first; rebuild with `app.sh start` after changing templates). Signs in as the demo admin, creates its own uniquely named data. Runs in the Playwright Docker image without Node 22+.
- `scripts/lint.sh [--fast] [--fix]`: Ruff (backend, `backend/ruff.toml`), ESLint and a type check (frontend). `--fast` skips the type check (`ng build` incl. templates, plus `tsc` on the specs); `--fix` applies safe autofixes.
- `scripts/check.sh`: pre-push check, lint + backend + frontend suites with coverage.
- `scripts/install-hooks.sh`: enable the git pre-commit hook (`.githooks/pre-commit` runs `lint.sh --fast`); run once per clone.
- `scripts/app.sh start|stop|restart|status|logs|seed|reset --yes`: the local app on port 8080 (docker compose). `reset` deletes all data (`reset --yes --seed` also loads the demo data); `seed` adds fake demo data for three leagues (Home League, Harbour Rollers, Mountain Rollers), each with its own skaters, teams, a finished game with jams and courses with skills; `demo.rosie` (Home + Harbour) and `demo.sam` (all three) belong to several leagues, to try switching leagues. It runs `manage.py seed_demo_data`, is idempotent and never deletes, but only run it on the local PC, not from a cloud session.
- `scripts/merge-main.sh [--from <branch>] [--push]`: merge `origin/main` (or, for a stacked PR, its base branch with `--from`) into the current branch, keeping both sides of `whatsnew.md` conflicts.
- `scripts/setup-cloud.sh`: one-time setup in a cloud session (backend requirements without `mysqlclient`, `npm ci`); afterwards `test-backend.sh`, `test-frontend.sh` and `lint.sh` run on the host and don't try Docker.
- `scripts/makemigrations.sh [app] [-n name | --check --dry-run]`: create migrations without MySQL (uses the SQLite `test` trick).
- `scripts/deps-check.sh [--apply]`: list outdated pip/npm packages (safe vs major); `--apply` runs `npm update` (in-range only).

## Running tests
- In cloud sessions without Python or Docker, `scripts/check.sh` fails on the backend half; run the frontend half and say so in the PR.
- Backend needs `pip install -r requirements.txt -r requirements-dev.txt` (from `backend/`); frontend needs `npm ci` (from `frontend/`). The scripts above wrap `DJANGO_SETTINGS_MODULE=config.settings.dev python manage.py test --parallel` and `npm run test:coverage` / `npx ng test --watch=false --include=...`.
- In a cloud session `pip install -r requirements.txt` fails on `mysqlclient` (no MySQL headers); dev uses SQLite, so install the file without that line, then `DJANGO_SETTINGS_MODULE=config.settings.dev python3 manage.py test apps.<app>` works.
- While iterating, run only the affected tests. Run `scripts/check.sh` once before pushing.
- A new scope must be added to the role sets in `apps/authentication/tests.py` and to `frontend/src/app/models/scope.ts`; run `apps.authentication` too.
- E2E tests (`scripts/test-e2e.sh`) need the stack up and are not part of `check.sh`; CI runs them in a separate `e2e` job only on pushes to main and manual runs, not on pull requests (compose stack, then `scripts/test-e2e.sh`); new scripts must be committed executable (`git update-index --chmod=+x`). Select elements by visible text, `.field` labels or `data-testid` (add one to a template where the markup is fragile); rapid clicks (score +) need an `expect` on the result between clicks. The jam-editor test is a good template for new scenarios. Planning scenarios are in `e2e/tests/planning-*.spec.ts` (crew grid, generate-crews wizard, building crews from applications); they were written without running them in a cloud session, so run `scripts/test-e2e.sh planning` locally after changing the wizard.
- In a cloud session run `scripts/setup-cloud.sh` once; then `scripts/test-backend.sh` uses the host Python instead of hanging on Docker (the courses app takes ~2.5 minutes, run it in the background and poll the log).
- `makemigrations` with `config.settings.dev` needs MySQL (SQLite is only used when `test` is in `sys.argv`): use `scripts/makemigrations.sh`, which fakes that.
- Cloud sessions: `pip install -r <requirements without the mysqlclient line> -r requirements-dev.txt` works; `manage.py test --parallel` can crash with "cannot pickle 'traceback'" when a test errors, rerun without `--parallel` to see the error.
- A `pip install ... &` started in the background is lost when the Bash call ends: run it in the foreground (with a long timeout).
- To try changes in the app, use the owner's local copy on port 8080, not a separate test copy.

## Conventions
- Formatting is compact on purpose (the 80-column style is too spread out): long lines up to 140 columns, several conditions or attributes on one line. `frontend/.prettierrc.json` has these settings; run `npx prettier --write <files>` on files an Angular schematic (`ng generate @angular/core:...`) rewrote, which otherwise reformats them to 80 columns. There is no formatter check in lint.
- Change detection uses Zone.js (`provideZoneChangeDetection()` in `frontend/src/app/app.config.ts`): components set fields from timers and HTTP callbacks. Angular 21+ is zoneless without it, and Angular's own standalone migration drops it; the specs set up Zone.js themselves, so only `app.config.spec.ts` notices. Keep it.
- `@for` loops track by a stable key (`track item.id`, or `track $index` for lists without one), not by the item itself: the state objects are rebuilt on every change, so `track item` re-creates every row and logs NG0956 in the console.
- Lint must pass (CI runs it) with no baseline: fix findings rather than suppressing them. A rule is switched off only deliberately, with the reason next to it in `frontend/eslint.config.mjs` / `backend/ruff.toml`.
- Start new work on a fresh branch from `main` and open a PR to `main`. Follow-ups on the same feature go on the existing branch/PR.
- `whatsnew.md`: add an entry only for functional changes (not dependency updates or tests), under a `## YYYY-MM-DD` heading for the merge date, newest first. When merging main, keep both entries on conflicts.
- Tests are functional (user-facing behaviour). Don't add separate tests for helpers already covered.
- If a test uncovers a bug, don't write a test that locks it in. Report it (files and lines) in the PR and ask before fixing.
- Dependencies: apply safe patch/minor updates; hold off on major upgrades unless asked.

## Feature design
- Spar before building: for a new feature, propose the approach first and wait for approval. Read the real models and any shared sheets/files before proposing a schema. Keep open decisions open until Andy answers them.
- Keep a new feature area separate from existing ones: own Django app, own API prefix, own Angular area, same domain, new tables only. Links to existing records (leagues, teams, skaters, games) are nullable with `on_delete=SET_NULL`, with the needed names/numbers copied alongside as snapshots, so existing data and old tracked games never break.
- No LLM/AI calls on people's data (officials, skaters, etc.): they have not consented to AI use of their data. Parsing and matching must be algorithmic.
- Minimise personal data: don't store legal names or phone numbers. Email addresses are temporary and deleted a set number of weeks after the event, together with parsed CV data (keep only the CV link).
- Google Sheets: public links only (the tab list comes from the `/htmlview` page, the rows from `gviz/tq?tqx=out:csv&gid=`; see `backend/apps/planning/sheets.py`), read via the `docs.google.com` gviz CSV endpoint; when it answers 500, and for the IGRF (struck-through names = not skating), the tab's `htmlview/sheet?gid=` page is parsed instead (the xlsx export redirects to a host cloud containers can't reach). Match columns by header name (trimmed, case-insensitive, alias list), never by position. Tolerate private or unrecognised sheets with a clear "needs manual review" state.

## Review before handing over
- Before asking for a review of a PR, run the `code-review` skill on it and fix or report what it finds.

## Keep this file current
- When work hits a surprise (a tool quirk, a wrong command, a missing step), add a one-line note about it to the matching section of this file in the same PR, so the next thread doesn't repeat it.
