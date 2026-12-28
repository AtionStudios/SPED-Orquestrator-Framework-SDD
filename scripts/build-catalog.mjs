// Maintainer tool: rebuilds catalog/catalog.json from catalog/sources.json at the pinned commits.
// Usage: node scripts/build-catalog.mjs. Downloads and hashes files; never runs anything from them.

import { readFileSync, writeFileSync } from 'node:fs';
import { CATALOG_PATH } from '../src/catalog.mjs';
import { hashBytes, loadOrigin } from '../src/skill-source.mjs';

const SOURCES_PATH = new URL('../catalog/sources.json', import.meta.url);

async function buildSource(source, reviews) {
  // Ref: SPEC-004 [BR-04] [BR-05]
  const loaded = await loadOrigin({ type: 'github', repo: source.repo, refAndPath: source.commit });
  const byPath = new Map(loaded.skills.map((skill) => [skill.path, skill]));
  let licenseFile = null;
  const skills = source.skills.map((entry) => {
    const options = typeof entry === 'string' ? { path: entry } : entry;
    const path = `${source.base}${options.path}`;
    const skill = byPath.get(path);
    if (!skill) throw new Error(`${source.repo}: ${path} not found.`);
    if (skill.problem) throw new Error(`${source.repo}: ${path} ${skill.problem}.`);
    if (skill.hiddenText.length > 0) throw new Error(`${path} has hidden characters: ${skill.hiddenText.join(', ')}.`);

    const hashes = Object.fromEntries(Object.entries(skill.files).map(([name, data]) => [name, hashBytes(data)]));
    const ownLicense = skill.licenseOwned;
    if (!ownLicense) {
      if (!skill.licensePath) throw new Error(`${path} has no license file.`);
      licenseFile = { path: skill.licensePath, sha256: hashes.LICENSE };
      delete hashes.LICENSE;
    }
    const text = skill.files['SKILL.md'].toString('utf8');
    const review = reviews[skill.id];
    return {
      id: skill.id,
      description: skill.description,
      area: options.area || source.area,
      stacks: options.stacks || source.stacks,
      ...(options.suggested || source.suggested?.includes?.(skill.id) ? { suggested: true } : {}),
      ...(source.requires ? { requires: source.requires } : {}),
      mentions: [...new Set([...text.matchAll(/`([a-z0-9-]+)`/g)].map((match) => match[1]))],
      source: source.repo,
      path,
      ...(ownLicense ? { ownLicense: true } : {}),
      // A review is valid only for the commit that was read.
      ...(review?.commit === source.commit ? { reviewed: { date: review.date, by: review.by } } : {}),
      files: hashes,
    };
  });
  const license = { url: `https://github.com/${source.repo}/blob/${source.commit}/${licenseFile?.path || `${skills[0].path}/LICENSE.txt`}`, ...source.license };
  return [{ repo: source.repo, commit: source.commit, vendor: source.vendor, license, licenseFile, ...(source.onlyFor ? { onlyFor: source.onlyFor } : {}) }, skills];
}

const { sources, reviews } = JSON.parse(readFileSync(SOURCES_PATH, 'utf8'));
const built = await Promise.all(sources.map((source) => buildSource(source, reviews)));
const skills = built.flatMap(([, items]) => items);
const ids = new Set(skills.map((skill) => skill.id));
if (ids.size !== skills.length) throw new Error('Two catalog skills have the same id.');
for (const skill of skills) {
  // Skills name the ones they rely on, so the CLI can tell the user when a pair is missing.
  const companions = skill.mentions.filter((id) => id !== skill.id && ids.has(id));
  delete skill.mentions;
  if (companions.length > 0) skill.companions = companions;
}
const catalog = { schemaVersion: 1, sources: Object.fromEntries(built.map(([source]) => [source.repo, source])), skills };
writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 1)}\n`);
console.log(`[OK] ${skills.length} skills from ${built.length} sources, ${skills.filter((skill) => skill.reviewed).length} fully reviewed.`);
