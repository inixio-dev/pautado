// SPDX-License-Identifier: AGPL-3.0-only
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expectAccessible, signIn, signUp, SRT } from './support.js';

test.describe.configure({ mode: 'serial' });

/** The list of subtitles in the editor: the timeline above it shows them too. */
const subtitles = (page: Page) => page.getByRole('list', { name: 'Subtitles' });

// Signing in is rate limited per address, and every test runs from the same
// one: the tests that are not about signing in reuse Olivia's session.
let olivia: Awaited<ReturnType<BrowserContext['storageState']>> | undefined;

function asOlivia(
  browser: Browser,
  options: Parameters<Browser['newContext']>[0] = {},
) {
  if (!olivia) throw new Error('Olivia has not signed in yet');
  return browser.newContext({
    locale: 'en-GB',
    ...options,
    storageState: olivia,
  });
}

test('the first account creates a project and translates with a teammate in real time', async ({
  page,
  browser,
}) => {
  await page.goto('/login');
  await expectAccessible(page, 'sign in');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expectAccessible(page, 'register');
  await signUp(page, 'Olivia Owner', 'olivia@example.com');
  await expect(page).toHaveURL(/\/projects$/);
  await expectAccessible(page, 'empty project list');

  await page.getByRole('button', { name: 'New project' }).first().click();
  await page.getByLabel('Name').fill('Space Series');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/projects\/[a-f0-9]{24}$/);
  const projectUrl = page.url();

  await page.getByRole('button', { name: 'Add media' }).click();
  await page.getByLabel('Title').fill('Pilot');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectAccessible(page, 'project media');
  await page.getByRole('link', { name: 'Pilot' }).click();
  await page.getByRole('button', { name: 'New translation' }).click();
  await page.getByLabel('Into', { exact: true }).fill('es');
  await page.getByRole('button', { name: 'Create translation' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectAccessible(page, 'media page');
  await page.getByRole('link', { name: /English → Spanish/ }).click();
  await expect(page).toHaveURL(/\/translations\/[a-f0-9]{24}$/);
  const editorUrl = page.url();

  await page.locator('input[type=file]').setInputFiles({
    name: 'pilot.srt',
    mimeType: 'application/x-subrip',
    buffer: SRT,
  });
  await expect(subtitles(page).getByText('Hello, Doctor.')).toBeVisible();
  await expectAccessible(page, 'editor');

  await page.goto(`${projectUrl}/members`);
  await page.getByRole('button', { name: 'Create link' }).click();
  const link = await page.getByLabel('Invitation link').inputValue();
  await expectAccessible(page, 'members');

  const teammate = await browser.newContext({ locale: 'en-GB' });
  const tina = await teammate.newPage();
  await signUp(
    tina,
    'Tina Translator',
    'tina@example.com',
    new URL(link).pathname.replace('/invite/', '/register?invite='),
  );
  await expect(tina).toHaveURL(projectUrl);
  await tina.goto(editorUrl);
  await expect(subtitles(tina).getByText('Hello, Doctor.')).toBeVisible();

  await page.goto(editorUrl);
  await page
    .getByRole('button', { name: 'Edit translation of subtitle 1' })
    .click();
  await expect(
    page.getByLabel('Start of subtitle 1', { exact: true }),
  ).toHaveValue('00:00:01,000');
  await expectAccessible(page, 'editor while editing');

  // Tina sees who is here and who holds the subtitle, in Olivia's colour, in both themes.
  const here = tina.getByRole('list', { name: 'Here now' });
  await expect(
    here.getByRole('img', { name: 'Olivia Owner, connected' }),
  ).toHaveText('OO');
  await expect(page.getByRole('list', { name: 'Here now' })).toContainText(
    'TT',
  );
  await expect(
    subtitles(tina).getByText('Olivia Owner is editing'),
  ).toBeVisible();
  await expectAccessible(tina, 'editor with a teammate editing');
  await tina.evaluate(() => localStorage.setItem('pautado.theme', 'dark'));
  await tina.reload();
  await expect(tina.locator('html')).toHaveClass(/dark/);
  await expect(
    subtitles(tina).getByText('Olivia Owner is editing'),
  ).toBeVisible();
  await expect(here.getByRole('img')).toHaveCount(1);
  await expectAccessible(tina, 'editor with a teammate editing (dark theme)');
  await page.getByLabel('Search the subtitles').fill('inside');
  await expect(page.getByText('1 found')).toBeVisible();
  await expect(
    subtitles(page).getByText('It is bigger on the inside.'),
  ).toBeVisible();
  await expect(subtitles(page).getByText('Run!')).toBeHidden();
  await expectAccessible(page, 'editor while searching');
  await page.getByLabel('Search the subtitles').fill('');
  await page
    .getByRole('textbox', { name: 'Translation of subtitle 1' })
    .fill('Hola, Doctor.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(subtitles(tina).getByText('Hola, Doctor.')).toBeVisible();

  // Change subtitle 2's timing on the timeline: Tina sees it live.
  await page.getByRole('button', { name: /^Subtitle 2,/ }).click();
  const end = page.getByRole('slider', { name: 'Move the end of subtitle 2' });
  const box = (await end.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  const dragged = await end.getAttribute('aria-valuetext');
  expect(dragged).not.toBe('00:00:04,500');
  await expect(subtitles(tina).getByRole('listitem').nth(1)).toContainText(
    dragged!,
  );
  const start = page.getByRole('slider', {
    name: 'Move the start of subtitle 2',
  });
  await start.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(start).toHaveAttribute('aria-valuetext', '00:00:03,080');
  await expectAccessible(page, 'editor while changing a timing');
  await page.keyboard.press('Tab');
  await expect(subtitles(tina).getByRole('listitem').nth(1)).toContainText(
    '00:00:03,080',
  );
  await teammate.close();

  await page.getByRole('button', { name: /^Subtitle 2,/ }).click();
  await expect(subtitles(page).getByRole('listitem').nth(1)).toHaveAttribute(
    'aria-current',
    'true',
  );
  await page.keyboard.press('ArrowRight');
  await expect(subtitles(page).getByRole('listitem').nth(2)).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expectAccessible(page, 'editor with a subtitle picked on the timeline');

  // The video plays from this device: no request ever carries it.
  const sent: Buffer[] = [];
  page.on('request', (request) => {
    const body = request.postDataBuffer();
    if (body) {
      sent.push(body);
    }
  });
  await page
    .locator('input[accept="video/*"]')
    .setInputFiles(
      fileURLToPath(new URL('./fixtures/pilot.webm', import.meta.url)),
    );
  const video = page.locator('video');
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.readyState),
    )
    .toBeGreaterThan(0);
  await subtitles(page)
    .getByRole('button', { name: 'Edit translation of subtitle 3' })
    .click();
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.currentTime),
    )
    .toBe(5);
  await expect(page.getByTestId('video-caption')).toHaveText(
    'It is bigger on the inside.',
  );
  await expect(subtitles(page).getByRole('listitem').nth(2)).toContainText(
    'on screen',
  );
  await expectAccessible(page, 'editor with a video');
  await video.evaluate((element: HTMLVideoElement) => element.play());
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.currentTime),
    )
    .toBeGreaterThan(5.5);
  await expect(page.getByTestId('video-caption')).toHaveCount(0, {
    timeout: 3_000,
  });
  await page.keyboard.press('Escape');
  // WebM files start with the EBML signature.
  const signature = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
  expect(sent.some((body) => body.includes(signature))).toBe(false);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  await page.getByRole('menuitem', { name: 'SubRip (.srt)' }).first().click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.srt$/);
});

