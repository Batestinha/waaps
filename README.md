# WAAPS

Plugin Store for WAAP

```text
https://batestinha.github.io/waaps/index.json
```

WAAPS is static metadata. It cannot install, trust, enable, configure, or update a bot remotely. Bot owners select plugins in their own operator console. An owner-authorized update controller may advance installed versions only through validated immutable releases. WAAPS metadata alone never grants installation, trust or deployment authority.

Earlier installations can still read [the original index](https://batestinha.github.io/wabs/index.json). The account Pages workflow mirrors successful releases. After publication, run `node scripts/verify-pages.mjs` to compare both indexes and withdrawal lists with the release.

## Repository Layout

- `plugins/`: one plugin entry per file.
- `schemas/`: JSON Schema documents for plugin entries and the generated index.
- `scripts/build-index.mjs`: validates plugin entries and writes `index.json`.
- `index.json`: generated index served by GitHub Pages.
- `withdrawals.json`: approved withdrawals of published versions (append-only; see below).
- `.github/workflows/validate.yml`: validates pull requests.
- `.github/workflows/pages.yml`: publishes `index.json` and supporting docs to GitHub Pages.

## Validate a package offline

New releases use SDK and Core API 0.4.0 or later. Use `profileId` for a
settings target and `unitId` for data and operations. Published versions
retain their original metadata and checksums.

After installing dependencies, run
`node scripts/check-packages.mjs path/to/wa-plugin.json` with one or more
extracted manifests for plugins already in the store. This checks the
candidate metadata against the entry schema and publication rules without
loading plugin code. Separately verify archive checksums, SDK provenance
and compatibility in WAAP before installation.

## Add A Plugin

1. Package your plugin with a valid `wa-plugin.json` (`"schemaVersion": 2`), which declares the plugin's title (`name`) and `author`. WAAP refuses packages that don't.
2. Publish a release asset, usually a `.tgz` archive.
3. Add `plugins/<pluginId>.json` using the schema in `schemas/plugin-entry.schema.json`. Copy `name` and `author` exactly from the newest package's `wa-plugin.json`.
4. Run:

```bash
npm ci --ignore-scripts
npm run build
npm run check
```

5. Open a pull request. Validate the generated index against WAAP’s own schema with `scripts/check-with-waap.ts` from a trusted platform checkout. The public workflow runs this step when the platform source is public. One invalid version can prevent all installs and updates.

See [docs/submitting-plugins.md](docs/submitting-plugins.md) for review requirements.

## Withdraw A Published Version

Published versions never change. Fix a mistake by publishing a new version. Withdraw a version only when it must not be offered at all: it can't be installed, it breaks WAAPS, or it's unsafe.

1. Publish the replacement version first, when there is one.
2. In one pull request:
   - remove the version from its `plugins/*.json` file (or the whole file, when every version is withdrawn);
   - append a record to `withdrawals.json`:

   ```json
   {
     "pluginId": "official.example",
     "version": "0.1.0",
     "checksumSha256": "<the withdrawn archive's SHA-256, as published>",
     "replacementVersion": "0.1.1",
     "reason": "Why it can't stay, in a sentence or two.",
     "withdrawnAt": "2026-11-22T02:30:00Z",
     "approvedBy": "<maintainer>",
     "approval": "https://github.com/Batestinha/waaps/pull/<this PR>"
   }
   ```

3. Explain the withdrawal in the pull request. A maintainer approves it by adding the `withdrawal-approved` label; CI refuses any change to `withdrawals.json` without it.

The rules CI enforces:

- **Exact bytes.** A version may leave the index only when a record names its exact checksum. Nothing else about a published version may change.
- **Append-only records.** Earlier records can't be edited, reordered or removed.
- **Burned version numbers.** A withdrawn number can never be published again, with any content.
- **Archives stay.** The release asset stays where it was published. Installations that already hold those bytes keep them; WAAP only stops offering the version.

`withdrawals.json` is published next to `index.json`.

## Local Commands

```bash
npm ci --ignore-scripts
npm run build
npm run check
```

`npm run build` regenerates `index.json`. `npm run check` validates entries and fails if `index.json` is stale.

For new versions with console extensions, declare `purpose` on every referenced panel and set the minimum Core API to 0.4.0 or newer. Use `configuration` for panels that edit settings or persistent permissions, including panels that also offer one-off actions. Use `task` for operational work. Check that the plugin workspace exposes each setting without opening a chat. Existing versions keep their published declarations.

The JSON schema includes repository links, unit clocks, console operations, configuration effects, service contracts, plugin databases and operator-owned migrations. Validation also checks ownership and authorization across declarations. It preserves published metadata without adding defaults or rewriting versions.

New plugin versions declare `memberSubscriptions`, using an empty array when there are no member offers. Each offer names an owned service and label, a local ID, and its binding. Internal offers declare their choices and implement `read` and `set`. External offers implement `read` and direct members to the provider’s authenticated management page. WAAP discovers these offers for the private `/subscriptions` menu.

Published versions are immutable. Release validation compares the candidate index with the previous published index using `npm run check -- --previous <previous-index.json>`; corrections require a new version. WAAPS distributes AI Assistant for compatible WAAP releases. Each standalone plugin publishes its source and release archives in its own repository. WAAPS lists packages after validation and publication.

Packages are ordinary HTTPS archives with a required SHA-256 checksum. Publishing,
installation, and runtime loading do not use signing keys or signatures. Publish
the exact CI-built archive as an immutable release asset, include its SHA-256 in
the WAAPS entry, and run `npm test`, `npm run build`, and the previous-index
immutability check. Existing archive URLs, checksums, and plugin contracts are
preserved when retiring the old signing metadata.

### Plugin language sources

Publish the source-language text in the runtime manifest’s `defaultMessages`. WAAP distributes target wording in its language packs. During release validation, pass a JSON projection of `pluginId`, `messageNamespace`, `descriptionKey`, `defaultMessages` and the package’s `operatorConsole.controls` declarations from the built package to `npm run check:language-source -- source.json`. The validator also accepts standard input. The SDK parser checks conditional syntax and verifies the variables used by each declared message. Empty optional template lines are supported.

## Plugins without groups

For WAAP Core API 0.4.0 and later, a plugin may run entirely outside a
group. Declare `kind: "bot"` in the package and runtime manifests. Include
the same `execution` declaration there and in the WAAPS version metadata.

```json
{
  "sdkVersion": "0.4.0",
  "coreApiRange": "^0.4.0",
  "execution": { "version": 1, "environments": ["self"] },
  "cancellation": { "workflows": [] },
  "dependencies": [],
  "integrations": [],
  "memberSubscriptions": []
}
```

Choose only the environments the plugin handles. The available values are
`self`, `private`, `group`, `community`, `background`, `console` and `integration`.
Existing packages keep their original manifests. Publish a new immutable
version when adding the contract. The SDK's BotExecutionContext supplies
the authorised bot, unit, profile and optional interaction.

## Retired plugin identities

Install Event Manager as `official.unit-events`. It has its own data store. Existing event data requires a separate migration.

Install the successor shown below. Existing data and historical service names
are handled by WAAP's migration adapters. The former IDs cannot be reused.

| Former official plugin ID | Current official plugin ID |
| --- | --- |
| community-admin | admin-assistant |
| community-governance | community-governor |
| community-permanent-member-tag | sticky-member-tags |
| community-subgroups | admin-assistant |
| moderation | admin-assistant |
| send-group-history | archive-courier |
| workspace-calendar | calendar |
| workspace-connector | integration-manager |
