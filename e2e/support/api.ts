import {Page} from '@playwright/test';

// Creates prerequisites through the REST API with the bearer token of the signed-in page,
// for data that would take many UI steps (rosters). The scenarios themselves run through the UI.
// Requests are sent from inside the page, so they reach the app the same way the UI does.
export class Api {
  private constructor(private page: Page, private token: string) {}

  static async from(page: Page): Promise<Api> {
    const tokenPromise = page.waitForRequest(r => r.url().includes('/api/') && !!r.headers()['authorization']);
    await page.goto('about:blank'); // a fresh load, so the app sends its first API request
    await page.goto('/#/home');
    const token = (await (await tokenPromise).allHeaders())['authorization'];
    return new Api(page, token);
  }

  private async call<T>(method: string, path: string, data?: object): Promise<T> {
    const result = await this.page.evaluate(
      async ({method, path, data, token}) => {
        const response = await fetch(`/api/${path}`, {
          method,
          headers: {authorization: token, 'content-type': 'application/json'},
          body: data ? JSON.stringify(data) : undefined,
        });
        return {ok: response.ok, status: response.status, text: await response.text()};
      },
      {method, path, data, token: this.token},
    );
    if (!result.ok) {
      throw new Error(`${method} ${path} failed: ${result.status} ${result.text}`);
    }
    return JSON.parse(result.text);
  }

  post<T = {id: number}>(path: string, data: object): Promise<T> {
    return this.call<T>('POST', path, data);
  }

  get<T = unknown>(path: string): Promise<T> {
    return this.call<T>('GET', path);
  }
}

export const uniqueSuffix = (): string => Date.now().toString(36).toUpperCase();
