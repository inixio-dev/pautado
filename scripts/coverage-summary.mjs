// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';

const [suite, title = 'Coverage'] = process.argv.slice(2);
const { total } = JSON.parse(
  readFileSync(`coverage/${suite}/coverage-summary.json`, 'utf8'),
);
const metrics = ['lines', 'statements', 'functions', 'branches'];

console.log(`### ${title}\n`);
console.log('| Metric | Covered | Total | % |');
console.log('|---|---:|---:|---:|');
for (const metric of metrics) {
  const { covered, total: count, pct } = total[metric];
  console.log(`| ${metric} | ${covered} | ${count} | ${pct}% |`);
}
