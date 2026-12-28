// Zero-dependency mechanical validator for living SPECs, Agent Skills schema, and token budgets.
// Used by both `sped check` in user projects and CI gates in the SPED repository.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  ACTIVE_RULE_PATTERN,
  ALLOWED_SKILL_FRONTMATTER,
  BASE_SKILLS,
  CORE_MAX_BYTES,
  CORE_MAX_LINES,
  HISTORY_PATTERN,
  SKILL_MAX_LINES,
  SPEC_FILE_PATTERN,
  STRUCK_RULE_PATTERN,
} from './config.mjs';
import { ORIGINALS } from './catalog.mjs';
import { detectSpecsDir } from './detect.mjs';
import { inspectFoundationDocs } from './foundation.mjs';
import { readManifest } from './managed-files.mjs';
import { assertSafeSkillPath } from './skill-source.mjs';

/**
 * @summary Validates living SPEC files in a project directory for unique [BR-xx] IDs and required sections.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function validateProjectSpecs(projectRoot, specsDirOverride) {
  // Ref: SPEC-002 [UC-03]
  const specsDir = specsDirOverride || detectSpecsDir(projectRoot) || 'Docs';
  const specsAbs = join(projectRoot, specsDir);
  const errors = [];
  const warnings = [];
  const checked = [];

  const foundation = inspectFoundationDocs(projectRoot, readManifest(projectRoot)?.projectDocs);
  errors.push(...foundation.missing.map((path) => `${path}: mandatory project doc is missing. Run "sped update" to recreate it.`));
  warnings.push(...foundation.unanswered.map((doc) => `${doc.path}: ${doc.sections} section(s) not answered yet.`));

  if (!existsSync(specsAbs)) {
    return { ok: errors.length === 0, specsDir, checked, errors, warnings: [...warnings, `Specs directory "${specsDir}" not found.`] };
  }

  const seenSpecIds = new Map();
  for (const fileName of readdirSync(specsAbs).filter((name) => SPEC_FILE_PATTERN.test(name))) {
    const content = readFileSync(join(specsAbs, fileName), 'utf8');
    checked.push(`${specsDir}/${fileName}`);
    validateSpecHeader(fileName, content, seenSpecIds, errors);
    validateSpecRules(fileName, content, errors, warnings);
  }

  return { ok: errors.length === 0, specsDir, checked, errors, warnings };
}

function validateSpecHeader(fileName, content, seenSpecIds, errors) {
  const id = content.match(/^#\s+SPEC-([A-Za-z0-9]+)/m)?.[1];
  if (!id) {
    errors.push(`${fileName}: missing top-level "# SPEC-<ID>: ..." heading with a real ID.`);
  } else if (seenSpecIds.has(id)) {
    errors.push(`${fileName}: duplicate SPEC ID "${id}" (also in ${seenSpecIds.get(id)}).`);
  } else {
    seenSpecIds.set(id, fileName);
    if (!new RegExp(`^SPEC-${id}(?![A-Za-z0-9])`, 'i').test(fileName)) {
      errors.push(`${fileName}: heading ID "SPEC-${id}" does not match the file name.`);
    }
  }

  const status = content.match(/\*\*Status\*\*\s*:\s*(.*)/i)?.[1];
  if (status === undefined) {
    errors.push(`${fileName}: missing "**Status**:" header field.`);
  } else if (status.includes('|')) {
    errors.push(`${fileName}: status is still the template placeholder; choose one value.`);
  }
}

function validateSpecRules(fileName, content, errors, warnings) {
  const historyStart = content.search(HISTORY_PATTERN);
  if (historyStart < 0) {
    errors.push(`${fileName}: missing append-only Living History section.`);
  }
  const contract = historyStart < 0 ? content : content.slice(0, historyStart);

  const active = [...contract.matchAll(ACTIVE_RULE_PATTERN)].map((m) => m[1]);
  const struck = [...contract.matchAll(STRUCK_RULE_PATTERN)].map((m) => m[1]);
  const seen = new Set();
  for (const id of [...active, ...struck]) {
    if (seen.has(id)) errors.push(`${fileName}: duplicate business rule ID [${id}].`);
    seen.add(id);
  }
  if (!active.some((id) => id.startsWith('BR-'))) {
    warnings.push(`${fileName}: no deterministic [BR-xx] rules found.`);
  }
  if (/\*\*Status\*\*\s*:[^|\n]*Implement/i.test(content) && /^\s*[-*]\s+\[ \]/m.test(contract)) {
    warnings.push(`${fileName}: status is Implemented but the Definition of Done has unchecked items.`);
  }
}

/**
 * @summary Validates SPED repository rules, Agent Skills frontmatter, and line/byte token budgets.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function validateFrameworkRepo(repoRoot) {
  // Ref: SPEC-001 [BR-02] [BR-03] | SPEC-003 [BR-03]
  const errors = [];
  const metrics = {};

  const corePath = join(repoRoot, 'core', 'rules', 'sped-core.md');
  if (!existsSync(corePath)) {
    errors.push('Missing core/rules/sped-core.md.');
  } else {
    const content = readFileSync(corePath, 'utf8');
    const lines = content.split(/\r?\n/).length;
    const bytes = Buffer.byteLength(content, 'utf8');
    metrics.core = { lines, bytes, maxLines: CORE_MAX_LINES, maxBytes: CORE_MAX_BYTES };

    if (lines > CORE_MAX_LINES) {
      errors.push(`core/rules/sped-core.md exceeds line budget: ${lines} > ${CORE_MAX_LINES}.`);
    }
    if (bytes > CORE_MAX_BYTES) {
      errors.push(`core/rules/sped-core.md exceeds byte budget: ${bytes} > ${CORE_MAX_BYTES}.`);
    }
  }

  const skillsRoot = join(repoRoot, 'skills');
  if (!existsSync(skillsRoot)) {
    errors.push('Missing skills/ directory.');
  } else {
    const skillDirs = readdirSync(skillsRoot).filter((name) =>
      statSync(join(skillsRoot, name)).isDirectory(),
    );
    metrics.skills = {};
    const coreText = existsSync(corePath) ? readFileSync(corePath, 'utf8') : '';
    for (const name of new Set([...BASE_SKILLS, ...skillDirs])) {
      if (!skillDirs.includes(name)) errors.push(`skills/${name}: listed in BASE_SKILLS but missing.`);
      if (!BASE_SKILLS.includes(name)) errors.push(`skills/${name}: not listed in BASE_SKILLS, so it is never installed.`);
      if (!coreText.includes(`\`${name}\``)) errors.push(`core/rules/sped-core.md does not route to ${name}.`);
    }

    for (const dirName of skillDirs) validateSkillFolder(repoRoot, 'skills', dirName, errors, metrics.skills);
  }

  const warnings = [];
  validateOriginals(repoRoot, errors, metrics);
  validateCatalog(repoRoot, errors, warnings, metrics);
  return { ok: errors.length === 0, errors, warnings, metrics };
}

function validateSkillFolder(repoRoot, parent, dirName, errors, metrics) {
  const skillFile = join(repoRoot, parent, dirName, 'SKILL.md');
  if (!existsSync(skillFile)) {
    errors.push(`${parent}/${dirName}: missing SKILL.md.`);
    return;
  }
  const content = readFileSync(skillFile, 'utf8');
  const lines = content.split(/\r?\n/).length;
  metrics[dirName] = { lines, bytes: Buffer.byteLength(content, 'utf8') };
  if (lines > SKILL_MAX_LINES) {
    errors.push(`${parent}/${dirName}/SKILL.md exceeds line budget: ${lines} > ${SKILL_MAX_LINES}.`);
  }
  validateSkillFrontmatter(`${parent}/${dirName}`, dirName, content, errors);
}

function validateOriginals(repoRoot, errors, metrics) {
  // Ref: SPEC-004 [BR-11] [BR-12]
  const root = join(repoRoot, 'originals');
  const dirs = existsSync(root) ? readdirSync(root) : [];
  metrics.originals = {};
  for (const name of new Set([...Object.keys(ORIGINALS), ...dirs])) {
    if (!(name in ORIGINALS)) errors.push(`originals/${name}: not listed in ORIGINALS, so it is never offered.`);
    if (!name.startsWith('sped-') || BASE_SKILLS.includes(name)) errors.push(`originals/${name}: needs a unique name starting with "sped-".`);
    validateSkillFolder(repoRoot, 'originals', name, errors, metrics.originals);
  }
}

function validateCatalog(repoRoot, errors, warnings, metrics) {
  // Ref: SPEC-004 [BR-04] [BR-05] [BR-06]
  const path = join(repoRoot, 'catalog', 'catalog.json');
  if (!existsSync(path)) {
    errors.push('Missing catalog/catalog.json.');
    return;
  }
  const { sources, skills } = JSON.parse(readFileSync(path, 'utf8'));
  const seen = new Set(Object.keys(ORIGINALS));
  for (const [repo, source] of Object.entries(sources)) {
    if (!/^[0-9a-f]{40}$/.test(source.commit)) errors.push(`catalog: ${repo} is not pinned to a full commit.`);
    if (!source.license?.id || !/^https:\/\//.test(source.license.url || '')) errors.push(`catalog: ${repo} has no license name and link.`);
  }
  for (const skill of skills) {
    if (seen.has(skill.id) || skill.id.startsWith('sped-')) errors.push(`catalog: "${skill.id}" is duplicated or uses the reserved prefix.`);
    seen.add(skill.id);
    if (!sources[skill.source]) errors.push(`catalog: ${skill.id} has an unknown source.`);
    if (!skill.files['SKILL.md'] || Object.values(skill.files).some((hash) => !/^[0-9a-f]{64}$/.test(hash))) errors.push(`catalog: ${skill.id} has missing or invalid hashes.`);
    for (const name of Object.keys(skill.files)) {
      try {
        assertSafeSkillPath(name);
      } catch (err) {
        errors.push(`catalog: ${skill.id}: ${err.message}`);
      }
    }
  }
  const pending = skills.filter((skill) => !skill.reviewed).length;
  metrics.catalog = { skills: skills.length, reviewed: skills.length - pending };
  if (pending > 0) warnings.push(`catalog: ${pending} of ${skills.length} skills still need a full review (SPEC-004 BR-05).`);
}

function validateSkillFrontmatter(label, dirName, content, errors) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    errors.push(`${label}/SKILL.md: missing YAML frontmatter.`);
    return;
  }

  const topKeys = [];
  let nameValue = '';
  let descValue = '';

  for (const rawLine of match[1].split(/\r?\n/)) {
    if (!rawLine.trim() || /^\s/.test(rawLine)) continue;
    const keyMatch = rawLine.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!keyMatch) continue;
    const [, key, val] = keyMatch;
    topKeys.push(key);
    if (!ALLOWED_SKILL_FRONTMATTER.has(key)) {
      errors.push(`${label}/SKILL.md: disallowed frontmatter field "${key}".`);
    }
    if (key === 'name') nameValue = val.replace(/^["']|["']$/g, '').trim();
    if (key === 'description') descValue = val.replace(/^["']|["']$/g, '').trim();
  }

  if (nameValue !== dirName) {
    errors.push(`${label}/SKILL.md: frontmatter name "${nameValue}" must match directory "${dirName}".`);
  }
  if (!descValue || descValue.length > 1024) {
    errors.push(`${label}/SKILL.md: description is required and must be <= 1024 chars.`);
  }
}
