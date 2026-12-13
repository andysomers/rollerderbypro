# rollerderbypro

Django REST backend + Angular frontend. Read README.md only if you need deployment or Keycloak details.

## Layout
- `backend/apps/{authentication,courses,learning,stats,users}`: each app has `models.py`, `serializers.py`, `views.py`, `urls.py`, `tests*.py`. Settings in `backend/config/settings/` (`dev` uses SQLite).
- `frontend/src/app/{components,services,models,pipes,directives,interceptors,tools}`: Angular, specs sit next to the code (`*.spec.ts`).
- `whatsnew.md`: user-facing changelog.

## Running tests
- Backend (from `backend/`): `DJANGO_SETTINGS_MODULE=config.settings.dev python manage.py test --parallel` (needs `pip install -r requirements.txt -r requirements-dev.txt`). One module or test: `python manage.py test apps.courses.tests.SomeTestCase.test_name`.
- Frontend (from `frontend/`, run `npm ci` first): `npm run test:coverage` for the full suite with coverage. One file: `npx ng test --watch=false --include='src/app/path/to/file.spec.ts'`.
- While iterating, run only the affected tests. Run the full backend and frontend suites once before pushing. Keep test output short (tail or grep failures).
- To try changes in the app, use Andy's local copy on port 8080, not a separate test copy.

## Conventions
- Start new work on a fresh branch from `main` and open a PR to `main`. Follow-ups on the same feature go on the existing branch/PR.
- `whatsnew.md`: add an entry only for functional changes (not dependency updates or tests), under a `## YYYY-MM-DD` heading for the merge date, newest first. When merging main, keep both entries on conflicts.
- Tests are functional (user-facing behaviour). Don't add separate tests for helpers already covered.
- If a test uncovers a bug, don't write a test that locks it in. Report it (files and lines) in the PR and ask before fixing.
- Dependencies: apply safe patch/minor updates; hold off on major upgrades unless asked.
