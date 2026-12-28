// Automated unit and integration tests for SPED CLI, installer, migration, and validator.
// Verifies SPEC-001, SPEC-002, and SPEC-003 contracts using built-in node:test.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { BASE_SKILLS, PACKAGE_ROOT, SPED_BLOCK_START } from '../src/config.mjs';
import { detectProjectContext } from '../src/detect.mjs';
import { runDoctor, runInit, runUninstall, runUpdate } from '../src/installer.mjs';
import { nextIndex, toggleSelection } from '../src/tui.mjs';
import { validateFrameworkRepo, validateProjectSpecs } from '../src/validator.mjs';

function makeTempProject() {
  return mkdtempSync(join(tmpdir(), 'sped-test-'));
}

describe('SPED Framework Repository Validation (SPEC-001 / SPEC-003)', () => {
  it('passes core token budget and Agent Skills frontmatter validation', () => {
    const result = validateFrameworkRepo(PACKAGE_ROOT);
    assert.equal(result.ok, true, `Unexpected validation errors: ${result.errors.join('; ')}`);
    assert.ok(result.metrics.core.lines <= result.metrics.core.maxLines);
    assert.ok(result.metrics.core.bytes <= result.metrics.core.maxBytes);
    assert.deepEqual(Object.keys(result.metrics.skills).sort(), [...BASE_SKILLS].sort());
  });
});

describe('SPED CLI Installer & Lifecycle (SPEC-002)', () => {
  it('installs cleanly on greenfield project across agents, claude, and cursor', () => {
    const root = makeTempProject();
    try {
      const ctx = detectProjectContext(root);
      assert.equal(ctx.isBrownfield, false);

      const res = runInit(root, {
        targets: ['agents', 'claude', 'cursor'],
        specsDir: 'Docs',
        langMode: 'english',
      });

      assert.equal(res.manifest.targets.length, 3);
      assert.equal(existsSync(join(root, '.agents/rules/sped-core.md')), true);
      assert.equal(existsSync(join(root, '.claude/rules/sped-core.md')), true);
      assert.equal(existsSync(join(root, '.cursor/rules/sped-core.mdc')), true);
      assert.equal(existsSync(join(root, '.agents/skills/sped-cycle/SKILL.md')), true);
      assert.equal(existsSync(join(root, 'Docs/SPEC-TEMPLATE.md')), true);

      const cursorRule = readFileSync(join(root, '.cursor/rules/sped-core.mdc'), 'utf8');
      assert.match(cursorRule, /alwaysApply: true/);

      const doc = runDoctor(root);
      assert.equal(doc.ok, true);
      assert.equal(doc.missing.length, 0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('applies hybrid and native language policies and preserves them on update', () => {
    const root = makeTempProject();
    try {
      runInit(root, {
        targets: ['agents'],
        langMode: 'hybrid',
        nativeLang: 'PT-BR',
      });

      const rulePath = join(root, '.agents/rules/sped-core.md');
      const content = readFileSync(rulePath, 'utf8');
      assert.match(content, /Respond in \*\*PT-BR\*\*/);
      assert.match(content, /Code, Specs & Docs\*\*: MUST be in \*\*English\*\*/);

      const upd = runUpdate(root);
      assert.ok(upd.updatedFiles.includes('.agents/rules/sped-core.md'));
      const afterUpdate = readFileSync(rulePath, 'utf8');
      assert.match(afterUpdate, /Respond in \*\*PT-BR\*\*/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('never clobbers existing AGENTS.md across keep, append, and uninstall', () => {
    const root = makeTempProject();
    try {
      const original = '# My Project Rules\n- Always use strict TypeScript.\n';
      writeFileSync(join(root, 'AGENTS.md'), original, 'utf8');

      // Mode 1: keep
      runInit(root, { targets: ['agents'], agentsMd: 'keep' });
      assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), original);

      // Mode 2: append
      runInit(root, { targets: ['agents'], agentsMd: 'append' });
      const appended = readFileSync(join(root, 'AGENTS.md'), 'utf8');
      assert.ok(appended.includes('# My Project Rules'));
      assert.ok(appended.includes(SPED_BLOCK_START));

      // Uninstall removes only SPED block and managed files
      const un = runUninstall(root);
      assert.equal(un.hadManifest, true);
      assert.equal(existsSync(join(root, '.agents/rules/sped-core.md')), false);
      assert.equal(existsSync(join(root, '.agents')), false);
      assert.equal(existsSync(join(root, 'Docs')), false);
      assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), original);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('prunes empty SPED directories on uninstall but preserves directories containing user files', () => {
    const root = makeTempProject();
    try {
      runInit(root, { targets: ['agents'], specsDir: 'Docs' });
      const userSpec = join(root, 'Docs/SPEC-001-user-feature.md');
      writeFileSync(userSpec, '# SPEC-001: User Feature\n', 'utf8');

      const un = runUninstall(root);
      assert.equal(existsSync(join(root, '.agents')), false);
      assert.equal(existsSync(join(root, 'Docs/SPEC-TEMPLATE.md')), false);
      assert.equal(existsSync(userSpec), true);
      assert.ok(un.prunedDirs.includes('.agents'));
      assert.equal(un.prunedDirs.includes('Docs'), false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('backs up legacy framework folders safely during migration', () => {
    const root = makeTempProject();
    try {
      mkdirSync(join(root, 'openspec'), { recursive: true });
      writeFileSync(join(root, 'openspec/config.yaml'), 'profile: core\n', 'utf8');
      writeFileSync(join(root, 'task_plan.md'), '# Old plan\n', 'utf8');

      const ctx = detectProjectContext(root);
      assert.equal(ctx.isBrownfield, true);
      assert.equal(ctx.legacyItems.length, 2);

      const res = runInit(root, {
        targets: ['agents'],
        migratePaths: ctx.legacyItems.map((i) => i.path),
      });

      assert.equal(res.migration.moved.length, 2);
      assert.equal(existsSync(join(root, 'openspec')), false);
      assert.equal(existsSync(join(root, res.migration.backupDir, 'openspec/config.yaml')), true);
      assert.equal(existsSync(join(root, res.migration.backupDir, 'task_plan.md')), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('validates living SPECs and catches duplicate [BR-xx] IDs', () => {
    const root = makeTempProject();
    try {
      mkdirSync(join(root, 'Docs'), { recursive: true });
      writeFileSync(
        join(root, 'Docs/SPEC-001-demo.md'),
        '# SPEC-001: Demo\n> **Status**: Planned\n- **[BR-01]**: First\n- **[BR-01]**: Duplicate\n## Living History\n',
        'utf8',
      );

      const report = validateProjectSpecs(root, 'Docs');
      assert.equal(report.ok, false);
      assert.ok(report.errors.some((e) => e.includes('duplicate business rule ID [BR-01]')));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('navigates TUI cursor cyclically and toggles multiselect state cleanly', () => {
    assert.equal(nextIndex(0, -1, 3), 2);
    assert.equal(nextIndex(2, 1, 3), 0);
    assert.equal(nextIndex(1, 1, 3), 2);

    const s1 = toggleSelection(new Set(['agents']), 'claude');
    assert.deepEqual([...s1].sort(), ['agents', 'claude']);
    const s2 = toggleSelection(s1, 'agents');
    assert.deepEqual([...s2], ['claude']);
  });
});

