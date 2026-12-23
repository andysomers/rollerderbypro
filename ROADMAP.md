# Roadmap

Planned work, newest ideas last. Move items to `whatsnew.md` once they ship.

## Planning (game and officials planning, separate from live tracking)
- [x] `planning` app: events, planned games, charters (up to 20 skaters per team) and per-game rosters, with name/number snapshots and nullable `SET_NULL` links to the stats tables.
- [x] Official pool (referees and NSOs together) and applications per event; several positions per game, never mixing skating and non-skating positions for one official in one game.
- [x] Repeatable import from a public Google master sheet (officials responses, team rosters), reading the gviz CSV endpoint, matching columns by header name and never overwriting manual edits.
- [x] Retention command: email addresses and parsed CV data are removed a configurable number of weeks (default 2) after the event; the CV link stays. Runs from `manage.py purge_planning_contacts` and at most hourly when events are listed; parsed CV data joins it when CV parsing is built.
- [x] Planning screens in Angular (menu entry "Planning"): events, games, charters, rosters.
- [ ] Algorithmic CV parsing of the WFTDA officiating history template (no AI), tolerating header variants, other templates and private sheets.
- [x] Crew proposal engine (rule based: preferences plus CV experience, no conflict-of-interest checks): the "Generate crews" wizard (options, preview per game, totals with the three-in-a-row warning, accept the ticked games), crews built from the officials' choices (first choices before second, experience first, heads HR/HNSO chosen by hand, 1.5 crews with shared officials, extra OPRs to rotate).
- [ ] Crew proposal: conflict of interest checks and a way to try several proposals side by side (open).
- [ ] Planner grid and info pack generation from a plan (replacing the manual copy of the master sheet).
- [ ] Start a live session from a planned game (optional link to a tracked game).
- [x] End-to-end scenarios for planning (`e2e/tests/planning-*.spec.ts`: events, officials, crew grid, generate-crews wizard, building crews from applications); keep adding one when a planning screen gets a new flow.