test('signing in again keeps the session in a cookie, not in storage', async ({
  page,
  context,
}) => {
  await signIn(page, 'olivia@example.com');
  await expect(page).toHaveURL(/\/projects$/);
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  expect(stored).not.toContain('eyJ');
  const cookie = (await context.cookies()).find(
    (c) => c.name === 'pautado_session',
  );
  expect(cookie?.httpOnly).toBe(true);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Space Series' })).toBeVisible();
  // Keep the session, not the theme: each test picks its own colour scheme.
  const state = await context.storageState();
  olivia = {
    ...state,
    origins: state.origins.map((origin) => ({
      ...origin,
      localStorage: origin.localStorage.filter(
        (item) => item.name !== 'pautado.theme',
      ),
    })),
  };
});

test('closing the tab releases the subtitle being edited', async ({
  browser,
}) => {
  const context = await asOlivia(browser);
  const page = await context.newPage();
  await page.goto('/projects');
  await page.getByRole('link', { name: 'Space Series' }).click();
  await page.getByRole('link', { name: 'Pilot' }).click();
  await page.getByRole('link', { name: /English → Spanish/ }).click();
  await expect(page).toHaveURL(/\/translations\/[a-f0-9]{24}$/);
  const translationId = new URL(page.url()).pathname.split('/').pop();
  await page
    .getByRole('button', { name: 'Edit translation of subtitle 2' })
    .click();
  await expect(
    page.getByRole('textbox', { name: 'Translation of subtitle 2' }),
  ).toBeVisible();

  const locks = async () => {
    const response = await context.request.get(
      `/api/translations/${translationId}/cues`,
    );
    const cues = (await response.json()) as { lock: unknown }[];
    return cues.filter((cue) => cue.lock !== null).length;
  };
  expect(await locks()).toBe(1);
  await page.close({ runBeforeUnload: true });
  await expect.poll(locks).toBe(0);
  await context.close();
});

