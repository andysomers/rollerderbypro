# What's new

<!-- Newest first. One "## YYYY-MM-DD" heading per merge date, one "### Feature" heading per change under it. Only functionality changes, not dependency updates or tests. -->

## 2026-12-22

### Planning: the Generate crews wizard builds the crews from the applications

The wizard now proposes who goes in which crew and position, from what the officials applied for: people with experience in the position first, then first choices before second choices, as many people per position as a game has places (plus optional extra people to rotate), spread evenly over the number of crews you pick. Tick "Officials may work in several crews" for 1.5 crews: the same officials rotate over both crews while each crew keeps its own HR and HNSO. The HR and HNSO of each crew are picked in the options (prefilled from the Crews tab) and are never suggested. The preview shows each crew's members and what nobody applied for, and flags an official who has no experience in the position they would get (with the position they do have experience in). Experience is set per official and position in the officials list, or guessed from CV text in the sheet. Accepting saves the crews, their members and the game places.

### Planning: officials added by hand stay available

An official added by hand in the crew grid is now offered in every picker, listed under "Added by hand" on the officials page and shown in the totals, so they can be moved to another position. The Add and Back buttons of that screen also no longer end up below the window.

### Planning: one position per official per game

In a game an official now holds only one position. The exception is a head (Head Referee or Head Non Skating Official), who may also take one other position, for instance HR and IPR or HNSO and PW. Skating and non-skating positions still never mix. The crew grid no longer offers officials who cannot take the place, and a clear message explains it if the API refuses.

### Planning: officials belong to one event

There is no shared pool of officials any more. Every official belongs to a single event, so someone who applies to several events has a separate record in each (their derby name only has to be unique within an event). Importing the officials sheet matches only against this event, and "Add by hand…" in the crew grid adds the official to this event only. Existing officials were split per event, with their applications, crews, roles and pins moved along; officials used by no event were dropped. Deleting an event now deletes its officials too.

### Planning: notes in the crew grid, tighter totals panel

In the crew planning view you can add, edit or remove an official's notes: click their name in the totals panel. Notes show under the name in the totals. The totals panel now sits right next to the grid instead of at the far edge of the page.

### Planning: notes on officials

Every official who applied for an event can now have notes. Click the official's name to add, edit or remove them, also for active officials. Choosing Withdrawn or Not considered opens a small overlay with an optional note instead of leaving a reason field on the page. The status is no longer repeated in brackets behind the name, the status dropdown already shows it.

## 2026-12-21

### Planning: fixes after review

- Adding or removing a crew member no longer wipes unsaved changes to the game's time, venue, charters or roster.
- Importing a game report no longer merges teams that differ only by a last letter or number (Crime City A and B), and refuses a report whose two teams resolve to the same charter.
- A long gap in the crew changes feed is caught up in order instead of skipping the oldest changes.
- Emails of officials are removed on schedule on MySQL as well (the daily clean-up kept using a connection the server had closed).
- Checking a sheet reads at most 15 tabs and stops after 45 seconds, so a slow sheet can't block the app.

### Planning: the import sheet link is no longer saved

- The link to the sheet is only used for the import you are doing; it is not stored on the event any more. Enter the link each time you check or import a sheet.

### Planning: IGRF import matches charters fuzzily

- A team cell like "League / team name", "team name (League)" or a slightly misspelled name now matches the existing charter of the event instead of creating a duplicate. New charters from such a cell get the league and team split correctly.

## 2026-12-20

### Planning: sheet import no longer checks by itself, and reads uploaded Excel sheets

- Opening the import page no longer checks the remembered sheet; it only looks at the sheet when you click "Check the sheet".
- A sheet that is an uploaded Excel file in Google Drive (which Google answered with an error 500) can be imported now.

### Planning: game reports with struck-through skaters, one charter per team in an event

- A skater whose derby name or number is struck through in the game report (IGRF) is not skating that game: they stay on the team's charter but are left off the game's roster, and the import result lists them.
- A team that plays several games of an event (a triple header) keeps one charter, even when its name is spelled slightly differently between game reports (case, spaces, punctuation).
- The game report is now also read from the sheet's web page, which fixes imports that failed with "error from Google (500)" and is how struck-through names are seen.
- Clicking in the sheet link field on the import page selects the whole link, so pasting another link replaces it.

### Planning: charters shown as "league: charter"

- Wherever a charter is listed or picked in planning (the game charter dropdowns, the charters on an event, the roster header and the charter page title) it now reads "league: charter", so charters with the same team name from different leagues are easy to tell apart. A charter without a league shows just its name.
- Choosing a charter for a game still prefills the team name with the charter name.

### Planning: events, games, charters and rosters

- A new "Planning" menu entry (for people who can manage a league) to plan events with several games on a day.
- Each game has a start time, venue and home and away team (a team name, or a charter).
- A charter lists up to 20 skaters a team brings to the event. For each game you tick which of them play, so a skater can be on the charter but out for one game.
- Planning is separate from live tracking: renaming or deleting a team or skater never changes a plan, and plans never change tracked games.

### Planning: officials and crews

- Officials (referees and non-skating officials together) are kept with derby name, pronouns, league and CV link, and come in through the import. No legal names or phone numbers are stored.
- On an event you record which officials applied and for which positions.
- On a game you plan the crew. One official can hold several positions, but never both skating and non-skating positions in the same game; the app says why when you try.
- An application can be marked as withdrawn or not considered, with a reason. It stays in the list, clearly marked, and that official cannot be put in a crew. If they are already in a crew you get a warning and the place is kept until you remove it.
- Several crew heads can crew the same game at the same time. Each place is filled by one person, the crew refreshes every few seconds and shows who changed what, and if someone else changed an entry first you get a clear message instead of overwriting their change.

### Planning: import from the master sheet

