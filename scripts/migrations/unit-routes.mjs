// The published placeholder names the unit in the same path position.
// Never transform the new candidate or any historical permissions, bytes or source URLs.
const legacyParameter = 'scopeId';
export function migratedContract(previous, pluginId) {
  const copy = structuredClone(previous);
  const oldPrefix = '/api/v1/plugins/' + pluginId + '/:' + legacyParameter + '/';
  const controls = (copy.operatorConsole?.controls ?? []).flatMap(control => control.ui ? [control.ui] : []);
  for (const panel of [...(copy.operatorConsole?.panels ?? []), ...controls]) {
    const endpoints = panel.builderEndpoints ?? {};
    for (const [key, url] of Object.entries(endpoints)) {
      if (typeof url === 'string' && url.startsWith(oldPrefix)) {
        endpoints[key] = '/api/v1/plugins/' + pluginId + '/:unitId/' + url.slice(oldPrefix.length);
      }
    }
  }
  return copy;
}

export function containsLegacyIdentity(value) {
  return JSON.stringify(value).toLowerCase().includes(legacyParameter.toLowerCase());
}
