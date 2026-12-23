import {expect, test} from '@playwright/test';
import {Api, uniqueSuffix} from '../support/api';

// Planning crew grid: put officials in places, see the running totals and the highlight, undo from the history,
// plan with an event crew, and switch between skating and non-skating officials.
test('planning: crew grid', async ({page}) => {
  const s = uniqueSuffix();
  const api = await Api.from(page);
  const event = await api.post('planning/events/', {name: `E2E Grid ${s}`, startDate: '2030-07-01', endDate: '2030-07-02'});
  const games = [];
  for (const startTime of ['2030-07-01T10:00:00', '2030-07-01T12:00:00', '2030-07-02T10:00:00']) {
    games.push(await api.post('planning/games/', {eventId: event.id, startTime}));
  }
  const names = [`Quagga ${s}`, `Denial ${s}`];
  for (const [index, derbyName] of names.entries()) {
    const official = await api.post('planning/officials/', {eventId: event.id, derbyName});
    await api.post('planning/applications/', {eventId: event.id, officialId: official.id, appliesSo: true, positions: ['HR', 'OPR'], positionLevels: {HR: index + 1}});
  }
  const cell = (gameIndex: number, label: string) => page.locator(`[data-cell="${games[gameIndex].id}|${label}"]`);
  const pick = async (gameIndex: number, label: string, name: string) => {
    await cell(gameIndex, label).click();
    await page.getByTestId('cell-search').fill(name);
    await page.getByTestId('cell-suggestion').filter({hasText: name}).click();
  };

  // The games are columns, grouped by day, with the skating officials shown first.
  await page.goto(`/#/planning/${event.id}/crew`);
  await expect(page.getByTestId('crew-day')).toHaveText(['2030-07-01', '2030-07-02']);
  await expect(page.getByTestId('crew-game')).toHaveCount(3);
  await expect(page.getByTestId('crew-section-so')).toBeVisible();
  await expect(page.getByTestId('crew-section-nso')).toHaveCount(0);

  // Plan the first choice for HR in two games: the cells are coloured and the totals count the games.
  await pick(0, 'HR', names[0]);
  await expect(cell(0, 'HR')).toHaveText(names[0]);
  await pick(1, 'HR', names[0]);
  await expect(cell(1, 'HR')).toHaveText(names[0]);
  await expect(page.locator('td.choice-applied, td.choice-first, td.choice-second').first()).toBeVisible();
  const total = page.getByTestId('crew-total-row').filter({hasText: names[0]});
  await expect(total.getByTestId('total-games')).toHaveText('2 games');
  await expect(total.getByTestId('total-positions')).toHaveText('1 position');

  // Another official takes OPR in the third game, so that official has one game; hovering a cell highlights all of an official's cells.
  await pick(2, 'OPR 1', names[1]);
  await expect(page.getByTestId('crew-total-row').filter({hasText: names[1]}).getByTestId('total-games')).toHaveText('1 game');
  await cell(0, 'HR').hover();
  await expect(page.locator('td.highlight')).toHaveCount(2);

  // The history lists the changes and can undo the last one.
  await page.getByTestId('panel-history').click();
  await expect(page.getByTestId('crew-history-row').first()).toContainText('OPR 1');
  await page.getByTestId('revert-change').first().click();
  await expect(cell(2, 'OPR 1')).toHaveText('');

  // Someone who has no application is added by hand from the totals panel, then picked in the cell: they show as "did not apply".
  await page.getByTestId('panel-totals').click();
  await page.getByTestId('totals-hand').click();
  await page.getByTestId('totals-hand-name').fill(`Handmade ${s}`);
  await page.getByTestId('totals-hand-add').click();
  await expect(page.getByTestId('crew-total-unplanned').filter({hasText: `Handmade ${s}`})).toBeVisible();
  await cell(2, 'OPR 1').click();
  await page.getByTestId('cell-search').fill(`Handmade ${s}`);
  await page.getByTestId('cell-suggestion').first().click();
  await expect(cell(2, 'OPR 1')).toHaveText(`Handmade ${s}`);
  await expect(page.locator('td.choice-not-applied', {hasText: `Handmade ${s}`})).toBeVisible();

  // An event role (tournament head) is picked from the app's dropdown with search, or added by hand there too.
  await page.getByTestId('role-THREF').getByText('Add official…').click();
  await page.getByTestId('select-search').fill('Quagga');
  await page.locator('.dialog .list-item-secondary').filter({hasText: names[0]}).click();
  await expect(page.getByTestId('role-THREF').getByTestId('role-person')).toContainText(names[0]);

  // Skating and non-skating officials can be shown together.
  await page.getByTestId('view-all').click();
  await expect(page.getByTestId('crew-section-nso')).toBeVisible();
  await page.getByTestId('view-so').click();
  await expect(page.getByTestId('crew-section-nso')).toHaveCount(0);

  // A crew with a chosen name, linked to a game from the game's header.
  await page.getByTestId('panel-crews').click();
  await page.getByTestId('new-crew-name').fill(`Funny Crew ${s}`);
  await page.getByTestId('add-crew').click();
  await expect(page.getByTestId('crew-name')).toHaveValue(`Funny Crew ${s}`);
  await page.getByTestId('game-crew').first().selectOption({label: `Funny Crew ${s}`});
  await expect(page.getByTestId('game-crew').first()).toHaveValue(/\d+/);
});

