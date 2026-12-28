// Tests for the PROJECT and ARCHITECTURE docs and the optional MARKET doc across the install lifecycle.
// Also locks the list of questions so a future edit cannot drop one silently.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { it } from 'node:test';
import { PACKAGE_ROOT, renderAgentsPointerBlock } from '../src/config.mjs';
import { TODO_MARKER } from '../src/foundation.mjs';
import { runDoctor, runInit, runUninstall, runUpdate } from '../src/installer.mjs';
import { validateProjectSpecs } from '../src/validator.mjs';

const REQUIRED_TOPICS = {
  PROJECT: ['Problem and audience', 'Unique value', 'Non-negotiable principles', 'Forbidden synonyms', 'NOT responsible for', 'Allowed transitions', 'Biggest pain', 'In their words', 'AI Specialists', 'Success metric', 'We are not', 'We do not support', 'We do not collect', 'LGPD', 'GDPR', 'Consumer law', 'Retention', 'NEVER log', 'NEVER copy production data', 'SEC-04', 'BUS-01', 'BUS-02', 'BUS-03', 'BUS-04', 'Audited changes', 'Terms and policy', 'Human in the loop', 'Hallucination', 'Bias', 'RISK'],
  ARCHITECTURE: ['Frontend', 'Backend', 'Database', 'Infrastructure', 'Auth', 'mermaid', 'Main data flow', 'Folder Structure', 'Assets', 'Main branch', 'Commits', 'Error handling', 'Pyramid', 'Arrange, Act, Assert', 'Response time', 'Bundle', 'N+1', 'Required log fields', 'System metrics', 'Alert triggers', 'Global System Events', 'Technical Debt', 'ADR'],
  MARKET: ['Category', 'Positioning statement', 'Key Messages', 'Tone', 'Decision maker', 'Purchase trigger', 'Objection', 'Billing cycle', 'Upgrade / downgrade', 'Trial', 'Hook', 'Call to action', 'Outreach', 'Market Evolution'],
  SPEC: ['Success metrics', 'Pre-condition', 'external failure', 'UI/UX', 'Exact messages', 'State machine', 'Side effects', 'Security', 'Dependencies', 'UAT', 'Open questions', 'Discovery', 'Trade-off'],
};

