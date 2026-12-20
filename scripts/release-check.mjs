// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';

const escapeRegExp = (value) => value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

const tag = process.argv[2] ?? '';
const version = tag.replace(/^v/, '');
const versions = ['package.json', 'apps/web/package.json'].map((file) => [
  file,
  JSON.parse(readFileSync(file, 'utf8')).version,
]);
const problems = versions
  .filter(([, v]) => v !== version)
  .map(([file, v]) => `${file} says ${v}, the tag says ${version}`);
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  problems.push(`"${tag}" is not a version tag such as v1.2.3`);
}

const changelog = readFileSync('CHANGELOG.md', 'utf8');
const heading = new RegExp(
  `^## \\[${escapeRegExp(version)}\\] - (.+)$`,
  'm',
);
const match = heading.exec(changelog);
if (!match) {
  problems.push(`CHANGELOG.md has no "## [${version}] - <date>" section`);
} else if (!/^\d{4}-\d{2}-\d{2}$/.test(match[1].trim())) {
  problems.push(
    `The CHANGELOG.md section for ${version} needs the release date, not "${match[1]}"`,
  );
}

if (problems.length > 0) {
  problems.forEach((p) => console.error(p));
  process.exit(1);
}

const start = match.index + match[0].length;
const next = changelog.slice(start).search(/^## \[/m);
const notes = changelog
  .slice(start, next < 0 ? undefined : start + next)
  .trim();
if (process.argv.includes('--notes')) {
  process.stdout.write(`${notes}\n`);
} else {
  console.log(`Ready to release ${version}.`);
}
