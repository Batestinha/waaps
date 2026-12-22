import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { validatePublication, projectIndexVersion, validateMemberSubscriptions, validatePluginRelationships, validateVersionMetadata } from './plugin-metadata.mjs';
import { checkLanguageSource } from './check-language-source.mjs';
import { validateEntrySchema } from './entry-schema.mjs';
import { assertPublishedVersionsUnchanged } from './immutable-versions.mjs';

test('member subscriptions require explicit declarations on new releases and owned matching handlers', () => {
  const plugin = 'example.garden';
  const offer = { id: 'calendar', labelKey: plugin + '.calendar', kind: 'external', scope: 'community', serviceId: plugin + '.calendar.v1' };
  const manifest = { version: '1.0.0', memberSubscriptions: [offer],
    services: [{ serviceId: offer.serviceId, methods: [{ name: 'read', access: 'read' }] }] };
  validateMemberSubscriptions(plugin, {});
  assert.throws(() => validateMemberSubscriptions(plugin, {}, { required: true }));
  validateMemberSubscriptions(plugin, { memberSubscriptions: [] }, { required: true });
  validateMemberSubscriptions(plugin, manifest, { required: true });
  for (const patch of [{ services: [] }, { memberSubscriptions: [offer, offer] },
    { memberSubscriptions: [{ ...offer, labelKey: 'someone.else' }] }]) {
    assert.throws(() => validateMemberSubscriptions(plugin, { ...manifest, ...patch }));
  }
});

test('AI task IDs are unique per plugin and descriptions belong to its message namespace', () => {
  const pluginId = 'example.garden';
  const task = { id: 'summarize', operation: 'text', requirement: 'optional', tier: 'balanced', descriptionKey: 'example.garden.summary' };
  validateVersionMetadata(pluginId, { aiTasks: [task] });
  assert.throws(() => validateVersionMetadata(pluginId, { aiTasks: [task, task] }), /unique|Duplicate/);
  assert.throws(() => validateVersionMetadata(pluginId, { aiTasks: [{ ...task, descriptionKey: 'other.plugin.summary' }] }), /belong/);
});

test('registry and publisher require a compatible host for declared reasoning floors', () => {
  const pluginId = 'example.garden';
  const descriptionKey = pluginId + '.summary';
  const task = { id: 'summarize', descriptionKey, operation: 'text', requirement: 'required', tier: 'balanced' };
  const manifest = { pluginId, messageNamespace: pluginId, descriptionKey, defaultMessages: { [descriptionKey]: 'Summarize' } };
  for (const validate of [m => validateVersionMetadata(pluginId, m), checkLanguageSource]) {
    const aiTasks = [{ ...task, reasoning: { minimum: 'medium', preferred: 'high' } }];
    validate({ ...manifest, aiTasks, coreApiRange: '^0.3.60' });
    for (const coreApiRange of [undefined, '*', '>=0.3.59']) {
      assert.throws(() => validate({ ...manifest, aiTasks, coreApiRange }), /minimum Core API/);
    }
    assert.throws(() => validate({ ...manifest, coreApiRange: '^0.3.60',
      aiTasks: [{ ...task, reasoning: { minimum: 'high', preferred: 'low' } }] }), /must meet the minimum/);
  }
});

function fixture() {
  return { consoleOperations: [{ operationId: 'fixture.garden.prepare', access: 'mutation', authorization: 'operator', description: 'Prepare garden' }],
    externalActions: [{ actionId: 'fixture.garden.refresh', access: 'mutation', scope: 'account' }],
    configuration: { scopeEnabledOperationId: 'fixture.garden.prepare', changedActionId: 'fixture.garden.refresh',
      permissionDeclarations: [{ arrayPath: 'beds', prefix: 'garden.plant.', valuePaths: ['id'] }] },
    scopeClock: { timezoneConfigPaths: ['timezone'] } };
}

