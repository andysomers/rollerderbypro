import {expect, test} from '@playwright/test';
import {uniqueSuffix} from '../support/api';
import {clickPageButton, field} from '../support/derby';

// Roster: create a league, a team in it, two skaters and a line, and find them again through the lists.
test('roster: league, team, skaters and line', async ({page}) => {
  const s = uniqueSuffix();
  const item = (text: string) => page.locator('.list-item-secondary').filter({hasText: text});

  await page.goto('/#/games/leagues/new');
  await field(page, 'League Name').fill(`E2E League ${s}`);
  await clickPageButton(page, 'Save');
  await expect(page).toHaveURL(/#\/games\/leagues\/(\d+)$/);
  const leagueId = /leagues\/(\d+)/.exec(page.url())![1];

  await page.goto('/#/games/leagues');
  await expect(item(`E2E League ${s}`)).toBeVisible();

  await page.goto(`/#/games/leagues/${leagueId}/teams/new`);
  await field(page, 'Team Name').fill(`E2E Team ${s}`);
  await clickPageButton(page, 'Save');
  await expect(page).toHaveURL(/teams\/(\d+)$/);
  const teamId = /teams\/(\d+)/.exec(page.url())![1];

  for (const [number, name] of [['21', `Skater One ${s}`], ['7', `Skater Two ${s}`]]) {
    await page.goto(`/#/games/leagues/${leagueId}/teams/${teamId}/skaters/new`);
    await field(page, 'Derby Number').fill(number);
    await field(page, 'Derby Name').fill(name);
    await clickPageButton(page, 'Save');
    await expect(page).not.toHaveURL(/skaters\/new/);
  }
  await page.goto(`/#/games/leagues/${leagueId}/teams/${teamId}/skaters`);
  await expect(item(`Skater One ${s}`)).toContainText('21');
  await expect(item(`Skater Two ${s}`)).toContainText('7');

  await page.goto(`/#/games/leagues/${leagueId}/teams/${teamId}/lines/new`);
  await field(page, 'Display Name').fill(`Line A ${s}`);
  await clickPageButton(page, 'Save');
  await expect(page).not.toHaveURL(/lines\/new/);
  await page.goto(`/#/games/leagues/${leagueId}/teams/${teamId}/lines`);
  await expect(item(`Line A ${s}`)).toBeVisible();

  // The team shows up in the teams overview.
  await page.goto('/#/games/teams');
  await expect(item(`E2E Team ${s}`)).toBeVisible();
});
