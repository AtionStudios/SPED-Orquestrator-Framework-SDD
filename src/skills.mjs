// Installs, updates, inspects, and removes domain skills recorded in the SPED manifest.
// Every write is byte-exact, limited to the skill folder, and backed up when the user edited a file.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { candidateFromOrigin, listCandidates } from './catalog.mjs';
import { HARNESS_TARGETS, MANIFEST_REL_PATH } from './config.mjs';
import { createBackup, pruneEmptyParentDirs, readManifest, writeManifest } from './managed-files.mjs';
import { assertSafeSkillPath, hashBytes, loadOrigin } from './skill-source.mjs';

const skillPath = (target, id, name = '') => `${HARNESS_TARGETS[target].skillsDir}/${id}${name ? `/${name}` : ''}`;

/**
 * @summary Reads the manifest or stops when SPED is not installed.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function requireManifest(projectRoot) {
  const manifest = readManifest(projectRoot);
  if (!manifest) throw new Error(`No SPED installation found (${MANIFEST_REL_PATH} missing). Run "sped" to set it up first.`);
  return manifest;
}

/**
 * @summary Explains why a candidate cannot be installed, or returns null when it can.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function findInstallProblem(projectRoot, manifest, candidate) {
  // Ref: SPEC-004 [BR-11] [UC-02]
  if (candidate.id.startsWith('sped-') && candidate.origin.type !== 'original') return 'names starting with "sped-" are reserved';
  const current = manifest.skills?.[candidate.id];
  if (current && !sameSource(projectRoot, current.origin, candidate.origin)) {
    return `another skill with this name is installed (${describeOrigin(current.origin)}); remove it first`;
  }
  const foreign = manifest.targets.map((target) => skillPath(target, candidate.id))
    .filter((dir) => existsSync(join(projectRoot, dir)) && !current?.targets.some((target) => skillPath(target, candidate.id) === dir));
  return foreign.length > 0 ? `your own skill already exists in ${foreign.join(', ')}; it was kept` : null;
}

/**
 * @summary Installs or updates one candidate in every configured target and records it in the manifest.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export async function installSkill(projectRoot, candidate, { acceptedLicense = false, ...options } = {}) {
  // Ref: SPEC-004 [BR-04] [BR-06] [BR-10] [NR-01] [NR-02]
  if (candidate.needsAcceptance && !acceptedLicense) throw new Error(`The license of ${candidate.id} was not accepted.`);
  const problem = findInstallProblem(projectRoot, requireManifest(projectRoot), candidate);
  if (problem) throw new Error(`${candidate.id}: ${problem}.`);

  // Everything is downloaded and checked in memory first, so a failure never leaves a partial skill.
  const files = await candidate.load(options);
  for (const [name, data] of Object.entries(files)) {
    assertSafeSkillPath(name);
    if (hashBytes(data) !== candidate.hashes[name]) throw new Error(`${candidate.id}/${name} changed while it was being installed.`);
  }

  const manifest = requireManifest(projectRoot);
  const previous = manifest.skills?.[candidate.id];
  const backup = createBackup(projectRoot);
  if (previous) deleteSkillFiles(projectRoot, candidate.id, previous, backup);
  for (const target of manifest.targets) writeSkillFiles(projectRoot, target, candidate.id, files);

  const now = new Date().toISOString();
  manifest.skills = {
    ...manifest.skills,
    [candidate.id]: {
      origin: storedOrigin(projectRoot, candidate.origin),
      vendor: candidate.vendor,
      license: candidate.license,
      ...(candidate.needsAcceptance ? { licenseAcceptedAt: now } : {}),
      reviewed: candidate.reviewed,
      descriptionChars: candidate.description.length,
      scripts: candidate.scripts,
      installedAt: now,
      targets: [...manifest.targets],
      files: candidate.hashes,
    },
  };
  writeManifest(projectRoot, manifest);
  return { id: candidate.id, updated: Boolean(previous), backupDir: backup.dir };
}

/**
 * @summary Removes one installed skill, backing up files the user edited.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function removeSkill(projectRoot, id) {
  // Ref: SPEC-004 [BR-10]
  const manifest = requireManifest(projectRoot);
  const skill = manifest.skills?.[id];
  if (!skill) throw new Error(`Skill "${id}" was not installed by SPED. Run "sped skills" to see the list.`);
  const backup = createBackup(projectRoot);
  const removed = deleteSkillFiles(projectRoot, id, skill, backup);
  delete manifest.skills[id];
  writeManifest(projectRoot, manifest);
  return { id, removed, backupDir: backup.dir };
}

/**
 * @summary Removes the files of every installed skill during uninstall, using the caller's backup session.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function removeAllSkillFiles(projectRoot, skills = {}, backup) {
  return Object.entries(skills).flatMap(([id, skill]) => deleteSkillFiles(projectRoot, id, skill, backup));
}

/**
 * @summary Moves installed skills to match a new list of targets, copying from a target that already has them.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function retargetSkills(projectRoot, skills = {}, targets, backup) {
  // Ref: SPEC-004 [BR-10]
  const result = {};
  for (const [id, skill] of Object.entries(skills)) {
    const added = targets.filter((target) => !skill.targets.includes(target));
    const dropped = skill.targets.filter((target) => !targets.includes(target));
    const source = skill.targets.find((target) => Object.keys(skill.files)
      .every((name) => existsSync(join(projectRoot, skillPath(target, id, name)))));
    const placed = [];
    if (source) {
      const files = Object.fromEntries(Object.keys(skill.files)
        .map((name) => [name, readFileSync(join(projectRoot, skillPath(source, id, name)))]));
      for (const target of added) {
        if (existsSync(join(projectRoot, skillPath(target, id)))) continue; // The user's own skill stays.
        writeSkillFiles(projectRoot, target, id, files);
        placed.push(target);
      }
    }
    const keptTargets = [...skill.targets.filter((target) => targets.includes(target)), ...placed];
    // With nowhere left to live, the skill stays where it was instead of disappearing.
    if (keptTargets.length === 0) {
      result[id] = skill;
      continue;
    }
    deleteSkillFiles(projectRoot, id, { ...skill, targets: dropped }, backup);
    result[id] = { ...skill, targets: keptTargets };
  }
  return result;
}

/**
 * @summary Reports installed skills with their origin, license, review state, and local integrity.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function inspectSkills(projectRoot, manifest) {
  // Ref: SPEC-004 [NR-03]
  return Object.entries(manifest?.skills || {}).map(([id, skill]) => {
    const states = skill.targets.flatMap((target) => Object.entries(skill.files)
      .map(([name, hash]) => ({ path: skillPath(target, id, name), state: skillFileState(projectRoot, skillPath(target, id, name), hash) })));
    return {
      id,
      origin: describeOrigin(skill.origin),
      vendor: skill.vendor,
      commit: skill.origin.commit || null,
      license: skill.license.name || 'not found',
      licenseAcceptedAt: skill.licenseAcceptedAt || null,
      review: describeReview(skill),
      descriptionChars: skill.descriptionChars,
      scripts: skill.scripts.length,
      targets: skill.targets,
      missing: states.filter((file) => file.state === 'missing').map((file) => file.path),
      modified: states.filter((file) => file.state === 'modified').map((file) => file.path),
    };
  });
}

/**
 * @summary Finds installed skills whose source now has different content. Uses the network only for GitHub origins.
 * @pure false
 * @side-effect Network
 * @sensitive false
 */
