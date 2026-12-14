#!/usr/bin/env node
/**
 * Validates, extracts, and scaffolds detailed release notes in CHANGELOG.md.
 *
 * Commands:
 *   node tools/release-notes.mjs check [version]
 *     Verifies CHANGELOG.md contains a complete, non-placeholder section for [version] (defaults to release.json version)
 *     including "### Release Summary" and at least one detailed change section ("### Features", "### Bug Fixes",
 *     "### Performance", or "### Breaking Changes").
 *
 *   node tools/release-notes.mjs extract [version] [--out <path>]
 *     Validates and extracts the release notes Markdown body (plus private GitHub Packages installation instructions)
 *     for GitHub Releases.
 *
 *   node tools/release-notes.mjs scaffold <version>
 *     Bumps release.json to <version> and prepends a structured section into CHANGELOG.md populated from git commits
 *     since the previous v* tag.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = process.cwd();
const releasePath = join(root, 'release.json');
const changelogPath = join(root, 'CHANGELOG.md');
const release = JSON.parse(readFileSync(releasePath, 'utf8'));

function normalizeVersion(raw) {
  return (raw ?? release.version).replace(/^v/, '').trim();
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Extracts the body under `## [version]` up to the next `## [` heading. */
function findSection(changelogText, version) {
  const headerRe = new RegExp(`^## \\[${escapeRegExp(version)}\\][^\\n]*\\n`, 'm');
  const match = headerRe.exec(changelogText);
  if (match === null) return null;
  const start = match.index + match[0].length;
  const rest = changelogText.slice(start);
  const nextMatch = /^## \[/m.exec(rest);
  const body = (nextMatch === null ? rest : rest.slice(0, nextMatch.index)).trim();
  return { heading: match[0].trim(), body };
}

/** Validates that a release section has detailed prose and required subsections, returning a list of problems. */
function validateSection(version, section) {
  const problems = [];
  if (section === null) {
    problems.push(`CHANGELOG.md has no "## [${version}]" section. Add detailed release notes before releasing v${version}.`);
    return problems;
  }
  const { body } = section;
  if (/TODO|<describe|<fill/i.test(body)) {
    problems.push(`CHANGELOG.md section "## [${version}]" still contains placeholder text (TODO / <describe>).`);
  }
  const summaryMatch = /^### Release Summary\s*\n+([\s\S]*?)(?=^### |\s*$)/m.exec(body);
  if (summaryMatch === null || summaryMatch[1].trim().length < 40) {
    problems.push(`CHANGELOG.md section "## [${version}]" must include a detailed "### Release Summary" (at least 40 characters) explaining what the release entails.`);
  }
  const detailHeadings = ['### Features', '### Bug Fixes', '### Performance', '### Breaking Changes'];
  const presentDetails = detailHeadings.filter((h) => body.includes(h));
  if (presentDetails.length === 0) {
    problems.push(`CHANGELOG.md section "## [${version}]" must include at least one of: ${detailHeadings.join(', ')}.`);
  }
  for (const h of presentDetails) {
    const subRe = new RegExp(`^${escapeRegExp(h)}\\s*\\n+([\\s\\S]*?)(?=^### |\\s*$)`, 'm');
    const sub = subRe.exec(body);
    if (sub === null || sub[1].trim().length < 15) {
      problems.push(`CHANGELOG.md subsection "${h}" under "## [${version}]" cannot be empty.`);
    }
  }
  return problems;
}

function buildReleaseBody(version, section) {
  const installBlock = [
    '### Private Installation (`Incantly` Organization Only)',
    '',
    'Add to your project `.npmrc` (requires an `Incantly` organization token with `read:packages`):',
    '',
    '```ini',
    '@incantly:registry=https://npm.pkg.github.com',
    '//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}',
    '```',
    '',
    'Install the SDK packages you need:',
    '',
    '```bash',
    `npm install @incantly/sdk@${version} @incantly/board@${version}`,
    '```',
  ].join('\n');
  return `${section.body}\n\n---\n\n${installBlock}\n`;
}

