// Command and prompt flows for domain skills: pick, confirm licenses, add, list, remove, and update.
// Shows origin, license, review level, and context cost before anything is written.

import { stdin } from 'node:process';
import { candidateFromOrigin, detectStacks, findGlobalCopies, isAllowedFor, listCandidates, suggestSkills } from './catalog.mjs';
import { cleanText, loadOrigin, parseOrigin } from './skill-source.mjs';
import { describeOrigin, describeReview, findInstallProblem, findSkillUpdates, inspectSkills, installSkill, removeSkill, requireManifest } from './skills.mjs';
import { clearScreen, confirm, intro, multiselect, select, style, text } from './tui.mjs';

const isInteractive = (flags) => Boolean(stdin.isTTY && !flags.yes);

/**
 * @summary Runs `sped add`: opens the picker, or installs the given catalog ids and origins.
 * @pure false
 * @side-effect Network
 * @sensitive false
 */
export async function runAddCommand(projectRoot, inputs, flags) {
  // Ref: SPEC-004 [UC-02] [UC-03]
  requireManifest(projectRoot);
  if (inputs.length === 0) {
    if (!isInteractive(flags)) throw new Error('Tell which skill to add: sped add <id | owner/repo | GitHub URL | folder>.');
    await pickAndInstall(projectRoot);
    return;
  }
  const chosen = [];
  for (const input of inputs) chosen.push(...await resolveInput(projectRoot, input, flags));
  await confirmAndInstall(projectRoot, chosen, flags);
}

async function resolveInput(projectRoot, input, flags) {
  const known = listCandidates().find((item) => item.id === input);
  if (known) {
    if (!isAllowedFor(known, detectStacks(projectRoot))) {
      throw new Error(`${known.id} is licensed only for projects that depend on ${known.onlyFor}, and none was detected here.`);
    }
    return [known];
  }
  const origin = parseOrigin(input, projectRoot);
  console.log(style.dim(`Reading ${origin.type === 'github' ? origin.repo : 'folder'}...`));
  const loaded = await loadOrigin(origin);
  if (loaded.skills.length === 0) throw new Error('No SKILL.md found at this origin.');

  let skills = loaded.skills;
  if (flags.skill) {
    const names = String(flags.skill).split(',').map((name) => name.trim());
    const missing = names.filter((name) => !skills.some((skill) => skill.id === name));
    if (missing.length > 0) throw new Error(`Not found at this origin: ${missing.join(', ')}.`);
    skills = skills.filter((skill) => names.includes(skill.id));
  } else if (skills.length > 1) {
    if (!isInteractive(flags)) {
      throw new Error(`${skills.length} skills found. Choose with --skill=<name>: ${skills.slice(0, 20).map((skill) => skill.id).join(', ')}${skills.length > 20 ? ', ...' : ''}.`);
    }
    const picked = await multiselect({
      message: `${skills.length} skills found. Which ones?`,
      options: skills.map((skill) => ({ value: skill.path, label: skill.id, hint: skill.problem ? `cannot install: ${skill.problem}` : '', detail: skill.description })),
      allowAll: false,
    });
    skills = skills.filter((skill) => picked.includes(skill.path));
  }
  const broken = skills.find((skill) => skill.problem);
  if (broken) throw new Error(`${broken.id} cannot be installed: it ${broken.problem}.`);
  return skills.map((skill) => candidateFromOrigin(loaded, skill));
}

/**
 * @summary Interactive catalog: browse by area, keep a selection, install after one confirmation. Returns false on Back.
 * @pure false
 * @side-effect Network
 * @sensitive false
 */
export async function pickAndInstall(projectRoot) {
  // Ref: SPEC-004 [UC-02] [BR-08] [BR-13] [NR-04]
  const manifest = requireManifest(projectRoot);
  const stacks = detectStacks(projectRoot);
  const installed = Object.keys(manifest.skills || {});
  const available = listCandidates().filter((item) => isAllowedFor(item, stacks) && !installed.includes(item.id));
  const suggested = suggestSkills(available, stacks, installed);
  const areas = [...new Set(available.map((item) => item.area))];
  let selected = new Set();

  for (;;) {
    clearScreen();
    intro('Add skills', selected.size > 0 ? `${selected.size} selected` : '');
    const choice = await select({
      message: 'Choose where to look',
      options: [
        ...(selected.size > 0 ? [{ value: '__install__', label: `Review and install (${selected.size})` }] : []),
        ...(suggested.length > 0 ? [{ value: '__suggested__', label: `Suggested for this project (${suggested.length})`, hint: stacks.join(', ') || 'general' }] : []),
        ...areas.map((area) => ({ value: area, label: `${area} (${available.filter((item) => item.area === area).length})` })),
        { value: '__origin__', label: 'From a GitHub URL or local folder...', hint: 'not reviewed by SPED' },
        { value: '__back__', label: 'Back' },
      ],
    });
    if (choice === '__back__') return false;
    if (choice === '__install__') {
      await confirmAndInstall(projectRoot, available.filter((item) => selected.has(item.id)), {});
      return true;
    }
    if (choice === '__origin__') {
      const origin = await text({ message: 'GitHub URL, owner/repo, or folder' });
      if (!origin) return false;
      await confirmAndInstall(projectRoot, await resolveInput(projectRoot, origin, {}), {});
      return true;
    }
    const items = choice === '__suggested__' ? suggested : available.filter((item) => item.area === choice);
    const picked = await multiselect({
      message: choice === '__suggested__' ? 'Suggested skills' : choice,
      options: items.map((item) => ({ value: item.id, label: item.id, hint: describeOption(item, manifest.targets), detail: item.description })),
      initialValues: items.filter((item) => selected.has(item.id)).map((item) => item.id),
      required: false,
      allowAll: false,
    });
    selected = new Set([...[...selected].filter((id) => !items.some((item) => item.id === id)), ...picked]);
  }
}

