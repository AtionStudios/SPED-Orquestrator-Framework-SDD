// Tests for domain skills: catalog, licenses, GitHub and local origins, safety limits, and the menu.
// Runs offline against a local server and a simulated terminal.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { candidateFromOrigin, detectStacks, findGlobalCopies, isAllowedFor, listCandidates, ORIGINALS, suggestSkills } from '../src/catalog.mjs';
import { BASE_SKILLS, PACKAGE_ROOT } from '../src/config.mjs';
import { runDoctor, runInit, runUninstall, runUpdate } from '../src/installer.mjs';
import { readManifest } from '../src/managed-files.mjs';
import { assertSafeSkillPath, cleanText, downloadPinnedSkill, hashBytes, identifyLicense, loadOrigin, parseOrigin, readFrontmatter, readTar } from '../src/skill-source.mjs';
import { findSkillUpdates, inspectSkills, installSkill, removeSkill } from '../src/skills.mjs';
import { fitLine, visibleWindow } from '../src/tui.mjs';
import { makeTar, startFakeGithub } from './helpers/fake-github.mjs';

const MIT = 'MIT License\n\nPermission is hereby granted, free of charge, to any person\n';
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const skillText = (name, extra = '') => `---\nname: ${name}\ndescription: Demo skill. Use in tests.\n---\n\n# Demo\n${extra}`;

async function inProject(run, files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sped-skills-'));
  const put = (rel, text) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  try {
    for (const [rel, text] of Object.entries(files)) put(rel, text);
    return await run({ root, put, read: (rel) => readFileSync(join(root, rel), 'utf8'), has: (rel) => existsSync(join(root, rel)) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

async function withGithub(state, run) {
  const server = await startFakeGithub(state);
  try {
    return await run({ hosts: server.hosts });
  } finally {
    await server.close();
  }
}

function snapshot(root, dir = '') {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    return entry.isDirectory() ? snapshot(root, rel) : [`${rel}:${hashBytes(readFileSync(join(root, rel)))}`];
  }).filter((line) => !line.startsWith('.sped/')).sort();
}

const original = (id) => listCandidates().find((item) => item.id === id);

function pinned(files, overrides = {}) {
  const item = {
    id: 'vendor-skill',
    repo: 'vendor/skills',
    commit: A,
    path: 'skills/vendor-skill',
    files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, hashBytes(Buffer.from(text))])),
    licenseFile: { path: 'LICENSE', sha256: hashBytes(Buffer.from(MIT)) },
  };
  return {
    ...item,
    description: 'Demo',
    vendor: 'Vendor',
    license: { name: 'MIT', url: 'https://example.com', note: '' },
    needsAcceptance: true,
    reviewed: null,
    companions: [],
    origin: { type: 'catalog', repo: item.repo, commit: item.commit, path: item.path },
    hashes: { ...item.files, LICENSE: item.licenseFile.sha256 },
    scripts: [],
    load: (options) => downloadPinnedSkill(item, options),
    ...overrides,
  };
}

async function originCandidate(input, options, root = '.') {
  const loaded = await loadOrigin(parseOrigin(input, root), options);
  return { loaded, candidate: loaded.skills[0].problem ? null : candidateFromOrigin(loaded, loaded.skills[0]) };
}

