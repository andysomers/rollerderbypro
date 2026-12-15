import {expect, Page} from '@playwright/test';
import {Api} from './api';

export interface Roster {
  league: {id: number; displayName: string};
  team: {id: number; displayName: string};
  skaters: {id: number; derbyName: string; derbyNumber: string}[];
}

// A league with one team and the given skaters (derby number, name), created through the API.
export async function createRoster(api: Api, name: string, skaters: [string, string][]): Promise<Roster> {
  const league = await api.post<Roster['league']>('stats/leagues/', {displayName: `${name} League`});
  const team = await api.post<Roster['team']>('stats/teams/', {displayName: `${name} Team`, leagueId: league.id});
  const created: Roster['skaters'] = [];
  for (const [derbyNumber, derbyName] of skaters) {
    created.push(
      await api.post<Roster['skaters'][0]>('stats/skaters/', {
        teamId: team.id, derbyName, derbyNumber, isActive: true, isJammer: true, isCaptain: false, isPivot: false,
      }),
    );
  }
  return {league, team, skaters: created};
}

// Picks a value in an app-select dialog (the n-th select on the page opens it).
export async function pickInSelect(page: Page, select: ReturnType<Page['locator']>, text: string): Promise<void> {
  await select.click();
  await expect(page.locator('.dialog')).toBeVisible();
  const item = page.locator('.dialog').getByText(text, {exact: true}).first();
  if ((await item.count()) === 0) {
    await page.locator('.dialog').getByText('More...').click(); // skaters the app does not suggest are behind "More..."
  }
  await item.click();
  await expect(page.locator('.dialog')).toHaveCount(0);
}

export const clickPageButton = (page: Page, text: string) =>
  page.locator('button.page-actions-button-primary, button.page-actions-button-secondary, button.page-actions-mobile-primary-button-primary, button.page-actions-mobile-primary-button-secondary')
    .filter({hasText: text}).first().click();

// The input or textarea of the form field with this label.
export const field = (page: Page, label: string) =>
  page.locator('.field').filter({has: page.locator('label.field-label', {hasText: new RegExp(`^${label}$`)})}).locator('input, textarea').first();

export const tab = (page: Page, text: string) => page.locator('.page-tabs .tab, .page-tabs .tab-selected').filter({hasText: text}).first();
