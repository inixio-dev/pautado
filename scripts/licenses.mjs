// SPDX-License-Identifier: AGPL-3.0-only
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const COMPATIBLE = new Set([
  '0BSD',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'CC-BY-4.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'LGPL-2.1-or-later',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'Python-2.0',
  'Unlicense',
  'WTFPL',
  'Zlib',
]);

function licenseOf(manifest) {
  const value = manifest.license ?? manifest.licenses;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map((l) => (typeof l === 'string' ? l : l.type)).join(' OR ');
  }
  if (value && typeof value === 'object') return value.type;
  return 'UNKNOWN';
}

function acceptable(expression) {
  const clean = expression.replace(/[()]/g, '').trim();
  if (clean.includes(' OR '))
    return clean.split(' OR ').some((part) => acceptable(part));
  if (clean.includes(' AND '))
    return clean.split(' AND ').every((part) => acceptable(part));
  return COMPATIBLE.has(clean);
}

function productionPackages(dir) {
  const tree = JSON.parse(
    execFileSync('npm', ['ls', '--omit=dev', '--all', '--json', '--long'], {
      cwd: dir,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
  const found = new Map();
  const walk = (node) => {
    for (const child of Object.values(node.dependencies ?? {})) {
      if (!child.path || found.has(child.path)) continue;
      found.set(child.path, child);
      walk(child);
    }
  };
  walk(tree);
  return [...found.values()].map((node) => {
    const manifest = JSON.parse(
      readFileSync(join(node.path, 'package.json'), 'utf8'),
    );
    const licenseFile = readdirSync(node.path).find((f) =>
      /^(licen[cs]e|copying|notice)/i.test(f),
    );
    return {
      name: manifest.name,
      version: manifest.version,
      license: licenseOf(manifest),
      text: licenseFile
        ? readFileSync(join(node.path, licenseFile), 'utf8').trim()
        : null,
    };
  });
}

const root = resolve(new URL('..', import.meta.url).pathname);
const targets = { api: root, web: join(root, 'apps/web') };
const args = process.argv.slice(2);
const writeIndex = args.indexOf('--write');
const output = writeIndex >= 0 ? args[writeIndex + 1] : null;
const only = args.find((a) => a in targets);

let problems = 0;
for (const [name, dir] of Object.entries(targets)) {
  if (only && name !== only) continue;
  if (!existsSync(join(dir, 'node_modules'))) {
    console.error(`${name}: run npm ci first`);
    process.exit(1);
  }
  const packages = productionPackages(dir).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const byLicense = new Map();
  for (const pkg of packages) {
    byLicense.set(pkg.license, (byLicense.get(pkg.license) ?? 0) + 1);
    if (!acceptable(pkg.license)) {
      problems++;
      console.error(
        `${name}: ${pkg.name}@${pkg.version} has licence ${pkg.license}`,
      );
    }
  }
  console.log(
    `${name}: ${packages.length} production packages: ${[...byLicense]
      .sort((a, b) => b[1] - a[1])
      .map(([license, count]) => `${license} ${count}`)
      .join(', ')}`,
  );
  if (output && only === name) {
    writeFileSync(
      output,
      [
        'Pautado includes the following third-party software.',
        '',
        ...packages.map((pkg) =>
          [
            `${'='.repeat(72)}`,
            `${pkg.name} ${pkg.version} (${pkg.license})`,
            '',
            pkg.text ?? '(no licence file in the package)',
            '',
          ].join('\n'),
        ),
      ].join('\n'),
    );
    console.log(`${name}: wrote ${output}`);
  }
}
if (problems > 0) {
  console.error(`${problems} package(s) need a licence review.`);
  process.exit(1);
}
