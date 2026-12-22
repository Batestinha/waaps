# Submitting Plugins

WAAPS accepts metadata by pull request. A WAAPS entry is advisory metadata only; each bot owner still decides whether to install, trust, configure, and enable a plugin locally.

## Required Review Points

- The plugin ID is stable and namespaced.
- `versions[].coreApiRange` is compatible with the platform core API.
- `versions[].source.uri` uses HTTPS for remote packages.
- `checksumSha256` is provided for archive packages.
- Dangerous actions, required permissions, bot capabilities, jobs, events, and dependencies are declared.
- The package contains a safe `wa-plugin.json` manifest matching the WAAPS metadata.
- The plugin declares its own title and author: its newest `wa-plugin.json` uses `"schemaVersion": 2` with `name` (a human-readable title of at most 80 characters, never the plugin ID) and `author` (`name`, optional `https://` `url`). The entry's `name` and `author` copy that declaration exactly. WAAP shows only what the plugin declares and refuses packages without it; `npm run check` rejects entries without both.
- Copy `dependencies` and `integrations` from `wa-plugin.json` into each new version entry. Declare both as arrays and use `[]` for an empty list. A dependency declares `pluginId` and `versionRange` for a plugin the package needs. An integration also declares a short `description` of what the peer enables. WAAP shows these under **Requires** and **Supports**, respectively.
- Declare `sdkVersion` and use a `coreApiRange` requiring WAAP Core API 0.4.0 or later.
- The plugin docs explain what data is stored and what network access is used.
- Console operations declare their access and authorization. Resource-token operations are read-only; configuration and profile-enablement effects name an owned, declared mutation.
- `unitClock` declares derived timezone paths and any group timezone provider. Preserve database and operator-migration declarations in the WAAPS entry.

When a package declares a role with `humanOnly: true`, publish the role key in the version's `humanOnlyRoles` list. The registry `roles` entries keep their existing shape so older hosts can still read the entire index. New hosts reconstruct the full role declaration at the registry boundary.

Declare contextual tools, work queues, and historical relationships under `operatorConsole` in package manifests and WAAPS entries. The generated v1 index places those declarations in the version's `operatorConsoleContributions` field so older WAAP hosts can read the index. WAAP reads the full declarations from each installed archive.

## Entry Example

```json
{
  "pluginId": "community.example-tools",
  "name": "Example Tools",
  "description": "Example plugin metadata for WAAPS submissions.",
  "author": {
    "name": "Example Maintainers",
    "url": "https://github.com/example"
  },
  "trust": "verified",
  "homepageUrl": "https://github.com/example/example-tools",
  "docsUrl": "https://github.com/example/example-tools#readme",
  "license": "MIT",
  "tags": ["example"],
  "versions": [
    {
      "version": "1.0.0",
      "sdkVersion": "0.4.0",
      "coreApiRange": "^0.4.0",
      "source": {
        "kind": "archive",
        "uri": "https://github.com/example/example-tools/releases/download/v1.0.0/plugin.tgz"
      },
      "checksumSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "commands": ["/example status"],
      "eventSubscriptions": [],
      "requiredPermissions": [],
      "requiredBotCapabilities": [],
      "dangerousActions": [],
      "backgroundJobs": [],
      "dependencies": [],
      "integrations": [],
      "memberSubscriptions": []
    }
  ]
}
```