export async function findSkillUpdates(projectRoot, { offline = false, candidates = listCandidates(), ...options } = {}) {
  // Ref: SPEC-004 [BR-10] [NR-05]
  const updates = [];
  const notes = [];
  for (const [id, skill] of Object.entries(requireManifest(projectRoot).skills || {})) {
    try {
      const next = await findCurrentCandidate(projectRoot, id, skill, { offline, candidates, options });
      if (!next) continue;
      const changes = compareFiles(skill.files, next.hashes);
      if (changes.total > 0) updates.push({ id, candidate: next, changes, licenseChanged: skill.license.name !== next.license.name, from: skill.origin.commit, to: next.origin.commit });
    } catch (err) {
      notes.push(`${id}: ${err.message}`);
    }
  }
  return { updates, notes };
}

async function findCurrentCandidate(projectRoot, id, skill, { offline, candidates, options }) {
  const { origin } = skill;
  if (origin.type === 'original' || origin.type === 'catalog') {
    const found = candidates.find((item) => item.id === id && item.origin.type === origin.type);
    if (!found) throw new Error('is no longer in the catalog; it keeps working, but gets no updates');
    return found;
  }
  if (origin.type === 'local' && !origin.dir) return null; // Folders outside the project are not recorded.
  if (origin.type === 'github' && offline) return null;
  const loaded = await loadOrigin(origin.type === 'github'
    ? { type: 'github', repo: origin.repo, refAndPath: origin.ref === 'HEAD' ? '' : origin.ref }
    : { type: 'local', dir: join(projectRoot, origin.dir) }, options);
  const match = loaded.skills.find((item) => item.path === origin.path && item.id === id);
  if (!match) throw new Error('was not found at its origin anymore');
  if (match.problem) throw new Error(`the new version ${match.problem}`);
  return candidateFromOrigin(loaded, match);
}

