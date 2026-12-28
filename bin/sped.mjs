#!/usr/bin/env node
// SPED CLI entrypoint: parses arguments, runs commands, and opens the menu when called alone.
// Zero external dependencies; supports both interactive prompts and CI non-interactive flags.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stdin } from 'node:process';
import { getPackageVersion, HARNESS_TARGETS, PACKAGE_ROOT } from '../src/config.mjs';
import { detectProjectContext } from '../src/detect.mjs';
import { detectDrift } from '../src/drift.mjs';
import { findDomainPacks, inspectFoundationDocs, locateFoundationDocs } from '../src/foundation.mjs';
import { previewInitConflicts, runDoctor, runInit, runUninstall, runUpdate } from '../src/installer.mjs';
import { readManifest } from '../src/managed-files.mjs';
import { runAction, runMenu } from '../src/menu.mjs';
import { offerSkillUpdates, pickAndInstall, runAddCommand, runRemoveCommand, runSkillsCommand } from '../src/skill-commands.mjs';
import { CANCELLED, clearScreen, confirm, intro, multiselect, note, outro, select, style, text } from '../src/tui.mjs';
import { validateFrameworkRepo, validateProjectSpecs } from '../src/validator.mjs';

const BOOLEAN_FLAGS = new Set(['yes', 'migrate', 'force', 'json', 'version', 'help', 'accept-licenses', 'market']);
const VALUE_FLAGS = new Set(['cwd', 'targets', 'specs-dir', 'lang-mode', 'lang', 'agents-md', 'on-conflict', 'repo', 'src', 'skill']);

