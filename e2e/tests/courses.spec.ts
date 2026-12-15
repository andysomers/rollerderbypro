import {expect, test} from '@playwright/test';
import {uniqueSuffix} from '../support/api';
import {clickPageButton, field, pickInSelect} from '../support/derby';

// Courses: create a course with two skills, enrol a participant, sign off one skill and check the progress.
test('courses: create course with skills, add participant, sign off a skill', async ({page}) => {
  const s = uniqueSuffix();
  await page.goto('/#/courses/new');
  await pickInSelect(page, page.locator('app-select .select').first(), 'Skate Skills');
  await field(page, 'Course Name').fill(`E2E Course ${s}`);
  await clickPageButton(page, 'Save');
  await expect(page).toHaveURL(/#\/courses\/\d+$/);
  const courseId = Number(/courses\/(\d+)/.exec(page.url())![1]);

  for (const name of [`Skill A ${s}`, `Skill B ${s}`]) {
    await page.goto(`/#/courses/${courseId}/skills/new`);
    await field(page, 'Skill Name').fill(name);
    await pickInSelect(page, page.locator('app-select .select').first(), 'Skate Skills');
    await clickPageButton(page, 'Save');
    await expect(page).not.toHaveURL(/skills\/new/);
  }
  await page.goto(`/#/courses/${courseId}/skills`);
  await expect(page.locator('.list-item-secondary').filter({hasText: `Skill A ${s}`})).toBeVisible();
  await expect(page.locator('.list-item-secondary').filter({hasText: `Skill B ${s}`})).toBeVisible();

  // Participant: add the signed-in user as enrolled participant.
  await page.goto(`/#/courses/${courseId}/participants/new`);
  await pickInSelect(page, page.locator('app-select .select').first(), 'Admin User');
  await clickPageButton(page, 'Save');
  await expect(page).not.toHaveURL(/participants\/new/);
  await page.goto(`/#/courses/${courseId}/participants`);
  await expect(page.locator('.list-item-secondary').filter({hasText: 'Admin User'})).toBeVisible();

  // Sign off Skill A for the participant (star in the skill's participant list).
  await page.goto(`/#/courses/${courseId}/skills`);
  await page.locator('.list-item-secondary').filter({hasText: `Skill A ${s}`}).click();
  await page.locator('.list-action-icon').click();
  await expect(page.locator('.list-action-icon:not(.list-icon-faded)')).toHaveCount(1);

  // The skills list marks only Skill A as passed.
  await page.goto(`/#/courses/${courseId}/skills`);
  await expect(page.locator('.list-item-secondary').filter({hasText: `Skill A ${s}`}).locator('.list-icon-primary')).toHaveCount(1);
  await expect(page.locator('.list-item-secondary').filter({hasText: `Skill B ${s}`}).locator('.list-icon-primary')).toHaveCount(0);
});