test('accepts every published version without rewriting its metadata', async () => {
  for (const name of await readdir(new URL('../plugins/', import.meta.url))) {
    if (!name.endsWith('.json')) continue;
    const plugin = JSON.parse(await readFile(new URL(`../plugins/${name}`, import.meta.url), 'utf8'));
    validateEntrySchema(plugin, name);
    for (const version of plugin.versions) {
      const before = JSON.stringify(version);
      validateVersionMetadata(plugin.pluginId, version);
      assert.equal(JSON.stringify(version), before);
    }
  }
});

test('requires both relationship arrays for new releases and preserves historical versions', () => {
  const plugin = 'fixture.garden';
  const missing = { version: '1.0.0' };
  const declared = { ...missing, dependencies: [], integrations: [
    { pluginId: 'fixture.weather', versionRange: '^1.0.0', description: 'Adds forecasts to watering reminders.' }
  ] };
  assert.doesNotThrow(() => validatePluginRelationships(plugin, missing));
  assert.throws(() => validatePluginRelationships(plugin, missing, { required: true }), /must declare/);
  assert.doesNotThrow(() => validatePluginRelationships(plugin, declared, { required: true }));
  assert.throws(() => validatePluginRelationships(plugin, { ...declared, dependencies: declared.integrations }), /duplicate/);
});

test('requires owned, declared operator mutations for configuration and scope enablement', () => {
  assert.doesNotThrow(() => validateVersionMetadata('fixture.garden', fixture()));
  for (const change of [
    value => { value.consoleOperations[0].operationId = 'other.plugin.prepare'; },
    value => { value.consoleOperations.push(value.consoleOperations[0]); },
    value => { value.configuration.scopeEnabledOperationId = 'fixture.garden.unknown'; },
    value => { value.consoleOperations[0].authorization = 'resource-token'; },
    value => { value.consoleOperations[0].access = 'read'; },
    value => { value.configuration.changedActionId = 'other.plugin.refresh'; },
    value => { value.externalActions[0].scope = 'scope'; },
    value => { value.externalActions[0].access = 'read'; }
  ]) {
    const value = fixture(); change(value);
    assert.throws(() => validateVersionMetadata('fixture.garden', value));
  }
});

test('preserves generic crew collection and validates operator tools with their owned reads', () => {
  const pluginId = 'example.garden';
  const version = {
    version: '1.0.0', coreApiRange: '^0.3.84', source: { kind: 'archive', uri: 'https://example.test/garden.tgz' },
    checksumSha256: 'a'.repeat(64), crewCollection: true,
    consoleOperations: [{ operationId: `${pluginId}.readWork`, access: 'read', authorization: 'operator', description: 'Read garden work' }],
    operatorConsole: {
      panels: [{ id: 'plants' }],
      tools: [{ id: 'garden', label: 'Garden', targets: ['account', 'group'], panelIds: ['plants'] }],
      workQueues: [{ id: 'watering', label: 'Watering', stateOperation: 'readWork', toolId: 'garden' }],
      historicalRelationships: [{ id: 'previousBed', label: 'Previous bed', stateOperation: 'readWork' }]
    }
  };
  const entry = { pluginId, name: 'Garden', author: { name: 'Garden maintainers' }, description: 'Manage a garden.', trust: 'local-dev', versions: [version] };
  const before = structuredClone(entry);
  validateEntrySchema(entry);
  validateVersionMetadata(pluginId, version);
  assert.deepEqual(entry, before);
  for (const edit of [
    row => { row.crewCollection = 'true'; },
    row => { row.operatorConsole.tools[0].targets.push('group'); },
    row => { row.operatorConsole.tools[0].targets = ['unknown']; },
    row => { row.operatorConsole.tools[0].panelIds = ['missing']; },
    row => { row.operatorConsole.workQueues[0].toolId = 'missing'; },
    row => { row.operatorConsole.historicalRelationships[0].stateOperation = 'other'; },
    row => { row.consoleOperations[0].access = 'mutation'; }
  ]) {
    const invalid = structuredClone(entry);
    edit(invalid.versions[0]);
    assert.throws(() => { validateEntrySchema(invalid); validateVersionMetadata(pluginId, invalid.versions[0]); });
  }
});

