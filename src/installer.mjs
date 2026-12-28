// SPED lifecycle operations: init, update, doctor, and uninstall driven by .sped/manifest.json.
// Composes ownership-aware file sync with non-destructive AGENTS.md and CLAUDE.md handling.

import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  AGENTS_MD_STRATEGIES,
  BASE_SKILLS,
  getPackageVersion,
  HARNESS_TARGETS,
  LANG_MODES,
  MANIFEST_REL_PATH,
  PACKAGE_ROOT,
  renderCoreRule,
} from './config.mjs';
import { backupAndRemoveLegacy, detectProjectContext } from './detect.mjs';
import { inspectFoundationDocs, locateFoundationDocs, seedFoundationDocs } from './foundation.mjs';
import { applyInstructionStrategy, cleanInstructionFiles, refreshInstructionBlocks } from './instructions.mjs';
import {
  assertInsideProject,
  createBackup,
  fileState,
  findConflicts,
  pruneEmptyParentDirs,
  readManifest,
  removeManagedFiles,
  syncManagedFiles,
  writeManifest,
} from './managed-files.mjs';
import { inspectSkills, removeAllSkillFiles, retargetSkills } from './skills.mjs';

/**
 * @summary Installs SPED core rules, base skills, SPEC template, and ownership manifest into a project.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function runInit(projectRoot, options = {}) {
  // Ref: SPEC-002 [BR-01] [BR-03] [BR-04] [BR-07]
  const config = normalizeConfig(projectRoot, options);
  const previous = readManifest(projectRoot);
  const migration = backupAndRemoveLegacy(projectRoot, options.migratePaths || []);
  const backup = createBackup(projectRoot);

  const sync = syncManagedFiles(projectRoot, buildDesiredFiles(config), previous?.managedFiles || {}, {
    replaceConflicts: options.onConflict === 'backup',
    backup,
  });
  pruneEmptyParentDirs(projectRoot, sync.removed);

  const instructions = applyInstructionStrategy(
    projectRoot,
    { ...config, createAgentsMd: Boolean(options.createAgentsMd) },
    previous,
  );
  const foundation = seedFoundationDocs(projectRoot, config.projectDocs, previous?.seededFiles);
  removeUnusedSeeds(projectRoot, previous?.seededFiles, config.projectDocs, backup);

  const manifest = {
    schemaVersion: 1,
    spedVersion: getPackageVersion(),
    installedAt: previous?.installedAt || new Date().toISOString(),
    ...config,
    ...instructions,
    managedFiles: sync.managedFiles,
    seededFiles: foundation.seededFiles,
    ...(previous?.skills ? { skills: retargetSkills(projectRoot, previous.skills, config.targets, backup) } : {}),
  };
  writeManifest(projectRoot, manifest);

  return {
    manifest,
    migration,
    installedCount: sync.written.length,
    keptConflicts: sync.kept,
    removedObsolete: sync.removed,
    backupDir: backup.dir,
    backedUp: backup.files,
  };
}

/**
 * @summary Lists files that init would find already present with content SPED did not write.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function previewInitConflicts(projectRoot, options) {
  const desired = buildDesiredFiles(normalizeConfig(projectRoot, options));
  return findConflicts(projectRoot, desired, readManifest(projectRoot)?.managedFiles || {});
}

/**
 * @summary Updates managed files, adds new ones, removes obsolete ones, and preserves user-modified files.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function runUpdate(projectRoot, { force = false } = {}) {
  // Ref: SPEC-002 [BR-04] [BR-07]
  const manifest = readManifest(projectRoot);
  if (!manifest) {
    throw new Error(`No SPED installation found (${MANIFEST_REL_PATH} missing). Run "sped init" first.`);
  }
  const config = normalizeConfig(projectRoot, { ...manifest, agentsMd: manifest.agentsMdStrategy });
  const backup = createBackup(projectRoot);
  const sync = syncManagedFiles(projectRoot, buildDesiredFiles(config), manifest.managedFiles || {}, {
    replaceConflicts: force,
    backup,
  });
  pruneEmptyParentDirs(projectRoot, sync.removed);
  const foundation = seedFoundationDocs(projectRoot, config.projectDocs, manifest.seededFiles);
  refreshInstructionBlocks(projectRoot, config, manifest.modifiedInstructionFiles || []);

  writeManifest(projectRoot, {
    ...manifest,
    spedVersion: getPackageVersion(),
    updatedAt: new Date().toISOString(),
    projectDocs: config.projectDocs,
    managedFiles: sync.managedFiles,
    seededFiles: foundation.seededFiles,
  });
  return {
    updatedFiles: [...sync.written, ...foundation.created],
    skippedUserModified: sync.kept,
    removedObsolete: sync.removed,
    backupDir: backup.dir,
    version: getPackageVersion(),
  };
}

/**
 * @summary Diagnoses SPED installation integrity, local drift, version mismatch, and leftover frameworks.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function runDoctor(projectRoot) {
  const manifest = readManifest(projectRoot);
  const context = detectProjectContext(projectRoot);
  if (!manifest) {
    const issues = [`Missing ${MANIFEST_REL_PATH}. Run "sped init" to configure SPED.`];
    return { ok: false, installed: false, issues, warnings: [], context };
  }

  const missing = [];
  const drifted = [];
  for (const [relPath, expectedHash] of Object.entries(manifest.managedFiles || {})) {
    const state = fileState(projectRoot, relPath, expectedHash);
    if (state === 'missing') missing.push(relPath);
    if (state === 'modified') drifted.push(relPath);
  }

  const foundation = inspectFoundationDocs(projectRoot, manifest.projectDocs);
  missing.push(...foundation.missing);

  const warnings = drifted.map((file) => `Locally modified managed file: ${file}`);
  const skills = inspectSkills(projectRoot, manifest);
  const brokenSkills = skills.filter((skill) => skill.missing.length > 0);
  warnings.push(...skills.flatMap((skill) => skill.modified).map((file) => `Locally modified skill file: ${file}`));
  if (manifest.spedVersion !== getPackageVersion()) {
    warnings.push(`Installed v${manifest.spedVersion}, CLI is v${getPackageVersion()}. Run "sped update".`);
  }
  warnings.push(...foundation.unanswered.map((doc) => `${doc.path}: ${doc.sections} section(s) not answered yet`));
  warnings.push(...context.legacyItems.map((item) => `Other framework still active: ${item.label}`));

  return {
    ok: missing.length === 0 && brokenSkills.length === 0,
    installed: true,
    version: manifest.spedVersion,
    targets: manifest.targets,
    specsDir: manifest.specsDir,
    langMode: manifest.langMode,
    missing,
    drifted,
    skills: skills.length,
    issues: [
      ...missing.map((file) => `Missing managed file: ${file} (run "sped update" to restore)`),
      ...brokenSkills.map((skill) => `Skill ${skill.id} has ${skill.missing.length} missing file(s) (run "sped add" for it again, or "sped remove ${skill.id}")`),
    ],
    warnings,
  };
}

/**
 * @summary Removes SPED-managed files and blocks, backing up user edits and restoring original instruction files.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function runUninstall(projectRoot) {
  // Ref: SPEC-002 [BR-04] [BR-07] [BR-08]
  const manifest = readManifest(projectRoot);
  if (!manifest) {
    return { removed: [], cleanedInstructionFiles: [], hadManifest: false };
  }

  const backup = createBackup(projectRoot);
  const pristineSeeds = Object.fromEntries(Object.entries(manifest.seededFiles || {})
    .filter(([relPath, hash]) => fileState(projectRoot, relPath, hash) === 'clean'));
  const removed = [
    ...removeAllSkillFiles(projectRoot, manifest.skills, backup),
    ...removeManagedFiles(projectRoot, { ...manifest.managedFiles, ...pristineSeeds }, backup),
  ];
  const prunedDirs = pruneEmptyParentDirs(projectRoot, removed);
  const instructions = cleanInstructionFiles(projectRoot, manifest);
  rmSync(join(projectRoot, '.sped'), { recursive: true, force: true });

  return {
    removed,
    prunedDirs,
    cleanedInstructionFiles: instructions.cleaned,
    restoredInstructionFiles: instructions.restored,
    unrestoredBackups: instructions.unrestoredBackups,
    backupDir: backup.dir,
    hadManifest: true,
  };
}

function normalizeConfig(projectRoot, options) {
  // Ref: SPEC-002 [BR-09]
  const targets = [...new Set(options.targets || ['agents'])];
  const langMode = options.langMode || 'english';
  const agentsMdStrategy = options.agentsMd || 'keep';
  const nativeLang = String(options.nativeLang || (langMode === 'english' ? 'English' : '')).replace(/\s+/g, ' ').trim();
  const specsDir = String(options.specsDir || 'Docs').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

  if (targets.length === 0) throw new Error('Select at least one target.');
  for (const id of targets) assertOneOf('target', id, Object.keys(HARNESS_TARGETS));
  assertOneOf('lang-mode', langMode, LANG_MODES);
  assertOneOf('agents-md', agentsMdStrategy, AGENTS_MD_STRATEGIES);
  if (options.onConflict) assertOneOf('on-conflict', options.onConflict, ['keep', 'backup']);
  if (!nativeLang) throw new Error(`--lang is required when --lang-mode=${langMode}.`);
  assertInsideProject(projectRoot, specsDir);
  const projectDocs = locateFoundationDocs(projectRoot, specsDir, options.projectDocs || readManifest(projectRoot)?.projectDocs, options.market);
  return { targets, specsDir, langMode, nativeLang, agentsMdStrategy, projectDocs };
}

// A document that was turned off goes away only if nobody filled it in.
function removeUnusedSeeds(projectRoot, seededFiles = {}, projectDocs, backup) {
  // Ref: SPEC-002 [BR-14]
  const unused = Object.entries(seededFiles).filter(([relPath, hash]) => !Object.values(projectDocs).includes(relPath)
    && fileState(projectRoot, relPath, hash) === 'clean');
  removeManagedFiles(projectRoot, Object.fromEntries(unused), backup);
}

function assertOneOf(label, value, allowed) {
  if (!allowed.includes(value)) throw new Error(`Invalid ${label} "${value}". Allowed values: ${allowed.join(', ')}.`);
}

function buildDesiredFiles(config) {
  const files = {};
  const coreRule = readAsset('core', 'rules', 'sped-core.md');
  for (const targetId of config.targets) {
    const harness = HARNESS_TARGETS[targetId];
    files[harness.rulePath] = renderCoreRule(coreRule, { ...config, ruleFormat: harness.ruleFormat });
    for (const skillName of BASE_SKILLS) {
      files[`${harness.skillsDir}/${skillName}/SKILL.md`] = readAsset('skills', skillName, 'SKILL.md');
    }
  }
  files[`${config.specsDir}/SPEC-TEMPLATE.md`] = readAsset('templates', 'SPEC.md');
  return files;
}

function readAsset(...segments) {
  return readFileSync(join(PACKAGE_ROOT, ...segments), 'utf8').replace(/\r\n/g, '\n');
}