describe('Catalog and SPED Originals (SPEC-004 BR-02, BR-08, BR-12)', () => {
  it('ships every Original with unique reserved names and a pinned vendor catalog', () => {
    const candidates = listCandidates();
    assert.equal(new Set(candidates.map((item) => item.id)).size, candidates.length);
    assert.ok(Object.keys(ORIGINALS).every((id) => id.startsWith('sped-') && !BASE_SKILLS.includes(id)));
    const vendors = candidates.filter((item) => item.origin.type === 'catalog');
    assert.ok(vendors.every((item) => item.needsAcceptance && item.license.name && item.license.url && /^[0-9a-f]{40}$/.test(item.origin.commit)));
    assert.ok(vendors.every((item) => !item.id.startsWith('sped-')));
    // Each installed vendor skill carries a license file, its own or the repository's.
    assert.ok(vendors.every((item) => Object.keys(item.hashes).some((name) => /^LICEN[CS]E/i.test(name))));
  });

  it('suggests at most five skills for the stack and offers Unity skills only to Unity projects', async () => {
    const candidates = listCandidates();
    await inProject(({ root }) => {
      const stacks = detectStacks(root);
      assert.deepEqual(stacks, ['unity']);
      const picks = suggestSkills(candidates, stacks).map((item) => item.id);
      assert.ok(picks.length <= 5 && picks.includes('unity-cli') && picks.includes('sped-unity') && picks.includes('sped-guide'));
    }, { 'Game/ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.0f1', 'Game/Game.csproj': '' });
    await inProject(({ root }) => {
      const stacks = detectStacks(root);
      assert.deepEqual(stacks.sort(), ['python', 'stripe', 'web']);
      const picks = suggestSkills(candidates, stacks).map((item) => item.id);
      assert.ok(picks.length <= 5 && picks.includes('sped-python') && picks.includes('stripe-best-practices') && picks.includes('sped-web-frontend'));
      const unity = candidates.find((item) => item.id === 'unity-cli');
      assert.equal(isAllowedFor(unity, stacks), false);
    }, { 'package.json': '{"dependencies":{"react":"19","stripe":"1"}}', 'api/pyproject.toml': '' });
  });

  it('finds copies already installed for the user account', async () => {
    await inProject(({ root }) => {
      assert.deepEqual(findGlobalCopies('unity-cli', ['agents', 'claude'], root), ['claude']);
    }, { '.claude/skills/unity-cli/SKILL.md': 'x' });
  });
});

describe('Skill lifecycle (SPEC-004 BR-04, BR-06, BR-10)', () => {
  it('adds, reports, and removes an Original leaving the project as it was', async () => {
    await inProject(async ({ root, has }) => {
      runInit(root, { targets: ['agents', 'claude'] });
      const before = snapshot(root);
      await installSkill(root, original('sped-unity'));
      assert.ok(has('.agents/skills/sped-unity/SKILL.md') && has('.claude/skills/sped-unity/SKILL.md'));
      assert.equal(runDoctor(root).ok, true);
      runUpdate(root);
      assert.ok(has('.agents/skills/sped-unity/SKILL.md'), 'sped update must keep added skills');
      removeSkill(root, 'sped-unity');
      assert.deepEqual(snapshot(root), before);
    });
  });

  it('installs a pinned vendor skill only after license acceptance and records it', async () => {
    const files = { 'SKILL.md': skillText('vendor-skill'), 'references/a.md': 'A\r\n' };
    const commit = [{ path: 'LICENSE', data: MIT }, ...Object.entries(files).map(([name, data]) => ({ path: `skills/vendor-skill/${name}`, data }))];
    await withGithub({ refs: {}, commits: { [A]: commit } }, (net) => inProject(async ({ root, read, has }) => {
      runInit(root, { targets: ['agents'] });
      await assert.rejects(installSkill(root, pinned(files), net), /not accepted/);
      assert.equal(has('.agents/skills/vendor-skill'), false);
      await installSkill(root, pinned(files), { ...net, acceptedLicense: true });
      assert.equal(read('.agents/skills/vendor-skill/references/a.md'), 'A\r\n', 'content must be byte-exact');
      assert.equal(read('.agents/skills/vendor-skill/LICENSE'), MIT);
      const record = readManifest(root).skills['vendor-skill'];
      assert.ok(record.licenseAcceptedAt && record.license.name === 'MIT' && record.origin.commit === A);
      assert.equal(inspectSkills(root, readManifest(root))[0].review, 'official, full review pending');
    }));
  });

  it('writes nothing when a file is missing or differs from the pinned hash', async () => {
    const files = { 'SKILL.md': skillText('vendor-skill'), 'b.md': 'B' };
    const served = (b) => ({ refs: {}, commits: { [A]: [{ path: 'LICENSE', data: MIT }, { path: 'skills/vendor-skill/SKILL.md', data: files['SKILL.md'] }, ...b] } });
    for (const [b, message] of [[[{ path: 'skills/vendor-skill/b.md', data: 'tampered' }], /does not match/], [[], /HTTP 404/]]) {
      await withGithub(served(b), (net) => inProject(async ({ root }) => {
        runInit(root, { targets: ['agents'] });
        const before = snapshot(root);
        await assert.rejects(installSkill(root, pinned(files), { ...net, acceptedLicense: true }), message);
        assert.deepEqual(snapshot(root), before);
        assert.equal(readManifest(root).skills, undefined);
      }));
    }
  });

  it('keeps a skill the user already had and blocks reserved names', async () => {
    await inProject(async ({ root, read }) => {
      runInit(root, { targets: ['agents'] });
      await assert.rejects(installSkill(root, original('sped-unity')), /already exists/);
      assert.equal(read('.agents/skills/sped-unity/SKILL.md'), 'MINE');
      const fake = pinned({ 'SKILL.md': 'x' }, { id: 'sped-evil' });
      await assert.rejects(installSkill(root, fake, { acceptedLicense: true }), /reserved/);
    }, { '.agents/skills/sped-unity/SKILL.md': 'MINE' });
  });

  it('backs up user edits on uninstall and follows a change of targets', async () => {
    await inProject(async ({ root, put, read, has }) => {
      runInit(root, { targets: ['agents'] });
      await installSkill(root, original('sped-guide'));
      runInit(root, { targets: ['claude'] });
      assert.ok(has('.claude/skills/sped-guide/SKILL.md') && !has('.agents/skills/sped-guide'));
      put('.claude/skills/sped-guide/SKILL.md', 'EDITED');
      assert.match(runDoctor(root).warnings.join('\n'), /Locally modified skill file/);
      const { backupDir } = runUninstall(root);
      assert.equal(read(`${backupDir}/.claude/skills/sped-guide/SKILL.md`), 'EDITED');
      assert.equal(has('.claude/skills'), false);
    });
  });

  it('reports a skill with missing files and repairs it when added again', async () => {
    await inProject(async ({ root }) => {
      runInit(root, { targets: ['agents'] });
      await installSkill(root, original('sped-guide'));
      rmSync(join(root, '.agents/skills/sped-guide/SKILL.md'));
      assert.equal(runDoctor(root).ok, false);
      await installSkill(root, original('sped-guide'));
      assert.equal(runDoctor(root).ok, true);
    });
  });
});