test('projects contextual console metadata without changing prior versions or losing the immutable declarations', () => {
  const previous = { version: '0.1.0', coreApiRange: '^0.3.83', operatorConsole: { panels: [{ id: 'plants' }] },
    source: { kind: 'archive', uri: 'https://example.test/garden-0.1.0.tgz' }, checksumSha256: 'a'.repeat(64) };
  const contributions = {
    tools: [{ id: 'garden', label: 'Garden', targets: ['account'], panelIds: ['plants'] }],
    workQueues: [{ id: 'watering', label: 'Watering', stateOperation: 'readWork', toolId: 'garden' }],
    historicalRelationships: [{ id: 'previousBed', label: 'Previous bed', stateOperation: 'readWork' }]
  };
  const canonical = { ...previous, version: '0.1.1', coreApiRange: '^0.3.84', crewCollection: true,
    operatorConsole: { ...previous.operatorConsole, ...contributions } };
  const before = structuredClone(canonical);
  assert.equal(projectIndexVersion(previous), previous);
  const projected = projectIndexVersion(canonical);
  assert.deepEqual(projected, { ...canonical, operatorConsole: previous.operatorConsole, operatorConsoleContributions: contributions });
  assert.deepEqual(canonical, before);
  const plugin = { pluginId: 'example.garden', name: 'Garden', author: { name: 'Garden maintainers' }, description: 'Manage a garden.', trust: 'local-dev' };
  const index = version => ({ schemaVersion: 1, plugins: [{ ...plugin, versions: [previous, version] }] });
  validateEntrySchema(index(projected).plugins[0]);
  assert.doesNotThrow(() => assertPublishedVersionsUnchanged(index(projected), index(projectIndexVersion(canonical))));
  const modified = structuredClone(canonical);
  modified.operatorConsole.tools[0].targets.push('group');
  assert.throws(() => assertPublishedVersionsUnchanged(index(projected), index(projectIndexVersion(modified))), /Published version was removed or changed/);
  for (const reference of ['chatPanels', 'chatSettings']) {
    const linked = structuredClone(canonical);
    const slots = [{ id: 'plants', toolId: 'garden' }];
    linked.operatorConsole[reference] = slots;
    const oldProjection = { ...projected, operatorConsole: { ...projected.operatorConsole, [reference]: slots } };
    assert.deepEqual(projectIndexVersion(linked), linked);
    assert.doesNotThrow(() => assertPublishedVersionsUnchanged(index(oldProjection), index(linked)));
    linked.operatorConsole.tools[0].label = 'Changed tool';
    assert.throws(() => assertPublishedVersionsUnchanged(index(oldProjection), index(linked)), /Published version was removed or changed/);
  }
});

test('rejects invalid derived defaults', () => {
  for (const path of ['../timezone', 'clock..timezone', '', 1]) {
    const value = fixture(); value.scopeClock.timezoneConfigPaths = [path];
    assert.throws(() => validateVersionMetadata('fixture.garden', value));
  }
});

