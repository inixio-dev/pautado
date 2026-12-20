// SPDX-License-Identifier: AGPL-3.0-only
// Writes shields.io endpoint badges for coverage and the OpenSSF Scorecard,
// coloured by our own thresholds instead of shields.io's scale.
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
};

async function getJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`${url}: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

function colourFor(value, thresholds) {
  return thresholds.find(([min]) => value >= min)?.[1] ?? 'lightgrey';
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
    color: colourFor(value, badge.thresholds),
  };
  await writeFile(
    join(outDir, `${name}.json`),
    JSON.stringify(endpoint) + '\n',
  );
  console.log(`${name}: ${endpoint.message} (${endpoint.color})`);
}
