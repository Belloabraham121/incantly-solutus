#!/usr/bin/env node
/**
 * Builds publish-ready @incantly/* SDK packages into dist/packages/<pkg>/ without mutating workspace package.json files.
 *
 * For every package listed in release.json (in topological order):
 * 1. Emits TypeScript .d.ts declarations via tsc and rewrites relative specifiers to explicit .js extensions
 *    so consumers work under both NodeNext/Node16 and Bundler moduleResolution.
 * 2. Bundles public ESM entry points (excluding incantly.internal entries) into dist/packages/<pkg>/dist/*.js via Vite.
 * 3. Writes dist/packages/<pkg>/package.json with synchronized @incantly/* dependency versions, exports maps,
 *    GitHub Packages publishConfig, LICENSE, and per-package README.md.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import { build } from 'vite';

const root = process.cwd();
const release = JSON.parse(readFileSync(join(root, 'release.json'), 'utf8'));

function parseVersionArg(argv) {
  const idx = argv.indexOf('--version');
  if (idx >= 0 && typeof argv[idx + 1] === 'string') {
    return argv[idx + 1].replace(/^v/, '');
  }
  return release.version;
}

const version = parseVersionArg(process.argv.slice(2));
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  process.stderr.write(`build-packages: invalid semver version "${version}".\n`);
  process.exit(1);
}

const outRoot = join(root, 'dist', 'packages');
const dtsTmp = join(root, 'dist', '.dts');
const tsconfigTmp = join(root, 'dist', '.tsconfig.declarations.json');

rmSync(outRoot, { recursive: true, force: true });
rmSync(dtsTmp, { recursive: true, force: true });
mkdirSync(outRoot, { recursive: true });

/** Walks a directory recursively and returns all file paths. */
function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir);
  const out = [];
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

/** Resolves a relative specifier inside emitted .d.ts files to an explicit .js / /index.js path. */
function resolveDtsRelative(fromDir, spec) {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return spec;
  if (/\.(js|mjs|cjs|json)$/.test(spec)) return spec;
  if (spec.endsWith('.ts')) return `${spec.slice(0, -3)}.js`;
  const abs = resolve(fromDir, spec);
  if (existsSync(`${abs}.d.ts`)) return `${spec}.js`;
  if (existsSync(join(abs, 'index.d.ts'))) {
    const trimmed = spec.endsWith('/') ? spec.slice(0, -1) : spec;
    return `${trimmed}/index.js`;
  }
  return `${spec}.js`;
}