test('accepts scoped roles and requires unique keys and declared, plugin-owned permissions', async () => {
  const entry = JSON.parse(await readFile(new URL('../plugins/official.weather.json', import.meta.url), 'utf8'));
  const role = { key: 'forecaster', labelKey: 'role.title', descriptionKey: 'role.description', permissions: ['plugin.weather.publish'] };
  const { version: release, coreApiRange, source, checksumSha256 } = entry.versions[0];
  const version = { version: release, coreApiRange, source, checksumSha256, requiredPermissions: [...role.permissions], roles: [role] };
  const validateShape = roles => validateEntrySchema({ ...entry, versions: [{ ...version, roles }] });
  assert.doesNotThrow(() => validateShape([role]));
  assert.throws(() => validateShape([{ ...role, permissions: [...role.permissions, ...role.permissions] }]));
  assert.throws(() => validateShape([{ ...role, descriptionKey: ' ' }]));
  assert.doesNotThrow(() => validateVersionMetadata('official.weather', version));
  assert.throws(() => validateVersionMetadata('official.weather', { ...version, roles: [role, role] }), /Duplicate/u);
  assert.throws(() => validateVersionMetadata('official.weather', { ...version, requiredPermissions: [] }), /owned and declared/u);
  assert.throws(() => validateVersionMetadata('official.other', version), /owned and declared/u);
  assert.throws(() => validateVersionMetadata('plugin.weather', version), /owned and declared/u);
  const vendorPermission = 'vendor.weather.publish';
  assert.doesNotThrow(() => validateVersionMetadata('vendor.weather', {
    requiredPermissions: [vendorPermission], roles: [{ ...role, permissions: [vendorPermission] }]
  }));
});


test('requires reachable settings text and rejects duplicate placements', () => {
  const value = { operatorConsole: { settings: { sections: [{ id: 'main', title: 'Main', controlIds: ['example.profile'] }] },
    controls: [{ id: 'example.profile', ui: { builderTextSlots: ['questions'] } },
      { id: 'example.messages', ui: { textDefinitions: [{ key: 'example.prompt', placement: {
        sectionId: 'main', controlId: 'example.profile', slotId: 'questions', groupId: 'questions', groupLabel: 'Questions' } }] } }] } };
  assert.doesNotThrow(() => validateVersionMetadata('example', value));
  for (const mutate of [
    row => { row.controls[1].ui.textDefinitions[0].placement.slotId = 'unknown'; },
    row => { row.controls[1].ui.textDefinitions[0].placement.sectionId = 'unknown'; },
    row => { delete row.controls[1].ui.textDefinitions[0].placement; },
    row => { row.settings.sections[0].controlIds.push('example.profile'); }
  ]) {
    const copy = structuredClone(value); mutate(copy.operatorConsole);
    assert.throws(() => validateVersionMetadata('example', copy));
  }
});

test('settings sections may name the page they share, as waap reads it', async () => {
  const entry = JSON.parse(await readFile(new URL('../plugins/official.community-governor.json', import.meta.url), 'utf8'));
  const version = structuredClone(entry.versions.at(-1));
  const withPage = page => {
    const copy = structuredClone(version);
    copy.operatorConsole.settings.sections = copy.operatorConsole.settings.sections.map(section => ({ ...section, page }));
    return () => validateEntrySchema({ ...entry, versions: [copy] });
  };
  assert.doesNotThrow(withPage('Joining'));
  assert.doesNotThrow(withPage('x'.repeat(60)));
  for (const page of ['', ' ', 'x'.repeat(61), 3]) assert.throws(withPage(page));
});

test('independent plugins declare environments without requiring a group or command', () => {
  const validate = (environments, coreApiRange = '^0.3.98') =>
    validateVersionMetadata('example.notes', { coreApiRange, cancellation: { workflows: [] }, execution: { version: 1, environments } });
  assert.throws(() => validateVersionMetadata('example.notes', {
    coreApiRange: '^0.3.98', execution: { version: 1, environments: ['self'] }
  }), /cancellation/);
  for (const environment of ['self', 'private', 'background', 'integration', 'console', 'group', 'community']) validate([environment]);
  for (const invalid of [[], ['private', 'private'], ['unknown']]) assert.throws(() => validate(invalid));
  assert.throws(() => validate(['background'], '^0.3.97'));
});