describe('GitHub and local origins (SPEC-004 BR-07, NR-02, NR-03)', () => {
  const longName = `references/${'deep/'.repeat(25)}note.md`;
  const repoFiles = (extra = '') => [
    { path: 'LICENSE', data: MIT },
    { path: 'skills/demo/SKILL.md', data: skillText('demo', extra) },
    { path: `skills/demo/${longName}`, data: 'long path' },
    { path: 'skills/demo/run.sh', data: 'echo hi' },
  ];

  it('resolves branches with slashes, pins the commit, and never calls the result reviewed', async () => {
    const state = { refs: { HEAD: B, 'refs/heads/feat/x': A }, commits: { [A]: repoFiles(), [B]: repoFiles() } };
    await withGithub(state, (net) => inProject(async ({ root, has }) => {
      runInit(root, { targets: ['agents'] });
      const { candidate } = await originCandidate('https://github.com/me/repo/tree/feat/x/skills/demo', net);
      assert.equal(candidate.origin.commit, A);
      assert.equal(candidate.license.name, 'MIT');
      assert.deepEqual(candidate.scripts, ['run.sh']);
      await installSkill(root, candidate, { acceptedLicense: true });
      assert.ok(has(`.agents/skills/demo/${longName}`) && has('.agents/skills/demo/LICENSE'));
      assert.equal(inspectSkills(root, readManifest(root))[0].review, 'not reviewed by SPED');
    }));
  });

  it('finds an update only when content changed, and saves user edits when applying it', async () => {
    const state = { refs: { HEAD: A }, commits: { [A]: repoFiles(), [B]: repoFiles('new line\n') } };
    await withGithub(state, (net) => inProject(async ({ root, put, read }) => {
      runInit(root, { targets: ['agents'] });
      const { candidate } = await originCandidate('me/repo', net);
      await installSkill(root, candidate, { acceptedLicense: true });
      assert.equal((await findSkillUpdates(root, net)).updates.length, 0);
      state.refs.HEAD = B;
      const { updates } = await findSkillUpdates(root, net);
      assert.deepEqual(updates[0].changes.changed, ['SKILL.md']);
      assert.equal((await findSkillUpdates(root, { ...net, offline: true })).updates.length, 0);
      put('.agents/skills/demo/SKILL.md', 'MY EDIT');
      const { backupDir } = await installSkill(root, updates[0].candidate, { acceptedLicense: true });
      assert.equal(read(`${backupDir}/.agents/skills/demo/SKILL.md`), 'MY EDIT');
      assert.match(read('.agents/skills/demo/SKILL.md'), /new line/);
    }));
  });

  it('refuses links, path traversal, oversized skills, and reserved or invalid names', async () => {
    const cases = [
      [{ path: 'link', type: '2', link: '/etc/passwd' }, /symbolic link/],
      [{ path: 'x/../../../evil.md', data: 'x' }, /Unsafe file path/],
      [{ path: 'SKILL.md:hidden', data: 'x' }, /Unsafe file path/],
      [{ path: 'big.bin', data: Buffer.alloc(5 * 1024 * 1024 + 1) }, /larger than 5 MB/],
      [{ path: 'skill.md', data: 'x' }, /differ only by case/],
    ];
    for (const [file, message] of cases) {
      await withGithub({ refs: { HEAD: A }, commits: { [A]: [{ path: 'SKILL.md', data: skillText('demo') }, file] } }, async (net) => {
        const { loaded } = await originCandidate('me/repo', net);
        assert.match(loaded.skills[0].problem, message);
      });
    }
    const many = Array.from({ length: 301 }, (_, n) => ({ path: `f${n}.md`, data: 'x' }));
    await withGithub({ refs: { HEAD: A }, commits: { [A]: [{ path: 'SKILL.md', data: skillText('Bad Name') }], [B]: [{ path: 'SKILL.md', data: skillText('demo') }, ...many] } }, async (net) => {
      assert.match((await originCandidate('me/repo', net)).loaded.skills[0].problem, /invalid name/);
      assert.match((await originCandidate(`https://github.com/me/repo/tree/${B}`, net)).loaded.skills[0].problem, /more than 300/);
    });
  });

  it('flags hidden characters and a missing license', async () => {
    const text = skillText('demo', 'ok\u202e hidden');
    await withGithub({ refs: { HEAD: A }, commits: { [A]: [{ path: 'SKILL.md', data: text }] } }, async (net) => {
      const { candidate } = await originCandidate('me/repo', net);
      assert.deepEqual(candidate.hiddenText, ['SKILL.md']);
      assert.equal(candidate.license.name, null);
      assert.equal(candidate.license.note, 'No license file found');
    });
  });

  it('parses origins and rejects other hosts', () => {
    assert.deepEqual(parseOrigin('https://github.com/a/b.git', '.'), { type: 'github', repo: 'a/b', refAndPath: '' });
    assert.equal(parseOrigin('github.com/a/b/blob/main/s/SKILL.md', '.').refAndPath, 'main/s/SKILL.md');
    assert.throws(() => parseOrigin('https://evil.example/a/b', '.'), /Only GitHub/);
    assert.throws(() => parseOrigin('no-such-thing', '.'), /not a catalog id/);
  });
});

