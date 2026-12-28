// SPED configuration constants, harness mappings, and pure template renderers.
// Centralizes language policy formatting, block delimiters, and SHA-256 hashing.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = join(CURRENT_DIR, '..');

export const SPED_BLOCK_START = '<!-- SPED:START -->';
export const SPED_BLOCK_END = '<!-- SPED:END -->';
export const MANIFEST_REL_PATH = '.sped/manifest.json';

export const CORE_MAX_LINES = 120;
export const CORE_MAX_BYTES = 7000;
export const SKILL_MAX_LINES = 150;

// Shared SPEC grammar: list items that define a rule, and struck rules that are history only.
export const SPEC_FILE_PATTERN = /^SPEC-(?!TEMPLATE\.md$).*\.md$/i;
export const ACTIVE_RULE_PATTERN = /^\s*[-*]\s+(?:❌\s*)?\*\*\[((?:BR|NR)-\d+)\]/gm;
export const STRUCK_RULE_PATTERN = /^\s*[-*]\s+(?:❌\s*)?~~.*?\[((?:BR|NR)-\d+)\]/gm;
export const HISTORY_PATTERN = /^(?:<!-- sped:living-history -->|##\s+.*(?:Living History|Hist[óo]ri[ac]|Adendos|Historique|Verlauf))/im;

export const ALLOWED_SKILL_FRONTMATTER = new Set([
  'name',
  'description',
  'license',
  'allowed-tools',
  'metadata',
  'compatibility',
]);

// Ref: SPEC-002 [BR-03] [ADENDO #1]
export const HARNESS_TARGETS = {
  agents: {
    id: 'agents',
    label: 'Universal (.agents/ — Antigravity, Codex, Agent Skills standard)',
    rulePath: '.agents/rules/sped-core.md',
    skillsDir: '.agents/skills',
    ruleFormat: 'markdown',
  },
  claude: {
    id: 'claude',
    label: 'Claude Code (.claude/rules & .claude/skills)',
    rulePath: '.claude/rules/sped-core.md',
    skillsDir: '.claude/skills',
    ruleFormat: 'plain',
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor (.cursor/rules/sped-core.mdc & .cursor/skills)',
    rulePath: '.cursor/rules/sped-core.mdc',
    skillsDir: '.cursor/skills',
    ruleFormat: 'cursor-mdc',
  },
};

// Ref: SPEC-001 [BR-19]
export const BASE_SKILLS = [
  'sped-emergency',
  'sped-debug',
  'sped-cycle',
  'sped-spec',
  'sped-test',
  'sped-review',
];

export const LANG_MODES = ['english', 'hybrid', 'bilingual', 'native'];
const KEEP_MARKERS = '- **Never translate** SPED markers: `**Status**` and its values, rule IDs, history types, HTML comments, and gate labels (`AWAITING APPROVAL`, `AWAITING OK`).';
export const AGENTS_MD_STRATEGIES = ['keep', 'append', 'backup-replace'];

/**
 * @summary Reads the current SPED package version from package.json.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function getPackageVersion() {
  const pkgPath = join(PACKAGE_ROOT, 'package.json');
  const raw = readFileSync(pkgPath, 'utf8');
  return JSON.parse(raw).version || '0.1.0';
}

/**
 * @summary Computes a lowercase hex SHA-256 digest for UTF-8 content.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function sha256(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * @summary Renders the Language Policy block for sped-core.md based on user selection.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function renderLanguagePolicy(langMode = 'english', nativeLang = 'English') {
  // Ref: SPEC-001 [ADENDO #2]
  const safeLang = (nativeLang || 'English').trim() || 'English';
  if (langMode === 'hybrid') {
    return [
      `- **Chat & User Alignment**: Respond in **${safeLang}**.`,
      '- **Code, Specs & Docs**: MUST be in **English** (source code, comments, DTD tags, commits, and living SPECs).',
    ].join('\n');
  }
  if (langMode === 'bilingual') {
    // Ref: SPEC-002 [BR-13]
    return [
      `- **Chat, Plans, SPECs & Project Docs**: Write in **${safeLang}**.`,
      '- **Code**: MUST be in **English** (identifiers, comments, DTD tags, commits, and log messages).',
      KEEP_MARKERS,
    ].join('\n');
  }
  if (langMode === 'native') {
    return [
      `- **All Artifacts & Chat**: Communicate, write living SPECs, docs, and code comments in **${safeLang}**.`,
      '- **Identifiers**: Keep code identifiers consistent with the project convention.',
      KEEP_MARKERS,
    ].join('\n');
  }
  return [
    '- **All Artifacts & Chat**: Communicate, write living SPECs, docs, source code, comments, DTD tags, and commits in **English**.',
  ].join('\n');
}

/**
 * @summary Renders sped-core.md with language policy, specs dir, and target rule format.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function renderCoreRule(rawTemplate, { langMode = 'english', nativeLang = 'English', specsDir = 'Docs', projectDocs = {}, ruleFormat = 'markdown' } = {}) {
  // Ref: SPEC-001 [BR-20]. Without a market document, the rule must not send agents to a file that does not exist.
  const template = projectDocs.MARKET ? rawTemplate : rawTemplate.replace(/^.*\{\{MARKET_DOC\}\}.*\r?\n/m, '');
  const rendered = template
    .replace('{{LANGUAGE_POLICY}}', () => renderLanguagePolicy(langMode, nativeLang))
    .replace(/\{\{(PROJECT|ARCHITECTURE|MARKET)_DOC\}\}/g, (_, name) => projectDocs[name] || `${specsDir}/${name}.md`)
    .replaceAll('{{SPECS_DIR}}', () => specsDir);

  if (ruleFormat === 'plain') {
    // Claude Code loads rules without a `paths` field at session start; `trigger` belongs to Antigravity.
    return rendered.replace(/^---\r?\n[\s\S]*?\r?\n---\s*/, '');
  }
  if (ruleFormat === 'cursor-mdc') {
    return rendered.replace(
      /^---\r?\ntrigger:\s*always_on\r?\n---/,
      '---\ndescription: SPED Core Orchestrator (HITL, Living SPEC, Engineering Laws)\nalwaysApply: true\n---',
    );
  }
  return rendered;
}