- On an event you can paste the link to the public master Google Sheet and import the officials who answered the form and the team rosters (as charters). Importing again adds new people and updates existing ones, and never overwrites what you changed by hand.
- Sheets that are private or that look different than expected are not imported; the app says what to check.
- Legal names, phone numbers and the community question from the form are not imported.
- If an official who applied has already been put in a crew, importing again does not change their application. The import shows what the sheet would change, and you choose whether to apply it.
- Applications marked as withdrawn or not considered are never brought back by an import; the import lists them as left as they are.

### Planning: officials' email addresses are removed after the event

- Email addresses that officials give in the form are only kept to contact them. They are removed automatically a number of weeks after the event ends (2 by default, set per event). Their name, positions and CV link stay.
- The clean-up runs by itself once a day inside the app, no separate scheduled job is needed.

### Planning: games per day and a separate officials screen

- Games are listed per day on every event, one-day events included, with an "Add game on <date>" button under each day that fills in that date. The separate "New Game" button on the event is gone.
- The officials who applied and their status are on their own screen, opened with the "Officials" button next to Save and Delete on the event.
- One "Import" button on the event reads a public Google Sheet, shows which tabs it recognises (officials responses, team rosters, a game report/IGRF) and imports what you tick. An IGRF creates both charters with their skaters, the game with date, time and number, and its roster, and fills in the venue if the event has none. Officials in the form are never read.
- A new event can start from the sheet: "New Event" has an "Import from a sheet" button. After you paste the link, the venue (the most common one, with a warning when the game reports differ) and the first and last game date are filled in, you type the name, and one button creates the event and imports what you ticked.
- Officials can no longer be added by hand on the officials screen; they only come in through the import of the Google form answers.
- A captain on a charter is marked with the same captain icon and a "(C)" next to the name as elsewhere in the app, instead of a star (a star suggests a jammer).
- Going back to an event, game, charter or official no longer shows "New ..." as its title while it loads.

## 2026-12-16

### Formatted skill descriptions

- The description of a course skill is now edited with a rich text editor: headings, bold, italic, underline, links, bullet and numbered lists and tables. It shows formatted on the skills overview, on a participant's skills and in the skill's own page.
- Existing descriptions keep their text: each line becomes a paragraph.

## 2026-12-15

### Course categories are a list you can extend

- The course categories (Skate Skills, Contact Skills, Gameplay & Strategy) now live in the database instead of in the code. All existing courses and skills keep their category.
- In the category dropdown of a course or a skill, choose **Add new category...** to create one on the spot. Everyone who can manage courses can do this. The list is shared by all leagues.
- Administrators can rename and delete categories under **Administration > Categories**. A category that a course or skill still uses cannot be deleted.
- The courses list now shows the category's name above its courses instead of the internal code.

### Disable or delete users, with a history

- On a user's page an administrator can now **disable** someone (they cannot sign in, but everything they did is kept) and enable them again, or **delete** them for good after a confirmation. Both also change their Keycloak account, so a deleted person is really gone instead of coming back as an empty account at their next sign-in.
- You cannot disable or delete yourself or the last administrator, and removing someone from a league asks for confirmation.
- Role, league, disable, enable and delete changes are listed in a history on the user's page: who changed what, and when.
- The Users list has a **Sync with Keycloak** button that disables the people whose Keycloak account was deleted or disabled in Keycloak itself.
- The Users list shows each person's leagues, with the active one in bold, and the search also finds people by league.
- Someone who belongs to a league but has none active (for example after their active league was taken away) now gets one selected automatically at sign-in.
- Someone who is not in a league now sees a short notice on every page instead of unexplained empty lists.
- Setup: this needs a Keycloak client for the API, see "Disabling and deleting users" in the README (new installs get it automatically).

### Jam editor no longer loses quick taps

- Tapping + or - several times in a row on the jam editor, or two people editing the same team's jam on separate devices, no longer loses points. Score changes are added on the server instead of replacing the total, and saves are sent in order.

### Course category is a dropdown

- On the course page the category is now chosen from a list (Skate Skills, Contact Skills, Gameplay & Strategy) instead of typed in. Typing a free category used to fail when saving with only a generic error.

## 2026-12-13

### Switch league from the top bar

- If you belong to more than one league, the league name in the top bar (desktop) is now a button. Pick another league and the Home page opens with that league's data. Before, you had to use the Change button on the Home page or the Profile page. The Profile page now says "league" instead of "tenant".

### Skill page uses the same pass mark as the rest of the app

- On a course skill's page, a skater now counts as passed from a trainer score of 60, like everywhere else. Before, only a score of 100 showed the star. Clicking the star on a passed skater now really clears the pass; before, the screen said "Score updated" but the pass stayed. The star on a course participant's page works the same way.

### Notification bars disappear again

- The green and red notification bars (such as "Score updated") now always disappear after 5 seconds. Before, one could stay on screen until you reloaded the page.
- You can also close a notification bar yourself with the **x** on its right.
- While the Jams page is maximised, the bar now sits at the very top of the screen instead of floating below the hidden header, and it is drawn above the page content.

### "Show inactive lines" works on team lines

- On a team's lines page, **Show N inactive lines** now shows the inactive lines. Before, clicking it did nothing.
- Searching a team's lines now also finds inactive lines the first time you search. Before, they only showed up from the second search.

### Course skills search and inactive filter work again

- On a course's skills page, searching and **Show inactive** now update the list of skills straight away. Before, the list stayed as it was.

### Skill progress only for people in your league

- Adding or changing a skill sign-off for someone who isn't in your active league is now refused, the same way course participants already are.

### Moving a jam to another game fixes both scores

- When a jam is moved to a different game, the score of the game it came from is now recalculated too. Before, it kept counting the moved jam.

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
