// #124: what a visitor gets who was here before the theme changed. Keycloak
// keeps a theme file's address when the theme changes and lets browsers keep
// it for 30 days, so a test with an empty cache cannot see the problem. Here
// one browser context first visits the old theme, then the theme is replaced
// on the same address and the same context visits again (keycloak-cached in
// docker-compose.test.yml).
import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { adminToken } from '../realm-admin';

const BASE = process.env.KEYCLOAK_CACHED_BASE_URL ?? 'http://localhost:8181';
const REALM = 'test-apiary';
const REPO = path.resolve(__dirname, '../..');
const THEMES = path.resolve(__dirname, '../upgrade-themes');
const SERVED = path.join(THEMES, 'apiary');

// The theme installed before the change of look, whose files browsers hold.
const OLD = 'eb1f78c794ff697d46a2188326334153dcf98482';
// The new look as first installed (#117), under the old files' names.
const SAME_NAMES = '59de258e32a6c27f86c1f03e406eb29778da1450';

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const OTP_USER = 'upgrade-otp-user';
const PASSWORD = 'test-password-only';

function git(...args: string[]) {
  return execFileSync('git', ['-c', 'safe.directory=*', '-C', REPO, ...args], { maxBuffer: 64 * 1024 * 1024 });
}

/** themes/apiary of a commit, or of the working tree, into `into`. */
function takeTheme(commit: string | null, into: string) {
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  if (commit === null) {
    cpSync(path.join(REPO, 'themes/apiary'), into, { recursive: true });
    return;
  }
  try {
    git('cat-file', '-e', `${commit}^{commit}`);
  } catch {
    // CI checks out one commit only.
    git('fetch', '--depth=1', 'origin', commit);
  }
  execFileSync('tar', ['-x', '--strip-components=2', '-C', into], {
    input: git('archive', commit, 'themes/apiary'),
  });
}

/** Replaces the served theme's files, as an install does. */
function install(commit: string | null) {
  takeTheme(commit, SERVED);
}

const authUrl = (extra: Record<string, string> = {}) =>
  `${BASE}/realms/${REALM}/protocol/openid-connect/auth?${new URLSearchParams({
    client_id: 'theme-test-client',
    response_type: 'code',
    scope: 'openid',
    redirect_uri: `${BASE}/realms/${REALM}/theme-test-landing`,
    ...extra,
  })}`;

// In the order visited. The account console signs in and so comes last.
const PAGES: { name: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: 'sign-in',
    open: async (page) => {
      await page.goto(authUrl());
      await page.waitForSelector('#username');
    },
  },
  {
    name: 'error',
    open: async (page) => {
      await page.goto(authUrl({ redirect_uri: 'http://nowhere.invalid/' }));
      await page.waitForSelector('#kc-error-message');
    },
  },
  {
    name: 'second factor',
    open: async (page) => {
      await page.goto(authUrl());
      await page.locator('#username').fill(OTP_USER);
      await page.locator('#username').press('Enter');
      await page.locator('#password').fill(PASSWORD);
      await page.locator('input[type="submit"], button[type="submit"]').click();
      await page.waitForSelector('#otp');
    },
  },
  {
    name: 'account console',
    open: async (page) => {
      await page.context().clearCookies();
      await page.goto(`${BASE}/realms/${REALM}/account/`);
      await page.locator('#username').fill('test-user-consent');
      await page.locator('#username').press('Enter');
      await page.locator('#password').fill(PASSWORD);
      await page.locator('input[type="submit"], button[type="submit"]').click();
      await page.locator('input[name="username"]').waitFor();
    },
  },
];

/** The theme files this page uses that are not what the served theme holds. */
async function staleFiles(page: Page) {
  // Everything the page was built from: what it asked for, and what it names.
  const used = await page.evaluate(() => {
    const asked = performance.getEntriesByType('resource').map((entry) => entry.name);
    const named = [...document.querySelectorAll<HTMLElement>('link[href], script[src], img[src]')].map(
      (element) => (element as HTMLLinkElement).href || (element as HTMLImageElement).src,
    );
    return [...new Set([...asked, ...named])];
  });
  const stale: string[] = [];
  let compared = 0;
  for (const url of used) {
    const match = new URL(url).pathname.match(/\/resources\/[^/]+\/(login|account)\/apiary\/(.+)$/);
    if (!match) continue;
    const file = path.join(SERVED, match[1], 'resources', match[2]);
    // The browser's own copy where it has one: what the page was built from.
    const got = await page.evaluate(async (address) => {
      const response = await fetch(address, { cache: 'force-cache' });
      const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
      return {
        status: response.status,
        sha: Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''),
      };
    }, url);
    if (got.status !== 200) stale.push(`${match[1]}/${match[2]}: ${got.status}`);
    // A file the theme does not hold is the parent theme's.
    if (!existsSync(file)) continue;
    compared += 1;
    if (got.sha !== createHash('sha256').update(readFileSync(file)).digest('hex'))
      stale.push(`${match[1]}/${match[2]}: an older copy`);
  }
  expect(compared, 'theme files looked at').toBeGreaterThan(2);
  return stale;
}

