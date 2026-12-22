// SPDX-License-Identifier: AGPL-3.0-only
// Writes shields.io endpoint badges for coverage, the OpenSSF Scorecard and
// the vibe score, coloured by our own thresholds instead of shields.io's scale.
// Usage: node scripts/badges.mjs <output directory>
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const REPO = 'inixio-dev/pautado';

// The first threshold the value reaches gives the colour.
const BADGES = {
  coverage: {
    label: 'Coverage',
    thresholds: [
      [80, 'brightgreen'],
      [60, 'yellow'],
      [0, 'red'],
    ],
    format: (value) => `${Math.round(value)}%`,
    read: async () =>
      (
        await getJson(
          `https://api.codecov.io/api/v2/github/${REPO.replace('/', '/repos/')}/totals/?branch=main`,
        )
      ).totals.coverage,
  },
  scorecard: {
    label: 'OpenSSF Scorecard',
    thresholds: [
      [7, 'brightgreen'],
      [5, 'yellow'],
      [0, 'red'],
    ],
    format: (value) => value.toFixed(1),
    read: async () =>
      (
        await getJson(
          `https://api.securityscorecards.dev/projects/github.com/${REPO}`,
        )
      ).score,
  },
  vibe: {
    label: 'Vibe score',
    // Lower is better: the threshold is the highest score with that colour.
    lowerIsBetter: true,
    thresholds: [
      [20, 'brightgreen'],
      [50, 'yellow'],
      [100, 'red'],
    ],
    format: (value) => `${Math.round(value)}/100`,
    // isvibecoded.com publishes the score only in its badge's title.
    read: async () => {
      const svg = await getText(
        `https://isvibecoded.com/api/badge?repo=${REPO}`,
      );
      return Number(/<title>[^<]*?(\d+)\/100<\/title>/.exec(svg)?.[1]);
    },
  },
};

async function get(url, accept) {
  const response = await fetch(url, { headers: { accept } });
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`);
  }
  return response;
}

async function getJson(url) {
  return (await get(url, 'application/json')).json();
}

async function getText(url) {
  return (await get(url, '*/*')).text();
}

function colourFor(value, { thresholds, lowerIsBetter }) {
  const reached = lowerIsBetter
    ? ([max]) => value <= max
    : ([min]) => value >= min;
  return thresholds.find(reached)?.[1] ?? 'lightgrey';
}

const outDir = process.argv[2];
if (!outDir) {
  console.error('Usage: node scripts/badges.mjs <output directory>');
  process.exit(1);
}
await mkdir(outDir, { recursive: true });

for (const [name, badge] of Object.entries(BADGES)) {
  const value = await badge.read();
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new Error(`${name}: no value in the response`);
  }
  const endpoint = {
    schemaVersion: 1,
    label: badge.label,
    message: badge.format(value),
    color: colourFor(value, badge),
  };
  await writeFile(
    join(outDir, `${name}.json`),
    JSON.stringify(endpoint) + '\n',
  );
  console.log(`${name}: ${endpoint.message} (${endpoint.color})`);
}
