import {expect, test} from '@playwright/test';
import {uniqueSuffix} from '../support/api';
import {clickPageButton, field, pickInSelect} from '../support/derby';

// Rules tests: create a practice test with two questions, take it (one right, one wrong), check the score.
test('rules tests: create test with questions, practice it, check the score', async ({page}) => {
  const s = uniqueSuffix();
  await page.goto('/#/tests/new');
  await field(page, 'Name').fill(`E2E Rules ${s}`);
  await pickInSelect(page, page.locator('app-select .select').nth(2), 'Practice test');
  await clickPageButton(page, 'Save');
  await expect(page).toHaveURL(/#\/tests\/\d+$/);
  const testId = Number(/tests\/(\d+)/.exec(page.url())![1]);

  for (const n of [1, 2]) {
    await page.goto(`/#/tests/${testId}/questions/new`);
    await field(page, 'Question').fill(`Question ${n} ${s}?`);
    await page.locator('#wrong-answer0').fill(`Right ${n} ${s}`);
    await page.locator('.field-text-with-actions').last().getByRole('button').click(); // add a second answer
    await page.locator('#wrong-answer1').fill(`Wrong ${n} ${s}`);
    // the first answer is marked as correct by default
    await clickPageButton(page, 'Save');
    await expect(page).not.toHaveURL(/questions\/new/);
  }
  await page.goto(`/#/tests/${testId}/questions`);
  await expect(page.locator('.list-candidates-item').filter({hasText: `Question 1 ${s}`})).toBeVisible();
  await expect(page.locator('.list-candidates-item').filter({hasText: `Question 2 ${s}`})).toBeVisible();

  // Practice: question order is random, so pick the answer by the question that is shown.
  await page.goto(`/#/tests/${testId}`);
  await clickPageButton(page, 'Practice');
  await expect(page).toHaveURL(/submissions\/new|submissions\/\d+/);
  for (let i = 0; i < 2; i++) {
    const question = await page.locator('.md-field').first().innerText();
    const n = /Question (\d)/.exec(question)![1];
    // answer question 1 correctly and question 2 wrongly
    await page.locator('.list-item-secondary').filter({hasText: `${n === '1' ? 'Right' : 'Wrong'} ${n} ${s}`}).click();
    await page.locator('.field-actions button').last().click();
  }
  await expect(page.locator('.summary-score')).toHaveText('50%');
});