function inProject(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'sped-foundation-'));
  const put = (rel, text) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text, 'utf8');
  };
  try {
    for (const [rel, text] of Object.entries(files)) put(rel, text);
    return run({ root, put, read: (rel) => readFileSync(join(root, rel), 'utf8'), has: (rel) => existsSync(join(root, rel)) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

it('keeps every SPED 4 question in the templates', () => {
  for (const [name, topics] of Object.entries(REQUIRED_TOPICS)) {
    const text = readFileSync(join(PACKAGE_ROOT, 'templates', `${name}.md`), 'utf8');
    assert.deepEqual(topics.filter((topic) => !text.includes(topic)), [], `${name}.md lost questions`);
  }
});

it('keeps every always-on guardrail in the core rule and the critical ones in the pointer block', () => {
  const core = readFileSync(join(PACKAGE_ROOT, 'core/rules/sped-core.md'), 'utf8');
  const guardrails = ['senior engineer', 'Subagents inherit', 'Zero Ground-Truth', 'already supplied', 'Tool Fallback', 'sped:todo', 'AWAITING APPROVAL', 'AWAITING OK', 'Never write a plan file', 'the order to implement', '3 failed attempts', 'UAT', 'Iron Law', '2-Line', '@sensitive', '600 LOC', '150 LOC', 'Ref: SPEC-', 'wildcard', 'Type every argument', 'never depends on', 'public contracts', 'Surgical Diff', 'Parameterize', 'Validate input', 'on the server', 'secrets', 'mask a symptom', 'Never weaken', '.env', 'DB schemas', 'dependencies'];
  assert.deepEqual(guardrails.filter((text) => !core.includes(text)), []);
  const block = renderAgentsPointerBlock();
  for (const text of ['approves the plan', 'do not ask twice', 'user\'s OK', 'fresh verification', 'instead of guessing', '.env']) assert.ok(block.includes(text), text);
});

it('renders the bilingual policy and a frontmatter-free rule for Claude Code', () => {
  inProject({}, ({ root, read }) => {
    runInit(root, { targets: ['claude', 'agents'], langMode: 'bilingual', nativeLang: 'PT-BR' });
    const rule = read('.claude/rules/sped-core.md');
    assert.ok(rule.startsWith('# S.P.E.D.'));
    assert.match(rule, /SPECs & Project Docs\*\*: Write in \*\*PT-BR\*\*[\s\S]*Code\*\*: MUST be in \*\*English\*\*/);
    assert.match(read('.agents/rules/sped-core.md'), /^---\ntrigger: always_on\n---/);
  });
});

it('marks every fillable section as unanswered in the shipped templates', () => {
  for (const name of ['PROJECT', 'ARCHITECTURE', 'MARKET']) {
    const sections = readFileSync(join(PACKAGE_ROOT, 'templates', `${name}.md`), 'utf8').split(/^## /m).slice(1);
    const unmarked = sections.filter((text) => !text.includes(TODO_MARKER) && !text.includes('> Append-only'));
    assert.deepEqual(unmarked.map((text) => text.split('\n')[0]), []);
  }
});

it('creates and references the docs in use, even with agents-md keep', () => {
  inProject({}, ({ root, read, has }) => {
    runInit(root, { targets: ['agents', 'cursor'], market: true });
    for (const name of ['PROJECT', 'ARCHITECTURE', 'MARKET']) {
      assert.ok(has(`Docs/${name}.md`));
      assert.ok(read('.agents/rules/sped-core.md').includes(`Docs/${name}.md`));
      assert.ok(read('.cursor/rules/sped-core.mdc').includes(`Docs/${name}.md`));
    }
    assert.doesNotMatch(read('.agents/rules/sped-core.md') + read('Docs/PROJECT.md'), /\{\{/);
    assert.match(validateProjectSpecs(root).warnings.join(), /Docs\/PROJECT\.md: 14 section\(s\) not answered/);
  });
});

it('treats a deleted doc as an error and recreates it on update', () => {
  inProject({}, ({ root, has }) => {
    runInit(root, { targets: ['claude'], market: true });
    rmSync(join(root, 'Docs/MARKET.md'));
    assert.equal(runDoctor(root).ok, false);
    assert.match(validateProjectSpecs(root).errors.join(), /MARKET\.md: mandatory/);
    runUpdate(root);
    assert.ok(has('Docs/MARKET.md'));
    assert.equal(runDoctor(root).ok, true);
  });
});

it('leaves MARKET out by default, and turns it on and off without losing user content', () => {
  inProject({}, ({ root, put, read, has }) => {
    const init = (...args) => spawnSync(process.execPath, [join(PACKAGE_ROOT, 'bin/sped.mjs'), 'init', '--yes', '--targets=claude,agents', ...args], { cwd: root, encoding: 'utf8' });
    const mentions = () => /MARKET/.test(read('.claude/rules/sped-core.md') + read('AGENTS.md'));
    init();
    assert.equal(has('Docs/MARKET.md') || mentions(), false);
    assert.ok(has('Docs/PROJECT.md') && has('Docs/ARCHITECTURE.md'));
    assert.equal(runDoctor(root).ok, true);
    init('--market');
    assert.ok(has('Docs/MARKET.md') && mentions());
    init();
    runUpdate(root);
    assert.ok(has('Docs/MARKET.md') && mentions(), 'the choice must survive init and update');
    init('--market=false');
    assert.equal(has('Docs/MARKET.md') || mentions(), false);
    init('--market');
    put('Docs/MARKET.md', 'FILLED');
    init('--market=false');
    assert.equal(read('Docs/MARKET.md'), 'FILLED');
    assert.equal(mentions(), false);
  });
});

it('never changes filled docs and removes only untouched ones on uninstall', () => {
  inProject({}, ({ root, put, read, has }) => {
    runInit(root, { targets: ['claude'] });
    put('Docs/PROJECT.md', 'FILLED');
    runInit(root, { targets: ['claude'], onConflict: 'backup' });
    runUpdate(root, { force: true });
    runUninstall(root);
    assert.equal(read('Docs/PROJECT.md'), 'FILLED');
    assert.equal(has('Docs/MARKET.md'), false);
  });
});

it('reuses existing SPED 4 docs outside the SPEC folder and never deletes them', () => {
  inProject({ 'Doc/CORE.md': 'MY CORE', 'Doc/PRODUCT.md': 'MY PRODUCT', 'specs/SPEC-001-a.md': '# SPEC-001\n' }, ({ root, read, has }) => {
    const { manifest } = runInit(root, { targets: ['claude'], specsDir: 'specs' });
    assert.deepEqual(manifest.projectDocs, { PROJECT: 'Doc/CORE.md', ARCHITECTURE: 'Doc/ARCHITECTURE.md', MARKET: 'Doc/PRODUCT.md' });
    assert.ok(read('.claude/rules/sped-core.md').includes('`Doc/CORE.md`'));
    assert.equal(has('Doc/PROJECT.md'), false);
    runUninstall(root);
    assert.equal(read('Doc/CORE.md'), 'MY CORE');
    assert.equal(read('Doc/PRODUCT.md'), 'MY PRODUCT');
  });
});

it('lists existing personas and stacks in a new PROJECT.md, or reports them when one exists', () => {
  const pack = { '.claude/personas/persona-12-unity.md': '---\ndescription: Unity gameplay\n---\n' };
  const init = (root) => spawnSync(process.execPath, [join(PACKAGE_ROOT, 'bin/sped.mjs'), 'init', '--yes'], { cwd: root, encoding: 'utf8' }).stdout;
  inProject(pack, ({ root, read }) => {
    assert.doesNotMatch(init(root), /\[REVIEW\]/);
    assert.match(read('Docs/PROJECT.md'), /persona-12-unity \| Unity gameplay \|.*\.claude\/personas\/persona-12-unity\.md/);
  });
  inProject({ ...pack, 'Docs/PROJECT.md': 'MINE' }, ({ root }) => {
    assert.match(init(root), /\[REVIEW\].*persona-12-unity\.md/);
  });
});
