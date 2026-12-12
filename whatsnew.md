# What's new

## 2026-12-12: Tests for edit and delete buttons

- New backend tests check which edit and delete buttons each person gets for leagues, teams, skaters, games, lines, jams, courses, skills and tests.
- They cover administrators, trainers, bench coaches, skaters, members without a role, trainers from another league, and people who are not signed in.
- Two known gaps are recorded as expected failures: skater and line pages offer a delete button to a trainer from another league, even though the delete itself is refused.
- Backend line coverage goes from about 65% to 72%.

## 2026-12-11: Derby number per league

- You can now set your derby number in your profile, separately for each league you belong to.
- "Update for all tenants" is checked by default, so one change sets the same number everywhere. If your numbers already differ between leagues, it starts unchecked.
- The dashboard shows your derby number for the league you are in.
