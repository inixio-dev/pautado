// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const source = read('../src/locale/messages.json').translations;
const placeholders = (text) =>
  [...text.matchAll(/\{\$[A-Z_0-9a-z]+\}|\{(?:VAR_[A-Z]+|INTERPOLATION(?:_\d+)?)\b/g)]
    .map(([match]) => match)
    .sort()
    .join(' ');

const problems = [];
for (const locale of process.argv.slice(2)) {
  const target = read(`../src/locale/messages.${locale}.json`).translations;
  for (const [id, text] of Object.entries(source)) {
    if (!(id in target)) {
      problems.push(`${locale}: missing ${id} (${JSON.stringify(text.trim())})`);
    } else if (placeholders(text) !== placeholders(target[id])) {
      problems.push(`${locale}: ${id} has different placeholders`);
    }
  }
  for (const id of Object.keys(target)) {
    if (!(id in source)) {
      problems.push(`${locale}: ${id} is no longer used`);
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Every message is translated.');
