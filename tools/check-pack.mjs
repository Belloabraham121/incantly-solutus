#!/usr/bin/env node
/**
 * Packs every staged @incantly/* package in dist/packages/<pkg>/ into dist/tarballs/*.tgz
 * and verifies the tarballs in a clean temporary consumer directory outside the monorepo:
 * 1. Tarball contents check (LICENSE, README.md, package.json, dist/, no leaked test/bench files).
 * 2. Internal subpath boundary check (@incantly/symbolic/engine is not exported).
 * 3. Real Node.js native ESM runtime imports and execution across core, SDK, and Board (including A4 sheets).
 * 4. TypeScript consumer typecheck under both NodeNext and Bundler moduleResolution.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const root = process.cwd();
const release = JSON.parse(readFileSync(join(root, 'release.json'), 'utf8'));
const stageRoot = join(root, 'dist', 'packages');
const tarballDir = join(root, 'dist', 'tarballs');

if (!existsSync(stageRoot)) {
  process.stderr.write('check-pack: dist/packages/ does not exist. Run "npm run build:packages" first.\n');
  process.exit(1);
}

rmSync(tarballDir, { recursive: true, force: true });
mkdirSync(tarballDir, { recursive: true });

const tarballs = new Map();
for (const shortName of release.packages) {
  const pkgDir = join(stageRoot, shortName);
  if (!existsSync(join(pkgDir, 'package.json'))) {
    process.stderr.write(`check-pack: missing staged package at ${pkgDir}.\n`);
    process.exit(1);
  }
  const out = execFileSync('npm', ['pack', '--pack-destination', tarballDir, '--silent'], {
    cwd: pkgDir,
    encoding: 'utf8',
  }).trim();
  const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
  const tgzName = lines[lines.length - 1];
  const tgzPath = join(tarballDir, tgzName);
  if (!existsSync(tgzPath)) {
    process.stderr.write(`check-pack: npm pack did not produce ${tgzPath}.\n`);
    process.exit(1);
  }
  const listing = execFileSync('tar', ['-tzf', tgzPath], { encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const required of ['package/package.json', 'package/README.md', 'package/LICENSE']) {
    if (!listing.includes(required)) {
      process.stderr.write(`check-pack: ${tgzName} is missing ${required}.\n`);
      process.exit(1);
    }
  }
  const leaked = listing.filter((entry) => /^package\/(test|bench|src)\//.test(entry));
  if (leaked.length > 0) {
    process.stderr.write(`check-pack: ${tgzName} leaked non-dist files: ${leaked.slice(0, 5).join(', ')}\n`);
    process.exit(1);
  }
  tarballs.set(shortName, tgzPath);
  process.stdout.write(`  packed ${tgzName} (${listing.length} files)\n`);
}

const consumerDir = mkdtempSync(join(tmpdir(), 'incantly-sdk-consumer-'));
try {
  writeFileSync(
    join(consumerDir, 'package.json'),
    JSON.stringify({ name: 'sdk-smoke-consumer', private: true, type: 'module' }, null, 2),
  );

  const nmScope = join(consumerDir, 'node_modules', release.scope);
  mkdirSync(nmScope, { recursive: true });

  // Extract every packed tarball exactly as npm install unpacks package/ -> node_modules/@incantly/<pkg>/.
  for (const [shortName, tgzPath] of tarballs) {
    const dest = join(nmScope, shortName);
    mkdirSync(dest, { recursive: true });
    execFileSync('tar', ['-xzf', tgzPath, '--strip-components=1', '-C', dest]);
  }

  // Link third-party runtime and peer dependencies from root node_modules so smoke checks run 100% offline.
  for (const ext of ['decimal.js', 'katex', 'tone', '@tiptap/core', '@tiptap/pm', '@types/katex']) {
    const src = join(root, 'node_modules', ext);
    if (!existsSync(src)) continue;
    const dst = join(consumerDir, 'node_modules', ext);
    mkdirSync(dirname(dst), { recursive: true });
    symlinkSync(src, dst, 'dir');
  }

  // 1. Real Node.js ESM execution & internal subpath rejection test.
  writeFileSync(
    join(consumerDir, 'smoke.mjs'),
    [
      "import assert from 'node:assert/strict';",
      "import { BoardCore, createBoard, sheetAt, sheetSpecOf } from '@incantly/board';",
      "import { PAGE_LAYOUTS } from '@incantly/board/core';",
      "import { CommandRegistry, Figure, registerNumbers } from '@incantly/kernel';",
      "import { MODES } from '@incantly/modes';",
      "import { plotFunction } from '@incantly/plot';",
      "import { createHeadlessApp } from '@incantly/sdk';",
      "import { SYMBOLIC_COMMANDS } from '@incantly/symbolic/catalogue';",
      "import { catalogueFor, toolset } from '@incantly/teacher';",
      "import { IncantlyFigure } from '@incantly/tiptap';",
      "import { buildCamera } from '@incantly/view/camera';",
      '',
      '// Kernel evaluation',
      'const reg = new CommandRegistry();',
      'registerNumbers(reg);',
      'const fig = new Figure({ commands: reg });',
      "assert.equal(fig.apply('ans = 6 * 7').ok, true);",
      "assert.equal(fig.value('ans'), 42);",
      '',
      '// Headless SDK app',
      "const app = createHeadlessApp({ mode: 'graphing' });",
      "const batch = app.runBatch(['a = 3 + 4']);",
      'assert.equal(batch.ok, true, JSON.stringify(batch.results));',
      'assert.equal(batch.applied, 1);',
      'app.destroy();',
      '',
      '// Board core + A4 sheet layout + headless createBoard',
      "assert.deepEqual(PAGE_LAYOUTS, ['infinite', 'a4', 'letter']);",
      'const coreRes = BoardCore.create();',
      'assert.equal(coreRes.ok, true);',
      'if (coreRes.ok) {',
      '  const core = coreRes.value;',
      '  const pageId = core.pages.current;',
      '  assert.ok(pageId);',
      "  assert.equal(core.pages.setLayout(pageId, 'a4').ok, true);",
      '  assert.equal(core.pages.addSheet(pageId).ok, true);',
      '  const spec = sheetSpecOf(core.pages.get(pageId));',
      '  assert.equal(spec?.count, 2);',
      '  assert.ok(sheetAt(spec, 0, 100));',
      '  assert.equal(sheetAt(spec, -500, 100), undefined);',
      '  core.dispose();',
      '}',
      'const boardRes = createBoard();',
      'assert.equal(boardRes.ok, true);',
      "if (boardRes.ok) { assert.equal(boardRes.value.setTool('rect').ok, true); assert.equal(boardRes.value.save().ok, true); boardRes.value.dispose(); }",
      '',
      '// Subpath and sibling checks',
      'assert.ok(Object.keys(MODES).length > 0);',
      'assert.equal(typeof plotFunction, "function");',
      'assert.ok(Array.isArray(SYMBOLIC_COMMANDS));',
      'assert.equal(typeof catalogueFor, "function");',
      'assert.equal(typeof toolset, "function");',
      'assert.ok(IncantlyFigure);',
      'assert.equal(typeof buildCamera, "function");',
      '',
      '// Internal engine entry must NOT be exported in published packages',
      'let blocked = false;',
      'try {',
      "  await import('@incantly/symbolic/engine');",
      '} catch (err) {',
      "  blocked = Boolean(err && err.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED');",
      '}',
      'assert.equal(blocked, true, "@incantly/symbolic/engine must stay private");',
    ].join('\n'),
  );

  execFileSync(process.execPath, ['smoke.mjs'], { cwd: consumerDir, stdio: 'inherit' });
  process.stdout.write('  verified Node ESM runtime execution and exports encapsulation.\n');

  // 2. Consumer TypeScript compilation check under both NodeNext and Bundler moduleResolution.
  writeFileSync(
    join(consumerDir, 'consumer.ts'),
    [
      "import { SoundEngine } from '@incantly/audio';",
      "import { BoardCore, createBoard } from '@incantly/board';",
      "import type { Board, BoardOptions, BoardResult, PageLayout, SheetSpec } from '@incantly/board';",
      "import { sheetAt, sheetBoxOf, sheetSpecOf } from '@incantly/board/core';",
      "import { Figure, StateMachine } from '@incantly/kernel';",
      "import type { MachineTable } from '@incantly/kernel';",
      "import { MODES } from '@incantly/modes';",
      "import type { AppModeId } from '@incantly/modes';",
      "import { plotFunction } from '@incantly/plot';",
      "import { createApp, createHeadlessApp } from '@incantly/sdk';",
      "import type { App } from '@incantly/sdk';",
      "import { paintScene } from '@incantly/sdk/screen';",
      "import { PhysicsWorkerHost } from '@incantly/sdk/worker';",
      "import { run as runCas } from '@incantly/symbolic';",
      "import { SYMBOLIC_COMMANDS } from '@incantly/symbolic/catalogue';",
      "import { catalogueFor, toolset } from '@incantly/teacher';",
      "import { IncantlyFigure, IncantlyFormula } from '@incantly/tiptap';",
      "import { TOOLS } from '@incantly/ui';",
      "import { fullLatexHtml } from '@incantly/ui/katex';",
      "import { WebGL2Backend } from '@incantly/view';",
      "import { buildCamera } from '@incantly/view/camera';",
      "import { MeshPainter3 } from '@incantly/view/gl';",
      '',
      "const layout: PageLayout = 'a4';",
      'const mode: AppModeId = MODES.graphing.id;',
      'const boardResult: BoardResult<Board> = createBoard({ readOnly: false } satisfies BoardOptions);',
      'const headlessApp: App = createHeadlessApp({ mode });',
      'const table: MachineTable<"idle" | "done", "finish"> = { idle: { finish: "done" }, done: {} };',
      'const sm = new StateMachine(table, "idle", () => undefined);',
      'const checkSpec = (s: SheetSpec) => [sheetBoxOf(s, 0), sheetAt(s, 0, 0), sheetSpecOf({ layout, sheets: 1 })];',
      'void [SoundEngine, BoardCore, Figure, plotFunction, createApp, paintScene, PhysicsWorkerHost, runCas, SYMBOLIC_COMMANDS];',
      'void [catalogueFor, toolset, IncantlyFigure, IncantlyFormula, TOOLS, fullLatexHtml, WebGL2Backend, buildCamera, MeshPainter3];',
      'void [boardResult, headlessApp, sm, checkSpec];',
    ].join('\n'),
  );

  const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  for (const resolution of ['NodeNext', 'Bundler']) {
    const cfgName = `tsconfig.${resolution.toLowerCase()}.json`;
    writeFileSync(
      join(consumerDir, cfgName),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            module: resolution === 'NodeNext' ? 'NodeNext' : 'ESNext',
            moduleResolution: resolution,
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            strict: true,
            exactOptionalPropertyTypes: true,
            verbatimModuleSyntax: true,
            skipLibCheck: true,
            noEmit: true,
          },
          include: ['consumer.ts'],
        },
        null,
        2,
      ),
    );
    execFileSync(process.execPath, [tscBin, '-p', cfgName], { cwd: consumerDir, stdio: 'inherit' });
    process.stdout.write(`  verified TypeScript consumer declarations under moduleResolution=${resolution}.\n`);
  }
} finally {
  rmSync(consumerDir, { recursive: true, force: true });
}

process.stdout.write(`check-pack: all ${release.packages.length} tarballs verified in dist/tarballs/.\n`);