/** Rewrites relative from/import()/declare module specifiers in one .d.ts file for NodeNext compatibility. */
function rewriteDtsFile(filePath) {
  const dir = dirname(filePath);
  const src = readFileSync(filePath, 'utf8');
  const rewritten = src
    .replace(/(\bfrom\s+)(['"])(\.\.?\/[^'"]+)\2/g, (_m, pre, q, spec) => `${pre}${q}${resolveDtsRelative(dir, spec)}${q}`)
    .replace(/(\bimport\(\s*)(['"])(\.\.?\/[^'"]+)\2(\s*\))/g, (_m, pre, q, spec, post) => `${pre}${q}${resolveDtsRelative(dir, spec)}${q}${post}`)
    .replace(/(\bdeclare\s+module\s+)(['"])(\.\.?\/[^'"]+)\2/g, (_m, pre, q, spec) => `${pre}${q}${resolveDtsRelative(dir, spec)}${q}`);
  if (rewritten !== src) writeFileSync(filePath, rewritten);
}

const NPM_PKG_RE = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

/** Extracts bare package names (@scope/name or name) imported by JS or .d.ts source text. */
function collectBareImports(text) {
  const found = new Set();
  const stripped = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const patterns = [
    /(?:^|[;\n])\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'".\s][^'"]*)['"]/g,
    /\bimport\(\s*['"]([^'".\s][^'"]*)['"]\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of stripped.matchAll(re)) {
      const raw = m[1];
      if (!raw || raw.startsWith('node:')) continue;
      const parts = raw.split('/');
      const pkgName = raw.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
      if (pkgName && NPM_PKG_RE.test(pkgName)) found.add(pkgName);
    }
  }
  return found;
}

/** Public exports of packages/<pkg>/package.json, excluding incantly.internal keys. */
function publicEntriesOf(pkgJson) {
  const internal = new Set(pkgJson.incantly?.internal ?? []);
  const rawExports = pkgJson.exports ?? { '.': './src/index.ts' };
  const pairs = typeof rawExports === 'string' ? [['.', rawExports]] : Object.entries(rawExports);
  const entries = [];
  for (const [subpath, target] of pairs) {
    if (internal.has(subpath)) continue;
    const srcRel = typeof target === 'string' ? target : (target.import ?? target.default);
    if (typeof srcRel !== 'string') continue;
    const clean = srcRel.replace(/^\.\/src\//, '').replace(/\.ts$/, '');
    entries.push({ subpath, srcRel, outStem: clean });
  }
  return entries;
}

async function main() {
  const pkgNames = release.packages;
  process.stdout.write(`build-packages: compiling ${pkgNames.length} packages at version ${version}...\n`);

  // 1. Single tsc pass emitting .d.ts declarations for all publishable packages.
  writeFileSync(
    tsconfigTmp,
    JSON.stringify(
      {
        extends: '../tsconfig.base.json',
        compilerOptions: {
          noEmit: false,
          declaration: true,
          emitDeclarationOnly: true,
          outDir: './.dts',
          rootDir: '../packages',
        },
        include: pkgNames.map((p) => `../packages/${p}/src/**/*.ts`),
      },
      null,
      2,
    ),
  );

  const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  execFileSync(process.execPath, [tscBin, '-p', tsconfigTmp], { cwd: root, stdio: 'inherit' });

  const publishableSet = new Set(pkgNames.map((p) => `${release.scope}/${p}`));
  const licensePath = join(root, 'LICENSE');

  // 2. Bundle ESM JS and assemble each staged package folder in topological order.
  for (const shortName of pkgNames) {
    const srcPkgDir = join(root, 'packages', shortName);
    const pkgJson = JSON.parse(readFileSync(join(srcPkgDir, 'package.json'), 'utf8'));
    const entries = publicEntriesOf(pkgJson);
    if (entries.length === 0) {
      process.stderr.write(`build-packages: ${pkgJson.name} has no public exports.\n`);
      process.exit(1);
    }

    const stageDir = join(outRoot, shortName);
    const stageDist = join(stageDir, 'dist');
    mkdirSync(stageDist, { recursive: true });

    const entryMap = {};
    for (const e of entries) {
      entryMap[e.outStem] = resolve(srcPkgDir, e.srcRel);
    }

    await build({
      configFile: false,
      root: srcPkgDir,
      logLevel: 'warn',
      build: {
        outDir: stageDist,
        emptyOutDir: true,
        sourcemap: true,
        minify: false,
        target: 'es2022',
        lib: {
          entry: entryMap,
          formats: ['es'],
        },
        rollupOptions: {
          external: (id) => {
            if (id.startsWith('.') || id.startsWith('/') || isAbsolute(id) || id.startsWith('\0')) return false;
            const resolvedRel = relative(srcPkgDir, id);
            if (!resolvedRel.startsWith('..') && !isAbsolute(resolvedRel)) return false;
            return true;
          },
          output: {
            entryFileNames: '[name].js',
            chunkFileNames: 'chunks/[name]-[hash].js',
          },
        },
      },
    });

    // Copy tsc-emitted .d.ts tree into stageDist and normalize relative specifiers.
    const emittedDtsDir = join(dtsTmp, shortName, 'src');
    if (!existsSync(emittedDtsDir)) {
      process.stderr.write(`build-packages: missing declarations at ${emittedDtsDir}.\n`);
      process.exit(1);
    }
    cpSync(emittedDtsDir, stageDist, { recursive: true });
    for (const f of walkFiles(stageDist)) {
      if (f.endsWith('.d.ts')) rewriteDtsFile(f);
    }

    // Collect actual cross-package @incantly/* imports from emitted JS + .d.ts files.
    const importedPkgs = new Set();
    for (const f of walkFiles(stageDist)) {
      if (f.endsWith('.js') || f.endsWith('.d.ts')) {
        for (const imp of collectBareImports(readFileSync(f, 'utf8'))) importedPkgs.add(imp);
      }
    }
    importedPkgs.delete(pkgJson.name);

    const dependencies = { ...(pkgJson.dependencies ?? {}) };
    const peerNames = new Set(Object.keys(pkgJson.peerDependencies ?? {}));
    for (const imp of [...importedPkgs].sort()) {
      if (peerNames.has(imp)) continue;
      if (publishableSet.has(imp)) {
        dependencies[imp] = version;
      } else if (!(imp in dependencies)) {
        process.stderr.write(`build-packages: ${pkgJson.name} imports undeclared external "${imp}".\n`);
        process.exit(1);
      }
    }

    const exportsField = {};
    for (const e of entries) {
      const jsPath = `./${posix.join('dist', `${e.outStem}.js`)}`;
      const dtsPath = `./${posix.join('dist', `${e.outStem}.d.ts`)}`;
      if (!existsSync(join(stageDir, jsPath)) || !existsSync(join(stageDir, dtsPath))) {
        process.stderr.write(`build-packages: missing output for ${pkgJson.name} (${e.subpath}): ${jsPath} / ${dtsPath}\n`);
        process.exit(1);
      }
      exportsField[e.subpath] = {
        types: dtsPath,
        import: jsPath,
        default: jsPath,
      };
    }

    const rootEntry = entries.find((e) => e.subpath === '.') ?? entries[0];
    const stagedManifest = {
      name: pkgJson.name,
      version,
      description: pkgJson.description ?? '',
      license: 'EUPL-1.2',
      type: 'module',
      engines: { node: '>=22.12.0' },
      repository: {
        type: 'git',
        url: release.repository,
        directory: `packages/${shortName}`,
      },
      publishConfig: {
        registry: release.registry,
      },
      files: ['dist', 'README.md', 'LICENSE'],
      main: `./${posix.join('dist', `${rootEntry.outStem}.js`)}`,
      types: `./${posix.join('dist', `${rootEntry.outStem}.d.ts`)}`,
      exports: exportsField,
      ...(Object.keys(dependencies).length > 0 ? { dependencies } : {}),
      ...(pkgJson.peerDependencies ? { peerDependencies: pkgJson.peerDependencies } : {}),
    };

    writeFileSync(join(stageDir, 'package.json'), `${JSON.stringify(stagedManifest, null, 2)}\n`);
    if (existsSync(licensePath)) copyFileSync(licensePath, join(stageDir, 'LICENSE'));

    const pkgReadme = existsSync(join(srcPkgDir, 'README.md'))
      ? readFileSync(join(srcPkgDir, 'README.md'), 'utf8')
      : [
          `# ${pkgJson.name}`,
          '',
          pkgJson.description ?? '',
          '',
          '## Installation (Private Incantly GitHub Packages)',
          '',
          'Configure `.npmrc` with an `Incantly` organization token (`read:packages`):',
          '',
          '```ini',
          '@incantly:registry=https://npm.pkg.github.com',
          '//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}',
          '```',
          '',
          'Then install:',
          '',
          '```bash',
          `npm install ${pkgJson.name}@${version}`,
          '```',
          '',
          '## Exports',
          '',
          ...entries.map((e) => `- \`${e.subpath === '.' ? pkgJson.name : `${pkgJson.name}/${e.subpath.slice(2)}`}\``),
          '',
        ].join('\n');
    writeFileSync(join(stageDir, 'README.md'), pkgReadme);
    process.stdout.write(`  built ${pkgJson.name}@${version} (${entries.map((e) => e.subpath).join(', ')})\n`);
  }

  rmSync(dtsTmp, { recursive: true, force: true });
  rmSync(tsconfigTmp, { force: true });
  process.stdout.write(`build-packages: all ${pkgNames.length} packages staged in dist/packages/.\n`);
}

main().catch((err) => {
  process.stderr.write(`build-packages: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
