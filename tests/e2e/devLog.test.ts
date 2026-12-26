// The local dev log is off on a fresh install and records only once turned on.

import { expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

type ChromeApi = {
  chrome: { storage: { local: { get: (k: string) => Promise<Record<string, unknown[]>> } } };
};

let site: FixtureServer;
test.beforeAll(async () => {
  site = await startFixtureServer('login-form.html');
});
test.afterAll(async () => {
  await site.close();
});

test('a fresh install records nothing until the log is turned on', async ({
  context,
  extensionId,
}) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const entries = () =>
    options.evaluate(
      async () =>
        (await (globalThis as unknown as ChromeApi).chrome.storage.local.get('if_logs_v1'))
          .if_logs_v1,
    );

  const page = await context.newPage();
  await page.goto(site.origin);
  await page.waitForTimeout(1000);
  expect(await entries()).toBeUndefined();

  await options.getByRole('button', { name: 'Configuration' }).click();
  const level = options.getByLabel('Local dev log');
  await expect(level).toHaveValue('off');
  await level.selectOption('debug');
  await page.reload();
  await expect.poll(async () => (await entries())?.length ?? 0).toBeGreaterThan(0);
});
