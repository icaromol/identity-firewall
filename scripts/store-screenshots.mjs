// Takes the store screenshots from the built extension (run `pnpm build` first), with a
// throwaway profile and made-up data only. Output: docs/store/screenshots/*.png, 1280x800.
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { buttonBox, formButtonBox } from '../content/inPageLayout.ts';

const builtPath = resolve('.output/chrome-mv3');
const outDir = resolve('docs/store/screenshots');
const size = { width: 1280, height: 800 };
const PASSPHRASE = 'correct horse battery staple';
const SETTLE_MS = 800;
const POPUP_MARGIN = 24;
const ADDY_KEY = 'addy_screenshot_fake_key';
const ADDY_ALIAS = 'q1w2e3r4@alex.anonaddy.me';

const PROFILE = {
  firstName: 'Alex',
  lastName: 'Example',
  birthDate: '1990-04-12',
  gender: 'Non-binary',
  email: 'alex@example.com',
  phone: '+1 555 0100',
  website: 'https://alex.example.com',
  street: 'Sample Street',
  number: '42',
  city: 'Springfield',
  state: 'Oregon',
  postalCode: '97477',
  country: 'United States',
  company: 'Example Studio',
  jobTitle: 'Designer',
};

const SITES = [
  'shop.example.test',
  'news.example.test',
  'travel.example.test',
  'forum.example.test',
];