function describeOption(item, targets) {
  const copies = findGlobalCopies(item.id, targets);
  return [
    item.vendor,
    item.license.name,
    ...(item.scripts.length > 0 ? [`${item.scripts.length} script(s)`] : []),
    ...(copies.length > 0 ? [`already global in ${copies.join(', ')}`] : []),
  ].join(' · ');
}

async function confirmAndInstall(projectRoot, candidates, flags) {
  // Ref: SPEC-004 [BR-06] [BR-09]
  const manifest = requireManifest(projectRoot);
  const blocked = candidates.map((item) => ({ item, problem: findInstallProblem(projectRoot, manifest, item) })).filter(({ problem }) => problem);
  blocked.forEach(({ item, problem }) => console.log(`[SKIPPED] ${item.id}: ${problem}.`));
  const ready = candidates.filter((item) => !blocked.some((entry) => entry.item === item));
  if (ready.length === 0) {
    if (blocked.length > 0) process.exitCode = 1;
    return;
  }

  printSummary(ready, manifest);
  const needsLicense = ready.some((item) => item.needsAcceptance);
  if (isInteractive(flags)) {
    const message = needsLicense ? 'I read the license terms above and accept them. Install?' : 'Install?';
    if (!(flags['accept-licenses'] && needsLicense) && !(await confirm({ message, initialValue: false }))) {
      console.log('Nothing was installed.');
      return;
    }
  } else if (needsLicense && !flags['accept-licenses']) {
    throw new Error('Nothing was installed. Read the licenses above, then repeat with --accept-licenses.');
  }

  for (const item of ready) {
    try {
      const result = await installSkill(projectRoot, item, { acceptedLicense: true });
      console.log(`[OK] ${item.id} ${result.updated ? 'updated' : 'installed'}.`);
      if (result.backupDir) console.log(`[BACKUP] Your edits to ${item.id} were saved in ${result.backupDir}/`);
    } catch (err) {
      console.error(`[FAIL] ${item.id}: ${err.message}`);
      process.exitCode = 1;
    }
  }
}

function printSummary(items, manifest) {
  console.log(`\n${style.bold(`${items.length} skill(s) to install in: ${manifest.targets.join(', ')}`)}`);
  for (const item of items) {
    console.log(`\n  ${style.cyan(item.id)}  ${style.dim([...new Set([cleanText(item.vendor), describeOrigin(item.origin)])].join(' · '))}`);
    console.log(`    Review:  ${item.origin.type === 'original' || item.reviewed ? describeReview(item) : style.yellow(describeReview(item))}`);
    console.log(`    License: ${item.license.name || style.yellow('LICENSE NOT FOUND: you may have no right to use it')}`);
    if (item.license.note) console.log(`             ${item.license.note}`);
    if (item.license.url) console.log(`             ${item.license.url}`);
    if (item.requires) console.log(`    Needs:   ${item.requires}`);
    if (['github', 'local'].includes(item.origin.type)) {
      const names = Object.keys(item.hashes);
      console.log(`    Files:   ${names.slice(0, 12).map(cleanText).join(', ')}${names.length > 12 ? ` and ${names.length - 12} more` : ''}`);
    }
    if (item.scripts.length > 0) console.log(`    Scripts: ${item.scripts.length} file(s) an agent could run: ${item.scripts.slice(0, 5).map(cleanText).join(', ')}${item.scripts.length > 5 ? ', ...' : ''}`);
    if (item.hiddenText?.length > 0) console.log(`    ${style.red('Warning')}: hidden characters in ${item.hiddenText.map(cleanText).join(', ')}. They can hide instructions.`);
    const copies = findGlobalCopies(item.id, manifest.targets);
    if (copies.length > 0) console.log(`    ${style.yellow('Note')}:    already installed for your user in ${copies.join(', ')}. Adding it here duplicates its context cost.`);
    const known = new Set([...items.map((other) => other.id), ...Object.keys(manifest.skills || {})]);
    const companions = item.companions.filter((id) => !known.has(id) && findGlobalCopies(id, manifest.targets).length === 0);
    if (companions.length > 0) console.log(`    Works with: ${companions.join(', ')} (not installed)`);
  }
  const chars = items.reduce((sum, item) => sum + item.description.length, 0);
  console.log(`\n  Added to the context of every session (descriptions): ~${chars} characters`);
  if (items.some((item) => item.needsAcceptance)) {
    console.log('  Licenses belong to each vendor, not to SPED. SPED does not tell you what they allow.\n');
  }
}

