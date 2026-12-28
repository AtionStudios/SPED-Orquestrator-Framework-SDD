// Environment and legacy framework detection plus safe backup migration helpers.
// Identifies greenfield/brownfield state, installed harnesses, and prior framework footprints.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SPEC_FILE_PATTERN } from './config.mjs';
import { readManifest } from './managed-files.mjs';

const LEGACY_FRAMEWORK_PATHS = [
  { id: 'openspec', label: 'OpenSpec (openspec/)', path: 'openspec' },
  { id: 'superpowers', label: 'Superpowers (.superpowers/)', path: '.superpowers' },
  { id: 'planning-with-files', label: 'Planning-with-Files (.planning/)', path: '.planning' },
  { id: 'pwf-root-plan', label: 'Root task_plan.md', path: 'task_plan.md' },
  { id: 'pwf-root-findings', label: 'Root findings.md', path: 'findings.md' },
  { id: 'pwf-root-progress', label: 'Root progress.md', path: 'progress.md' },
];

// SPED 4 files are matched by name and content. Personas and stacks are domain packs, so they stay in place.
const SPED4_NAME = /^(core-0\d-.+|workflow-5\d-.+)\.md$/;
const SPED4_DIRS = {
  '': /^(core-0\d-.+|workflow-5\d-.+|CLAUDE)\.md$/,
  '.claude/workflows': SPED4_NAME,
  '.claude/rules': SPED4_NAME,
  '.claude/commands': /^(analyze|bug|emergency|plan|spec)\.md$/,
  '.claude/templates': /^(SPEC-FEATURE|IMPLEMENTATION_PLAN)\.md$/,
  '.agents/rules': SPED4_NAME,
  '.agents/workflows': SPED4_NAME,
  '.agent/rules': SPED4_NAME,
  '.agent/workflows': SPED4_NAME,
};
const SPED4_CONTENT = /S\.P\.E\.D\. V?4|workflow-5\d|SPEC-\[ID\]/;
const SPECS_DIR_CANDIDATES = ['Docs', 'docs', 'specs', 'Specs', 'Doc/Specs', 'docs/specs', 'Docs/Specs'];

const IGNORED_ENTRIES = new Set(['.git', '.plastic', '.gitignore', 'ignore.conf', 'LICENSE', 'README.md']);

/**
 * @summary Inspects a target project directory for greenfield/brownfield state, harnesses, and legacy frameworks.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function detectProjectContext(projectRoot) {
  // Ref: SPEC-002 [BR-02]
  const entries = existsSync(projectRoot) ? readdirSync(projectRoot) : [];
  const meaningfulEntries = entries.filter((name) => !IGNORED_ENTRIES.has(name));
  const isBrownfield = meaningfulEntries.length > 0;

  const detectedHarnesses = [];
  if (existsSync(join(projectRoot, '.agents'))) detectedHarnesses.push('agents');
  if (existsSync(join(projectRoot, '.claude')) || existsSync(join(projectRoot, 'CLAUDE.md'))) detectedHarnesses.push('claude');
  if (existsSync(join(projectRoot, '.cursor'))) detectedHarnesses.push('cursor');

  const existingInstructionFiles = ['AGENTS.md', 'CLAUDE.md'].filter((name) =>
    existsSync(join(projectRoot, name)),
  );

  const legacyItems = LEGACY_FRAMEWORK_PATHS
    .filter((item) => existsSync(join(projectRoot, item.path)))
    .map((item) => ({ ...item, paths: [item.path] }));
  const sped4Paths = findSped4Files(projectRoot);
  if (sped4Paths.length > 0) {
    legacyItems.push({ id: 'sped4', label: `SPED 4 (${sped4Paths.length} orchestrator, workflow and command files)`, paths: sped4Paths });
  }

  const injectedMarkers = [];
  for (const fileName of existingInstructionFiles) {
    const content = readFileSync(join(projectRoot, fileName), 'utf8');
    if (/<!--\s*OPENSPEC:START\s*-->/.test(content)) {
      injectedMarkers.push({ file: fileName, framework: 'openspec' });
    }
  }

  return {
    isBrownfield,
    detectedHarnesses,
    existingInstructionFiles,
    legacyItems,
    injectedMarkers,
    detectedSpecsDir: detectSpecsDir(projectRoot),
    previous: readManifest(projectRoot),
  };
}

/**
 * @summary Finds the configured or existing folder that holds SPEC files, or null when there is none.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function detectSpecsDir(projectRoot) {
  // Ref: SPEC-002 [BR-10]
  const configured = readManifest(projectRoot)?.specsDir;
  if (configured) return configured;
  return SPECS_DIR_CANDIDATES.find((dir) => hasExactPath(projectRoot, dir)
    && readdirSync(join(projectRoot, dir)).some((name) => SPEC_FILE_PATTERN.test(name))) || null;
}

// Windows and macOS ignore case, so compare real entry names to report the folder as it is spelled on disk.
function hasExactPath(projectRoot, relPath) {
  let current = projectRoot;
  for (const segment of relPath.split('/')) {
    if (!existsSync(current) || !readdirSync(current).includes(segment)) return false;
    current = join(current, segment);
  }
  return statSync(current).isDirectory();
}

function findSped4Files(projectRoot) {
  // Ref: SPEC-002 [BR-10]
  return Object.entries(SPED4_DIRS).flatMap(([dir, namePattern]) => {
    const absDir = join(projectRoot, dir);
    if (!existsSync(absDir) || !statSync(absDir).isDirectory()) return [];
    return readdirSync(absDir)
      .filter((name) => namePattern.test(name) && SPED4_CONTENT.test(readFileSync(join(absDir, name), 'utf8')))
      .map((name) => (dir ? `${dir}/${name}` : name));
  });
}

/**
 * @summary Moves selected legacy framework artifacts into a timestamped .sped-backup folder without data loss.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function backupAndRemoveLegacy(projectRoot, relativePaths) {
  // Ref: SPEC-002 [NR-01]
  if (!relativePaths || relativePaths.length === 0) {
    return { backupDir: null, moved: [] };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupRel = `.sped-backup/${stamp}`;
  const backupAbs = join(projectRoot, backupRel);
  mkdirSync(backupAbs, { recursive: true });

  const moved = [];
  for (const relPath of relativePaths) {
    const srcAbs = join(projectRoot, relPath);
    if (!existsSync(srcAbs)) continue;

    const destAbs = join(backupAbs, relPath);
    const stats = statSync(srcAbs);
    mkdirSync(dirname(destAbs), { recursive: true });
    cpSync(srcAbs, destAbs, { recursive: stats.isDirectory() });
    rmSync(srcAbs, { recursive: stats.isDirectory(), force: true });
    moved.push(relPath);
  }

  return { backupDir: backupRel, moved };
}