/**
 * @summary Parses CLI arguments into command name and key/value flags.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const [key, ...rest] = token.slice(2).split('=');
      const inlineVal = rest.length > 0 ? rest.join('=') : undefined;
      if (!BOOLEAN_FLAGS.has(key) && !VALUE_FLAGS.has(key)) throw new Error(`Unknown option --${key}. Run "sped help".`);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = inlineVal !== 'false';
      } else if (inlineVal !== undefined) {
        flags[key] = inlineVal;
      } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        flags[key] = argv[i + 1];
        i += 1;
      } else if (key !== 'repo') {
        throw new Error(`Option --${key} needs a value.`);
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }
  return { command: positional[0] || '', args: positional.slice(1), flags };
}

async function promptInitOptions(projectRoot, flags) {
  // Ref: SPEC-002 [BR-02] [BR-05] [ADENDO #2]
  const ctx = detectProjectContext(projectRoot);
  const nonInteractive = Boolean(flags.yes || !stdin.isTTY);

  const prev = ctx.previous;
  const defaultTargets = prev?.targets || (ctx.detectedHarnesses.length > 0 ? ctx.detectedHarnesses : ['agents']);
  const defaultSpecsDir = ctx.detectedSpecsDir || 'Docs';
  if (nonInteractive) {
    return {
      targets: flags.targets ? String(flags.targets).split(',').map((s) => s.trim()) : defaultTargets,
      specsDir: flags['specs-dir'] || defaultSpecsDir,
      langMode: flags['lang-mode'] || prev?.langMode || 'english',
      nativeLang: flags.lang || (flags['lang-mode'] && flags['lang-mode'] !== prev?.langMode ? undefined : prev?.nativeLang),
      agentsMd: flags['agents-md'] || 'keep',
      createAgentsMd: !flags['agents-md'],
      market: flags.market,
      onConflict: flags['on-conflict'] || 'keep',
      migratePaths: flags.migrate ? ctx.legacyItems.flatMap((i) => i.paths) : [],
    };
  }

  clearScreen();
  intro(`SPED v${getPackageVersion()}`, 'Spec-Driven Orchestrator Setup');
  note('Project:', ctx.isBrownfield ? style.yellow('Existing (brownfield)') : style.green('New (greenfield)'));

  let migratePaths = [];
  if (ctx.legacyItems.length > 0) {
    note('Detected:', `${ctx.legacyItems.length} prior framework artifact(s)`);
    const wantsMigrate = await confirm({
      message: 'Back up & archive prior framework files to .sped-backup/?',
      initialValue: true,
    });
    if (wantsMigrate) {
      const chosen = await multiselect({
        message: 'Select legacy items to archive',
        options: ctx.legacyItems.map((item) => ({ value: item.id, label: item.label })),
        initialValues: ctx.legacyItems.map((item) => item.id),
        required: false,
      });
      migratePaths = ctx.legacyItems.filter((item) => chosen.includes(item.id)).flatMap((item) => item.paths);
    }
  }

  const targets = await multiselect({
    message: 'Select target agent harnesses',
    options: Object.values(HARNESS_TARGETS).map((h) => ({
      value: h.id,
      label: h.id === 'agents' ? 'Universal (.agents/)' : h.id === 'claude' ? 'Claude Code (.claude/)' : 'Cursor (.cursor/)',
      hint: h.id === 'agents' ? 'Antigravity, Codex, Agent Skills' : h.rulePath,
    })),
    initialValues: defaultTargets,
    required: true,
  });

  const specsChoice = await select({
    message: 'Where should living SPECs live?',
    options: [
      ...(['Docs', 'specs'].includes(defaultSpecsDir) ? [] : [{ value: defaultSpecsDir, label: `${defaultSpecsDir}/`, hint: 'existing SPECs found here' }]),
      { value: 'Docs', label: 'Docs/', hint: defaultSpecsDir === 'Docs' ? 'recommended' : '' },
      { value: 'specs', label: 'specs/', hint: defaultSpecsDir === 'specs' ? 'existing SPECs found here' : 'classic layout' },
      { value: '__custom__', label: 'Custom directory...', hint: 'type a path' },
    ],
    initialValue: defaultSpecsDir,
  });
  const specsDir = specsChoice === '__custom__'
    ? await text({ message: 'Enter living SPECs directory', defaultValue: 'Docs' })
    : specsChoice;

  const market = await confirm({
    message: 'Is this a public or commercial product? Yes adds MARKET.md (positioning, tone, pricing)',
    initialValue: flags.market ?? 'MARKET' in locateFoundationDocs(projectRoot, specsDir, prev?.projectDocs),
  });

  const langMode = await select({
    message: 'Select Language Policy',
    options: [
      { value: 'english', label: 'English only', hint: 'default — chat, code, specs & docs in English' },
      { value: 'hybrid', label: 'Hybrid', hint: 'chat in your native language; code, specs & docs in English' },
      { value: 'bilingual', label: 'Bilingual', hint: 'chat, plans, SPECs & docs in your language; code in English (SPED 4 law)' },
      { value: 'native', label: 'Native only', hint: 'everything in your native language' },
    ],
    initialValue: prev?.langMode || (ctx.legacyItems.some((item) => item.id === 'sped4') ? 'bilingual' : 'english'),
  });

  let nativeLang = 'English';
  if (langMode !== 'english') {
    const langPick = await select({
      message: 'Choose your native language',
      options: [
        { value: 'Portuguese (PT-BR)', label: 'Portuguese (PT-BR)' },
        { value: 'Spanish (ES)', label: 'Spanish (ES)' },
        { value: 'French (FR)', label: 'French (FR)' },
        { value: 'German (DE)', label: 'German (DE)' },
        { value: '__custom__', label: 'Other language...', hint: 'type name' },
      ],
      initialValue: 'Portuguese (PT-BR)',
    });
    nativeLang = langPick === '__custom__'
      ? await text({ message: 'Enter language name', defaultValue: 'PT-BR' })
      : langPick;
  }

  let agentsMd = 'keep';
  const remainingInstructions = ctx.existingInstructionFiles.filter((name) => !migratePaths.includes(name));
  if (remainingInstructions.length > 0) {
    agentsMd = await select({
      message: `How to handle existing ${remainingInstructions.join(' / ')}?`,
      options: [
        { value: 'keep', label: 'Keep untouched', hint: 'recommended — Rules & Skills only' },
        { value: 'append', label: 'Append SPED block', hint: 'non-destructive delimited block' },
        { value: 'backup-replace', label: 'Backup & replace', hint: 'saves .bak before writing pointer' },
      ],
      initialValue: 'keep',
    });
  }

  const options = { targets, specsDir, market, langMode, nativeLang, agentsMd, createAgentsMd: true, migratePaths };
  const conflicts = previewInitConflicts(projectRoot, options).filter((file) => !migratePaths.includes(file));
  if (conflicts.length > 0) {
    note('Conflicts:', conflicts.join(', '));
    const replace = await confirm({
      message: 'These files have content SPED did not write. Back them up and replace? (No keeps yours)',
      initialValue: false,
    });
    options.onConflict = replace ? 'backup' : 'keep';
  }
  return options;
}

function printReport(report, { json, okMessage, failMessage }) {
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    if (report.ok) console.log(`[OK] ${okMessage}`);
    else console.error(`[FAIL] ${failMessage}`);
    (report.errors || report.issues || []).forEach((item) => console.error(`  - ${item}`));
    (report.warnings || []).forEach((item) => console.log(`  [WARN] ${item}`));
  }
  if (!report.ok) process.exitCode = 1;
}

function printFoundationStatus(projectRoot, manifest) {
  // Ref: SPEC-001 [BR-20] [BR-15]
  const projectDoc = manifest.projectDocs.PROJECT;
  const packs = findDomainPacks(projectRoot);
  const projectText = readFileSync(join(projectRoot, projectDoc), 'utf8');
  const unlisted = packs.filter((pack) => !projectText.includes(pack.path));
  if (unlisted.length > 0) {
    console.log(`[REVIEW] Add these to the AI specialists section of ${projectDoc}, or agents will not load them: ${unlisted.map((pack) => pack.path).join(', ')}`);
  }
  const { unanswered } = inspectFoundationDocs(projectRoot, manifest.projectDocs);
  if (unanswered.length > 0) {
    console.log(`[NEXT] Ask your agent: "Fill in the project foundation docs with me" (${unanswered.map((doc) => `${doc.path}: ${doc.sections} open`).join(', ')}).`);
  }
}

function printSafetyNotes(result) {
  const kept = result.keptConflicts || result.skippedUserModified || [];
  if (kept.length > 0) console.log(`[KEPT] Your version was preserved, SPED's was not installed: ${kept.join(', ')}`);
  if (result.removedObsolete?.length > 0) console.log(`[REMOVED] No longer needed: ${result.removedObsolete.join(', ')}`);
  if (result.backupDir) console.log(`[BACKUP] Your modified files were saved in ${result.backupDir}/`);
  if (result.unrestoredBackups?.length > 0) {
    console.log(`[INFO] Not restored because the current file has new content: ${result.unrestoredBackups.join(', ')}`);
  }
}

function printHelp() {
  console.log(`SPED CLI v${getPackageVersion()} — Lean Human-in-the-Loop SDD Framework

Usage:
  sped                      Set up SPED, or open the menu if it is installed
  sped init [options]       Same as "sped"; with options, sets up or reconfigures
  sped update [--force]     Update SPED-managed rules & skills safely
  sped doctor [--json]      Check local SPED installation integrity
  sped check [--json]       Validate living SPECs (or --repo for SPED CI)
  sped drift [--src=.]      Find broken links between SPECs and code
  sped add [id | origin]    Add skills: catalog id, owner/repo, GitHub URL, or folder
  sped skills [--json]      List added skills with origin, license, and review level
  sped remove <id>          Remove an added skill
  sped uninstall            Remove only SPED-managed files cleanly

Init options (non-interactive):
  --yes                     Accept defaults without prompting
  --targets=agents,claude   Comma-separated targets: agents, claude, cursor
  --specs-dir=Docs          Directory for living SPECs (default: Docs)
  --market                  Add the optional MARKET.md (--market=false removes it)
  --lang-mode=english       Language policy: english | hybrid | bilingual | native
  --lang=PT-BR              Native language name when lang-mode != english
  --agents-md=keep          AGENTS.md/CLAUDE.md: keep | append | backup-replace
  --on-conflict=keep        Files SPED did not write: keep | backup (back up, then replace)
  --migrate                 Archive detected prior frameworks, including SPED 4

Add options:
  --accept-licenses         Accept the vendor licenses shown (required without a terminal)
  --skill=name              Choose skills when an origin has several`);
}

async function runSetup(cwd, flags) {
  const opts = await promptInitOptions(cwd, flags);
  const result = runInit(cwd, opts);
  const interactive = Boolean(stdin.isTTY && !flags.yes);
  if (interactive) {
    if (result.migration.moved.length > 0) {
      note('Archived:', `${result.migration.moved.join(', ')} → ${result.migration.backupDir}`);
    }
    note('Installed:', `${result.installedCount} managed file(s) | Targets: ${result.manifest.targets.join(', ')}`);
    note('Config:', `SPECs: ${result.manifest.specsDir}/ | Language: ${result.manifest.langMode}`);
    outro(`SPED v${result.manifest.spedVersion} ready.`);
  } else {
    console.log(`[OK] SPED v${result.manifest.spedVersion} initialized (${result.installedCount} managed files).`);
    console.log(`     Targets: ${result.manifest.targets.join(', ')} | SPECs: ${result.manifest.specsDir}/ | Language: ${result.manifest.langMode}`);
    if (result.migration.moved.length > 0) {
      console.log(`     Migrated to ${result.migration.backupDir}: ${result.migration.moved.join(', ')}`);
    }
  }
  printSafetyNotes(result);
  if (result.migration.moved.includes('CLAUDE.md')) {
    console.log('[REVIEW] CLAUDE.md was archived. If it had project-specific rules, move them to PROJECT.md or ARCHITECTURE.md.');
  }
  printFoundationStatus(cwd, result.manifest);
}

async function initCommand(cwd, flags) {
  // Ref: SPEC-004 [BR-14] [UC-01]
  if (!stdin.isTTY || flags.yes) {
    await runSetup(cwd, flags);
    return;
  }
  if (!readManifest(cwd)) {
    await runSetup(cwd, flags); // Esc here cancels: nothing is installed yet, so there is no menu to show.
    await runAction(cwd, async () => {
      if (!await confirm({ message: 'Choose domain skills for this project now?', initialValue: true })) return false;
      return pickAndInstall(cwd);
    });
  } else if (Object.keys(flags).some((name) => name !== 'cwd')) {
    await runAction(cwd, () => runSetup(cwd, flags));
  }
  await openMenu(cwd, flags);
}

async function updateCommand(cwd, flags) {
  const result = runUpdate(cwd, { force: Boolean(flags.force) });
  console.log(`[OK] Updated ${result.updatedFiles.length} file(s) to SPED v${result.version}.`);
  printSafetyNotes(result);
  await offerSkillUpdates(cwd, flags, { quiet: true });
}

function doctorCommand(cwd, flags) {
  const report = runDoctor(cwd);
  printReport(report, {
    json: flags.json,
    okMessage: `SPED v${report.version} installed (targets: ${report.targets?.join(', ')}, lang: ${report.langMode}).`,
    failMessage: 'SPED doctor found issues:',
  });
}

function checkCommand(cwd, flags) {
  const report = flags.repo
    ? validateFrameworkRepo(flags.repo === true ? PACKAGE_ROOT : String(flags.repo))
    : validateProjectSpecs(cwd, flags['specs-dir'] ? String(flags['specs-dir']) : undefined);
  printReport(report, { json: flags.json, okMessage: 'SPED check passed.', failMessage: 'SPED check failed:' });
}

function driftCommand(cwd, flags) {
  const report = detectDrift(cwd, { specsDir: flags['specs-dir'], src: flags.src });
  printReport(report, {
    json: flags.json,
    okMessage: `No broken references (${report.scannedFiles} code files scanned).`,
    failMessage: 'SPED drift found broken references:',
  });
}

function uninstallCommand(cwd) {
  const result = runUninstall(cwd);
  console.log(result.hadManifest
    ? `[OK] Removed ${result.removed.length} SPED-managed file(s).`
    : '[INFO] No SPED installation found.');
  if (result.restoredInstructionFiles?.length > 0) console.log(`[RESTORED] ${result.restoredInstructionFiles.join(', ')}`);
  printSafetyNotes(result);
}

async function defaultCommand(cwd, flags) {
  // Ref: SPEC-004 [BR-14]
  if (!stdin.isTTY) printHelp();
  else if (readManifest(cwd)) await openMenu(cwd, flags);
  else await initCommand(cwd, flags);
}

async function openMenu(cwd, flags) {
  await runMenu(cwd, {
    update: () => updateCommand(cwd, flags),
    verify: () => [doctorCommand, checkCommand, driftCommand].forEach((run) => run(cwd, {})),
    reconfigure: () => runSetup(cwd, {}),
    uninstall: () => uninstallCommand(cwd),
  });
  process.exitCode = 0;
}

const COMMANDS = {
  '': defaultCommand,
  init: initCommand,
  update: updateCommand,
  doctor: doctorCommand,
  check: checkCommand,
  drift: driftCommand,
  uninstall: uninstallCommand,
  add: (cwd, flags, args) => runAddCommand(cwd, args, flags),
  skills: runSkillsCommand,
  remove: (cwd, _flags, args) => runRemoveCommand(cwd, args),
  help: printHelp,
};
const TAKES_ARGS = new Set(['add', 'remove', 'help']);

async function main() {
  const { command, args, flags } = parseArgs(process.argv.slice(2));
  const cwd = flags.cwd ? String(flags.cwd) : process.cwd();

  if (flags.help) {
    printHelp();
  } else if (flags.version || command === 'version') {
    console.log(getPackageVersion());
  } else if (!Object.hasOwn(COMMANDS, command)) {
    throw new Error(`Unknown command "${command}". Run "sped help".`);
  } else if (args.length > 0 && !TAKES_ARGS.has(command)) {
    throw new Error(`Unexpected argument "${args[0]}". Run "sped help".`);
  } else {
    await COMMANDS[command](cwd, flags, args);
  }
}

main().catch((err) => {
  if (err.code !== CANCELLED) console.error(`[ERROR] ${err.message}`);
  process.exitCode = 1;
});