// The crew proposal wizard: options, a preview per game, the totals with the in-a-row warning, and accepting only the ticked games.
// The wizard closes after accepting and can be run again for the games that are left.
test('planning: crew proposal wizard', async ({page}) => {
  const s = uniqueSuffix();
  const api = await Api.from(page);
  const event = await api.post('planning/events/', {name: `E2E Wizard ${s}`, startDate: '2030-08-01', endDate: '2030-08-01'});
  const games = [];
  for (const startTime of ['2030-08-01T10:00:00', '2030-08-01T12:00:00', '2030-08-01T14:00:00']) {
    games.push(await api.post('planning/games/', {eventId: event.id, startTime}));
  }
  const name = `Wizard Ref ${s}`;
  const official = await api.post('planning/officials/', {eventId: event.id, derbyName: name});
  await api.post('planning/applications/', {eventId: event.id, officialId: official.id, appliesSo: true, positions: ['HR'], positionLevels: {HR: 1}});
  const crew = await api.post('planning/event-crews/', {eventId: event.id, name: `Blue ${s}`});
  await api.post('planning/event-crew-members/', {crewId: crew.id, officialId: official.id, position: 'HR'});

  await page.goto(`/#/planning/${event.id}/crew`);
  await page.getByTestId('open-proposal').click();
  await page.getByTestId('proposal-assign').check();
  await expect(page.getByTestId('proposal-day')).toHaveCount(1);
  await expect(page.getByTestId('proposal-day')).toBeChecked();
  await page.getByTestId('wizard-next').click();

  // Preview: one row per game, all ticked; leave the last game out.
  await expect(page.getByTestId('proposal-game')).toHaveCount(3);
  await page.getByTestId('accept-game').nth(2).uncheck();
  await page.getByTestId('wizard-next').click();

  // Totals: two games in a row is fine; with all three there is a warning.
  await expect(page.getByTestId('wizard-total').filter({hasText: name})).toContainText('2');
  await expect(page.getByTestId('in-a-row-warning')).toHaveCount(0);
  await page.getByTestId('wizard-back').click();
  await page.getByTestId('accept-game').nth(2).check();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('in-a-row-warning')).toBeVisible();
  await page.getByTestId('wizard-back').click();
  await page.getByTestId('accept-game').nth(2).uncheck();
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-next').click();

  // Accept: only the two ticked games are filled, the wizard closes and the grid shows them.
  await expect(page.getByTestId('summary-games')).toHaveText('2');
  await page.getByTestId('wizard-accept').click();
  await expect(page.getByTestId('crew-proposal')).toHaveCount(0);
  await expect(page.locator(`[data-cell="${games[0].id}|HR"]`)).toHaveText(name);
  await expect(page.locator(`[data-cell="${games[1].id}|HR"]`)).toHaveText(name);
  await expect(page.locator(`[data-cell="${games[2].id}|HR"]`)).toHaveText('');

  // Run it again: the game that is left can still be accepted.
  await page.getByTestId('open-proposal').click();
  await page.getByTestId('proposal-assign').check();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('proposal-game')).toHaveCount(3);
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-accept').click();
  await expect(page.locator(`[data-cell="${games[2].id}|HR"]`)).toHaveText(name);
});

// Building crews from the officials' choices: the head is picked by hand, the other places are filled from the applications, an extra OPR
// rotates, and a position nobody applied for is shown as a gap. Accepting saves the new crew with its members and fills the games.
test('planning: generate crews from the applications', async ({page}) => {
  const s = uniqueSuffix();
  const api = await Api.from(page);
  const event = await api.post('planning/events/', {name: `E2E Build ${s}`, startDate: '2030-09-01', endDate: '2030-09-01'});
  const games = [];
  for (const startTime of ['2030-09-01T10:00:00', '2030-09-01T12:00:00', '2030-09-01T14:00:00']) {
    games.push(await api.post('planning/games/', {eventId: event.id, startTime}));
  }
  const apply = async (derbyName: string, positions: string[], appliesSo: boolean) => {
    const official = await api.post('planning/officials/', {eventId: event.id, derbyName});
    await api.post('planning/applications/', {eventId: event.id, officialId: official.id, appliesSo, positions, positionLevels: {[positions[0]]: 1}});
    return official;
  };
  const head = `Head ${s}`;
  await apply(head, ['HR'], true);
  const oprs = [1, 2, 3, 4].map((n) => `Opr${n} ${s}`);
  for (const name of oprs) await apply(name, ['OPR'], true);

  await page.goto(`/#/planning/${event.id}/crew`);
  await page.getByTestId('open-proposal').click();
  await page.getByTestId('proposal-crews').fill('1');
  await page.getByTestId('proposal-crews').blur();
  await page.getByTestId('proposal-extra').fill('1');
  await page.getByTestId('proposal-extra').blur();
  await page.getByTestId('proposal-assign').check();
  await page.getByTestId('proposal-heads').getByTestId('head-HR-1').selectOption({label: head});
  await page.getByTestId('wizard-next').click();

  // The new crew has the chosen head, the four OPRs (three places plus the extra one to rotate) and a gap for a position nobody applied for.
  const crew = page.getByTestId('lineup-crew');
  await expect(crew).toHaveCount(1);
  await expect(crew).toContainText('(new)');
  await expect(crew.getByTestId('lineup-member').filter({hasText: head})).toContainText('HR');
  for (const name of oprs) await expect(crew.getByTestId('lineup-member').filter({hasText: name})).toContainText('OPR');
  await expect(crew.getByTestId('lineup-gap').first()).toBeVisible();
  await expect(page.getByTestId('proposal-game')).toHaveCount(3);

  // Accepting creates the crew with its members and puts the head in every game.
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('summary-new-crews')).toHaveText('1');
  await expect(page.getByTestId('summary-members')).toHaveText('5');
  await page.getByTestId('wizard-accept').click();
  await expect(page.getByTestId('crew-proposal')).toHaveCount(0);
  for (const game of games) await expect(page.locator(`[data-cell="${game.id}|HR"]`)).toHaveText(head);
});