function scaffoldRelease(rawVersion) {
  const version = normalizeVersion(rawVersion);
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
    process.stderr.write(`release-notes: "${version}" is not a valid semver version.\n`);
    process.exit(1);
  }
  const existing = existsSync(changelogPath) ? readFileSync(changelogPath, 'utf8') : '# Changelog\n\n';
  if (findSection(existing, version) !== null) {
    process.stderr.write(`release-notes: CHANGELOG.md already contains "## [${version}]".\n`);
    process.exit(1);
  }

  let range = '-n 30';
  try {
    const prevTag = execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (prevTag) range = `${prevTag}..HEAD`;
  } catch {
    // No previous v* tag yet; fall back to recent commits.
  }

  const logArgs = range.startsWith('-n') ? ['log', '-n', '30', '--no-merges', '--pretty=format:%s'] : ['log', range, '--no-merges', '--pretty=format:%s'];
  const subjects = execFileSync('git', logArgs, { cwd: root, encoding: 'utf8' })
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  const feats = [];
  const fixes = [];
  const perfs = [];
  const others = [];
  for (const subj of subjects) {
    if (/^feat(\([^)]+\))?!?:\s*/i.test(subj)) feats.push(`- ${subj.replace(/^feat(\([^)]+\))?!?:\s*/i, '')}`);
    else if (/^fix(\([^)]+\))?!?:\s*/i.test(subj)) fixes.push(`- ${subj.replace(/^fix(\([^)]+\))?!?:\s*/i, '')}`);
    else if (/^perf(\([^)]+\))?!?:\s*/i.test(subj)) perfs.push(`- ${subj.replace(/^perf(\([^)]+\))?!?:\s*/i, '')}`);
    else others.push(`- ${subj}`);
  }

  const isoDate = new Date().toISOString().slice(0, 10);
  const newEntry = [
    `## [${version}] - ${isoDate}`,
    '',
    '### Release Summary',
    '',
    'TODO: Summarize what this release entails, key highlights, and any frontend migration notes.',
    '',
    '### Features',
    '',
    ...(feats.length > 0 ? feats : others.length > 0 ? others : ['- Describe new features added in this release.']),
    '',
    '### Bug Fixes',
    '',
    ...(fixes.length > 0 ? fixes : ['- Describe bugs fixed in this release (or remove this heading if none).']),
    ...(perfs.length > 0 ? ['', '### Performance', '', ...perfs] : []),
    '',
    '### Packages',
    '',
    ...release.packages.map((p) => `- \`${release.scope}/${p}@${version}\``),
    '',
  ].join('\n');

  const firstReleaseIdx = existing.search(/^## \[/m);
  const updatedChangelog =
    firstReleaseIdx >= 0
      ? `${existing.slice(0, firstReleaseIdx)}${newEntry}\n${existing.slice(firstReleaseIdx)}`
      : `${existing.trimEnd()}\n\n${newEntry}\n`;

  writeFileSync(changelogPath, updatedChangelog);
  writeFileSync(releasePath, `${JSON.stringify({ ...release, version }, null, 2)}\n`);
  process.stdout.write(`release-notes: scaffolded ## [${version}] in CHANGELOG.md and updated release.json.\n`);
  process.stdout.write('Fill in the Release Summary and review Features / Bug Fixes, then run "npm run check:release".\n');
}

const args = process.argv.slice(2);
const cmd = args[0] ?? 'check';

if (cmd === 'scaffold') {
  if (!args[1]) {
    process.stderr.write('Usage: node tools/release-notes.mjs scaffold <version>\n');
    process.exit(1);
  }
  scaffoldRelease(args[1]);
  process.exit(0);
}

if (cmd !== 'check' && cmd !== 'extract') {
  process.stderr.write(`release-notes: unknown command "${cmd}". Use check, extract, or scaffold.\n`);
  process.exit(1);
}

const outFlagIdx = args.indexOf('--out');
const outPath = outFlagIdx >= 0 ? args[outFlagIdx + 1] : undefined;
const positionalVersion = args[1] && !args[1].startsWith('--') ? args[1] : undefined;
const targetVersion = normalizeVersion(positionalVersion);

if (!existsSync(changelogPath)) {
  process.stderr.write('release-notes: CHANGELOG.md is missing.\n');
  process.exit(1);
}

const changelogText = readFileSync(changelogPath, 'utf8');
const section = findSection(changelogText, targetVersion);
const problems = validateSection(targetVersion, section);
if (problems.length > 0) {
  for (const p of problems) process.stderr.write(`release-notes: ${p}\n`);
  process.exit(1);
}

if (cmd === 'check') {
  process.stdout.write(`release-notes: CHANGELOG.md entry for v${targetVersion} is complete and valid.\n`);
  process.exit(0);
}

const fullBody = buildReleaseBody(targetVersion, section);
if (outPath) {
  mkdirSync(dirname(join(root, outPath)), { recursive: true });
  writeFileSync(join(root, outPath), fullBody);
  process.stdout.write(`release-notes: wrote v${targetVersion} release notes to ${outPath}.\n`);
} else {
  process.stdout.write(fullBody);
}
