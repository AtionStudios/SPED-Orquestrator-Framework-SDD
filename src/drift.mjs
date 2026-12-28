// Zero-token drift detector that cross-checks SPEC rules, code references, and file paths.
// Finds broken links mechanically; judging whether code truly satisfies a rule is left to sped-review.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ACTIVE_RULE_PATTERN, HISTORY_PATTERN, SPEC_FILE_PATTERN, STRUCK_RULE_PATTERN } from './config.mjs';
import { detectSpecsDir } from './detect.mjs';

const CODE_FILE = /\.(c|cc|cpp|cs|css|dart|go|h|hlsl|hpp|java|js|jsx|kt|lua|mjs|cjs|php|ps1|py|rb|rs|scss|sh|shader|sql|svelte|swift|ts|tsx|vue)$/i;
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'build', 'obj', 'vendor', 'venv', 'coverage', 'Library', 'Temp', 'Logs', 'PackageCache']);
const MAX_FILE_BYTES = 1024 * 1024;

/**
 * @summary Extracts SPEC and rule references from the traceability comments of one source text.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function extractRefs(content) {
  const refs = [];
  content.split(/\r?\n/).forEach((text, index) => {
    const comment = text.match(/(?:\/\/|#|--|\*|<!--)\s*Ref:\s*(.*)$/);
    if (!comment) return;
    let spec = null;
    for (const token of comment[1].matchAll(/SPEC-([A-Za-z0-9]+)|\[((?:BR|NR)-\d+)\]/g)) {
      if (token[1]) {
        spec = token[1];
        refs.push({ spec, rule: null, line: index + 1 });
      } else if (spec) {
        refs.push({ spec, rule: token[2], line: index + 1 });
      }
    }
  });
  return refs;
}

/**
 * @summary Reports broken references, unreferenced rules, and SPEC paths that no longer exist.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function detectDrift(projectRoot, { specsDir, src = '.' } = {}) {
  // Ref: SPEC-002 [BR-11]
  const dir = specsDir || detectSpecsDir(projectRoot);
  if (!dir || !existsSync(join(projectRoot, dir))) {
    return { ok: false, errors: ['No SPEC folder found. Use --specs-dir.'], warnings: [], scannedFiles: 0 };
  }
  const srcRoot = join(projectRoot, src);
  if (!existsSync(srcRoot)) {
    return { ok: false, errors: [`Source folder "${src}" not found.`], warnings: [], scannedFiles: 0 };
  }

  const specs = loadSpecs(join(projectRoot, dir));
  const errors = [];
  const referenced = new Set();
  let scannedFiles = 0;

  for (const file of walkCode(srcRoot)) {
    scannedFiles += 1;
    const label = relative(projectRoot, file).replace(/\\/g, '/');
    for (const { spec, rule, line } of extractRefs(readFileSync(file, 'utf8'))) {
      const target = specs.get(spec);
      if (!target) {
        if (!rule) errors.push(`${label}:${line} references SPEC-${spec}, which does not exist.`);
      } else if (rule && target.struck.has(rule)) {
        errors.push(`${label}:${line} references superseded rule SPEC-${spec} [${rule}].`);
      } else if (rule && !target.active.has(rule)) {
        errors.push(`${label}:${line} references SPEC-${spec} [${rule}], which is not defined.`);
      } else if (rule) {
        referenced.add(`${spec}/${rule}`);
      }
    }
  }

  const warnings = [];
  for (const [id, spec] of specs) {
    const unreferenced = [...spec.active].filter((rule) => !referenced.has(`${id}/${rule}`));
    if (spec.implemented && unreferenced.length > 0) {
      warnings.push(`${spec.file}: implemented, but no code references ${unreferenced.join(', ')}.`);
    }
    for (const path of spec.paths) {
      if (!existsSync(join(projectRoot, path)) && !existsSync(join(srcRoot, path))) {
        warnings.push(`${spec.file}: mentions "${path}", which does not exist.`);
      }
    }
  }
  return { ok: errors.length === 0, specsDir: dir, scannedFiles, errors, warnings };
}

function loadSpecs(specsAbs) {
  const specs = new Map();
  for (const file of readdirSync(specsAbs).filter((name) => SPEC_FILE_PATTERN.test(name))) {
    const content = readFileSync(join(specsAbs, file), 'utf8');
    const id = content.match(/^#\s+SPEC-([A-Za-z0-9]+)/m)?.[1];
    if (!id) continue;
    // History legitimately mentions old paths and rules, so only the contract above it is compared.
    const contract = content.slice(0, content.search(HISTORY_PATTERN) >>> 0);
    const struck = new Set([...contract.matchAll(STRUCK_RULE_PATTERN)].map((m) => m[1]));
    specs.set(id, {
      file,
      struck,
      active: new Set([...contract.matchAll(ACTIVE_RULE_PATTERN)].map((m) => m[1])),
      implemented: /\*\*Status\*\*\s*:[^|\n]*Implement/i.test(content),
      paths: new Set([...contract.replace(/~~.*?~~/g, '').matchAll(/`([\w@-][\w.@-]*(?:\/[\w.@-]+)+\.\w{1,5})`/g)].map((m) => m[1])),
    });
  }
  return specs;
}

function* walkCode(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.startsWith('.') && !SKIPPED_DIRS.has(entry.name)) yield* walkCode(abs);
    } else if (entry.isFile() && CODE_FILE.test(entry.name) && statSync(abs).size <= MAX_FILE_BYTES) {
      yield abs;
    }
  }
}
