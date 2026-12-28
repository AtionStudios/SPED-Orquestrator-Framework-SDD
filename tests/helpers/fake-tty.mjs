// Preload that makes piped stdin and stdout look like a terminal, so tests can drive the interactive screens.
// Used only through "node --import"; it is never shipped in the package.

process.stdin.isTTY = true;
process.stdout.isTTY = true;
process.stdin.isRaw = false;
process.stdin.setRawMode = (value) => {
  process.stdin.isRaw = value;
  return process.stdin;
};
