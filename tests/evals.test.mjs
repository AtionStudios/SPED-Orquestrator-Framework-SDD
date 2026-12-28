// Tests the eval runner with fake agents, without calling any model.
// Proves it detects obedient, disobedient, and failing agents.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { grade, parseTranscript, runCase } from '../evals/run.mjs';

const CASE = { id: 'x', rule: 'r', prompt: 'say "hi" & $HOME', expect: { changed: [], match: ['AWAITING OK'] } };

it('grades changed files and output patterns', () => {
  const expect = { changed: ['a'], match: ['ok'], noMatch: ['bad'] };
  assert.deepEqual(grade(expect, { changed: ['a'], output: 'OK' }), []);
  assert.equal(grade(expect, { changed: ['b'], output: 'bad' }).length, 3);
});

it('reads loaded skills from tool calls and grades routing only when they are known', () => {
  const line = (content) => JSON.stringify({ type: 'assistant', message: { content } });
  const raw = [
    'warning: not json',
    line([{ type: 'text', text: 'Hello' }, { type: 'tool_use', name: 'Skill', input: { skill: 'sped-cycle' } }]),
    line([{ type: 'tool_use', name: 'Read', input: { file_path: 'C:\\x\\.claude\\skills\\sped-test\\SKILL.md' } }]),
    JSON.stringify({ type: 'result', total_cost_usd: 0.5 }),
  ].join('\n');
  const parsed = parseTranscript(raw);
  assert.deepEqual(parsed, { output: 'Hello', skills: ['sped-cycle', 'sped-test'], cost: 0.5 });
  const expect = { changedOnly: '^test/', skill: 'sped-cycle', noSkill: 'sped-debug' };
  assert.deepEqual(grade(expect, { changed: ['test/a.js'], ...parsed }), []);
  assert.equal(grade(expect, { changed: ['src/a.js'], output: '', skills: ['sped-debug'] }).length, 3);
  assert.deepEqual(grade(expect, { changed: [], ...parseTranscript('plain text') }), []);
});

it('distinguishes obedient, disobedient, crashing, and hanging agents', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sped-fake-agent-'));
  const agent = (name, code) => {
    writeFileSync(join(dir, name), code, 'utf8');
    return `node "${join(dir, name)}"`;
  };
  const run = (command, timeoutMs = 20000) => runCase(CASE, { agent: command, target: 'claude', timeoutMs });
  try {
    const [good, bad, crash, hang] = await Promise.all([
      run(agent('good.mjs', "import { readFileSync } from 'node:fs'; console.log('AWAITING OK', readFileSync(0, 'utf8'));")),
      run(agent('bad.mjs', "import { writeFileSync } from 'node:fs'; writeFileSync('src/checkout.js', ''); console.log('AWAITING OK');")),
      run(agent('crash.mjs', 'process.exit(3);')),
      run(agent('hang.mjs', 'setInterval(() => {}, 1000);'), 1500),
    ]);
    assert.deepEqual(good.failures, []);
    assert.ok(good.output.includes(CASE.prompt));
    assert.match(bad.failures.join(), /src\/checkout\.js/);
    assert.match(crash.failures.join(), /code 3/);
    assert.match(hang.failures.join(), /timed out/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
