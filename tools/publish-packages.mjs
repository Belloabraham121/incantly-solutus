#!/usr/bin/env node
/**
 * Publishes every staged @incantly/* package in dist/packages/<pkg>/ in topological order to GitHub Packages.
 *
 * Flags:
 *   --dry-run   Runs `npm publish --dry-run` against every staged package without pushing to the registry.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const release = JSON.parse(readFileSync(join(root, 'release.json'), 'utf8'));
const dryRun = process.argv.includes('--dry-run');
const stageRoot = join(root, 'dist', 'packages');

if (!existsSync(stageRoot)) {
  process.stderr.write('publish-packages: dist/packages/ does not exist. Run "npm run build:packages" first.\n');
  process.exit(1);
}

if (!dryRun && !process.env.NODE_AUTH_TOKEN) {
  process.stderr.write('publish-packages: NODE_AUTH_TOKEN is required to publish to GitHub Packages.\n');
  process.exit(1);
}

for (const shortName of release.packages) {
  const pkgDir = join(stageRoot, shortName);
  const manifestPath = join(pkgDir, 'package.json');
  if (!existsSync(manifestPath)) {
    process.stderr.write(`publish-packages: missing ${manifestPath}.\n`);
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const spec = `${manifest.name}@${manifest.version}`;

  if (!dryRun) {
    let alreadyPublished;
    try {
      const remoteVersion = execFileSync('npm', ['view', spec, 'version', '--registry', release.registry], {
        cwd: pkgDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      alreadyPublished = remoteVersion === manifest.version;
    } catch {
      alreadyPublished = false;
    }
    if (alreadyPublished) {
      process.stdout.write(`  skipped ${spec} (already published on ${release.registry})\n`);
      continue;
    }
  }

  const publishArgs = ['publish', '--registry', release.registry, ...(dryRun ? ['--dry-run'] : [])];
  execFileSync('npm', publishArgs, { cwd: pkgDir, stdio: 'inherit' });
  process.stdout.write(`  ${dryRun ? 'dry-run verified' : 'published'} ${spec}\n`);
}

process.stdout.write(`publish-packages: ${dryRun ? 'dry-run completed' : 'published all packages'} (${release.packages.length} packages).\n`);
