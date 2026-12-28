# Skills and Catalog

`npm run check:repo` checks everything below that a machine can check.

## Limits

| Item | Limit |
| :--- | :--- |
| Core rule | 120 lines and 7000 bytes |
| `SKILL.md` | 150 lines |
| `description` | 1024 characters. Aim for much less: it is in the context of every session |

The frontmatter `name` must match the folder. The `sped-` prefix is reserved for skills in this repository.

## Changing the Core Rule or a Base Skill

Wording changes behavior, sometimes in a skill you did not touch. So:

1. Run the [behavior evals](../evals/README.md) **before** the change, at least the `gates` group. Add the `routing` group if you touch a `description` or the routing table.
2. Make the change.
3. Run the same evals with the same model, and put both results in the pull request.

Evals use your own model quota. If you cannot run them, say so in the pull request and a maintainer will.

If an agent broke a rule in real use, first add that prompt to `evals/cases.json`, and see it fail. Then fix the wording.

A **new base skill** needs a strong reason, because everyone pays for it. First try a section in an existing skill. If it is needed, add it to `BASE_SKILLS` in `src/config.mjs` and to the routing table in the core rule.

## Adding a SPED Original

1. Create `originals/sped-<name>/SKILL.md`, in English.
2. Write only what a capable model gets wrong without it. Leave out general knowledge and anything the core rule already says.
3. Register it in `ORIGINALS` in `src/catalog.mjs`, with its area and stacks.

## Adding a Vendor Skill

The catalog accepts only skills **published by the vendor of the technology**. Good third-party skills are still available to users through `sped add <url>`.

A skill must be official, maintained, clearly licensed, useful on its own, and free of instructions that conflict with SPED's approval flow.

1. Edit `catalog/sources.json`: repository, full commit hash, license, area, stacks, and skill paths. Copy an existing entry as a model.
2. Run `node scripts/build-catalog.mjs`. It downloads and hashes the files, and runs none of them. Never edit `catalog.json` by hand.
3. Read the diff of `catalog.json`.

### Reviewing a Vendor Skill

"Reviewed" means that someone read **every file**, scripts included, at that exact commit. Look for:

- commands that delete, upload, or change things without asking;
- instructions to ignore other rules, or to always run first;
- network access, credentials, or hidden text;
- scripts that do more than the skill says.

Then add an entry to `reviews` in `sources.json` with the commit, date, and reviewer, and rebuild. A review does not carry over when the commit changes. Most of the catalog still needs this, so it is a great first contribution: `npm run check:repo` shows how many are left.
