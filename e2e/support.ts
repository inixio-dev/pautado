// SPDX-License-Identifier: AGPL-3.0-only
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const PASSWORD = 'correct horse battery staple';

export async function expectAccessible(page: Page, name: string) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((animation) => animation.playState !== 'running'),
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
          .map(
            (n) =>
              `${n.target.join(' ')}\n    ${n.html.slice(0, 200)}\n    ${n.failureSummary?.split('\n').slice(1).join(' ')}`,
          )
          .join('\n  ')}`,
    );
  expect(serious, `Accessibility problems on ${name}`).toEqual([]);
}

export function admin(...args: string[]): string {
  const env = JSON.parse(readFileSync('e2e/.env.state.json', 'utf8')) as Record<
    string,
    string
  >;
  return execFileSync('node', ['dist/apps/api/main.js', 'admin', ...args], {
    env: { ...process.env, ...env, LOG_LEVEL: 'error' },
    encoding: 'utf8',
  });
}

export async function signUp(
  page: Page,
  name: string,
  email: string,
  path = '/register',
) {
  await page.goto(path);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export const SRT = Buffer.from(
  [
    '1\n00:00:01,000 --> 00:00:02,500\nHello, Doctor.\n',
    '2\n00:00:03,000 --> 00:00:04,500\nRun!\n',
    '3\n00:00:05,000 --> 00:00:06,500\nIt is bigger on the inside.\n',
  ].join('\n'),
);
