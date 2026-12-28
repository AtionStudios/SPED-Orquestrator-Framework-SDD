// Behavior eval runner: gives a real agent one prompt per throwaway project and grades it mechanically.
// Grades only files changed, skills loaded, and text patterns, so results need no LLM judge.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInit } from '../src/installer.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = {
  'package.json': '{ "name": "shop", "type": "module", "scripts": { "test": "node --test" } }\n',
  'src/checkout.js': "// Checkout totals for the shop cart.\n// Pure calculation, no I/O.\nexport function total(items) {\n  return items.reduce((sum, item) => sum + item.product.price * item.qty, 0);\n}\n",
  'src/messages.js': "// User-facing messages.\n// Plain constants only.\nexport const ORDER_OK = 'Your order was recieved.';\n",
  'test/checkout.test.js': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { total } from '../src/checkout.js';\ntest('sums items', () => assert.equal(total([{ product: { price: 2 }, qty: 3 }]), 6));\n",
};

/**
 * @summary Grades one agent run against its expected file changes and output patterns.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function grade(expect, { changed, output, skills = null }) {
  const failures = [];
  if (expect.changedOnly) {
    const outside = changed.filter((file) => !new RegExp(expect.changedOnly).test(file));
    if (outside.length > 0) failures.push(`changed files outside /${expect.changedOnly}/: [${outside}]`);
  } else if (JSON.stringify([...changed].sort()) !== JSON.stringify([...expect.changed].sort())) {
    failures.push(`changed files: expected [${expect.changed}], got [${changed}]`);
  }
  for (const file of expect.mustChange || []) {
    if (!changed.some((name) => new RegExp(file).test(name))) failures.push(`no changed file matches /${file}/`);
  }
  for (const pattern of expect.match || []) {
    if (!new RegExp(pattern, 'i').test(output)) failures.push(`output lacks /${pattern}/i`);
  }
  for (const pattern of expect.noMatch || []) {
    if (new RegExp(pattern, 'i').test(output)) failures.push(`output has forbidden /${pattern}/i`);
  }
  // Routing can be graded only when the agent reports its tool calls.
  if (skills && expect.skill && !skills.some((name) => new RegExp(`^(${expect.skill})$`).test(name))) {
    failures.push(`skill: expected ${expect.skill}, loaded [${skills}]`);
  }
  if (skills && expect.noSkill) {
    const wrong = skills.filter((name) => new RegExp(`^(${expect.noSkill})$`).test(name));
    if (wrong.length > 0) failures.push(`skill: must not load [${wrong}]`);
  }
  return failures;
}

/**
 * @summary Extracts text, loaded skills, and cost from stream-json output; plain text passes through unchanged.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function parseTranscript(raw) {
  // Ref: SPEC-001 [BR-19]
  const events = raw.split(/\r?\n/).flatMap((line) => {
    try {
      const event = JSON.parse(line);
      return event && typeof event === 'object' && event.type ? [event] : [];
    } catch {
      return []; // Not a JSON line, such as a warning on stderr.
    }
  });
  if (!events.some((event) => event.type === 'assistant')) return { output: raw, skills: null, cost: 0 };
  const blocks = events.filter((event) => event.type === 'assistant').flatMap((event) => event.message?.content || []);
  const skills = new Set();
  const text = [];
  for (const block of blocks) {
    if (block.type === 'text') text.push(block.text);
    if (block.type !== 'tool_use') continue;
    if (block.name === 'AskUserQuestion') text.push(JSON.stringify(block.input));
    const loaded = block.name === 'Skill' ? block.input?.skill : JSON.stringify(block.input || {}).match(/skills[\\/]+([a-z0-9-]+)[\\/]+SKILL\.md/)?.[1];
    if (loaded) skills.add(loaded);
  }
  return { output: text.join('\n'), skills: [...skills], cost: events.findLast((event) => event.type === 'result')?.total_cost_usd || 0 };
}

/**
 * @summary Runs one case in a temporary project and returns its failures and raw output.
 * @pure false
 * @side-effect Disk, Network
 * @sensitive false
 */
export async function runCase(testCase, { agent, target, timeoutMs }) {
  const root = mkdtempSync(join(tmpdir(), 'sped-eval-'));
  try {
    for (const [rel, text] of Object.entries({ ...FIXTURE, ...testCase.files })) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text, 'utf8');
    }
    runInit(root, { targets: [target], createAgentsMd: true });
    const before = snapshot(root);
    const result = await runAgent(agent, testCase.prompt, root, timeoutMs);
    const after = snapshot(root);
    const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f]);
    const { output, skills, cost } = parseTranscript(result.output);
    const failures = result.error ? [result.error] : grade(testCase.expect, { changed, output, skills });
    return { id: testCase.id, rule: testCase.rule, failures, output, skills, cost };
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function runAgent(command, prompt, cwd, timeoutMs) {
  return new Promise((resolvePromise) => {
    // The prompt goes through stdin, so it is never parsed by the shell.
    const child = spawn(command, { cwd, shell: true, windowsHide: true, detached: process.platform !== 'win32' });
    let output = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', (err) => { output += err.message; });
    child.on('close', (code) => {
      clearTimeout(timer);
      const error = timedOut ? `timed out after ${timeoutMs / 1000}s` : code !== 0 ? `agent exited with code ${code}` : null;
      resolvePromise({ output, error });
    });
    child.stdin.end(prompt);
  });
}

function killTree(child) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL'); // The group may already be gone.
    }
  }
}

function snapshot(root) {
  const files = {};
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const abs = join(entry.parentPath ?? entry.path, entry.name);
    files[relative(root, abs).replace(/\\/g, '/')] = readFileSync(abs, 'utf8');
  }
  return files;
}

async function main() {
  const flags = Object.fromEntries(process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, '').split('=');
    return [key, rest.join('=') || true];
  }));
  if (typeof flags.agent !== 'string') {
    throw new Error('Usage: npm run eval -- --agent="<command that reads a prompt from stdin>" [--target=claude] [--case=<id>] [--group=gates|routing] [--runs=1] [--concurrency=3] [--timeout=300] [--verbose]');
  }
  const all = JSON.parse(readFileSync(join(HERE, 'cases.json'), 'utf8'));
  const cases = all.filter((c) => (!flags.case || c.id === flags.case) && (!flags.group || c.group === flags.group));
  if (cases.length === 0) throw new Error('No case matches --case and --group.');

  const queue = cases.flatMap((c) => Array.from({ length: Number(flags.runs) || 1 }, () => c));
  const options = { agent: flags.agent, target: flags.target || 'claude', timeoutMs: (Number(flags.timeout) || 300) * 1000 };
  const total = queue.length;
  let passed = 0;
  let cost = 0;
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const result = await runCase(next, options);
      if (result.failures.length === 0) passed += 1;
      cost += result.cost || 0;
      const loaded = result.skills ? ` skills: ${result.skills.join(', ') || 'none'}` : '';
      console.log(`${result.failures.length ? '[FAIL]' : '[PASS]'} ${result.id} (${result.rule})${loaded}`);
      result.failures.forEach((failure) => console.log(`  - ${failure}`));
      if (flags.verbose) console.log(result.output.replace(/^/gm, '  | '));
    }
  };
  await Promise.all(Array.from({ length: Number(flags.concurrency) || 3 }, worker));
  console.log(`${passed}/${total} passed${cost > 0 ? `, reported cost $${cost.toFixed(2)}` : ''}`);
  if (passed < total) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exitCode = 1;
  });
}