describe('Parsers and terminal helpers', () => {
  it('reads tar entries, folded frontmatter, licenses, and unsafe text', () => {
    assert.deepEqual(readTar(makeTar([{ path: 'd/', type: '5' }, { path: 'd/a', data: 'hi' }])).map((e) => [e.path, e.data.toString()]), [['d/a', 'hi']]);
    assert.equal(readFrontmatter('---\nname: a\ndescription: >-\n  one\n  two\nmetadata:\n  x: 1\n---\n').description, 'one two');
    assert.equal(readFrontmatter('---\r\ndescription: "quoted: yes"\r\n---').description, 'quoted: yes');
    assert.equal(identifyLicense('Apache License\n   Version 2.0'), 'Apache-2.0');
    assert.match(identifyLicense('All rights reserved'), /Custom license/);
    assert.equal(cleanText('a\x1b[31mb\u200b'), 'a [31mb');
    for (const bad of ['../a', '/a', 'a//b', 'C:/a', 'a\\b', 'nul.txt', 'a./b', '.git/config']) assert.throws(() => assertSafeSkillPath(bad), /Unsafe/);
    assertSafeSkillPath('references/a b.md');
  });

  it('keeps the cursor inside the visible window and cuts long lines without breaking colors', () => {
    assert.deepEqual(visibleWindow(40, 0, 10), { start: 0, end: 10 });
    assert.deepEqual(visibleWindow(40, 39, 10), { start: 30, end: 40 });
    assert.deepEqual(visibleWindow(4, 2, 10), { start: 0, end: 4 });
    assert.equal(fitLine('\x1b[1mabcdef\x1b[0m', 4), '\x1b[1mabc\x1b[0m');
  });
});

