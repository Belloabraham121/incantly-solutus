import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();

describe('private GitHub Packages SDK release pipeline', () => {
  it('release.json targets GitHub Packages under Incantly and excludes private server/studio apps', () => {
    const release = JSON.parse(readFileSync(join(root, 'release.json'), 'utf8'));
    expect(release.scope).toBe('@incantly');
    expect(release.registry).toBe('https://npm.pkg.github.com');
    expect(release.repository).toBe('git+https://github.com/Incantly/incantly-solutus.git');
    expect(release.packages).toEqual([
      'kernel',
      'modes',
      'plot',
      'symbolic',
      'view',
      'ui',
      'audio',
      'sdk',
      'board',
      'tiptap',
      'teacher',
    ]);
    expect(release.packages).not.toContain('server');
    expect(release.packages).not.toContain('studio');
  });

  it('CHANGELOG.md passes release-notes validation and extracts detailed notes for the active version', () => {
    const release = JSON.parse(readFileSync(join(root, 'release.json'), 'utf8'));
    const checkOut = execFileSync(process.execPath, [join(root, 'tools/release-notes.mjs'), 'check'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(checkOut).toContain(`v${release.version} is complete and valid`);

    const extracted = execFileSync(process.execPath, [join(root, 'tools/release-notes.mjs'), 'extract', release.version], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(extracted).toContain('### Release Summary');
    expect(extracted).toContain('### Features');
    expect(extracted).toContain('### Bug Fixes');
    expect(extracted).toContain('@incantly:registry=https://npm.pkg.github.com');
  });

  it('release-notes validator refuses missing versions and TODO placeholder summaries', () => {
    const missing = spawnSync(process.execPath, [join(root, 'tools/release-notes.mjs'), 'check', '99.99.99'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('has no "## [99.99.99]" section');

    const tmp = mkdtempSync(join(tmpdir(), 'incantly-release-notes-'));
    try {
      writeFileSync(join(tmp, 'release.json'), JSON.stringify({ version: '0.9.0', scope: '@incantly', packages: ['kernel'] }));
      writeFileSync(
        join(tmp, 'CHANGELOG.md'),
        ['# Changelog', '', '## [0.9.0] - 2026-12-13', '', '### Release Summary', '', 'TODO: fill this in later.', '', '### Features', '', '- Added feature X to kernel.'].join('\n'),
      );
      const todoRes = spawnSync(process.execPath, [join(root, 'tools/release-notes.mjs'), 'check'], {
        cwd: tmp,
        encoding: 'utf8',
      });
      expect(todoRes.status).not.toBe(0);
      expect(todoRes.stderr).toContain('placeholder text');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('GitHub Actions release workflow guards publishing strictly to Incantly/incantly-solutus and GitHub Packages', () => {
    const wf = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');
    expect(wf).toContain("github.repository == 'Incantly/incantly-solutus'");
    expect(wf).toContain("registry-url: 'https://npm.pkg.github.com'");
    expect(wf).not.toContain('registry.npmjs.org');
    expect(wf).toContain('packages: write');
    expect(wf).toContain('--notes-file dist/RELEASE_NOTES.md');
  });
});
