// Zero-dependency interactive TUI prompts (select, multiselect, confirm, text) for the SPED CLI.
// Supports arrow-key navigation, Space toggling, ANSI rail styling, and safe terminal restoration.

import { emitKeypressEvents, createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';

const USE_COLOR = !process.env.NO_COLOR && stdout.isTTY;

export const style = {
  cyan: (s) => (USE_COLOR ? `\x1b[36m${s}\x1b[0m` : s),
  green: (s) => (USE_COLOR ? `\x1b[32m${s}\x1b[0m` : s),
  yellow: (s) => (USE_COLOR ? `\x1b[33m${s}\x1b[0m` : s),
  red: (s) => (USE_COLOR ? `\x1b[31m${s}\x1b[0m` : s),
  dim: (s) => (USE_COLOR ? `\x1b[2m${s}\x1b[0m` : s),
  bold: (s) => (USE_COLOR ? `\x1b[1m${s}\x1b[0m` : s),
  bgCyan: (s) => (USE_COLOR ? `\x1b[46m\x1b[30m${s}\x1b[0m` : s),
};

const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';
const CLEAR_LINE = '\x1b[2K\r';
const CLEAR_SCREEN = '\x1b[2J\x1b[H';
export const CANCELLED = 'SPED_CANCELLED';

/**
 * @summary Clears the visible screen in a real terminal; piped output and scrollback are never touched.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export function clearScreen() {
  // Ref: SPEC-004 [BR-15]
  if (stdout.isTTY) stdout.write(CLEAR_SCREEN);
}

/**
 * @summary Prints a clean styled intro banner for interactive CLI sessions.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export function intro(title, subtitle = '') {
  stdout.write(`\n${style.cyan('┌')}  ${style.bgCyan(` ${title} `)}${subtitle ? ` ${style.dim(subtitle)}` : ''}\n${style.dim('│')}\n`);
}

/**
 * @summary Prints a styled closing footer for interactive CLI sessions.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export function outro(message) {
  stdout.write(`${style.dim('│')}\n${style.green('└')}  ${style.bold(message)}\n\n`);
}

/**
 * @summary Prints an informational note aligned to the TUI rail.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export function note(label, value) {
  stdout.write(`${style.dim('│')}  ${style.dim(label)} ${value}\n`);
}

/**
 * @summary Pure helper that moves a cursor index cyclically within [0, length - 1].
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function nextIndex(current, delta, length) {
  if (length <= 0) return 0;
  return (current + delta + length) % length;
}

/**
 * @summary Pure helper that toggles a value inside a Set and returns a new Set.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function toggleSelection(selectedSet, value) {
  const next = new Set(selectedSet);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

/**
 * @summary Returns the slice of a long list that keeps the cursor visible.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function visibleWindow(total, cursor, rows) {
  const size = Math.max(3, Math.min(total, rows));
  const start = Math.max(0, Math.min(cursor - Math.floor(size / 2), total - size));
  return { start, end: Math.min(total, start + size) };
}

/**
 * @summary Cuts a styled line to the terminal width, so redrawing never miscounts wrapped lines.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function fitLine(line, columns) {
  let width = 0;
  let output = '';
  for (const [part, ansi] of line.matchAll(/(\x1b\[[0-9;]*m)|[\s\S]/gu)) {
    if (ansi) {
      output += part;
    } else if (width < columns - 1) {
      output += part;
      width += 1;
    }
  }
  return output;
}

// Leaves room for the question, the scroll hints, and the description line.
const listRows = () => Math.max(5, (stdout.rows || 24) - 7);

function renderList(options, cursor, renderOption) {
  const { start, end } = visibleWindow(options.length, cursor, listRows());
  const lines = options.slice(start, end).map((opt, idx) => renderOption(opt, start + idx));
  if (start > 0) lines.unshift(`${style.dim('│')}    ${style.dim(`↑ ${start} more`)}`);
  if (end < options.length) lines.push(`${style.dim('│')}    ${style.dim(`↓ ${options.length - end} more`)}`);
  if (options[cursor]?.detail) lines.push(style.dim('│'), `${style.dim('│')}  ${style.dim(options[cursor].detail)}`);
  return lines;
}

/**
 * @summary Interactive single-select list navigated with Up/Down arrows and Enter.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export async function select({ message, options, initialValue }) {
  // Ref: SPEC-002 [ADENDO #3]
  let cursor = Math.max(0, options.findIndex((o) => o.value === initialValue));
  const hint = style.dim('(↑/↓ move, Enter select)');

  const renderLines = () => [
    `${style.cyan('◆')}  ${style.bold(message)} ${hint}`,
    ...renderList(options, cursor, (opt, idx) => {
      const active = idx === cursor;
      const dot = active ? style.cyan('●') : style.dim('○');
      const label = active ? style.bold(opt.label) : opt.label;
      const extra = opt.hint ? ` ${style.dim(`— ${opt.hint}`)}` : '';
      return `${style.dim('│')}  ${dot} ${label}${extra}`;
    }),
  ];

  const chosen = await runKeyLoop(renderLines, (key) => {
    if (key.name === 'up' || key.name === 'k') {
      cursor = nextIndex(cursor, -1, options.length);
      return null;
    }
    if (key.name === 'down' || key.name === 'j') {
      cursor = nextIndex(cursor, 1, options.length);
      return null;
    }
    if (key.name === 'return') {
      return { done: true, value: options[cursor].value, label: options[cursor].label };
    }
    return null;
  });

  stdout.write(`${style.green('◇')}  ${style.bold(message)}\n${style.dim('│')}  ${style.dim(chosen.label)}\n${style.dim('│')}\n`);
  return chosen.value;
}

/**
 * @summary Interactive multi-select checkbox list navigated with Up/Down, Space, and Enter.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export async function multiselect({ message, options, initialValues = [], required = true, allowAll = true }) {
  // Ref: SPEC-002 [ADENDO #3]
  let cursor = 0;
  let selected = new Set(initialValues);
  let errorMsg = '';
  const hint = style.dim(`(↑/↓ move, Space toggle, ${allowAll ? 'a all, ' : ''}Enter confirm)`);

  const renderLines = () => {
    const lines = [
      `${style.cyan('◆')}  ${style.bold(message)} ${hint}`,
      ...renderList(options, cursor, (opt, idx) => {
        const active = idx === cursor;
        const checked = selected.has(opt.value);
        const box = checked ? style.green('◼') : style.dim('◻');
        const pointer = active ? style.cyan('❯') : ' ';
        const label = active ? style.bold(opt.label) : opt.label;
        const extra = opt.hint ? ` ${style.dim(`— ${opt.hint}`)}` : '';
        return `${style.dim('│')}  ${pointer} ${box} ${label}${extra}`;
      }),
    ];
    if (errorMsg) lines.push(`${style.dim('│')}  ${style.red(errorMsg)}`);
    return lines;
  };

  const chosen = await runKeyLoop(renderLines, (key) => {
    errorMsg = '';
    if (key.name === 'up' || key.name === 'k') {
      cursor = nextIndex(cursor, -1, options.length);
      return null;
    }
    if (key.name === 'down' || key.name === 'j') {
      cursor = nextIndex(cursor, 1, options.length);
      return null;
    }
    if (key.name === 'space') {
      selected = toggleSelection(selected, options[cursor].value);
      return null;
    }
    if (key.name === 'a' && allowAll) {
      selected = selected.size === options.length ? new Set() : new Set(options.map((o) => o.value));
      return null;
    }
    if (key.name === 'return') {
      if (required && selected.size === 0) {
        errorMsg = 'Select at least one option (press Space to toggle).';
        return null;
      }
      const values = options.filter((o) => selected.has(o.value)).map((o) => o.value);
      const labels = options.filter((o) => selected.has(o.value)).map((o) => o.label);
      return { done: true, value: values, label: labels.length > 0 ? labels.join(', ') : 'None' };
    }
    return null;
  });

  stdout.write(`${style.green('◇')}  ${style.bold(message)}\n${style.dim('│')}  ${style.dim(chosen.label)}\n${style.dim('│')}\n`);
  return chosen.value;
}

/**
 * @summary Interactive Yes/No toggle navigated with Left/Right arrows, y/n, and Enter.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export async function confirm({ message, initialValue = false }) {
  let value = Boolean(initialValue);
  const hint = style.dim('(←/→ toggle, y/n, Enter confirm)');

  const renderLines = () => {
    const yes = value ? `${style.green('●')} ${style.bold('Yes')}` : `${style.dim('○ Yes')}`;
    const no = !value ? `${style.cyan('●')} ${style.bold('No')}` : `${style.dim('○ No')}`;
    return [
      `${style.cyan('◆')}  ${style.bold(message)} ${hint}`,
      `${style.dim('│')}  ${yes}   ${no}`,
    ];
  };

  const chosen = await runKeyLoop(renderLines, (key) => {
    if (key.name === 'left' || key.name === 'right' || key.name === 'tab' || key.name === 'space') {
      value = !value;
      return null;
    }
    if (key.name === 'y') {
      value = true;
      return { done: true, value: true, label: 'Yes' };
    }
    if (key.name === 'n') {
      value = false;
      return { done: true, value: false, label: 'No' };
    }
    if (key.name === 'return') {
      return { done: true, value, label: value ? 'Yes' : 'No' };
    }
    return null;
  });

  stdout.write(`${style.green('◇')}  ${style.bold(message)}\n${style.dim('│')}  ${style.dim(chosen.label)}\n${style.dim('│')}\n`);
  return chosen.value;
}

/**
 * @summary Styled single-line text input with optional default fallback.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export async function text({ message, defaultValue = '' }) {
  stdin.ref?.();
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const defHint = defaultValue ? ` ${style.dim(`[${defaultValue}]`)}` : '';
    stdout.write(`${style.cyan('◆')}  ${style.bold(message)}${defHint}\n`);
    const raw = (await rl.question(`${style.dim('│')}  `)).trim();
    const finalVal = raw || defaultValue;
    stdout.write(`${style.dim('│')}\n`);
    return finalVal;
  } finally {
    rl.close();
    stdin.unref?.();
  }
}

/**
 * @summary Waits for Enter, so results stay readable before the next screen clears them.
 * @pure false
 * @side-effect State
 * @sensitive false
 */
export async function pause(message) {
  await runKeyLoop(() => ['', style.dim(message)], (key) => ({ done: key.name === 'return' || key.name === 'enter' }));
}

function runKeyLoop(renderLines, onKey) {
  return new Promise((resolve, reject) => {
    emitKeypressEvents(stdin);
    const wasRaw = stdin.isRaw;
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.ref?.();
    stdout.write(HIDE_CURSOR);

    let lastLineCount = 0;

    const clearRendered = () => {
      if (lastLineCount === 0) return;
      stdout.write(`\x1b[${lastLineCount}A`);
      for (let i = 0; i < lastLineCount; i += 1) {
        stdout.write(`${CLEAR_LINE}\n`);
      }
      stdout.write(`\x1b[${lastLineCount}A`);
    };

    const draw = () => {
      clearRendered();
      const lines = renderLines().map((line) => fitLine(line, stdout.columns || 80));
      stdout.write(`${lines.join('\n')}\n`);
      lastLineCount = lines.length;
    };

    const cleanup = () => {
      stdin.off('keypress', handleKeypress);
      if (stdin.isTTY) stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
      stdin.unref?.(); // An idle stdin must not keep the process open after the last prompt.
      stdout.write(SHOW_CURSOR);
    };

    const handleKeypress = (_str, key = {}) => {
      if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
        clearRendered();
        cleanup();
        stdout.write(`${style.red('└')}  Cancelled.\n\n`);
        reject(Object.assign(new Error('Cancelled by user.'), { code: CANCELLED }));
        return;
      }

      const outcome = onKey(key);
      if (outcome && outcome.done) {
        clearRendered();
        cleanup();
        resolve(outcome);
      } else {
        draw();
      }
    };

    stdin.on('keypress', handleKeypress);
    draw();
  });
}

