import {expect, test} from '@playwright/test';
import {Api, uniqueSuffix} from '../support/api';
import {pickInSelect} from '../support/derby';

// Planning officials: applications for an event, planning officials in a game's crew, and what happens when one withdraws.
test('planning: officials crew and withdrawn applications', async ({page}) => {
  const s = uniqueSuffix();
  const api = await Api.from(page);
  const event = await api.post('planning/events/', {name: `E2E Officials ${s}`, startDate: '2030-06-01', endDate: '2030-06-01'});
  const game = await api.post('planning/games/', {eventId: event.id, startTime: '2030-06-01T10:00:00Z'});
  const names = [`Ref One ${s}`, `Ref Two ${s}`];
  for (const derbyName of names) {
    const official = await api.post('planning/officials/', {derbyName});
    await api.post('planning/applications/', {eventId: event.id, officialId: official.id, appliesSo: true, positions: ['HR', 'IPR']});
  }
  const applicationRow = (name: string) => page.getByTestId('planning-application-row').filter({hasText: name});
  const crewRow = (name: string) => page.getByTestId('crew-row').filter({hasText: name});

  // Both applications are listed with the positions they asked for.
  await page.goto(`/#/planning/${event.id}/officials`);
  await expect(page.getByTestId('planning-application-row')).toHaveCount(2);
  await expect(applicationRow(names[0])).toContainText('Head Referee');

  // Plan both officials in the game's crew.
  await page.goto(`/#/planning/${event.id}/games/${game.id}`);
  await expect(page.getByTestId('crew-card')).toContainText('No crew planned');
  const crewSelects = page.getByTestId('crew-card').locator('app-select .select');
  for (const [position, name] of [['Head Referee', names[0]], ['Inside Pack Referee', names[1]]]) {
    await pickInSelect(page, crewSelects.nth(0), position);
    await pickInSelect(page, crewSelects.nth(1), name);
    await page.getByTestId('add-crew').click();
    await expect(crewRow(name)).toContainText(position);
  }

  // The same official cannot take a second place in this game.
  await pickInSelect(page, crewSelects.nth(0), 'Jammer Referee');
  await pickInSelect(page, crewSelects.nth(1), names[0]);
  await page.getByTestId('add-crew').click();
  await expect(page.getByTestId('crew-error')).toBeVisible();
  await expect(page.getByTestId('crew-row')).toHaveCount(2);

  // One official withdraws: the application is marked and warns that they are still planned in the crew.
  await page.goto(`/#/planning/${event.id}/officials`);
  await pickInSelect(page, applicationRow(names[1]).locator('.status-select app-select .select'), 'Withdrawn');
  await expect(applicationRow(names[1]).getByTestId('application-status')).toContainText('Withdrawn');
  await expect(applicationRow(names[1]).getByTestId('application-crew-warning')).toContainText('1 crew place');
  await expect(applicationRow(names[0]).getByTestId('application-status')).toHaveCount(0);

  // They are removed from the crew, after which a withdrawn official can no longer be added.
  await page.goto(`/#/planning/${event.id}/games/${game.id}`);
  await crewRow(names[1]).getByTestId('remove-crew').click();
  await expect(page.getByTestId('crew-row')).toHaveCount(1);
  await pickInSelect(page, crewSelects.nth(0), 'Inside Pack Referee');
  await pickInSelect(page, crewSelects.nth(1), names[1]);
  await page.getByTestId('add-crew').click();
  await expect(page.getByTestId('crew-error')).toContainText('withdrew the application');
  await expect(page.getByTestId('crew-row')).toHaveCount(1);
});
