// Reads skills from GitHub or a local folder into memory, without executing or writing anything.
// Resolves refs to commits, unpacks tarballs safely, and enforces path and size limits.

import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

export const MAX_SKILL_FILES = 300;
export const MAX_SKILL_BYTES = 5 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 500 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 60_000;

export const DEFAULT_HOSTS = {
  git: 'https://github.com',
  raw: 'https://raw.githubusercontent.com',
  archive: 'https://codeload.github.com',
};

const SCRIPT_FILE = /\.(py|sh|bash|js|mjs|cjs|ts|mts|ps1|psm1|bat|cmd|exe|dll|rb|pl|cs|jar|vbs)$/i;
const LICENSE_FILE = /^(LICEN[CS]E|COPYING)(\.(md|txt))?$/i;
const HIDDEN_TEXT = /[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069]|\u{e0001}|[\u{e0020}-\u{e007f}]/u;
const REPO_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/;
const COMMIT = /^[0-9a-f]{40}$/;
const SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * @summary Computes a lowercase hex SHA-256 digest of raw bytes.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function hashBytes(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * @summary Removes control and invisible characters so untrusted text cannot alter the terminal.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function cleanText(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(new RegExp(HIDDEN_TEXT.source, 'gu'), '')
    .trim();
}

/**
 * @summary Rejects file paths that could leave the skill folder or misbehave on any supported system.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function assertSafeSkillPath(relPath) {
  // Ref: SPEC-004 [NR-02]
  const unsafe = relPath.split('/').some((segment) => segment === '' || segment === '.' || segment === '..'
    || /[<>:"|?*\\\u0000-\u001f]/.test(segment)
    || /[. ]$/.test(segment)
    || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(segment)
    || segment.toLowerCase() === '.git');
  if (unsafe) throw new Error(`Unsafe file path in skill: "${cleanText(relPath)}".`);
}

/**
 * @summary Parses a user-provided origin: owner/repo, a GitHub URL, or a local folder.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function parseOrigin(input, cwd) {
  // Ref: SPEC-004 [BR-07]
  const value = String(input).trim();
  const url = value.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/]+)\/([^/?#]+)(?:\/(?:tree|blob)\/([^?#]+))?\/?(?:[?#].*)?$/i);
  if (url) {
    const repo = `${url[1]}/${url[2].replace(/\.git$/, '')}`;
    if (!REPO_NAME.test(repo)) throw new Error(`Invalid GitHub repository in "${cleanText(value)}".`);
    return { type: 'github', repo, refAndPath: decodeURIComponent(url[3] || '').replace(/\/+$/, '') };
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) throw new Error('Only GitHub URLs and local folders are supported.');

  const localPath = resolve(cwd, value);
  if (existsSync(localPath)) {
    const dir = basename(localPath) === 'SKILL.md' ? dirname(localPath) : localPath;
    return { type: 'local', dir: realpathSync(dir) };
  }
  if (REPO_NAME.test(value)) return { type: 'github', repo: value, refAndPath: '' };
  throw new Error(`"${cleanText(value)}" is not a catalog id, a GitHub repository, or an existing folder.`);
}

/**
 * @summary Loads every skill found at an origin, with its commit, license, and warnings.
 * @pure false
 * @side-effect Network
 * @sensitive false
 */
export async function loadOrigin(origin, { hosts = DEFAULT_HOSTS } = {}) {
  // Ref: SPEC-004 [BR-07] [NR-02]
  if (origin.type === 'local') {
    return { ...origin, commit: null, path: '', skills: findSkills(readLocalTree(origin.dir), '', basename(origin.dir)) };
  }
  const { commit, path, ref } = await resolveGithubRef(origin, hosts);
  const archive = await download(`${hosts.archive}/${origin.repo}/tar.gz/${commit}`, MAX_ARCHIVE_BYTES);
  const entries = readTar(gunzipSync(archive, { maxOutputLength: MAX_UNPACKED_BYTES }))
    .map((entry) => ({ ...entry, path: entry.path.split('/').slice(1).join('/') }))
    .filter((entry) => entry.path);
  return { ...origin, commit, ref, path, skills: findSkills(entries, path, origin.repo.split('/')[1]) };
}

/**
 * @summary Downloads the pinned files of a catalog item and verifies every hash before returning them.
 * @pure false
 * @side-effect Network
 * @sensitive false
 */
export async function downloadPinnedSkill(item, { hosts = DEFAULT_HOSTS } = {}) {
  // Ref: SPEC-004 [BR-03] [BR-04]
  const wanted = Object.entries(item.files).map(([name, sha]) => ({ name, sha, remote: item.path ? `${item.path}/${name}` : name }));
  if (item.licenseFile) wanted.push({ name: 'LICENSE', sha: item.licenseFile.sha256, remote: item.licenseFile.path });
  const files = {};
  const queue = [...wanted];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      assertSafeSkillPath(next.name);
      const remote = next.remote.split('/').map(encodeURIComponent).join('/');
      const data = await download(`${hosts.raw}/${item.repo}/${item.commit}/${remote}`, MAX_SKILL_BYTES);
      if (hashBytes(data) !== next.sha) throw new Error(`${item.id}/${next.name} does not match the reviewed version. Nothing was installed.`);
      files[next.name] = data;
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  // Keep the catalog order, because parallel downloads finish in any order.
  return Object.fromEntries(wanted.map(({ name }) => [name, files[name]]));
}

/**
 * @summary Reads the frontmatter fields SPED needs, including folded and literal YAML blocks.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function readFrontmatter(text) {
  const block = text.replace(/^\ufeff/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  if (!block) return {};
  const fields = {};
  const lines = block.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!match) continue;
    const continued = [];
    while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || (continued.length > 0 && !lines[i + 1].trim()))) {
      continued.push(lines[i + 1].trim());
      i += 1;
    }
    const first = /^[|>][+-]?\d*$/.test(match[2].trim()) ? '' : match[2].trim();
    fields[match[1]] = [first, ...continued].filter(Boolean).join(' ').replace(/^(["'])([\s\S]*)\1$/, '$2');
  }
  return fields;
}

/**
 * @summary Extracts regular files and links from an uncompressed tar buffer (ustar, pax, and GNU long names).
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function readTar(buffer) {
  const entries = [];
  let longPath = null;
  for (let offset = 0; offset + 512 <= buffer.length;) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const field = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0[\s\S]*$/, '');
    const size = Number.parseInt(field(124, 12).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('The downloaded archive is damaged.');
    const type = field(156, 1) || '0';
    const data = buffer.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;

    if (type === 'x') {
      longPath = readPaxPath(data) || longPath;
    } else if (type === 'L') {
      longPath = data.toString('utf8').replace(/\0+$/, '');
    } else if (type !== 'g') {
      const prefix = field(257, 5) === 'ustar' ? field(345, 155) : '';
      const path = longPath || (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
      longPath = null;
      if (type === '0') entries.push({ path, type: 'file', data });
      else if (type !== '5') entries.push({ path, type: 'link', data: null });
    }
  }
  return entries;
}

function readPaxPath(data) {
  for (let pos = 0; pos < data.length;) {
    const space = data.indexOf(0x20, pos);
    const length = Number.parseInt(data.subarray(pos, space).toString('ascii'), 10);
    if (space < 0 || !(length > 0)) return null;
    const record = data.subarray(space + 1, pos + length - 1).toString('utf8');
    if (record.startsWith('path=')) return record.slice(5);
    pos += length;
  }
  return null;
}

async function resolveGithubRef({ repo, refAndPath }, hosts) {
  const segments = refAndPath ? refAndPath.split('/') : [];
  if (COMMIT.test(segments[0] || '')) {
    return { commit: segments[0], ref: segments[0], path: skillDir(segments.slice(1)) };
  }
  // The git endpoint lists every ref without the GitHub API, which limits anonymous access.
  const listing = (await download(`${hosts.git}/${repo}.git/info/refs?service=git-upload-pack`, MAX_ARCHIVE_BYTES)).toString('utf8');
  const refs = new Map();
  for (const [, sha, name] of listing.matchAll(/([0-9a-f]{40}) ([^\0\n]+)/g)) refs.set(name, sha);
  if (segments.length === 0) {
    if (!refs.has('HEAD')) throw new Error(`${repo} has no default branch.`);
    return { commit: refs.get('HEAD'), ref: 'HEAD', path: '' };
  }
  // Branch names may contain slashes, so the longest matching prefix is the ref.
  for (let n = segments.length; n > 0; n -= 1) {
    const ref = segments.slice(0, n).join('/');
    const commit = refs.get(`refs/heads/${ref}`) || refs.get(`refs/tags/${ref}^{}`) || refs.get(`refs/tags/${ref}`);
    if (commit) return { commit, ref, path: skillDir(segments.slice(n)) };
  }
  throw new Error(`Branch, tag, or commit not found in ${repo}: "${cleanText(refAndPath)}".`);
}

function skillDir(segments) {
  return (segments.at(-1) === 'SKILL.md' ? segments.slice(0, -1) : segments).join('/');
}

async function download(url, maxBytes) {
  let response;
  try {
    response = await fetch(url, { headers: { 'user-agent': 'sped-cli' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response.ok) {
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > maxBytes) break;
        chunks.push(chunk);
      }
      if (size <= maxBytes) return Buffer.concat(chunks);
    }
  } catch (err) {
    throw new Error(`Could not download ${url}: ${err.cause?.message || err.message}.`);
  }
  if (response.status === 401) throw new Error('Repository not found, or it is private.');
  if (!response.ok) throw new Error(`Could not download ${url}: HTTP ${response.status}.`);
  throw new Error(`Download is larger than ${Math.round(maxBytes / 1024 / 1024)} MB: ${url}.`);
}

function readLocalTree(root) {
  const entries = [];
  const visit = (dir, prefix) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === '.git' || name === 'node_modules') continue;
      const abs = join(dir, name);
      const path = prefix ? `${prefix}/${name}` : name;
      const stats = lstatSync(abs);
      if (stats.isDirectory()) visit(abs, path);
      else if (!stats.isFile()) entries.push({ path, type: 'link', data: null });
      else entries.push({ path, type: 'file', get data() { return readFileSync(abs); }, size: stats.size });
      if (entries.length > 50_000) throw new Error('Folder is too large. Point to the skill folder itself.');
    }
  };
  if (!lstatSync(root).isDirectory()) throw new Error('A local origin must be a folder that contains SKILL.md.');
  visit(root, '');
  return entries;
}

function findSkills(entries, basePath, rootName) {
  const inside = (path, dir) => dir === '' || path.startsWith(`${dir}/`);
  const dirs = entries
    .filter((entry) => entry.type === 'file' && inside(entry.path, basePath) && entry.path.split('/').at(-1) === 'SKILL.md')
    .map((entry) => entry.path.split('/').slice(0, -1).join('/'));
  const rootLicense = entries.find((entry) => entry.type === 'file' && LICENSE_FILE.test(entry.path));
  return dirs.sort().map((dir) => {
    // A nested skill is its own item, so its files do not belong to the parent.
    const nested = dirs.filter((other) => other !== dir && inside(other, dir));
    const own = entries.filter((entry) => inside(entry.path, dir) && !nested.some((other) => inside(entry.path, other)));
    return describeSkill(dir, own, rootLicense, rootName);
  });
}

function describeSkill(dir, entries, rootLicense, rootName) {
  const relative = (entry) => (dir ? entry.path.slice(dir.length + 1) : entry.path);
  const skill = { path: dir, id: dir.split('/').at(-1) || rootName, description: '', files: {}, problem: null };
  try {
    if (entries.some((entry) => entry.type === 'link')) throw new Error('contains a symbolic link');
    if (entries.length > MAX_SKILL_FILES) throw new Error(`has more than ${MAX_SKILL_FILES} files`);
    if (entries.reduce((sum, entry) => sum + (entry.size ?? entry.data.length), 0) > MAX_SKILL_BYTES) throw new Error('is larger than 5 MB');
    const names = new Set();
    for (const entry of entries) {
      const name = relative(entry);
      assertSafeSkillPath(name);
      if (names.has(name.toLowerCase())) throw new Error(`has two files that differ only by case: ${cleanText(name)}`);
      names.add(name.toLowerCase());
      skill.files[name] = Buffer.from(entry.data);
    }
    const meta = readFrontmatter(skill.files['SKILL.md'].toString('utf8'));
    if (!meta.name || !meta.description) throw new Error('has no name or description in SKILL.md');
    if (!SKILL_NAME.test(meta.name) || meta.name.length > 64) throw new Error(`has an invalid name: "${cleanText(meta.name)}"`);
    skill.id = meta.name;
    skill.description = cleanText(meta.description);
    const ownLicense = Object.keys(skill.files).find((name) => LICENSE_FILE.test(name));
    if (!ownLicense && rootLicense) skill.files.LICENSE = Buffer.from(rootLicense.data);
    skill.licenseOwned = Boolean(ownLicense);
    skill.licensePath = ownLicense || rootLicense?.path || null;
    skill.license = identifyLicense(skill.files[ownLicense || 'LICENSE']?.toString('utf8'), meta.license);
    skill.scripts = listScripts(skill.files);
    skill.hiddenText = Object.keys(skill.files).filter((name) => HIDDEN_TEXT.test(skill.files[name].toString('utf8')));
  } catch (err) {
    skill.id = cleanText(skill.id);
    skill.problem = err.message;
  }
  return skill;
}

/**
 * @summary Lists files in a skill that an agent or a system could execute.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function listScripts(files) {
  return Object.keys(files).filter((name) => SCRIPT_FILE.test(name));
}

/**
 * @summary Names a license from its text, or from the frontmatter when there is no license file.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function identifyLicense(text, declared) {
  // Ref: SPEC-004 [NR-03]
  if (!text) return declared ? `${cleanText(declared).slice(0, 80)} (declared, no license file)` : null;
  const known = [
    [/Unity Companion License/i, 'Unity Companion License'],
    [/Apache License\s+Version 2\.0/i, 'Apache-2.0'],
    [/Mozilla Public License,? Version 2\.0/i, 'MPL-2.0'],
    [/GNU AFFERO GENERAL PUBLIC LICENSE/i, 'AGPL'],
    [/GNU LESSER GENERAL PUBLIC LICENSE/i, 'LGPL'],
    [/GNU GENERAL PUBLIC LICENSE/i, 'GPL'],
    [/Permission is hereby granted, free of charge/i, 'MIT'],
    [/Redistribution and use in source and binary forms/i, 'BSD'],
  ];
  return known.find(([pattern]) => pattern.test(text))?.[1] || 'Custom license (read the LICENSE file)';
}
