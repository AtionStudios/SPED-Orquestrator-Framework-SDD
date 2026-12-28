// Ownership-aware file operations and manifest persistence for SPED-managed files.
// Guarantees that content SPED did not write is backed up before being replaced or removed.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { MANIFEST_REL_PATH, sha256 } from './config.mjs';

const toLf = (content) => content.replace(/\r\n/g, '\n');

/**
 * @summary Reads the SPED ownership manifest, or null when SPED is not installed.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function readManifest(projectRoot) {
  const manifestPath = join(projectRoot, MANIFEST_REL_PATH);
  if (!existsSync(manifestPath)) return null;
  try {
    return JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    throw new Error(`${MANIFEST_REL_PATH} is not valid JSON (${err.message}). Restore it before continuing.`);
  }
}

/**
 * @summary Writes the SPED ownership manifest.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function writeManifest(projectRoot, manifest) {
  writeText(projectRoot, MANIFEST_REL_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

/**
 * @summary Writes UTF-8 text at a project-relative path, creating parent directories.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function writeText(projectRoot, relPath, content) {
  const absPath = join(projectRoot, relPath);
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, content, 'utf8');
}

/**
 * @summary Reports whether a file is missing, unmodified since SPED wrote it, or changed (line endings ignored).
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function fileState(projectRoot, relPath, expectedHash) {
  const absPath = join(projectRoot, relPath);
  if (!existsSync(absPath)) return 'missing';
  const content = readFileSync(absPath, 'utf8');
  return expectedHash && [sha256(content), sha256(toLf(content))].includes(expectedHash) ? 'clean' : 'modified';
}

/**
 * @summary Creates a lazy backup session that copies files into one new .sped-backup/<timestamp> folder.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function createBackup(projectRoot) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let dir = `.sped-backup/${stamp}`;
  for (let n = 1; existsSync(join(projectRoot, dir)); n += 1) dir = `.sped-backup/${stamp}-${n}`;
  const files = [];
  return {
    files,
    get dir() {
      return files.length > 0 ? dir : null;
    },
    save(relPath) {
      const dest = join(projectRoot, dir, relPath);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(join(projectRoot, relPath), dest);
      files.push(relPath);
    },
  };
}

/**
 * @summary Lists desired files whose on-disk content was not written by SPED and differs from the new content.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function findConflicts(projectRoot, desiredFiles, previousHashes = {}) {
  return Object.entries(desiredFiles)
    .filter(([relPath, content]) => fileState(projectRoot, relPath, previousHashes[relPath]) === 'modified'
      && fileState(projectRoot, relPath, sha256(toLf(content))) === 'modified')
    .map(([relPath]) => relPath);
}

/**
 * @summary Applies desired files: writes safe ones, keeps or backs up conflicts, and removes obsolete managed files.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function syncManagedFiles(projectRoot, desiredFiles, previousHashes, { replaceConflicts, backup }) {
  // Ref: SPEC-002 [BR-01] [BR-04] [BR-07]
  const conflicts = new Set(findConflicts(projectRoot, desiredFiles, previousHashes));
  const managedFiles = {};
  const written = [];
  const kept = [];

  for (const [relPath, content] of Object.entries(desiredFiles)) {
    if (conflicts.has(relPath) && !replaceConflicts) {
      kept.push(relPath);
      // A file SPED never wrote stays out of the manifest, so uninstall can never delete it.
      if (previousHashes[relPath]) managedFiles[relPath] = previousHashes[relPath];
      continue;
    }
    if (conflicts.has(relPath)) backup.save(relPath);
    writeText(projectRoot, relPath, toLf(content));
    managedFiles[relPath] = sha256(toLf(content));
    written.push(relPath);
  }

  const obsolete = Object.fromEntries(Object.entries(previousHashes).filter(([relPath]) => !(relPath in desiredFiles)));
  const removed = removeManagedFiles(projectRoot, obsolete, backup);
  return { managedFiles, written, kept, removed };
}

/**
 * @summary Removes managed files and now-empty parent folders, backing up any file the user modified.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function removeManagedFiles(projectRoot, hashes, backup) {
  // Ref: SPEC-002 [BR-04] [NR-01]
  const removed = [];
  for (const [relPath, expectedHash] of Object.entries(hashes)) {
    assertInsideProject(projectRoot, relPath);
    const state = fileState(projectRoot, relPath, expectedHash);
    if (state === 'missing') continue;
    if (state === 'modified') backup.save(relPath);
    rmSync(join(projectRoot, relPath), { force: true });
    removed.push(relPath);
  }
  return removed;
}

/**
 * @summary Removes empty parent directories of removed files, never leaving the project root.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function pruneEmptyParentDirs(projectRoot, removedRelPaths) {
  // Ref: SPEC-002 [BR-04] [NR-01]
  const root = resolve(projectRoot);
  const pruned = [];
  const starts = [...new Set(removedRelPaths.map((rel) => resolve(root, dirname(rel))))];
  for (const start of starts.sort((a, b) => b.length - a.length)) {
    let current = start;
    while (current.startsWith(root + sep)) {
      if (existsSync(current)) {
        if (readdirSync(current).length > 0) break;
        rmdirSync(current);
        pruned.push(current.slice(root.length + 1).replace(/\\/g, '/'));
      }
      current = dirname(current);
    }
  }
  return pruned;
}

/**
 * @summary Throws when a relative path resolves to the project root itself or outside it.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function assertInsideProject(projectRoot, relPath) {
  const root = resolve(projectRoot);
  if (!resolve(root, relPath).startsWith(root + sep)) {
    throw new Error(`Path "${relPath}" must be a folder or file inside the project.`);
  }
}
