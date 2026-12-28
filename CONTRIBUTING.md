# Contributing to SPED

Thank you for helping. Issues and pull requests in English reach more people, but Portuguese is welcome too.

## Where to Start

| You want to | Do this |
| :--- | :--- |
| Report a bug | Open an issue with the command, its output, your OS, and `node --version` |
| Report an agent that ignored a rule | Open an issue with the prompt, the tool, the model, and what it did |
| Report a vulnerability | Follow [SECURITY.md](./SECURITY.md). Do not open a public issue |
| Fix something small | Send a pull request |
| Change a rule, a skill, or CLI behavior | Open an issue first, so we agree on the idea before you write it |
| Review a catalog skill | See [Reviewing a vendor skill](./docs/skills-and-catalog.md#reviewing-a-vendor-skill) |

## Set Up

You need Git and Node.js 20 or later. There is nothing to install or build.

```bash
git clone https://github.com/AtionStudios/SPED-Orquestrator-Framework-SDD.git
cd SPED-Orquestrator-Framework-SDD
npm test
```

To try your changes, run your copy inside a **test project**:

```bash
node /path/to/SPED-Orquestrator-Framework-SDD/bin/sped.mjs
```

## Before You Send

```bash
npm test
npm run check:repo
```

- [ ] A bug fix has a test that fails without it.
- [ ] A change to a rule or skill has [eval results](./docs/skills-and-catalog.md#changing-the-core-rule-or-a-base-skill) from before and after.
- [ ] There are no new dependencies.
- [ ] What users will notice is under **Unreleased** in `CHANGELOG.md`.
- [ ] The pull request says **why**, not only what.

CI runs the same checks on Windows and Ubuntu.

## Learn the Code

[Architecture](./docs/architecture.md) has the module map and the rules the code must keep. The other guides are in the [docs folder](./docs/README.md).

By contributing, you agree that your work is published under the [MIT license](./LICENSE).