function compareFiles(before, after) {
  const added = Object.keys(after).filter((name) => !(name in before));
  const removed = Object.keys(before).filter((name) => !(name in after));
  const changed = Object.keys(after).filter((name) => name in before && before[name] !== after[name]);
  return { added, removed, changed, total: added.length + removed.length + changed.length };
}

/**
 * @summary Describes where a skill came from in one short line.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function describeOrigin(origin) {
  if (origin.type === 'original') return 'SPED Originals';
  if (origin.type === 'local') return `local folder${origin.dir ? ` ${origin.dir}` : ''}`;
  return `${origin.repo}@${origin.commit.slice(0, 7)}`;
}

/**
 * @summary States the review level honestly: SPED's own, read in full, scan only, or not reviewed.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function describeReview({ origin, reviewed }) {
  // Ref: SPEC-004 [BR-05] [NR-03]
  if (origin.type === 'original') return 'SPED Originals';
  if (origin.type !== 'catalog') return 'not reviewed by SPED';
  return reviewed ? `reviewed ${reviewed.date}` : 'official, full review pending';
}

function sameSource(projectRoot, stored, incoming) {
  if (stored.type !== incoming.type) return false;
  if (stored.type === 'github') return stored.repo === incoming.repo && stored.path === incoming.path;
  if (stored.type === 'local') return stored.dir === storedOrigin(projectRoot, incoming).dir && stored.path === incoming.path;
  return true;
}

// Absolute paths would leak the user's folders into a manifest that is usually committed.
function storedOrigin(projectRoot, origin) {
  if (origin.type !== 'local') return origin;
  const inside = relative(projectRoot, origin.dir).replace(/\\/g, '/');
  const isInside = inside === '' || (!inside.startsWith('..') && !isAbsolute(inside));
  return { type: 'local', dir: isInside ? inside || '.' : null, path: origin.path };
}

function writeSkillFiles(projectRoot, target, id, files) {
  for (const [name, data] of Object.entries(files)) {
    const abs = join(projectRoot, skillPath(target, id, name));
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, data);
  }
}

function deleteSkillFiles(projectRoot, id, skill, backup) {
  const removed = [];
  for (const target of skill.targets) {
    for (const [name, hash] of Object.entries(skill.files)) {
      assertSafeSkillPath(name);
      const rel = skillPath(target, id, name);
      const state = skillFileState(projectRoot, rel, hash);
      if (state === 'missing') continue;
      if (state === 'modified') backup.save(rel);
      rmSync(join(projectRoot, rel), { force: true });
      removed.push(rel);
    }
  }
  pruneEmptyParentDirs(projectRoot, removed);
  return removed;
}

function skillFileState(projectRoot, relPath, expectedHash) {
  const abs = join(projectRoot, relPath);
  if (!existsSync(abs)) return 'missing';
  const data = readFileSync(abs);
  // Git may convert line endings on checkout; that is not a user edit.
  const unix = Buffer.from(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  return [hashBytes(data), hashBytes(unix)].includes(expectedHash) ? 'clean' : 'modified';
}
