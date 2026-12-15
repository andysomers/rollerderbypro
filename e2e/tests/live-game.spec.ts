import {expect, test} from '@playwright/test';
import {Api, uniqueSuffix} from '../support/api';
import {clickPageButton, createRoster, pickInSelect} from '../support/derby';

// Live game: create a game in live tracking mode, score three jams in the jam editor, finish the game,
// then check the games list, the live stats numbers and the Escapes view.
test('live game: create, track jams with lead and points, finish, check stats', async ({page}) => {
  const api = await Api.from(page);
  const s = uniqueSuffix();
  const home = await createRoster(api, `E2E Home ${s}`, [['11', `Hanna ${s}`], ['12', `Hedy ${s}`]]);
  const away = await createRoster(api, `E2E Away ${s}`, [['91', `Axel ${s}`]]);

  // Create the game (Info tab): teams, location, "Live".
  await page.goto('/#/games/new');
  const selects = page.locator('app-select .select');
  await pickInSelect(page, selects.nth(0), home.league.displayName);
  await pickInSelect(page, selects.nth(1), home.team.displayName);
  await pickInSelect(page, selects.nth(2), away.league.displayName);
  await pickInSelect(page, selects.nth(3), away.team.displayName);
  const colors = await api.get<{name: string}[]>('stats/colors/');
  await pickInSelect(page, page.locator('app-color-select .select').nth(0), colors[0].name);
  await pickInSelect(page, page.locator('app-color-select .select').nth(1), colors[1].name);
  await page.locator('.date-buttons button').first().click();
  await page.locator('#displayName').fill(`E2E Arena ${s}`);
  await page.locator('.checkbox').filter({hasText: 'Show in Live Game Stats'}).click();
  await clickPageButton(page, 'Save');
  await expect(page).toHaveURL(/#\/games\/\d+/);
  const gameId = Number(/games\/(\d+)/.exec(page.url())![1]);

  // Jam editor ("Jams 🆕").
  await page.goto(`/#/games/${gameId}/jams2`);
  const tile1 = page.locator('.jbar-tile1 .skater-tile-body');
  const tile2 = page.locator('.jbar-tile2 .skater-tile-body');
  const addPoints = async (team: 1 | 2, points: number) => {
    for (let i = 0; i < points; i++) {
      await page.getByTestId(`score-plus-${team}`).click();
      await expect(page.getByTestId(`score-${team}`)).toHaveText(String(i + 1));
    }
  };
  const jam = async (jammer1: string, jammer2: string, lead: 'lead-team1' | 'lead-team2' | 'lead-none', p1: number, p2: number) => {
    await page.getByTestId('jam-add').click();
    await pickInSelect(page, tile1, jammer1);
    await pickInSelect(page, tile2, jammer2);
    await page.getByTestId(lead).click();
    if (lead !== 'lead-none') {
      await expect(page.getByTestId(lead)).toHaveClass(/button-group-item-selected/); // saved, not just clicked
    }
    await addPoints(1, p1);
    await addPoints(2, p2);
  };

  await jam(`Hanna ${s}`, `Axel ${s}`, 'lead-team1', 5, 2);
  // the home jammer gets one escape: click the outer lane of the bottom straight of the home track
  const track = page.locator('.jams2-track').first().locator('.track');
  const box = (await track.boundingBox())!;
  await track.click({position: {x: box.width / 2, y: box.height - 4}});
  await expect(track.getByText('1', {exact: true})).toHaveCount(1);
  await jam(`Hedy ${s}`, `Axel ${s}`, 'lead-team2', 3, 4);
  await jam(`Hanna ${s}`, `Axel ${s}`, 'lead-none', 6, 0);

  await expect(page.getByTestId('jam-rail-3')).toContainText('6');
  await expect(page.getByTestId('jam-rail-1')).toContainText('5');

  // Finish the game on the Info tab.
  await page.goto(`/#/games/${gameId}`);
  await page.locator('.checkbox').filter({hasText: 'Disable editing jam data'}).click();
  await clickPageButton(page, 'Save');

  // Games list shows the score 14 - 6.
  await page.goto('/#/games');
  const row = page.getByTestId(`game-${gameId}`);
  await expect(row).toContainText(home.team.displayName);
  await expect(row.locator('.score1')).toHaveText('14');
  await expect(row.locator('.score2')).toHaveText('6');

  // Stats view.
  await page.goto(`/#/games/${gameId}/stats`);
  await expect(page.getByTestId('total-score-1')).toHaveText('14');
  await expect(page.getByTestId('total-score-2')).toHaveText('6');
  const jammers = page.getByTestId('jammers-card');
  const hanna = jammers.locator('.live-list-row').filter({hasText: `Hanna ${s}`});
  await expect(hanna.locator('.live-list-row-cell').nth(0)).toHaveText('2'); // jams
  await expect(hanna.locator('.live-list-row-cell').nth(1)).toHaveText('1'); // leads
  const hedy = jammers.locator('.live-list-row').filter({hasText: `Hedy ${s}`});
  await expect(hedy.locator('.live-list-row-cell').nth(0)).toHaveText('1');
  await expect(hedy.locator('.live-list-row-cell').nth(1)).toHaveText('0');
  const axel = jammers.locator('.live-list-row').filter({hasText: `Axel ${s}`});
  await expect(axel.locator('.live-list-row-cell').nth(0)).toHaveText('3');
  await expect(axel.locator('.live-list-row-cell').nth(1)).toHaveText('1');

  // Jams view: one period with 3 jams and its period score.
  await clickPageButton(page, 'Jams');
  await expect(page.getByText('Period 1')).toBeVisible();
  await expect(page.getByText('Period 2')).toHaveCount(0);

  // Escapes view: per team and per jammer (the jammer with the recorded escape is listed).
  await page.goto(`/#/games/${gameId}/stats/escapes`);
  await expect(page.getByText('Escapes per Team')).toBeVisible();
  await expect(page.getByText('Escapes per Jammer')).toBeVisible();
  await expect(page.getByText(`Hanna ${s}`)).toBeVisible();
});