const page = (title) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; background: #f4f6f8; color: #1d2733; }
      header { background: #fff; border-bottom: 1px solid #dde3ea; padding: 18px 48px; font-weight: 700; font-size: 20px; }
      main { max-width: 440px; margin: 48px auto 0 120px; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; padding: 40px 32px 32px; }
      form { padding-top: 36px; }
      h1 { margin: 0 0 4px; font-size: 24px; }
      p { margin: 0 0 24px; color: #5b6877; }
      label { display: block; font-size: 14px; font-weight: 600; margin-bottom: 16px; }
      input { display: block; box-sizing: border-box; width: 100%; height: 38px; margin-top: 6px; padding: 0 10px; border: 1px solid #b9c3cf; border-radius: 6px; font-size: 15px; }
      .row { display: flex; gap: 44px; }
      .row label { flex: 1; }
      .submit { height: 42px; width: 100%; border: 0; border-radius: 6px; background: #2457c5; color: #fff; font-size: 16px; font-weight: 600; }
    </style>
  </head>
  <body>
    <header>${title}</header>
    <main>
      <form onsubmit="return false">
        <h1>Create your account</h1>
        <p>Join in a minute.</p>
        <div class="row">
          <label>First name <input name="first-name" autocomplete="given-name" required /></label>
          <label>Last name <input name="last-name" autocomplete="family-name" required /></label>
        </div>
        <label>E-mail <input type="email" name="email" autocomplete="email" required /></label>
        <label>Phone <input type="tel" name="phone" autocomplete="tel" /></label>
        <button class="submit" type="submit">Sign up</button>
      </form>
    </main>
  </body>
</html>`;

async function startSite() {
  const server = createServer((req, res) => {
    const host = (req.headers.host ?? 'site').split(':')[0];
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page(host));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return server;
}

async function send(target, type, payload = {}) {
  const response = await target.evaluate(
    (message) => globalThis.chrome.runtime.sendMessage(message),
    { type, payload },
  );
  if (!response?.ok) throw new Error(`${type} failed: ${JSON.stringify(response)}`);
  return response.data;
}

async function serviceWorkerOf(context) {
  const [worker] = context.serviceWorkers();
  return worker ?? context.waitForEvent('serviceworker');
}

// A copy of the build that already holds the addy.io host permission, which a script cannot
// click to grant. The page-side network stays local: see fakeAddy.
async function extensionWithAddyHost() {
  const copy = await mkdtemp(join(tmpdir(), 'formmask-shots-'));
  await cp(builtPath, copy, { recursive: true });
  const manifestPath = join(copy, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
  // Connecting addy.io gives up SimpleLogin's permission, so that one stays optional.
  manifest.optional_host_permissions = ['https://app.simplelogin.io/*'];
  manifest.host_permissions = ['https://app.addy.io/*'];
  await writeFile(manifestPath, JSON.stringify(manifest));
  return copy;
}

// addy.io answered locally: nothing leaves the machine.
async function fakeAddy(context) {
  await context.route('https://app.addy.io/**', async (route) => {
    const request = route.request();
    const call = `${request.method()} ${new URL(request.url()).pathname.replace('/api/v1', '')}`;
    if (request.headers().authorization !== `Bearer ${ADDY_KEY}`) {
      return route.fulfill({ status: 401 });
    }
    if (call === 'GET /account-details') {
      return route.fulfill({ json: { data: { username: 'alex', subscription: null } } });
    }
    if (call === 'GET /domain-options') {
      return route.fulfill({ json: { data: ['anonaddy.me', 'alex.anonaddy.me'] } });
    }
    if (call === 'GET /aliases') {
      return route.fulfill({ json: { data: [], meta: { last_page: 1 } } });
    }
    if (call === 'POST /aliases') {
      const { description } = request.postDataJSON();
      const alias = { id: 'id-1', email: ADDY_ALIAS, active: true, description };
      return route.fulfill({ status: 201, json: { data: alias } });
    }
    return route.fulfill({ status: 404 });
  });
}

async function acceptConsent(context) {
  const worker = await serviceWorkerOf(context);
  await worker.evaluate(async () => {
    const { local } = globalThis.chrome.storage;
    const key = 'if_app_settings_v1';
    let stored = (await local.get(key))[key];
    for (let i = 0; !stored && i < 100; i++) {
      await new Promise((done) => setTimeout(done, 50));
      stored = (await local.get(key))[key];
    }
    await local.set({ [key]: { ...stored, consentAccepted: true } });
  });
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const server = await startSite();
  const { port } = server.address();
  const rules = [
    ...SITES.map((host) => `MAP ${host} 127.0.0.1:${port}`),
    'MAP app.addy.io ~NOTFOUND',
  ].join(', ');

  const extensionPath = await extensionWithAddyHost();
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    viewport: size,
    colorScheme: 'light',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      `--host-resolver-rules=${rules}`,
    ],
  });
  try {
    await fakeAddy(context);
    await acceptConsent(context);
    const worker = await serviceWorkerOf(context);
    const extensionId = worker.url().split('/')[2];
    const base = `chrome-extension://${extensionId}`;
    const shot = (target, name) => target.screenshot({ path: join(outDir, name) });
    const shotWithoutCut = async (target, name) => {
      await zoomToAvoidCut(target);
      await shot(target, name);
    };

    const admin = await context.newPage();
    await admin.goto(`${base}/popup.html`);
    await admin.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
    await admin.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
    await admin.getByRole('button', { name: 'Set up with Passphrase' }).click();
    await admin.getByRole('button', { name: 'Lock vault' }).waitFor();
    await send(admin, 'SET_APP_SETTINGS', { autoLockSeconds: null });
    await send(admin, 'SET_PERSONAL_DATA', PROFILE);

    // Each site gets generated values and an alias-free fill, so the ledger has history.
    for (const host of SITES) {
      const site = await context.newPage();
      await site.goto(`http://${host}/`);
      await site.waitForTimeout(SETTLE_MS * 2);
      await clickFillAll(site);
      await site.waitForTimeout(SETTLE_MS);
      await site.close();
    }

    // 1. The menu beside a field, with addy.io connected so it offers Alias and Generated.
    await send(admin, 'ALIAS_CONNECT', { provider: 'addy', apiKey: ADDY_KEY });
    const signup = await context.newPage();
    await signup.goto(`http://${SITES[0]}/`);
    await signup.waitForTimeout(SETTLE_MS * 2);
    await openFieldMenu(signup, 'input[name=email]');
    await signup.waitForTimeout(SETTLE_MS * 2);
    await shot(signup, '01-in-page-menu.png');

    // 2. The popup, on a white page.
    const tabId = await worker.evaluate(async (host) => {
      const tabs = await globalThis.chrome.tabs.query({});
      return tabs.find((t) => t.pendingUrl?.includes(host) || t.url?.includes(host))?.id ?? null;
    }, SITES[0]);
    await signup.keyboard.press('Escape');
    const popup = await context.newPage();
    await popup.addInitScript(
      ({ id, url }) => {
        globalThis.chrome.tabs.query = async () => [{ id, url }];
      },
      { id: tabId, url: `http://${SITES[0]}/` },
    );
    await popup.goto(`${base}/popup.html`);
    await popup.getByTestId('fields-found').waitFor();
    const answers = popup.locator('select');
    await answers.nth(0).selectOption('real');
    await answers.nth(1).selectOption('synthetic');
    await answers.nth(2).selectOption('synthetic');
    // The whole popup at its content's height, scaled down when that is taller than the window.
    await popup.addStyleTag({
      content: `html { display: flex; justify-content: center; align-items: center; min-height: 100vh; overflow: hidden; background: #fff; }
        body { margin: 0; height: auto; overflow: visible; box-shadow: 0 0 0 1px #dde3ea, 0 12px 40px rgb(15 23 42 / 0.12); }`,
    });
    await popup.waitForTimeout(SETTLE_MS);
    const popupHeight = await popup.evaluate(() => document.body.getBoundingClientRect().height);
    const popupZoom = Math.min(1, (size.height - 2 * POPUP_MARGIN) / popupHeight);
    await popup.addStyleTag({ content: `body { zoom: ${popupZoom}; }` });
    await popup.waitForTimeout(SETTLE_MS);
    await shot(popup, '02-popup.png');

    // 3 to 5. The Dashboard.
    const dashboard = await context.newPage();
    await dashboard.goto(`${base}/options.html`);
    await dashboard.waitForTimeout(SETTLE_MS);
    await shotWithoutCut(dashboard, '03-dashboard-overview.png');
    await dashboard.getByRole('button', { name: 'Personal data' }).click();
    await dashboard.waitForTimeout(SETTLE_MS);
    await shotWithoutCut(dashboard, '04-personal-data.png');
    await dashboard.getByRole('button', { name: 'Backup', exact: true }).click();
    await dashboard.getByPlaceholder('Choose a backup passphrase').fill('an example passphrase');
    await dashboard.mouse.click(900, 600);
    await dashboard.waitForTimeout(SETTLE_MS);
    await shot(dashboard, '05-backup.png');
  } finally {
    await context.close();
    server.close();
    server.closeAllConnections();
  }
}

// The largest zoom (down to 0.7) at which the bottom edge of the window falls between two
// boxes, so no field or card is cut in half.
async function zoomToAvoidCut(target) {
  const zoom = await target.evaluate(
    ({ height, min }) => {
      const boxes = [...document.body.querySelectorAll('*')]
        .filter(
          (el) =>
            el.matches('input, select, button, p, label, h1, h2, h3, li') ||
            Number.parseFloat(getComputedStyle(el).borderTopWidth) > 0,
        )
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.height > 0);
      for (let z = 1; z >= min; z -= 0.01) {
        const edge = height / z;
        if (!boxes.some((rect) => rect.top < edge && rect.bottom > edge)) return z;
      }
      return min;
    },
    { height: size.height, min: 0.7 },
  );
  await target.addStyleTag({ content: `html { zoom: ${zoom}; }` });
}

async function boxOf(site, selector) {
  const { rect, width } = await site.locator(selector).evaluate((el) => ({
    rect: el.getBoundingClientRect().toJSON(),
    width: document.documentElement.clientWidth,
  }));
  return {
    box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    width,
  };
}

const asPoint = (box) => [box.left + box.width / 2, box.top + box.height / 2];

async function clickFillAll(site) {
  const { box, width } = await boxOf(site, 'form');
  await site.mouse.click(...asPoint(formButtonBox(box, width)));
}

async function openFieldMenu(site, selector) {
  const { box, width } = await boxOf(site, selector);
  await site.mouse.click(...asPoint(buttonBox(box, width)));
}

await main();