async function look(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  return page.screenshot({ animations: 'disabled', caret: 'hide' });
}

async function open(browser: Browser, scheme: 'light' | 'dark', width: keyof typeof VIEWPORTS) {
  return browser.newContext({ colorScheme: scheme, viewport: VIEWPORTS[width] });
}

async function visit(context: BrowserContext, which: (typeof PAGES)[number]) {
  const page = await context.newPage();
  await which.open(page);
  const picture = await look(page);
  return { page, picture };
}

test.describe('#124 a visitor with the old theme in the cache', () => {
  test.beforeAll(async () => {
    const headers = {
      Authorization: `Bearer ${await adminToken(BASE)}`,
      'Content-Type': 'application/json',
    };
    // A user with a one-time code, for the second-factor page.
    const created = await fetch(`${BASE}/admin/realms/${REALM}/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        username: OTP_USER,
        enabled: true,
        email: `${OTP_USER}@apiary.test`,
        emailVerified: true,
        firstName: 'Test',
        lastName: 'User',
        credentials: [
          { type: 'password', value: PASSWORD, temporary: false },
          {
            type: 'otp',
            secretData: JSON.stringify({ value: randomBytes(16).toString('hex') }),
            credentialData: JSON.stringify({ subType: 'totp', digits: 6, period: 30, algorithm: 'HmacSHA256' }),
          },
        ],
      }),
    });
    expect([201, 409], await created.text()).toContain(created.status);
  });

  test.beforeEach(({}, testInfo) => {
    // The test sets its own sizes; one project is enough.
    test.skip(testInfo.project.name !== 'desktop-1440', 'runs once, with its own viewports');
  });

  // Without this the tests below could pass for never having cached anything.
  test('sees the problem: new files under old names leave old copies in use', async ({ browser }) => {
    const context = await open(browser, 'light', 'desktop');
    install(OLD);
    await (await visit(context, PAGES[0])).page.close();

    install(SAME_NAMES);
    const stale = await staleFiles((await visit(context, PAGES[0])).page);
    expect(stale).toContain('login/css/login.css: an older copy');
    expect(stale).toContain('login/js/xore-auth.js: an older copy');
    await context.close();

    const fresh = await open(browser, 'light', 'desktop');
    expect(await staleFiles((await visit(fresh, PAGES[0])).page)).toEqual([]);
    await fresh.close();
  });

  for (const scheme of ['light', 'dark'] as const) {
    for (const width of ['desktop', 'phone'] as const) {
      test(`gets the new theme whole: ${scheme}, ${width}`, async ({ browser }) => {
        const returning = await open(browser, scheme, width);
        install(OLD);
        for (const which of PAGES) await (await visit(returning, which)).page.close();

        install(null);
        // Cookies go, the cache stays: the same visitor, signed out.
        await returning.clearCookies();
        const newcomer = await open(browser, scheme, width);
        for (const which of PAGES) {
          const again = await visit(returning, which);
          const first = await visit(newcomer, which);
          expect(await staleFiles(again.page), `${which.name}: old copies in use`).toEqual([]);
          // The one file the parent's template names by itself, unless the
          // theme declares it. (The account console has Keycloak's own.)
          if (which.name !== 'account console')
            await expect(again.page.locator('link[rel="icon"]')).toHaveAttribute(
              'href',
              /\/img\/favicon-[0-9a-f]{8}\.ico$/,
            );
          expect(
            again.picture.equals(first.picture),
            `${which.name}: looks as it does with an empty cache`,
          ).toBe(true);
          await again.page.close();
          await first.page.close();
        }
        await returning.close();
        await newcomer.close();
      });
    }
  }

  test.afterAll(() => {
    rmSync(SERVED, { recursive: true, force: true });
  });
});
