// Interactive `sped` menu shown when SPED is already installed in the project.
// Each screen starts clean; Esc in any screen returns here, and Esc here exits.

import { basename, resolve } from 'node:path';
import { detectStacks } from './catalog.mjs';
import { getPackageVersion } from './config.mjs';
import { inspectFoundationDocs } from './foundation.mjs';
import { readManifest } from './managed-files.mjs';
import { manageSkills, pickAndInstall } from './skill-commands.mjs';
import { CANCELLED, clearScreen, confirm, intro, note, pause, select } from './tui.mjs';

/**
 * @summary Shows the menu until the user leaves or uninstalls SPED.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export async function runMenu(projectRoot, { update, verify, reconfigure, uninstall }) {
  // Ref: SPEC-004 [BR-14] [BR-15] [UC-01]
  const actions = {
    add: () => pickAndInstall(projectRoot),
    skills: () => manageSkills(projectRoot),
    update,
    verify,
    reconfigure,
    uninstall: async () => {
      if (!await confirm({ message: 'Remove SPED and its skills? Your documents and SPECs stay.', initialValue: false })) return false;
      return uninstall();
    },
  };

  for (let manifest = readManifest(projectRoot); manifest; manifest = readManifest(projectRoot)) {
    const count = Object.keys(manifest.skills || {}).length;
    const stacks = detectStacks(projectRoot);
    clearScreen();
    intro(`SPED v${getPackageVersion()}`, `${basename(resolve(projectRoot))} (${stacks.join(', ') || 'no stack detected'}, ${count} skill(s) added)`);
    if (inspectFoundationDocs(projectRoot, manifest.projectDocs).unanswered.length > 0) {
      note('Next:', 'ask your agent "Fill in the project foundation docs with me"');
    }
    try {
      const choice = await select({
        message: 'What do you want to do?',
        options: [
          { value: 'add', label: 'Add skills' },
          { value: 'skills', label: 'Installed skills', hint: 'update or remove' },
          { value: 'update', label: 'Update SPED' },
          { value: 'verify', label: 'Check project', hint: 'doctor, SPECs, and drift' },
          { value: 'reconfigure', label: 'Reconfigure' },
          { value: 'uninstall', label: 'Uninstall' },
          { value: 'exit', label: 'Exit' },
        ],
      });
      if (choice === 'exit') return;
      clearScreen();
      await runAction(projectRoot, actions[choice]);
    } catch (err) {
      if (err.code === CANCELLED) return;
      throw err;
    }
  }
}

/**
 * @summary Runs one action and holds its output until Enter; an action returning false has nothing to read.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export async function runAction(projectRoot, action) {
  // Ref: SPEC-004 [BR-15]
  try {
    if (await action() === false) return;
  } catch (err) {
    if (err.code === CANCELLED) return;
    // One failed action must not close the menu; the message says what happened.
    console.error(`[ERROR] ${err.message}`);
  }
  if (!readManifest(projectRoot)) return; // Uninstalled: there is no menu to return to.
  try {
    await pause('Press Enter to return to the menu');
  } catch (err) {
    if (err.code !== CANCELLED) throw err;
  }
}
