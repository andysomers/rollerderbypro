# What's new

<!-- Newest first. One "## YYYY-MM-DD" heading per merge date, one "### Feature" heading per change under it. Only functionality changes, not dependency updates or tests. -->

## 2026-12-13

### Skill page uses the same pass mark as the rest of the app

- On a course skill's page, a skater now counts as passed from a trainer score of 60, like everywhere else. Before, only a score of 100 showed the star. Clicking the star on a passed skater now really clears the pass; before, the screen said "Score updated" but the pass stayed. The same fix applies to the star on a course participant's page.

## 2026-12-12

### No more delete buttons that don't work

- Skaters and lines from another league no longer show a delete button. Deleting them was already refused, so the button only led to an error.

### Add your own team colors

- Both team color selects on a game now end with **Add new color...**. Pick a color, give it a name, and it's selected right away.
- All leagues share one list of colors. Anyone who can edit games can add one.
- Added colors show on the game, the jams pages and the stats page.
- Color names must be unique.
- Administrators can add, change and delete colors under **Administration > Colors**. Games keep the colors they already have.
- Black, charcoal and other dark colors are lightened where they are drawn, so everything stays readable. Two teams in (nearly) the same color are drawn in different shades.

## 2026-12-11

### Derby number per league

- You can now set your derby number in your profile, separately for each league you belong to.
- "Update for all tenants" is checked by default, so one change sets the same number everywhere. If your numbers already differ between leagues, it starts unchecked.
- The dashboard shows your derby number for the league you are in.