test('quality alerts wrap instead of being cut off on a wide screen', async ({
  browser,
}) => {
  const context = await asOlivia(browser, {
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  await page.goto('/projects');
  await page.getByRole('link', { name: 'Space Series' }).click();
  await page.getByRole('button', { name: 'Add media' }).click();
  await page.getByLabel('Title').fill('Timing');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('link', { name: 'Timing' }).click();
  await page.getByRole('button', { name: 'New translation' }).click();
  await page.getByLabel('Into', { exact: true }).fill('es');
  await page.getByRole('button', { name: 'Create translation' }).click();
  await page.getByRole('link', { name: /English → Spanish/ }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'timing.srt',
    mimeType: 'application/x-subrip',
    buffer: Buffer.from(
      '1\n00:00:01,000 --> 00:00:02,500\nHello.\n\n' +
        '2\n00:00:02,400 --> 00:00:04,000\nToo early.\n',
    ),
  });
  const alert = subtitles(page).getByText(
    'Overlaps the previous subtitle by 100 ms',
  );
  await expect(alert).toBeVisible();
  const clipped = await alert.evaluate(
    (badge) =>
      badge.scrollHeight > badge.clientHeight + 1 ||
      badge.scrollWidth > badge.clientWidth + 1,
  );
  expect(clipped).toBe(false);
  await context.close();
});

test('the interface is available in Spanish', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-ES' });
  const page = await context.newPage();
  await page.goto('/login');
  await expect(
    page.getByRole('button', { name: 'Iniciar sesión' }),
  ).toBeVisible();
  await expectAccessible(page, 'sign in in Spanish');
  await context.close();
});

test('the dark theme is accessible too', async ({ browser }) => {
  const context = await asOlivia(browser, { colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/projects');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expectAccessible(page, 'projects in the dark theme');
  await page.getByRole('link', { name: 'Space Series' }).click();
  await expectAccessible(page, 'project in the dark theme');
  await page.goto('/account');
  await expectAccessible(page, 'account in the dark theme');
  await context.close();
});
