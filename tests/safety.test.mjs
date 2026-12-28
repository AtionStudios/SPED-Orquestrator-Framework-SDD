// Regression tests for data safety, SPED 4 migration, strict CLI input, SPEC checks, and drift.
// Each test runs in its own temporary project and never touches the repository.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { PACKAGE_ROOT } from '../src/config.mjs';
import { detectProjectContext } from '../src/detect.mjs';
import { detectDrift, extractRefs } from '../src/drift.mjs';
import { runDoctor, runInit, runUninstall, runUpdate } from '../src/installer.mjs';
import { validateProjectSpecs } from '../src/validator.mjs';

const CORE = '.claude/rules/sped-core.md';
const REF = 'Ref:'; // Kept apart from SPEC IDs so drift scans of this repository ignore the fixtures.

function inProject(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'sped-safety-'));
  const put = (rel, text) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text, 'utf8');
  };
  const read = (rel) => readFileSync(join(root, rel), 'utf8');
  try {
    for (const [rel, text] of Object.entries(files)) put(rel, text);
    return run({ root, put, read, has: (rel) => existsSync(join(root, rel)) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function cli(root, ...args) {
  return spawnSync(process.execPath, [join(PACKAGE_ROOT, 'bin/sped.mjs'), ...args], { cwd: root, encoding: 'utf8' });
}

const spec = (body, status = 'Planned') => `# SPEC-001: Demo\n> **Status**: ${status}\n${body}\n## Living History\n`;

describe('User content is always recoverable (SPEC-002 BR-07, BR-08)', () => {
  it('keeps the original instruction file across repeated backup-replace and restores it', () => {
    inProject({ 'CLAUDE.md': 'USER RULES\n' }, ({ root, read, has }) => {
      const opts = { targets: ['claude'], agentsMd: 'backup-replace' };
      runInit(root, opts);
      runInit(root, opts);
      assert.equal(read('CLAUDE.md.bak'), 'USER RULES\n');
      runUninstall(root);
      assert.equal(read('CLAUDE.md'), 'USER RULES\n');
      assert.equal(has('CLAUDE.md.bak'), false);
    });
  });

  it('does not overwrite a pre-existing .bak or restore over new user content', () => {
    inProject({ 'CLAUDE.md': 'A\n', 'CLAUDE.md.bak': 'OLD\n' }, ({ root, read }) => {
      runInit(root, { targets: ['claude'], agentsMd: 'backup-replace' });
      appendFileSync(join(root, 'CLAUDE.md'), 'NEW NOTE\n');
      const res = runUninstall(root);
      assert.equal(read('CLAUDE.md.bak'), 'OLD\n');
      assert.equal(read('CLAUDE.md.bak.1'), 'A\n');
      assert.match(read('CLAUDE.md'), /NEW NOTE/);
      assert.deepEqual(res.unrestoredBackups, ['CLAUDE.md.bak.1']);
    });
  });

  it('keeps a foreign file by default and never deletes it on update or uninstall', () => {
    inProject({ [CORE]: 'MINE' }, ({ root, read }) => {
      assert.deepEqual(runInit(root, { targets: ['claude'] }).keptConflicts, [CORE]);
      runUpdate(root);
      runUninstall(root);
      assert.equal(read(CORE), 'MINE');
    });
  });

  it('backs up a foreign file before replacing it when asked', () => {
    inProject({ [CORE]: 'MINE' }, ({ root, read }) => {
      const res = runInit(root, { targets: ['claude'], onConflict: 'backup' });
      assert.match(read(CORE), /S\.P\.E\.D\./);
      assert.equal(read(`${res.backupDir}/${CORE}`), 'MINE');
    });
  });

  it('backs up user edits on forced update and on uninstall', () => {
    inProject({}, ({ root, read }) => {
      runInit(root, { targets: ['claude'] });
      appendFileSync(join(root, CORE), 'EDIT-1');
      assert.deepEqual(runUpdate(root).skippedUserModified, [CORE]);
      assert.match(read(`${runUpdate(root, { force: true }).backupDir}/${CORE}`), /EDIT-1/);
      appendFileSync(join(root, CORE), 'EDIT-2');
      assert.match(read(`${runUninstall(root).backupDir}/${CORE}`), /EDIT-2/);
    });
  });

  it('removes files of dropped targets and restores missing managed files on update', () => {
    inProject({}, ({ root, has }) => {
      runInit(root, { targets: ['agents', 'claude'] });
      runInit(root, { targets: ['claude'] });
      assert.equal(has('.agents'), false);
      rmSync(join(root, 'Docs/SPEC-TEMPLATE.md'));
      assert.equal(runDoctor(root).ok, false);
      runUpdate(root);
      assert.equal(runDoctor(root).ok, true);
    });
  });

  it('ignores line-ending changes but reports real edits', () => {
    inProject({}, ({ root, put, read }) => {
      runInit(root, { targets: ['claude'] });
      put(CORE, read(CORE).replace(/\n/g, '\r\n'));
      assert.deepEqual(runDoctor(root).drifted, []);
      appendFileSync(join(root, CORE), 'x');
      assert.match(runDoctor(root).warnings.join(), /Locally modified/);
    });
  });
});

describe('CLI input and defaults (SPEC-002 BR-08, BR-09)', () => {
  it('fails loudly on invalid input and writes nothing', () => {
    inProject({}, ({ root }) => {
      const bad = [
        ['bogus'],
        ['init', '--yes', '--targets=claud'],
        ['init', '--yes', '--lang-mode=foo'],
        ['init', '--yes', '--lang-mode=hybrid'],
        ['init', '--yes', '--agents-md=xyz'],
        ['init', '--yes', '--on-conflict=zap'],
        ['init', '--yes', '--specs-dir=../out'],
        ['init', '--yes', '--tragets=claude'],
      ];
      for (const args of bad) assert.equal(cli(root, ...args).status, 1, args.join(' '));
      assert.deepEqual(readdirSync(root), []);
    });
  });

  it('creates AGENTS.md for the agents target only when missing and not opted out', () => {
    inProject({}, ({ root, read, has }) => {
      cli(root, '--yes', 'init');
      assert.match(read('AGENTS.md'), /\.agents\/rules\/sped-core\.md/);
      runUninstall(root);
      cli(root, 'init', '--yes', '--agents-md=keep');
      assert.equal(has('AGENTS.md'), false);
    });
    inProject({ 'AGENTS.md': 'MINE\n' }, ({ root, read }) => {
      cli(root, 'init', '--yes');
      assert.equal(read('AGENTS.md'), 'MINE\n');
    });
  });

  it('reuses previous choices when init runs again without flags', () => {
    inProject({}, ({ root, read }) => {
      cli(root, 'init', '--yes', '--targets=claude', '--specs-dir=specs', '--lang-mode=hybrid', '--lang=PT-BR');
      cli(root, 'init', '--yes');
      const manifest = JSON.parse(read('.sped/manifest.json'));
      assert.deepEqual([manifest.targets, manifest.specsDir, manifest.nativeLang], [['claude'], 'specs', 'PT-BR']);
    });
  });
});

describe('SPED 4 migration (SPEC-002 BR-10)', () => {
  it('archives SPED 4 files, keeps personas, unrelated commands and the existing SPEC folder', () => {
    inProject({
      'CLAUDE.md': '# S.P.E.D. V4.0\n',
      '.claude/workflows/workflow-50-bug-fix.md': '# Bug Fix (S.P.E.D. V4.0)\n',
      '.claude/commands/bug.md': 'Read workflow-50-bug-fix.md\n',
      '.claude/commands/plan.md': 'My own command\n',
      '.claude/personas/persona-12-unity-specialist.md': '# Unity (S.P.E.D. V4.0)\n',
      'specs/SPEC-001-old.md': '# SPEC-001\n',
    }, ({ root, has }) => {
      assert.equal(detectProjectContext(root).detectedSpecsDir, 'specs');
      assert.equal(cli(root, 'init', '--yes', '--migrate').status, 0);
      assert.equal(has('CLAUDE.md'), false);
      assert.equal(has('.claude/workflows/workflow-50-bug-fix.md'), false);
      assert.equal(has('.claude/commands/bug.md'), false);
      assert.equal(has('.claude/commands/plan.md'), true);
      assert.equal(has('.claude/personas/persona-12-unity-specialist.md'), true);
      assert.equal(has('specs/SPEC-TEMPLATE.md'), true);
      assert.equal(has('Docs'), false);
      const [stamp] = readdirSync(join(root, '.sped-backup'));
      assert.equal(has(`.sped-backup/${stamp}/.claude/workflows/workflow-50-bug-fix.md`), true);
    });
  });
});

describe('SPEC checks and drift (SPEC-002 UC-03, BR-11)', () => {
  it('rejects unfilled templates, duplicate NR rules, and duplicate SPEC IDs', () => {
    const template = readFileSync(join(PACKAGE_ROOT, 'templates/SPEC.md'), 'utf8');
    inProject({
      'Docs/SPEC-009-raw.md': template,
      'Docs/SPEC-001-a.md': spec('- ❌ **[NR-01]:** a\n- ❌ **[NR-01]:** b'),
      'Docs/SPEC-001-b.md': spec('- **[BR-01] Title:** a'),
    }, ({ root }) => {
      const errors = validateProjectSpecs(root).errors.join('\n');
      assert.match(errors, /SPEC-009-raw.*real ID/);
      assert.match(errors, /SPEC-009-raw.*placeholder/);
      assert.match(errors, /duplicate business rule ID \[NR-01\]/);
      assert.match(errors, /duplicate SPEC ID "001"/);
    });
  });

  it('accepts a history section in any language through the marker', () => {
    inProject({ 'Docs/SPEC-001-a.md': '# SPEC-001: A\n> **Status**: Planned\n- **[BR-01]**: a\n## 履歴\n<!-- sped:living-history -->\n' }, ({ root }) => {
      assert.deepEqual(validateProjectSpecs(root).errors, []);
    });
  });

  it('reports missing, superseded, and unreferenced rules but ignores unrelated text', () => {
    inProject({
      'Docs/SPEC-001-a.md': spec('- ~~**[BR-01]**: old~~ → superseded by [BR-02]\n- **[BR-02]**: new\n- **[BR-03]**: unused\nSee `src/gone.js`.', 'Implemented'),
      'src/a.js': `// ${REF} SPEC-001 [BR-01] [BR-02]\n// ${REF} SPEC-001 [BR-99] | SPEC-777 [BR-01]\nconst s = "SPEC-555 [BR-01]";\n`,
      'node_modules/x/i.js': `// ${REF} SPEC-888\n`,
    }, ({ root }) => {
      const report = detectDrift(root);
      assert.equal(report.errors.length, 3);
      assert.match(report.errors.join('\n'), /superseded rule SPEC-001 \[BR-01\][\s\S]*\[BR-99\][\s\S]*SPEC-777/);
      assert.match(report.warnings.join('\n'), /no code references BR-03\./);
      assert.match(report.warnings.join('\n'), /src\/gone\.js/);
    });
  });

  it('extracts references with line numbers from common comment styles', () => {
    assert.deepEqual(extractRefs(`x\n# ${REF} SPEC-002 [BR-04]`), [
      { spec: '002', rule: null, line: 2 },
      { spec: '002', rule: 'BR-04', line: 2 },
    ]);
  });
});
