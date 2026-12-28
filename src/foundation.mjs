// Project foundation docs: PROJECT and ARCHITECTURE are mandatory, MARKET is optional.
// Locates existing ones, creates missing ones, and tracks which sections are still unanswered.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PACKAGE_ROOT, sha256 } from './config.mjs';
import { fileState, writeText } from './managed-files.mjs';

export const FOUNDATION_DOCS = ['PROJECT', 'ARCHITECTURE', 'MARKET'];
const OPTIONAL_DOC = 'MARKET';

// SPED 4 names are reused as they are, because existing SPECs and code may link to them.
const LEGACY_NAMES = { PROJECT: 'CORE', ARCHITECTURE: 'ENGINEERING', MARKET: 'PRODUCT' };

export const TODO_MARKER = '<!-- sped:todo -->';

const PACK_DIRS = ['.claude/personas', '.claude/stacks', '.agents/personas', '.agents/stacks'];

/**
 * @summary Resolves the path of each foundation doc in use, reusing files the project already has.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function locateFoundationDocs(projectRoot, specsDir, previousDocs, market) {
  // Ref: SPEC-002 [BR-14]
  const previous = previousDocs || {};
  const dirs = [...new Set([specsDir, dirname(specsDir), 'Doc', 'Docs', 'docs', 'doc'])].filter((dir) => dir !== '.');
  const found = {};
  for (const name of FOUNDATION_DOCS) {
    const existing = [name, LEGACY_NAMES[name]].filter(Boolean)
      .flatMap((fileName) => dirs.map((dir) => ({ dir, file: `${fileName}.md` })))
      .find(({ dir, file }) => hasEntry(join(projectRoot, dir), file));
    const known = previous[name] && existsSync(join(projectRoot, previous[name])) ? previous[name] : null;
    const path = known || (existing && `${existing.dir}/${existing.file}`);
    if (path) found[name] = path;
  }
  // Missing docs are created next to the existing ones, so the three always live together.
  const home = Object.values(found)[0] ? dirname(Object.values(found)[0]) : specsDir;
  // Without an explicit choice, keep the recorded one; on a first install, an existing file means yes.
  const wantsMarket = market ?? (previousDocs ? OPTIONAL_DOC in previousDocs : OPTIONAL_DOC in found);
  return Object.fromEntries(FOUNDATION_DOCS.filter((name) => name !== OPTIONAL_DOC || wantsMarket)
    .map((name) => [name, found[name] || `${home}/${name}.md`]));
}

/**
 * @summary Creates missing foundation docs and refreshes untouched ones, never changing user content.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function seedFoundationDocs(projectRoot, projectDocs, previousHashes = {}) {
  // Ref: SPEC-001 [BR-20] | SPEC-002 [BR-14]
  const seededFiles = {};
  const created = [];
  for (const [name, relPath] of Object.entries(projectDocs)) {
    const state = fileState(projectRoot, relPath, previousHashes[relPath]);
    if (state === 'modified') {
      if (previousHashes[relPath]) seededFiles[relPath] = previousHashes[relPath];
      continue;
    }
    const content = renderFoundationDoc(projectRoot, name);
    writeText(projectRoot, relPath, content);
    seededFiles[relPath] = sha256(content);
    if (state === 'missing') created.push(relPath);
  }
  return { seededFiles, created };
}

/**
 * @summary Reports missing foundation docs and the number of unanswered sections in each existing one.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function inspectFoundationDocs(projectRoot, projectDocs = {}) {
  const missing = [];
  const unanswered = [];
  for (const relPath of Object.values(projectDocs)) {
    if (!existsSync(join(projectRoot, relPath))) {
      missing.push(relPath);
      continue;
    }
    const sections = readFileSync(join(projectRoot, relPath), 'utf8').split(TODO_MARKER).length - 1;
    if (sections > 0) unanswered.push({ path: relPath, sections });
  }
  return { missing, unanswered };
}

/**
 * @summary Lists persona and stack files already in the project that PROJECT.md section 6 should reference.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function findDomainPacks(projectRoot) {
  return PACK_DIRS.flatMap((dir) => {
    const abs = join(projectRoot, dir);
    if (!existsSync(abs) || !statSync(abs).isDirectory()) return [];
    return readdirSync(abs).filter((name) => name.endsWith('.md')).sort().map((name) => {
      const description = readFileSync(join(abs, name), 'utf8').match(/^description:\s*(.+)$/m)?.[1] || '[When to load]';
      return { name: name.replace(/\.md$/, ''), description: description.trim().replace(/\|/g, '/'), path: `${dir}/${name}` };
    });
  });
}

function renderFoundationDoc(projectRoot, name) {
  const template = readFileSync(join(PACKAGE_ROOT, 'templates', `${name}.md`), 'utf8').replace(/\r\n/g, '\n');
  const rows = findDomainPacks(projectRoot).map((pack) => `| ${pack.name} | ${pack.description} | [Tone or focus] | \`${pack.path}\` |`);
  const example = '| [e.g. Unity specialist] | [Gameplay code] | [Direct, critical] | [`path/to/file.md`] |';
  return template.replace('{{AI_SPECIALISTS}}', () => (rows.length > 0 ? rows.join('\n') : example));
}

function hasEntry(dir, name) {
  return existsSync(dir) && statSync(dir).isDirectory() && readdirSync(dir).includes(name);
}
