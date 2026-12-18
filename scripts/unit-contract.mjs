import { compareSemver } from '@waaps/plugin-sdk/semver';
import { containsLegacyIdentity } from './migrations/unit-routes.mjs';

export function validateUnitContract(pluginId, version, publishing) {
  const label = pluginId + '@' + version.version;
  if (containsLegacyIdentity(version)) throw new Error(label + ' uses a retired identity field');
  if (!publishing && version.sdkVersion === undefined) return;
  if (!/^\d+\.\d+\.\d+$/.test(version.sdkVersion ?? '') || compareSemver(version.sdkVersion, '0.3.116') < 0) {
    throw new Error(label + ' requires SDK 0.3.116 or newer');
  }
  const floor = version.coreApiRange?.replace(/^(?:>=|\^|~)/, '');
  if (!/^\d+\.\d+\.\d+$/.test(floor ?? '') || compareSemver(floor, '0.3.105') < 0) {
    throw new Error(label + ' requires Core API 0.3.105 or newer');
  }
}
