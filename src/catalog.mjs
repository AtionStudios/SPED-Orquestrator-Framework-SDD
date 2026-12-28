// Skill catalog: official vendor skills (metadata only) plus the SPED Originals shipped in the package.
// Detects the project stack and turns every source into one common "candidate" shape.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PACKAGE_ROOT } from './config.mjs';
import { downloadPinnedSkill, hashBytes, listScripts, readFrontmatter } from './skill-source.mjs';

export const MAX_SUGGESTIONS = 5;
export const CATALOG_PATH = join(PACKAGE_ROOT, 'catalog', 'catalog.json');
export const ORIGINALS_DIR = join(PACKAGE_ROOT, 'originals');

// Ref: SPEC-004 [BR-12]
export const ORIGINALS = {
  'sped-guide': { area: 'SPED', stacks: [] },
  'sped-skill-creator': { area: 'SPED', stacks: [] },
  'sped-security': { area: 'SPED', stacks: [] },
  'sped-product': { area: 'SPED', stacks: [] },
  'sped-unity': { area: 'Unity', stacks: ['unity'] },
  'sped-unity-shaders': { area: 'Unity', stacks: ['unity'], suggested: false },
  'sped-csharp': { area: 'C# / .NET', stacks: ['dotnet'] },
  'sped-python': { area: 'Python', stacks: ['python'] },
  'sped-postgres': { area: 'Database', stacks: ['postgres', 'supabase'] },
  'sped-iac': { area: 'Infrastructure', stacks: ['terraform', 'containers'] },
  'sped-web-frontend': { area: 'Web', stacks: ['web'] },
  'sped-web-extensions': { area: 'Web', stacks: ['extension'] },
};

// Dependency name patterns that identify a stack in package.json.
const NPM_STACKS = {
  web: /^(react|vue|svelte|next|nuxt|astro|vite|@angular\/core|solid-js)$/,
  supabase: /^@supabase\//,
  firebase: /^(firebase|firebase-admin|firebase-functions)$/,
  stripe: /^(stripe|@stripe\/.+)$/,
  postgres: /^(pg|postgres|@neondatabase\/serverless)$/,
  mcp: /^@modelcontextprotocol\//,
};

