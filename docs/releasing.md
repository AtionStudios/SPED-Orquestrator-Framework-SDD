# Releasing

For maintainers. Releases are built only by GitHub Actions, never from a local machine.

## Versions

`YY.WW.N`: two-digit year, ISO week without a leading zero, and release number in that week. Example: `26.52.1`.

| Channel | Tag | Result |
| :--- | :--- | :--- |
| Production | `v26.52.1` | GitHub Release, npm `latest` |
| Beta | `v26.52.1-beta.1` | GitHub prerelease, npm `beta` |
| Nightly | none: daily, if there were commits | Rolling `nightly` prerelease, npm `nightly` |

`npx github:...` installs from the `main` branch, so **what reaches `main` reaches users**, with or without a tag. To install a given release, add its tag: `npx github:AtionStudios/SPED-Orquestrator-Framework-SDD#v26.52.1`.

## Publishing a Version

1. Check that CI is green on `main`.
2. Set `version` in `package.json`, and the same `metadata.version` in the skills that changed.
3. In `CHANGELOG.md`, move **Unreleased** to the new version, with the date.
4. Commit, then tag that commit:

   ```bash
   git tag v26.52.2
   git push origin main v26.52.2
   ```

The release stops if the tag and `package.json` differ, or if any test or size check fails. Otherwise, it publishes the `.zip`, the `.tar.gz`, and `SHA256SUMS.txt`.

## Enabling npm

npm is off by default. To turn it on, set the repository variable `ENABLE_NPM_PUBLISH` to `true` and add the secret `NPM_TOKEN`.
