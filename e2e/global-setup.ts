import {chromium, FullConfig} from '@playwright/test';

// Signs in once through the Keycloak login form and stores the session for all tests.
export default async function globalSetup(config: FullConfig): Promise<void> {
  const {baseURL, launchOptions} = config.projects[0].use;
  const browser = await chromium.launch(launchOptions);
  const page = await browser.newPage({baseURL});
  await page.goto('/');
  await page.locator('#username').fill(process.env.E2E_USER ?? 'admin@rollerderby.pro');
  await page.locator('#password').fill(process.env.E2E_PASSWORD ?? 'password');
  await page.locator('#kc-login').click();
  await page.waitForURL(/#\/home/);
  await page.context().storageState({path: '.auth/state.json'});
  await browser.close();
}
