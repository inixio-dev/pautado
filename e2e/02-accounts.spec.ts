// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { admin, expectAccessible, PASSWORD, signIn } from './support.js';

test.describe.configure({ mode: 'serial' });

test('someone who forgot the password gets back in with a reset link', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expectAccessible(page, 'forgot password');
  await page.getByLabel('Email').fill('tina@example.com');
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(
    page.getByText('If an account uses tina@example.com'),
  ).toBeVisible();

  const link = admin('users', 'reset-link', 'tina@example.com').split('\n')[0];
  await page.goto(new URL(link).pathname + new URL(link).search);
  await expectAccessible(page, 'reset password');
  await page
    .getByLabel('New password', { exact: true })
    .fill('a-new-password-for-tina');
  await page
    .getByLabel('Repeat the new password')
    .fill('a-new-password-for-tina');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).toHaveURL(/\/projects$/);
});

test('the only owner of a shared project is told what to do first', async ({
  page,
}) => {
  await signIn(page, 'olivia@example.com', PASSWORD);
  await expect(page).toHaveURL(/\/projects$/);
  await page.goto('/account');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByLabel('Enter your password to confirm').fill(PASSWORD);
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByText(/only owner of these projects/)).toBeVisible();
  await page.getByRole('link', { name: 'Space Series' }).click();
  await expect(page).toHaveURL(/\/members$/);
});

test('the account page changes the name and deletes the account', async ({
  page,
}) => {
  await signIn(page, 'tina@example.com', 'a-new-password-for-tina');
  await page.getByRole('link', { name: 'Tina Translator' }).click();
  await expectAccessible(page, 'account');
  await page.getByLabel('Name').fill('Tina T.');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('link', { name: 'Tina T.' })).toBeVisible();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my data' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(
    /^pautado-personal-data-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const data = JSON.parse(readFileSync(await file.path(), 'utf8'));
  expect(data.account).toMatchObject({
    email: 'tina@example.com',
    displayName: 'Tina T.',
  });

  await page.getByRole('button', { name: 'Delete account' }).click();
  await page
    .getByLabel('Enter your password to confirm')
    .fill('a-new-password-for-tina');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/login/);
  await signIn(page, 'tina@example.com', 'a-new-password-for-tina');
  await expect(page.getByText('Wrong email or password.')).toBeVisible();
  expect(admin('users', 'list')).not.toContain('tina@example.com');
});

test('legal pages and content reports work without an account', async ({
  page,
}) => {
  await page.goto('/legal');
  await expect(page.getByText('Browser tests')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Terms of use' }),
  ).toBeVisible();
  await expectAccessible(page, 'legal');
  await page.getByRole('link', { name: 'Report content' }).first().click();
  await expectAccessible(page, 'report');
  await page
    .getByLabel(/Where is it/)
    .fill('https://pautado.example/projects/1');
  await page
    .getByLabel(/Why is it illegal/)
    .fill('It copies a commercial translation.');
  await page.getByLabel('Your name').fill('Rights Holder');
  await page.getByLabel('Email').fill('legal@studio.example');
  await page.getByLabel(/I believe in good faith/).check();
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(
    page.getByText(/Report received\. Its reference is/),
  ).toBeVisible();
  expect(admin('reports', 'list')).toContain(
    'https://pautado.example/projects/1',
  );
});

test('a disabled account is signed out at once', async ({ page }) => {
  await signIn(page, 'olivia@example.com', PASSWORD);
  await expect(page).toHaveURL(/\/projects$/);
  admin('users', 'disable', 'olivia@example.com');
  await page.getByRole('link', { name: 'Space Series' }).click();
  await expect(page).toHaveURL(/\/login/);
  admin('users', 'enable', 'olivia@example.com');
  await signIn(page, 'olivia@example.com', PASSWORD);
  await expect(page).toHaveURL(/\/projects$/);
});
