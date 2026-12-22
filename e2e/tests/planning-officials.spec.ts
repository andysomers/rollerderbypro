import {expect, test} from '@playwright/test';
import {Api, uniqueSuffix} from '../support/api';

// Planning officials: applications for an event, and the warning when an official who withdrew is still planned in a game's crew.
test('planning: withdrawn applications warn about crew places', async ({page}) => {
  const s = uniqueSuffix();
  const api = await Api.from(page);
  const event = await api.post('planning/events/', {name: `E2E Officials ${s}`, startDate: '2030-06-01', endDate: '2030-06-01'});
  const game = await api.post('planning/games/', {eventId: event.id, startTime: '2030-06-01T10:00:00Z'});
  const names = [`Ref One ${s}`, `Ref Two ${s}`];
  const officialIds: Record<string, number> = {};
  for (const derbyName of names) {
    const official = await api.post('planning/officials/', {eventId: event.id, derbyName});
    officialIds[derbyName] = official.id;
    await api.post('planning/applications/', {eventId: event.id, officialId: official.id, appliesSo: true, positions: ['HR', 'IPR']});
  }
  const applicationRow = (name: string) => page.getByTestId('planning-application-row').filter({hasText: name});

  // Both applications are listed with the positions they asked for.
  await page.goto(`/#/planning/${event.id}/officials`);
  await expect(page.getByTestId('planning-application-row')).toHaveCount(2);
  await expect(applicationRow(names[0])).toContainText('HR, IPR');

  // Both officials are planned in the game's crew (there is no crew picker in the game details).
  for (const [position, name] of [['HR', names[0]], ['IPR', names[1]]]) {
    await api.post('planning/crew/', {gameId: game.id, position, officialId: officialIds[name]});
  }

  // One official withdraws: the application is marked and warns that they are still planned in the crew.
  await page.goto(`/#/planning/${event.id}/officials`);
  await applicationRow(names[1]).locator('.status-select app-select .select').click();
  await page.locator('.dialog').getByText('Withdrawn', {exact: true}).first().click();
  await page.getByTestId('status-note').fill('Injured');
  await page.getByTestId('save-notes').click();
  await expect(applicationRow(names[1]).getByTestId('application-status')).toHaveCount(0);
  await expect(applicationRow(names[1]).locator('.status-select')).toContainText('Withdrawn');
  await expect(applicationRow(names[1]).getByTestId('application-notes')).toHaveText('Injured');
  await expect(applicationRow(names[1]).getByTestId('application-crew-warning')).toContainText('1 crew place');
  await expect(applicationRow(names[0]).getByTestId('application-status')).toHaveCount(0);
});
