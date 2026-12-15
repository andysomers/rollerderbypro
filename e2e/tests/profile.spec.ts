import {expect, test} from '@playwright/test';
import {uniqueSuffix} from '../support/api';
import {clickPageButton, field} from '../support/derby';

// Profile and home: change the derby number and pronouns, save, and see the number on the home page.
// The original values are put back at the end, so the test leaves the account as it found it.
test('profile: derby number and pronouns show up after saving', async ({page}) => {
  const number = uniqueSuffix().slice(-4);
  await page.goto('/#/profile');
  const derbyNumber = field(page, 'Derby Number');
  const pronouns = field(page, 'Pronouns');
  await expect(derbyNumber).toBeVisible();
  const original = {number: await derbyNumber.inputValue(), pronouns: await pronouns.inputValue()};

  try {
    await derbyNumber.fill(number);
    await pronouns.fill('they/them');
    await clickPageButton(page, 'Save');
    await page.waitForLoadState('networkidle');

    await page.goto('/#/home');
    await expect(page.getByTestId('home-derby-number')).toContainText(number);

    await page.goto('/#/profile');
    await expect(field(page, 'Derby Number')).toHaveValue(number);
    await expect(field(page, 'Pronouns')).toHaveValue('they/them');
  } finally {
    await page.goto('/#/profile');
    await field(page, 'Derby Number').fill(original.number);
    await field(page, 'Pronouns').fill(original.pronouns);
    await clickPageButton(page, 'Save');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Failed')).toHaveCount(0);
  }
});