/**
 * @summary Runs `sped skills`: lists installed skills with origin, license, and review level.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function runSkillsCommand(projectRoot, flags) {
  // Ref: SPEC-004 [NR-03]
  const skills = inspectSkills(projectRoot, requireManifest(projectRoot));
  if (flags.json) {
    console.log(JSON.stringify(skills, null, 2));
    return;
  }
  if (skills.length === 0) {
    console.log('No domain skills installed. Add some with "sped add".');
    return;
  }
  for (const skill of skills) {
    const state = skill.missing.length > 0 ? ' [MISSING FILES]' : skill.modified.length > 0 ? ' [edited by you]' : '';
    console.log(`${style.bold(skill.id)}${state}\n  ${skill.origin} · ${skill.license} · ${skill.review}`);
  }
  console.log(`\nDescriptions in every session: ~${skills.reduce((sum, skill) => sum + skill.descriptionChars, 0)} characters`);
}

/**
 * @summary Runs `sped remove <id>` for one or more installed skills.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function runRemoveCommand(projectRoot, ids) {
  if (ids.length === 0) throw new Error('Tell which skill to remove: sped remove <id>. Run "sped skills" to see the list.');
  for (const id of ids) {
    const result = removeSkill(projectRoot, id);
    console.log(`[OK] ${id} removed (${result.removed.length} file(s)).`);
    if (result.backupDir) console.log(`[BACKUP] Your edits were saved in ${result.backupDir}/`);
  }
}

/**
 * @summary Offers skill updates interactively, or only reports them when there is no terminal.
 * @pure false
 * @side-effect Network
 * @sensitive false
 */
export async function offerSkillUpdates(projectRoot, flags, { quiet = false } = {}) {
  // Ref: SPEC-004 [BR-10] [NR-05]
  if (Object.keys(requireManifest(projectRoot).skills || {}).length === 0) return;
  const interactive = isInteractive(flags);
  const { updates, notes } = await findSkillUpdates(projectRoot, { offline: !interactive });
  notes.forEach((entry) => console.log(`[INFO] ${entry}`));
  if (updates.length === 0) {
    if (!quiet) console.log('[OK] Skills are up to date.');
    return;
  }
  for (const { id, changes, licenseChanged, from, to } of updates) {
    const commits = from && to ? ` ${from.slice(0, 7)} → ${to.slice(0, 7)}` : '';
    console.log(`[SKILL UPDATE] ${id}${commits}: ${changes.changed.length} changed, ${changes.added.length} added, ${changes.removed.length} removed${licenseChanged ? ' · LICENSE CHANGED' : ''}`);
  }
  if (!interactive) {
    console.log('Nothing was changed. Apply one with "sped add <id> --accept-licenses".');
    return;
  }
  const picked = await multiselect({
    message: 'Which skills do you want to update?',
    options: updates.map(({ id, licenseChanged }) => ({ value: id, label: id, hint: licenseChanged ? 'license changed' : '' })),
    required: false,
    allowAll: false,
  });
  if (picked.length > 0) await confirmAndInstall(projectRoot, updates.filter(({ id }) => picked.includes(id)).map((update) => update.candidate), {});
}

/**
 * @summary Interactive screen to update or remove installed skills. Returns false when nothing was done.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export async function manageSkills(projectRoot) {
  runSkillsCommand(projectRoot, {});
  const ids = Object.keys(requireManifest(projectRoot).skills || {});
  if (ids.length === 0) return true;
  console.log('');
  const action = await select({
    message: 'Installed skills',
    options: [
      { value: 'update', label: 'Check for updates' },
      { value: 'remove', label: 'Remove skills' },
      { value: 'back', label: 'Back' },
    ],
  });
  if (action === 'back') return false;
  if (action === 'update') {
    await offerSkillUpdates(projectRoot, {});
    return true;
  }
  const picked = await multiselect({ message: 'Which ones to remove?', options: ids.map((id) => ({ value: id, label: id })), required: false, allowAll: false });
  if (picked.length === 0) return false;
  runRemoveCommand(projectRoot, picked);
  return true;
}
