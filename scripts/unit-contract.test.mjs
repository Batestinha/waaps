import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUnitContract } from './unit-contract.mjs';
import { assertPublishedVersionsUnchanged } from './immutable-versions.mjs';

const candidate = { version: '1.2.0', sdkVersion: '0.3.116', coreApiRange: '^0.3.105' };
test('accept transition builds and refuse missing, older and incompatible claims', () => {
  validateUnitContract('example', candidate, true);
  for (const fields of [{sdkVersion: undefined}, {sdkVersion:'0.3.115'}, {coreApiRange:'*'}, {coreApiRange:'^0.3.104'}]) {
    assert.throws(() => validateUnitContract('example', {...candidate, ...fields}, true));
  }
});
test('historical archive checksums remain immutable', () => {
  const index = checksumSha256 => ({ schemaVersion: 1, plugins: [{ pluginId:'example', versions:[{...candidate, checksumSha256}] }] });
  assert.throws(() => assertPublishedVersionsUnchanged(index('a'),index('b')));
});