const BIN = join(PACKAGE_ROOT, 'bin/sped.mjs');
const cli = (root, ...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: root, encoding: 'utf8' });

// Sends each key only after its expected text appears, as a person would.
function drive(root, steps, args = []) {
  return new Promise((resolve) => {
    const preload = pathToFileURL(join(PACKAGE_ROOT, 'tests/helpers/fake-tty.mjs')).href;
    const child = spawn(process.execPath, ['--import', preload, BIN, ...args], { cwd: root, env: { ...process.env, NO_COLOR: '1' } });
    const queue = [...steps];
    let output = '';
    let seen = 0;
    const timer = setTimeout(() => { output += `\n[TIMED OUT waiting for "${queue[0]?.[0]}"]`; child.kill(); }, 10_000);
    const onData = (chunk) => {
      output += chunk;
      while (queue.length > 0 && output.indexOf(queue[0][0], seen) >= 0) {
        const [expected, keys] = queue.shift();
        seen = output.indexOf(expected, seen) + expected.length;
        setTimeout(() => child.stdin.write(keys), 40);
        break;
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, output, pending: queue.length }); });
  });
}
const DOWN = '\x1b[B';
const UP = '\x1b[A';
const ESC = '\x1b';
const CLEAR = '\x1b[2J';

describe('CLI and menu (SPEC-004 BR-14, BR-15, UC-01, UC-02, UC-03)', () => {
  it('prints help without a terminal and never installs without explicit acceptance', async () => {
    await inProject(({ root, has }) => {
      assert.match(cli(root).stdout, /Usage:/);
      assert.match(cli(root, 'add', 'sped-guide').stderr, /No SPED installation/);
      cli(root, 'init', '--yes');
      const refused = cli(root, 'add', './mine');
      assert.equal(refused.status, 1);
      assert.match(refused.stdout, /not reviewed by SPED[\s\S]*LICENSE NOT FOUND/);
      assert.equal(has('.agents/skills/demo'), false);
      assert.equal(cli(root, 'add', './mine', '--accept-licenses').status, 0);
      assert.equal(JSON.parse(cli(root, 'skills', '--json').stdout)[0].origin, 'local folder mine');
      assert.equal(cli(root, 'remove', 'demo').status, 0);
      assert.equal(cli(root, 'add', 'sped-guide').status, 0);
      assert.match(cli(root, 'add', 'unity-cli', '--accept-licenses').stderr, /only for projects that depend on unity/);
      assert.match(cli(root, 'add', './many').stderr, /Choose with --skill/);
      assert.equal(cli(root, 'add', './many', '--skill=two', '--accept-licenses').status, 0);
      assert.equal(cli(root, 'doctor', 'extra').status, 1);
    }, { 'mine/SKILL.md': skillText('demo'), 'many/one/SKILL.md': skillText('one'), 'many/two/SKILL.md': skillText('two') });
  });

  it('does not store the path of a folder outside the project', async () => {
    await inProject(({ root: outside }) => inProject(({ root, read }) => {
      cli(root, 'init', '--yes');
      assert.equal(cli(root, 'add', outside, '--accept-licenses').status, 0);
      assert.equal(JSON.parse(read('.sped/manifest.json')).skills.demo.origin.dir, null);
      assert.equal(cli(root, 'update').status, 0);
    }), { 'SKILL.md': skillText('demo') });
  });

  it('sets up a new project, offers skills, keeps the result readable, and ends in the menu', async () => {
    await inProject(async ({ root, has }) => {
      const { code, output, pending } = await drive(root, [
        ['Select target', '\r'],
        ['Where should living', '\r'],
        ['public or commercial product', '\r'],
        ['Select Language Policy', '\r'],
        ['Choose domain skills', '\r'],
        ['Choose where to look', '\r'],
        ['Suggested skills', ' \r'],
        ['Review and install (1)', UP],
        ['● Back', DOWN],
        ['● Review and install', '\r'],
        ['Install?', 'y'],
        ['Press Enter to return', '\r'],
        ['What do you want to do?', ESC],
      ]);
      assert.equal(pending, 0, output);
      assert.equal(code, 0, output);
      assert.ok(!output.slice(output.indexOf('[OK] sped-unity installed'), output.indexOf('Press Enter to return')).includes(CLEAR), output);
      assert.ok(output.slice(output.indexOf('Press Enter to return')).includes(CLEAR), output);
      assert.ok(has('.agents/rules/sped-core.md') && has('.agents/skills/sped-unity/SKILL.md'), output);
    }, { 'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.0f1' });
  });

  it('opens the menu when installed, returns to it on Esc, and asks before uninstalling', async () => {
    await inProject(async ({ root, has }) => {
      runInit(root, { targets: ['agents'] });
      const { code, output, pending } = await drive(root, [
        ['What do you want to do?', '\r'],
        ['Choose where to look', ESC],
        ['What do you want to do?', UP],
        ['● Exit', UP],
        ['● Uninstall', '\r'],
        ['Remove SPED and its skills?', 'n'],
        ['What do you want to do?', ESC],
      ]);
      assert.equal(pending, 0, output);
      assert.equal(code, 0, output);
      assert.ok(has('.sped/manifest.json'));
    });
  });

  it('opens the menu from "sped init" when installed, and never reinstalls on its own', async () => {
    await inProject(async ({ root }) => {
      runInit(root, { targets: ['agents'] });
      const before = readFileSync(join(root, '.sped/manifest.json'), 'utf8');
      const { code, output, pending } = await drive(root, [
        ['What do you want to do?', DOWN + DOWN + DOWN],
        ['● Check project', '\r'],
        ['Press Enter to return', '\r'],
        ['What do you want to do?', ESC],
      ], ['init']);
      assert.equal(pending, 0, output);
      assert.equal(code, 0, output);
      assert.doesNotMatch(output, /Select target/);
      assert.equal(readFileSync(join(root, '.sped/manifest.json'), 'utf8'), before);
    });
  });

  it('still reconfigures with explicit options, and goes to the menu when setup is done or cancelled', async () => {
    await inProject(async ({ root, has }) => {
      const cancelled = await drive(root, [['Select target', ESC]], ['init']);
      assert.equal(cancelled.code, 1, cancelled.output);
      assert.equal(has('.sped/manifest.json'), false);

      const scripted = cli(root, 'init', '--yes');
      assert.equal(scripted.status, 0);
      assert.ok(!scripted.stdout.includes(CLEAR));
      assert.equal(cli(root, 'init', '--yes', '--targets=claude').status, 0);
      assert.deepEqual(readManifest(root).targets, ['claude']);

      const { code, output, pending } = await drive(root, [['Select target', ESC], ['What do you want to do?', ESC]], ['init', '--market']);
      assert.equal(pending, 0, output);
      assert.equal(code, 0, output);
    });
  });

  it('leaves the terminal right after uninstalling, with the result on screen', async () => {
    await inProject(async ({ root, has }) => {
      runInit(root, { targets: ['agents'] });
      const { code, output, pending } = await drive(root, [
        ['What do you want to do?', UP + UP],
        ['● Uninstall', '\r'],
        ['Remove SPED and its skills?', 'y'],
      ]);
      assert.equal(pending, 0, output);
      assert.equal(code, 0, output);
      assert.equal(has('.sped/manifest.json'), false);
      assert.ok(output.slice(output.lastIndexOf(CLEAR)).includes('[OK] Removed'), output);
    });
  });
});
