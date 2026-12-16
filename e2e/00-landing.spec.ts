// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';
import { expectAccessible } from './support.js';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`guests see the landing page (${colorScheme} theme)`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: 'en-GB', colorScheme });
    const page = await context.newPage();
    await page.goto('/');
    await expect(
      page.getByRole('img', {
        name: 'Pautado: collaborative subtitle translation for audiovisual translators',
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Made for subtitle teams' }),
    ).toBeVisible();
    await expectAccessible(page, `landing (${colorScheme})`);
    await context.close();
  });
}

test('the address can ask for Spanish, and the language menu still wins', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'en-GB' });
  const page = await context.newPage();
  await page.goto('/?lang=es');
  await expect(
    page.getByRole('heading', {
      name: 'Pensado para equipos de subtitulación',
    }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('en');
  await expect(
    page.getByRole('heading', { name: 'Made for subtitle teams' }),
  ).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await context.close();
});

test('the demo checks subtitles, follows the review and downloads a file', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Try the demo' }).click();
  await expect(page).toHaveURL(/#demo$/);

  const third = page.getByRole('textbox', {
    name: 'Translation of subtitle 3',
  });
  await third.fill('¡Espera! Llévate al menos la linterna.');
  await expect(page.getByText('3 of 3 translated')).toBeVisible();

  const second = page.getByRole('textbox', {
    name: 'Translation of subtitle 2',
  });
  await expect(
    page.getByText('60 characters in a line (max 42)'),
  ).toBeVisible();
  await second.fill('Quédate aquí.\nVoy a mirar.');
  await expect(page.getByText(/characters in a line/)).toHaveCount(0);
  await expectAccessible(page, 'demo');

  await page.getByRole('button', { name: 'Send to review' }).click();
  await expect(second).not.toBeEditable();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download .srt' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('pautado-demo.es.srt');
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).toString()).toContain(
    '2\n00:00:03,400 --> 00:00:05,000\nQuédate aquí.\nVoy a mirar.',
  );
});
