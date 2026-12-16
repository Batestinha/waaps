// Parses the built index.json with waap's own index schema, which is what every waap
// installation does before any plugin install or update. One refused version refuses the whole
// index, so CI must never publish an index waap rejects.
//   (cd waap && npx tsx ../scripts/check-with-waap.ts ../index.json)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pluginRegistryIndexSchema } from './src/platform/pluginRuntime/manager/pluginRegistryIndex';

const file = path.resolve(process.argv[2] ?? '../index.json');
const result = pluginRegistryIndexSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
if (!result.success) {
  console.error(`waap refuses ${file}; every plugin install and update would fail:`);
  for (const issue of result.error.issues.slice(0, 20)) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}
console.log(`waap accepts ${file}: ${result.data.plugins.length} plugins.`);
