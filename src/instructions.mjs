// Non-destructive handling of AGENTS.md and CLAUDE.md through a delimited SPED pointer block.
// Keeps the user's original content recoverable across repeated init, update, and uninstall.

import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HARNESS_TARGETS, removeDelimitedBlock, renderAgentsPointerBlock, SPED_BLOCK_START, upsertDelimitedBlock } from './config.mjs';

const OWNER_TARGET = { 'AGENTS.md': 'agents', 'CLAUDE.md': 'claude' };

/**
 * @summary Applies the keep, append, or backup-replace strategy and returns updated tracking state.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function applyInstructionStrategy(projectRoot, config, previous) {
  // Ref: SPEC-002 [BR-01] [BR-08]
  const modified = new Set(previous?.modifiedInstructionFiles || []);
  const backups = { ...(previous?.instructionBackups || {}) };

  for (const relFile of Object.keys(OWNER_TARGET)) {
    const absFile = join(projectRoot, relFile);
    const block = pointerFor(relFile, config);
    if (!existsSync(absFile)) {
      // Codex discovers project instructions only through AGENTS.md, so the agents target may create it.
      const wanted = config.agentsMdStrategy !== 'keep' || config.createAgentsMd;
      if (relFile === 'AGENTS.md' && config.targets.includes('agents') && wanted) {
        writeFileSync(absFile, `${block}\n`, 'utf8');
        modified.add(relFile);
      }
      continue;
    }

    const current = readFileSync(absFile, 'utf8');
    const alreadyReplaced = backups[relFile] && existsSync(join(projectRoot, backups[relFile]));
    if (config.agentsMdStrategy === 'backup-replace' && !alreadyReplaced) {
      const original = current.includes(SPED_BLOCK_START) ? removeDelimitedBlock(current) : current;
      if (original.trim()) {
        const backupRel = freeBackupName(projectRoot, relFile);
        if (original === current) copyFileSync(absFile, join(projectRoot, backupRel));
        else writeFileSync(join(projectRoot, backupRel), original, 'utf8');
        backups[relFile] = backupRel;
      }
      writeFileSync(absFile, `${block}\n`, 'utf8');
      modified.add(relFile);
    } else if (config.agentsMdStrategy !== 'keep' || modified.has(relFile)) {
      writeFileSync(absFile, upsertDelimitedBlock(current, block), 'utf8');
      modified.add(relFile);
    }
  }
  return { modifiedInstructionFiles: [...modified], instructionBackups: backups };
}

/**
 * @summary Refreshes existing SPED pointer blocks without adding one the user removed.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function refreshInstructionBlocks(projectRoot, config, relFiles) {
  for (const relFile of relFiles) {
    const absFile = join(projectRoot, relFile);
    if (!existsSync(absFile)) continue;
    const current = readFileSync(absFile, 'utf8');
    if (current.includes(SPED_BLOCK_START)) {
      writeFileSync(absFile, upsertDelimitedBlock(current, pointerFor(relFile, config)), 'utf8');
    }
  }
}

/**
 * @summary Removes SPED blocks and restores backed-up originals unless the user added new content.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function cleanInstructionFiles(projectRoot, manifest) {
  // Ref: SPEC-002 [BR-08]
  const cleaned = [];
  const restored = [];
  const unrestoredBackups = [];
  for (const relFile of manifest.modifiedInstructionFiles || []) {
    const absFile = join(projectRoot, relFile);
    const backupRel = manifest.instructionBackups?.[relFile];
    const hasBackup = Boolean(backupRel) && existsSync(join(projectRoot, backupRel));
    const current = existsSync(absFile) ? readFileSync(absFile, 'utf8') : '';
    const rest = current.includes(SPED_BLOCK_START) ? removeDelimitedBlock(current) : current;

    if (rest.trim()) {
      if (rest !== current) writeFileSync(absFile, rest, 'utf8');
      if (hasBackup) unrestoredBackups.push(backupRel);
    } else {
      rmSync(absFile, { force: true });
      if (hasBackup) {
        renameSync(join(projectRoot, backupRel), absFile);
        restored.push(relFile);
      }
    }
    cleaned.push(relFile);
  }
  return { cleaned, restored, unrestoredBackups };
}

function pointerFor(relFile, config) {
  const owner = config.targets.includes(OWNER_TARGET[relFile]) ? OWNER_TARGET[relFile] : config.targets[0];
  return renderAgentsPointerBlock({ ...config, rulePath: HARNESS_TARGETS[owner].rulePath });
}

function freeBackupName(projectRoot, relFile) {
  let name = `${relFile}.bak`;
  for (let n = 1; existsSync(join(projectRoot, name)); n += 1) name = `${relFile}.bak.${n}`;
  return name;
}
