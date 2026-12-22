// Offline preflight for plugin maintainers. Pass wa-plugin.json paths from
// candidate packages. No code from the packages is loaded or executed.
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { validateEntrySchema } from './entry-schema.mjs';
import { validatePublication } from './plugin-metadata.mjs';

const paths = process.argv.slice(2);
if (!paths.length) throw new Error('Provide at least one wa-plugin.json path');
const index = JSON.parse(readFileSync(new URL('../index.json', import.meta.url), 'utf8'));
for (const path of paths) {
  const { schemaVersion, pluginId, name, author, description, kind, entrypoint, messageNamespace, ...contract } =
    JSON.parse(readFileSync(path, 'utf8'));
  const entry = index.plugins.find(plugin => plugin.pluginId === pluginId);
  if (!entry) throw new Error('Unknown store plugin ' + pluginId);
  // Archive hosting and checksum verification are separate publication gates.
  const version = { ...contract, source: { kind: 'directory', uri: pathToFileURL(dirname(path)).href } };
  validateEntrySchema({ ...entry, name, author, description, versions: [version] }, path);
  validatePublication(pluginId, version);
  console.log(pluginId, version.version, 'accepted');
}