test('new extension panels declare purpose and keep the v1 index readable', () => {
  for (const key of ['extensions', 'tools']) {
    const version = { version: '1.0.0', coreApiRange: '^0.3.93', operatorConsole: {
      panels: [{ id: 'editor' }], [key]: [{ id: 'garden', label: 'Garden', targets: ['group'], panelIds: ['editor'] }]
    } };
    const check = () => validateVersionMetadata('example.garden', version, { publishing: true });
    validateVersionMetadata('example.garden', version);
    assert.throws(check, /purpose/);
    version.operatorConsole.panels[0].purpose = 'configuration';
    assert.throws(check, /minimum Core API/);
    version.coreApiRange = '^0.3.101';
    check();
    const projected = projectIndexVersion(version);
    assert.deepEqual(projected.operatorConsole.panels, [{ id: 'editor' }]);
    assert.deepEqual(projected.operatorConsoleContributions.panelPurposes, { editor: 'configuration' });
    const index = row => ({ schemaVersion: 1, plugins: [{ pluginId: 'example.garden', versions: [row] }] });
    assertPublishedVersionsUnchanged(index(version), index(projected));
    version.operatorConsole.panels[0].purpose = 'task';
    assert.throws(() => assertPublishedVersionsUnchanged(index(projected), index(version)), /changed/);
  }
});

test('installation configuration retains its own authorization', () => {
  const operation = { operationId: 'example.garden.read', description: 'Read', access: 'read', authorization: 'installation-operator' };
  const entry = { coreApiRange: '^0.3.101', consoleOperations: [operation], operatorConsole: {
    extensions: [{ id: 'access', label: 'Access', targets: ['installation'], panelIds: ['editor'] }],
    panels: [{ id: 'editor', purpose: 'configuration', builderId: 'generic.console-view.v1', stateOperation: 'read',
      builderEndpoints: { state: '/api/v1/plugins/example.garden/:scopeId/operations/read' } }]
  } };
  validateVersionMetadata('example.garden', entry, { publishing: true });
  entry.sdkVersion = '0.3.117';
  entry.operatorConsole.panels[0].builderEndpoints.state = '/api/v1/plugins/example.garden/:unitId/operations/read';
  validateVersionMetadata('example.garden', entry, { publishing: true });
  operation.authorization = 'operator';
  assert.throws(() => validateVersionMetadata('example.garden', entry), /installation-operator/);
});

test('publishing rejects unsupported and misplaced chat tasks', () => {
  for (const task of ['unknown', 'contact']) {
    assert.throws(() => validateVersionMetadata('example.garden', { operatorConsole: {
      chatPanels: [{ id: 'reports', title: 'Reports', targets: ['group'], placement: 'profile', task }]
    } }, { publishing: true }), /chat task/i);
  }
});

test('new versions declare unit data, profile settings and a supported SDK', () => {
  const pluginId = 'example.garden';
  const base = { version: '2.0.0', sdkVersion: '0.4.0', coreApiRange: '^0.4.0', dependencies: [], integrations: [],
    memberSubscriptions: [], unitClock: { timezoneConfigPaths: ['timezone'] },
    externalActions: [{ actionId: 'example.garden.refresh', access: 'mutation', binding: 'account' }],
    configuration: { changedActionId: 'example.garden.refresh', profileEnabledOperationId: 'example.garden.prepare' },
    consoleOperations: [{ operationId: 'example.garden.prepare', description: 'Prepare', access: 'mutation', authorization: 'operator' }] };
  validatePublication(pluginId, base);
  for (const patch of [
    { sdkVersion: undefined }, { sdkVersion: '0.3.117' }, { coreApiRange: '^0.3.101' }, { scopeClock: base.unitClock },
    { eventSubscriptions: ['group.scope.covered'] },
    { configuration: { scopeEnabledOperationId: 'example.garden.prepare' } },
    { externalActions: [{ ...base.externalActions[0], scope: 'account' }] },
    { operatorConsole: { panels: [{ builderEndpoints: { state: '/api/v1/plugins/example.garden/:scopeId/operations/edit' } }] } }
  ]) assert.throws(() => validatePublication(pluginId, { ...base, ...patch }));
});