/**
 * @summary Builds the minimal non-destructive pointer block for AGENTS.md / CLAUDE.md.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function renderAgentsPointerBlock({ specsDir = 'Docs', langMode = 'english', nativeLang = 'English', projectDocs = {}, rulePath = HARNESS_TARGETS.agents.rulePath } = {}) {
  // Ref: SPEC-002 [BR-08]
  return [
    SPED_BLOCK_START,
    '## S.P.E.D. Workflow Governance',
    `- Before any task, read and follow the SPED Core Rule at \`${rulePath}\` unless it is already loaded. It selects which \`sped-*\` skill to use.`,
    '- **Guardrails that always hold**: no edits except the SPEC before the user approves the plan (trivial 1-file edits excepted), and that OK is the order to implement: do not ask twice; in an emergency, no action before the user\'s OK; no claim of done without fresh verification output; ask instead of guessing; ask before touching `.env`/infrastructure, DB schemas, or dependencies.',
    `- Project foundation (always in force, read the relevant sections): ${['PROJECT', 'ARCHITECTURE', ...(projectDocs.MARKET ? ['MARKET'] : [])].map((name) => `\`${projectDocs[name] || `${specsDir}/${name}.md`}\``).join(', ')}.`,
    `- Keep implementation plans brief in chat (no \`implementation_plan.md\` files) and maintain one living append-only SPEC per feature in \`${specsDir}/\`.`,
    renderLanguagePolicy(langMode, nativeLang),
    SPED_BLOCK_END,
  ].join('\n');
}

/**
 * @summary Upserts the delimited SPED block into an existing markdown file without touching other content.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function upsertDelimitedBlock(existingContent, block) {
  // Ref: SPEC-002 [BR-01]
  const pattern = new RegExp(`${escapeRegex(SPED_BLOCK_START)}[\\s\\S]*?${escapeRegex(SPED_BLOCK_END)}`, 'm');
  if (pattern.test(existingContent)) {
    return existingContent.replace(pattern, () => block);
  }
  const trimmed = existingContent.replace(/\s+$/, '');
  return trimmed.length > 0 ? `${trimmed}\n\n${block}\n` : `${block}\n`;
}

/**
 * @summary Removes only the delimited SPED block from an existing markdown file.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function removeDelimitedBlock(existingContent) {
  const pattern = new RegExp(`\\r?\\n?\\r?\\n?${escapeRegex(SPED_BLOCK_START)}[\\s\\S]*?${escapeRegex(SPED_BLOCK_END)}\\r?\\n?`, 'm');
  return existingContent.replace(pattern, '\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

