import {expect, test} from '@playwright/test';
import {Api, uniqueSuffix} from '../support/api';
import {clickPageButton, field, pickInSelect} from '../support/derby';

// Planning: create an event, add two charters with skaters and a captain, plan a game on a day of the event,
// pick the roster, then delete the event again.
test('planning: event, charters, game and roster', async ({page}) => {
  const s = uniqueSuffix();
  const row = (testId: string, text: string) => page.getByTestId(testId).filter({hasText: text});

  await page.goto('/#/planning');
  await clickPageButton(page, 'New Event');
  await expect(page).toHaveURL(/#\/planning\/new$/);
  await field(page, 'Name').fill(`E2E Event ${s}`);
  await page.locator('#eventStart').fill('2030-05-10');
  await page.locator('#eventEnd').fill('2030-05-11');
  await field(page, 'Venue').fill(`E2E Hall ${s}`);
  await clickPageButton(page, 'Save');
  await expect(page).toHaveURL(/#\/planning\/(\d+)$/);
  const eventId = /planning\/(\d+)/.exec(page.url())![1];

  // The event is in the overview, and the event page has a heading for each day.
  await page.goto('/#/planning');
  await expect(row('planning-event-row', `E2E Event ${s}`)).toContainText(`E2E Hall ${s}`);
  await page.goto(`/#/planning/${eventId}`);
  await expect(page.getByTestId('planning-day')).toHaveText(['2030-05-10', '2030-05-11']);

  // Two charters with skaters; the first skater of the home charter becomes captain.
  const skaters: Record<string, string[]> = {[`Home ${s}`]: [`Ace ${s}`, `Bolt ${s}`], [`Away ${s}`]: [`Crash ${s}`]};
  for (const [team, names] of Object.entries(skaters)) {
    await page.goto(`/#/planning/${eventId}`);
    await page.getByTestId('add-charter').click();
    await expect(page).toHaveURL(/charters\/new$/);
    await field(page, 'Team name').fill(team);
    await clickPageButton(page, 'Save');
    await expect(page).toHaveURL(/charters\/\d+$/);
    for (const [index, name] of names.entries()) {
      await field(page, 'Derby name').fill(name);
      await field(page, 'Number').fill(String(index + 1));
      await page.getByTestId('add-skater').click();
      await expect(row('charter-skater-row', name)).toBeVisible();
    }
  }
  await page.goto(`/#/planning/${eventId}`);
  await expect(row('planning-charter-row', `Home ${s}`)).toContainText('2 skaters');
  await row('planning-charter-row', `Home ${s}`).click();
  await row('charter-skater-row', `Ace ${s}`).getByTestId('toggle-captain').click();
  await expect(row('charter-skater-row', `Ace ${s}`).getByTestId('captain-badge')).toBeVisible();
  await expect(page.getByTestId('captain-badge')).toHaveCount(1);

  // A game on the first day, with both charters.
  await page.goto(`/#/planning/${eventId}`);
  await page.getByTestId('add-game-on-day').first().click();
  await expect(page).toHaveURL(/games\/new/);
  await expect(page.locator('#gameStart')).toHaveValue('2030-05-10T09:00');
  await pickInSelect(page, page.locator('app-select .select').nth(0), `Home ${s}`);
  await pickInSelect(page, page.locator('app-select .select').nth(1), `Away ${s}`);
  await expect(page.locator('#homeName')).toHaveValue(`Home ${s}`);
  await expect(page.locator('#awayName')).toHaveValue(`Away ${s}`);
  await clickPageButton(page, 'Save');
  await expect(page).toHaveURL(/games\/\d+$/);

  // The game is listed under its day.
  await page.goto(`/#/planning/${eventId}`);
  await expect(row('planning-game-row', `Home ${s} vs Away ${s}`)).toContainText('2030-05-10 09:00');

  // Roster: tick one home skater and save, then it is still ticked after a reload.
  await row('planning-game-row', `Home ${s}`).click();
  const homeRoster = page.getByTestId('roster-home');
  await expect(homeRoster).toContainText(`Bolt ${s}`);
  await homeRoster.getByText(`Bolt ${s}`).click();
  await page.getByTestId('save-roster').click();
  await expect(page.getByText('Roster saved')).toBeVisible();
  const gameId = /games\/(\d+)/.exec(page.url())![1];
  const api = await Api.from(page);
  const roster = await api.get<{home: number[]; away: number[]}>(`planning/rosters/?gameId=${gameId}`);
  expect(roster.home).toHaveLength(1);
  expect(roster.away).toHaveLength(0);
  await page.goto(`/#/planning/${eventId}/games/${gameId}`);
  await expect(page.getByTestId('roster-away')).toContainText(`Crash ${s}`);

  // The game can be deleted, and then the event with everything in it.
  await clickPageButton(page, 'Delete');
  await page.locator('.dialog').getByRole('button', {name: 'OK'}).click();
  await expect(page).toHaveURL(new RegExp(`#/planning/${eventId}$`));
  await expect(page.getByTestId('planning-game-row')).toHaveCount(0);
  await clickPageButton(page, 'Delete');
  await page.locator('.dialog').getByRole('button', {name: 'OK'}).click();
  await expect(page).toHaveURL(/#\/planning$/);
  await expect(row('planning-event-row', `E2E Event ${s}`)).toHaveCount(0);
});

// A sheet link that is not a Google Sheet is refused with an explanation, nothing is created.
test('planning: import refuses a link that is not a sheet', async ({page}) => {
  await page.goto('/#/planning/new/import');
  await page.locator('#sheetUrl').fill('https://example.com/not-a-sheet');
  await page.getByTestId('check-sheet').click();
  await expect(page.getByTestId('import-message')).toContainText('not a link to a Google Sheet');
  await expect(page.getByTestId('import-items')).toHaveCount(0);
});
