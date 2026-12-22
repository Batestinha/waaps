import assert from 'node:assert/strict';
import { validatePluginAiTasks } from '@waaps/plugin-sdk/ai';
import { chatPanelSchema, chatSettingsSectionSchema, consoleExtensionId, validateConsolePanelPurposes, operatorConsoleQueueSchema, operatorConsoleRelationshipSchema, operatorConsoleToolSchema } from '@waaps/plugin-sdk/operator-console-tools';

const operationId = /^[a-z][a-z0-9-]*(?:\.[A-Za-z][A-Za-z0-9-]*)+$/u;
const configPath = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/u;
const pluginIdPattern = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/u;
const versionRangePattern = /^(?:\*|(?:\^|~|>=)?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/u;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function projectIndexVersion(version) {
  if (!version.operatorConsole) return version;
  // Older cores parse all versions before selecting a compatible archive and
  // reject unknown keys inside panels. Keep purposes alongside the v1 projection.
  const purposes = Object.fromEntries((version.operatorConsole.panels ?? [])
    .filter(panel => panel.purpose !== undefined).map(panel => [panel.id, panel.purpose]));
  if (Object.keys(purposes).length) {
    const panels = version.operatorConsole.panels.map(({ purpose, ...panel }) => panel);
    const projected = projectIndexVersion({ ...version, operatorConsole: { ...version.operatorConsole, panels } });
    return { ...projected, operatorConsoleContributions: { ...projected.operatorConsoleContributions, panelPurposes: purposes } };
  }
  const { tools, workQueues, historicalRelationships, ...operatorConsole } = version.operatorConsole;
  // The host validates these references within operatorConsole.
  if (operatorConsole.extensions || [...(operatorConsole.chatPanels ?? []), ...(operatorConsole.chatSettings ?? [])].some(item => item.toolId)) return version;
  if (tools === undefined && workQueues === undefined && historicalRelationships === undefined) return version;
  return {
    ...version,
    operatorConsole,
    operatorConsoleContributions: {
      ...(tools !== undefined && { tools }),
      ...(workQueues !== undefined && { workQueues }),
      ...(historicalRelationships !== undefined && { historicalRelationships })
    }
  };
}

export function validatePluginRelationships(pluginId, version, { required = false } = {}) {
  if (!required && version.integrations === undefined) return;
  const label = `${pluginId}@${version.version}`;
  assert.ok(Array.isArray(version.dependencies) && Array.isArray(version.integrations),
    `${label} must declare dependencies and integrations, using [] when there are none`);
  assert.ok(version.dependencies.every(dependency => !dependency.optional), `${label} must declare optional peer features in integrations`);
  const targets = new Set();
  const featureIds = new Set();
  for (const row of [...version.dependencies, ...version.integrations]) {
    assert.ok(pluginIdPattern.test(row.pluginId), `${label} has an invalid peer plugin ID`);
    assert.ok(row.pluginId !== pluginId, `${label} has a self-reference to ${row.pluginId}`);
    if (row.feature) {
      const feature = row.feature;
      assert.ok(!featureIds.has(feature.id), `${label} declares the same integration feature twice`);
      featureIds.add(feature.id);
      const endpoints = [feature.provider, feature.consumer];
      assert.ok(endpoints.includes(pluginId) && endpoints.includes(row.pluginId) && endpoints.includes(feature.settingsOwner),
        `${label} has invalid endpoints for ${feature.id}`);
      assert.ok(feature.shared || feature.settingsOwner === feature.consumer, `${label} must put independent feature settings in the consumer`);
      assert.ok(feature.controlIds.every(id => id.startsWith(`plugin.${feature.settingsOwner}.`)), `${label} control IDs must belong to the settings owner`);
      if (version.integrations.includes(row)) assert.ok(typeof feature.defaultEnabled === 'boolean' && feature.controlIds.length,
        `${label} must declare an optional switch and its default`);
    } else {
      assert.ok(!targets.has(row.pluginId), `${label} has a duplicate relationship to ${row.pluginId}`);
      targets.add(row.pluginId);
    }
    assert.ok(versionRangePattern.test(row.versionRange), `${label} needs a valid version range for ${row.pluginId}`);
  }
  for (const row of version.integrations) {
    assert.ok(nonempty(row.description) && row.description === row.description.trim(), `${label} must describe what its integration with ${row.pluginId} enables`);
  }
}

export function validateMemberSubscriptions(pluginId, version, { required = false } = {}) {
  if (!required && version.memberSubscriptions === undefined) return;
  assert.ok(Array.isArray(version.memberSubscriptions), `${pluginId}@${version.version} must declare memberSubscriptions, using [] when there are none`);
  const ids = new Set();
  const services = new Set();
  for (const offer of version.memberSubscriptions) {
    assert.ok(!ids.has(offer.id) && !services.has(offer.serviceId), 'Duplicate member subscription ID or service');
    ids.add(offer.id);
    services.add(offer.serviceId);
    const choices = offer.kind === 'internal' ? offer.choices : [];
    assert.equal(new Set(choices.map(choice => choice.id)).size, choices.length, 'Duplicate subscription choice');
    assert.ok([offer.serviceId, offer.labelKey, ...choices.map(choice => choice.labelKey)].every(key => key.startsWith(pluginId + '.')), 'Subscription services and labels must belong to their provider');
    const methods = version.services?.find(service => service.serviceId === offer.serviceId)?.methods ?? [];
    const expected = offer.kind === 'internal' ? [['read', 'read'], ['set', 'mutation']] : [['read', 'read']];
    assert.ok(methods.length === expected.length && expected.every(([name, access]) =>
      methods.some(method => method.name === name && method.access === access && method.availability !== 'installed')),
      'Subscription service methods must match their declaration');
  }
}

function supportsUnits(value) {
  const match = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/u.exec(value);
  return !!match && (+match[1] > 0 || +match[2] >= 4);
}
const modernSdk = version => supportsUnits(version.sdkVersion);

export function validatePublication(pluginId, version) {
  assert.ok(modernSdk(version), pluginId + ' requires SDK 0.4.0 or later');
  assert.ok(supportsUnits(version.coreApiRange?.replace(/^(?:[~^]|>=)/u, '')), pluginId + ' requires Core API 0.4.0 or later');
  validatePluginRelationships(pluginId, version, { required: true });
  validateMemberSubscriptions(pluginId, version, { required: true });
  validateVersionMetadata(pluginId, version, { publishing: true });
}

function validateUnitContract(version) {
  for (const event of version.eventSubscriptions ?? [])
    assert.ok(!['group.scope.covered', 'scope.transferred'].includes(event), 'Use unit events');
  assert.ok(version.scopeClock === undefined && version.configuration?.scopeEnabledOperationId === undefined,
    'Use unitClock and profileEnabledOperationId');
  for (const list of [version.externalActions, version.databases, version.memberSubscriptions, version.cancellation?.workflows]) {
    for (const declaration of list ?? []) assert.ok(declaration.binding && declaration.scope === undefined
      && !['scope', 'actor-scope'].includes(declaration.binding), 'Use a current binding declaration');
  }
  for (const permission of version.operationPermissions ?? []) {
    assert.ok(permission.allowScopeMembersConfigPath === undefined && permission.requiresScopeMembership === undefined
      && permission.defaultAccess !== 'scope-member', 'Use unit membership permissions');
  }
  for (const service of version.services ?? []) for (const method of service.methods ?? []) {
    const read = method.assistantRead;
    assert.ok(!read || (typeof read.allowUnitMembers === 'boolean' && read.membership !== 'effective_scope'),
      'Use unit membership for assistant reads');
  }
  for (const topic of version.help?.topics ?? []) {
    assert.notEqual(topic.availability?.currentManagedGroupMembershipMode, 'effective_scope', 'Use effective_unit');
  }
  for (const panel of version.operatorConsole?.panels ?? []) {
    for (const url of Object.values(panel.builderEndpoints ?? {}))
      assert.ok(!/:scopeId\b/u.test(url), 'Use unitId for data and profileId for settings');
  }
}

/** Validate metadata which can cause host actions before publishing waaps. */
export function validateVersionMetadata(pluginId, version, { publishing = false } = {}) {
  const modern = modernSdk(version);
  if (modern) validateUnitContract(version);
  const clock = modern ? version.unitClock : version.scopeClock;
  const enablement = modern ? 'profileEnabledOperationId' : 'scopeEnabledOperationId';
  if (version.execution !== undefined) {
    assert.ok(Array.isArray(version.cancellation?.workflows), 'Declare cancellation.workflows, using [] for no workflows');
    const { environments, version: contract } = version.execution;
    const allowed = ['background','console','integration','self','private','group','community'];
    assert.ok(contract === 1 && Array.isArray(environments) && environments.length && environments.every(e => allowed.includes(e))
      && new Set(environments).size === environments.length, 'Invalid execution environments');
    const range = /^(?:[~^]|>=)?(\d+)\.(\d+)\.(\d+)$/.exec(version.coreApiRange);
    assert.ok(range && (+range[1] > 0 || +range[2] > 3 || (+range[2] === 3 && +range[3] >= 98)),
      'Execution v1 requires minimum Core API 0.3.98');
  }
  if (version.operationCatalogVersion === 1) {
    const commands = (version.commands ?? []).map(command => command.trim().toLowerCase());
    assert.equal(new Set(commands).size, commands.length, 'Operation routes must be unique');
    assert.ok(!commands.length || version.help, 'Command operations require localized help');
    assert.ok(Array.isArray(version.memberSubscriptions), 'Declare member subscription operations');
  }
  validatePluginAiTasks(version.aiTasks, version.messageNamespace ?? pluginId, version.coreApiRange ?? '*');
  const operationIds = new Set();
  const permissionActions = new Set();
  for (const operation of version.operationPermissions ?? []) {
    assert.ok(operation.id.startsWith(`${pluginId}.`) && !operationIds.has(operation.id),
      'Operation permissions require unique IDs owned by the plugin');
    assert.ok(version.requiredPermissions?.includes(operation.action), 'Operation permission must be declared');
    assert.ok(!permissionActions.has(operation.action), 'Each permission has one access selector');
    assert.ok([operation.titleKey, operation.descriptionKey].every(key => !key || key.startsWith((version.messageNamespace ?? pluginId) + '.')),
      'Operation messages belong to the plugin locale namespace');
    permissionActions.add(operation.action);
    operationIds.add(operation.id);
  }
  const readNames = new Set();
  for (const method of (version.services ?? []).flatMap(service => service.methods)) {
    const read = method.assistantRead;
    if (!read) continue;
    assert.ok(read.name.startsWith(`${pluginId}.`) && !readNames.has(read.name), 'Assistant reads require unique owned names');
    assert.ok(method.access === 'read' && method.availability !== 'installed'
      && ((modern ? read.allowUnitMembers : read.allowScopeMembers) || method.requiredPermissions?.length), 'Assistant reads require an enabled read handler and an access policy');
    readNames.add(read.name);
  }
  const claims = new Set();
  for (const declaration of version.workspaceCapabilities ?? []) {
    for (const command of declaration.commands ?? []) assert.ok(version.commands?.includes(command), 'Workspace command must be declared by its plugin');
    for (const claim of [declaration.capabilityId, ...(declaration.commands ?? []), ...(declaration.triggers ?? [])]) {
      assert.ok(!claims.has(claim), 'Duplicate Workspace capability, command or trigger');
      claims.add(claim);
    }
  }
  const roleKeys = new Set();
  const permissionPrefix = pluginId.startsWith('official.')
    ? 'plugin.' + pluginId.slice('official.'.length) + '.'
    : pluginId + '.';
  for (const key of version.humanOnlyRoles ?? []) {
    assert.ok(version.roles?.some(role => role.key === key), 'A human-only role must be declared by this version');
  }
  for (const role of version.roles ?? []) {
    assert.ok(!roleKeys.has(role.key), 'Duplicate plugin role key');
    roleKeys.add(role.key);
    for (const permission of role.permissions) {
      assert.ok(!pluginId.startsWith('plugin.') && permission.startsWith(permissionPrefix) &&
        version.requiredPermissions?.includes(permission), 'Role permission must be owned and declared by its plugin');
    }
  }
  const operations = version.consoleOperations ?? [];
  assert.ok(Array.isArray(operations), 'consoleOperations must be an array');
  const declared = new Map();
  for (const operation of operations) {
    assert.ok(object(operation), 'Console operation must be an object');
    assert.ok(operationId.test(operation.operationId) && operation.operationId.startsWith(`${pluginId}.`), 'Console operation must belong to its plugin');
    assert.ok(!declared.has(operation.operationId), 'Duplicate console operation');
    assert.ok(['read', 'mutation'].includes(operation.access), 'Invalid console access');
    assert.ok(['operator', 'resource-token', 'installation-operator'].includes(operation.authorization), 'Invalid console authorization');
    assert.ok(operation.authorization !== 'resource-token' || operation.access === 'read', 'Resource-token operations must be read-only');
    assert.ok(nonempty(operation.description), 'Console operation needs a description');
    assert.ok(Object.keys(operation).every(key => ['operationId', 'access', 'authorization', 'description'].includes(key)), 'Unknown console operation metadata');
    declared.set(operation.operationId, operation);
  }
  if (clock !== undefined) {
    assert.ok(object(clock), 'Clock metadata must be an object');
    assert.ok(Object.keys(clock).every(key => ['timezoneConfigPaths', 'providesGroupTimezones'].includes(key)), 'Unknown unit clock metadata');
    assert.ok(clock.providesGroupTimezones === undefined || typeof clock.providesGroupTimezones === 'boolean', 'Invalid group timezone provider declaration');
    assert.ok(Array.isArray(clock.timezoneConfigPaths) && clock.timezoneConfigPaths.length <= 32,
      'Invalid unit timezone configuration paths');
    assert.equal(new Set(clock.timezoneConfigPaths).size, clock.timezoneConfigPaths.length, 'Duplicate unit clock path');
    for (const path of clock.timezoneConfigPaths) {
      assert.ok(typeof path === 'string' && /^[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*$/u.test(path), 'Invalid unit clock path');
      assert.ok(!path.split('.').some(part => ['__proto__', 'prototype', 'constructor'].includes(part)), 'Unsafe unit clock path');
    }
  }
  if (version.configuration !== undefined) {
    const config = version.configuration;
    assert.ok(object(config), 'configuration must be an object');
    assert.ok(Object.keys(config).every(key => ['changedActionId', enablement, 'permissionDeclarations', 'configuredMessages', 'localizedText'].includes(key)), 'Unknown configuration metadata');
    for (const flag of ['configuredMessages', 'localizedText']) {
      assert.ok(config[flag] === undefined || typeof config[flag] === 'boolean', `Invalid ${flag} declaration`);
    }
    if (config.changedActionId !== undefined) {
      assert.ok(nonempty(config.changedActionId) && config.changedActionId.startsWith(`${pluginId}.`), 'Configuration action must belong to its plugin');
      const action = version.externalActions?.find(candidate => candidate.actionId === config.changedActionId);
      assert.ok(action?.access === 'mutation' && (modern ? action.binding : action.scope) === 'account', 'Configuration action must declare an account mutation');
    }
    if (config[enablement] !== undefined) {
      const operation = declared.get(config[enablement]);
      assert.ok(operation?.access === 'mutation' && operation.authorization === 'operator', 'Profile enablement must declare an owned operator mutation');
    }
    const permissions = config.permissionDeclarations ?? [];
    assert.ok(Array.isArray(permissions), 'Permission declarations must be an array');
    for (const permission of permissions) {
      assert.ok(object(permission) && typeof permission.arrayPath === 'string' && configPath.test(permission.arrayPath), 'Invalid permission declaration path');
      assert.ok(typeof permission.prefix === 'string' && /^[a-z][a-z0-9.-]*\.$/u.test(permission.prefix), 'Invalid permission prefix');
      assert.ok(Array.isArray(permission.valuePaths) && permission.valuePaths.length >= 1 && permission.valuePaths.length <= 8, 'Invalid permission value paths');
      for (const path of permission.valuePaths) assert.ok(typeof path === 'string' && configPath.test(path), 'Invalid permission value path');
      assert.ok(Object.keys(permission).every(key => ['arrayPath', 'prefix', 'valuePaths'].includes(key)), 'Unknown permission declaration metadata');
    }
  }
  const metadata = version.operatorConsole;
  if (metadata) {
    if (publishing) {
      for (const [slots, schema] of [[metadata.chatPanels, chatPanelSchema], [metadata.chatSettings, chatSettingsSectionSchema]]) {
        const declarations = schema.array().parse(slots ?? []);
        assert.equal(new Set(declarations.map(d => d.id)).size, declarations.length, "Duplicate chat task declaration");
      }
    }
    assert.ok(!(metadata.extensions && metadata.tools), 'Declare console extensions once');
    const tools = operatorConsoleToolSchema.array().parse(metadata.extensions ?? metadata.tools ?? []);
    validateConsolePanelPurposes(metadata, version.coreApiRange, publishing);
    const queues = operatorConsoleQueueSchema.array().parse(metadata.workQueues ?? []);
    const relationships = operatorConsoleRelationshipSchema.array().parse(metadata.historicalRelationships ?? []);
    for (const contributions of [tools, queues, relationships]) {
      assert.equal(new Set(contributions.map(item => item.id)).size, contributions.length, 'Duplicate console contribution');
    }
    const panelIds = new Set((metadata.panels ?? []).map(panel => panel.id));
    for (const tool of tools) {
      assert.ok(tool.panelIds.every(id => panelIds.has(id)), `Console tool ${tool.id} needs declared panels`);
    }
    const prefix = `/api/v1/plugins/${pluginId}/:${version.sdkVersion ? "unitId" : "scopeId"}/operations/`;
    for (const extension of metadata.extensions ?? []) {
      if (extension.targets.length !== 1 || extension.targets[0] !== 'installation') continue;
      for (const id of extension.panelIds) {
        const panel = metadata.panels.find(candidate => candidate.id === id);
        assert.ok(panel.builderId === 'generic.console-view.v1' &&
          panel.builderEndpoints?.state?.split('?')[0] === prefix + panel.stateOperation &&
          declared.get(`${pluginId}.${panel.stateOperation}`)?.access === 'read' &&
          Object.values(panel.builderEndpoints).every(url => url.startsWith(prefix) &&
            declared.get(pluginId + '.' + url.slice(prefix.length).split('?')[0])?.authorization === 'installation-operator'),
          'Installation panels require owned installation-operator endpoints');
      }
    }
    for (const queue of queues) {
      assert.ok(tools.some(tool => tool.id === consoleExtensionId(queue)), `Console queue ${queue.id} needs a declared tool`);
    }
    for (const contribution of [...queues, ...relationships]) {
      assert.equal(declared.get(`${pluginId}.${contribution.stateOperation}`)?.access, 'read',
        `Console contribution ${contribution.id} needs an owned read operation`);
    }
  }
  if (metadata?.settings) {
    const sections = metadata.settings.sections;
    assert.ok(Array.isArray(sections) && sections.length, 'Settings need ordered sections');
    assert.equal(new Set(sections.map(section => section.id)).size, sections.length, 'Duplicate settings section');
    const memberships = sections.flatMap(section => section.controlIds);
    assert.equal(new Set(memberships).size, memberships.length, 'Duplicate settings control');
    const definitions = (metadata.controls ?? []).flatMap(control => control.ui?.textDefinitions ?? []);
    assert.equal(new Set(definitions.map(definition => definition.key)).size, definitions.length, 'Duplicate text definition');
    for (const definition of definitions) {
      const placement = definition.placement;
      const section = sections.find(section => section.id === placement?.sectionId);
      assert.ok(section && nonempty(placement.groupId) && nonempty(placement.groupLabel), 'Text needs a valid settings placement');
      const owner = metadata.controls.find(control => control.id === placement.controlId);
      if (placement.controlId) assert.ok(owner && section.controlIds.includes(owner.id), 'Text owner must belong to its section');
      if (placement.slotId) assert.ok(owner?.ui?.builderTextSlots?.includes(placement.slotId), 'Unknown text slot');
    }
  }
}