/**
 * @summary Lists every installable catalog candidate: SPED Originals first, then official vendor skills.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function listCandidates(catalogPath = CATALOG_PATH) {
  // Ref: SPEC-004 [BR-02] [BR-03]
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const vendors = catalog.skills.map((skill) => {
    const source = catalog.sources[skill.source];
    const item = { ...skill, repo: source.repo, commit: source.commit, licenseFile: skill.ownLicense ? null : source.licenseFile };
    return {
      id: skill.id,
      description: skill.description,
      area: skill.area,
      stacks: skill.stacks,
      suggested: Boolean(skill.suggested),
      onlyFor: source.onlyFor || null,
      requires: skill.requires || null,
      companions: skill.companions || [],
      vendor: source.vendor,
      license: { name: source.license.id, url: source.license.url, note: source.license.note || '' },
      needsAcceptance: true,
      reviewed: skill.reviewed || null,
      origin: { type: 'catalog', repo: source.repo, commit: source.commit, path: skill.path },
      hashes: { ...skill.files, ...(item.licenseFile ? { LICENSE: item.licenseFile.sha256 } : {}) },
      scripts: listScripts(skill.files),
      load: (options) => downloadPinnedSkill(item, options),
    };
  });
  return [...Object.keys(ORIGINALS).map(readOriginal), ...vendors];
}

function readOriginal(id) {
  const data = Buffer.from(readFileSync(join(ORIGINALS_DIR, id, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n'));
  return {
    id,
    description: readFrontmatter(data.toString('utf8')).description,
    suggested: true,
    onlyFor: null,
    requires: null,
    companions: [],
    ...ORIGINALS[id],
    vendor: 'SPED Originals',
    license: { name: 'MIT', url: '', note: 'Same license as SPED' },
    needsAcceptance: false,
    reviewed: { by: 'AtionStudios' },
    origin: { type: 'original' },
    hashes: { 'SKILL.md': hashBytes(data) },
    scripts: [],
    load: async () => ({ 'SKILL.md': data }),
  };
}

/**
 * @summary Wraps a skill loaded from a GitHub URL or local folder as an unreviewed candidate.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function candidateFromOrigin(loaded, skill) {
  // Ref: SPEC-004 [BR-07] [NR-03]
  const github = loaded.type === 'github';
  const licenseName = Object.keys(skill.files).find((name) => /^(LICEN[CS]E|COPYING)/i.test(name));
  return {
    id: skill.id,
    description: skill.description,
    vendor: github ? loaded.repo.split('/')[0] : 'local folder',
    license: { name: skill.license, url: github && skill.license ? `https://github.com/${loaded.repo}/tree/${loaded.commit}` : '', note: licenseName ? '' : 'No license file found' },
    needsAcceptance: true,
    reviewed: null,
    companions: [],
    requires: null,
    onlyFor: null,
    origin: github
      ? { type: 'github', repo: loaded.repo, ref: loaded.ref, commit: loaded.commit, path: skill.path }
      : { type: 'local', dir: loaded.dir, path: skill.path },
    hashes: Object.fromEntries(Object.entries(skill.files).map(([name, data]) => [name, hashBytes(data)])),
    scripts: skill.scripts,
    hiddenText: skill.hiddenText,
    load: async () => skill.files,
  };
}

/**
 * @summary Detects the technologies a project uses from well-known files, looking one folder deep.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function detectStacks(projectRoot) {
  // Ref: SPEC-004 [BR-08]
  const stacks = new Set();
  const skip = /^(\.|node_modules$|Library$|Temp$|obj$|bin$|dist$|build$)/;
  const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };
  const folders = [projectRoot, ...safeList(projectRoot).filter((name) => !skip.test(name)).map((name) => join(projectRoot, name)).filter(isDir)];
  for (const folder of folders) {
    const names = safeList(folder);
    const has = (pattern) => names.some((name) => pattern.test(name));
    if (existsSync(join(folder, 'ProjectSettings', 'ProjectVersion.txt'))) stacks.add('unity');
    if (has(/\.(csproj|slnx?|fsproj)$/i)) stacks.add('dotnet');
    if (has(/^(pyproject\.toml|requirements.*\.txt|setup\.py|Pipfile)$/)) stacks.add('python');
    if (has(/\.tf$/)) stacks.add('terraform');
    if (has(/^(Dockerfile|docker-compose\.ya?ml|compose\.ya?ml|Chart\.yaml|kustomization\.yaml)$/)) stacks.add('containers');
    if (has(/^index\.html$/)) stacks.add('web');
    if (has(/^firebase\.json$/)) stacks.add('firebase');
    if (has(/^AndroidManifest\.xml$/) || /com\.android\.application/.test(readIf(folder, ['build.gradle', 'build.gradle.kts']))) stacks.add('android');
    if (existsSync(join(folder, 'supabase', 'config.toml'))) stacks.add('supabase');
    if (/"manifest_version"\s*:/.test(readIf(folder, ['manifest.json']))) stacks.add('extension');
    for (const dependency of npmDependencies(folder)) {
      for (const [stack, pattern] of Object.entries(NPM_STACKS)) if (pattern.test(dependency)) stacks.add(stack);
    }
  }
  // Unity generates its own .csproj and .sln files, so they do not mean a separate .NET project.
  if (stacks.has('unity')) stacks.delete('dotnet');
  return [...stacks];
}

/**
 * @summary Picks at most five candidates for the detected stacks, balancing them, and always leaves room for the guide.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function suggestSkills(candidates, stacks, installedIds = []) {
  // Ref: SPEC-004 [BR-08]
  const free = candidates.filter((item) => item.suggested && !installedIds.includes(item.id));
  const groups = stacks.map((stack) => free.filter((item) => item.stacks.includes(stack)));
  const guide = free.filter((item) => item.id === 'sped-guide');
  const picked = [];
  for (let row = 0; groups.some((group) => group[row]); row += 1) {
    for (const group of groups) if (group[row] && !picked.includes(group[row])) picked.push(group[row]);
  }
  return [...picked.slice(0, MAX_SUGGESTIONS - guide.length), ...guide];
}

/**
 * @summary Tells whether a candidate may be offered in a project with the given stacks.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function isAllowedFor(candidate, stacks) {
  // Ref: SPEC-004 [NR-04]
  return !candidate.onlyFor || stacks.includes(candidate.onlyFor);
}

/**
 * @summary Lists the targets whose tool already has this skill installed for the whole user account.
 * @pure false
 * @side-effect Disk
 * @sensitive false
 */
export function findGlobalCopies(id, targets, home = homedir()) {
  // Ref: SPEC-004 [BR-13]
  return targets.filter((target) => existsSync(join(home, `.${target}`, 'skills', id, 'SKILL.md')));
}

function npmDependencies(folder) {
  try {
    const pkg = JSON.parse(readIf(folder, ['package.json']) || '{}');
    return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  } catch {
    return []; // A broken package.json only means that no stack can be read from it.
  }
}

function readIf(folder, names) {
  return names.map((name) => join(folder, name)).filter((path) => existsSync(path) && statSync(path).isFile())
    .map((path) => readFileSync(path, 'utf8')).join('\n');
}

function safeList(folder) {
  try {
    return readdirSync(folder);
  } catch {
    return []; // Folders without read permission cannot help detection.
  }
}
