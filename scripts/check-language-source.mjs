import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { validatePluginAiTasks } from '@waaps/plugin-sdk/ai';
import { valueTemplateReferences } from '@waaps/plugin-sdk/templates';

/** Accept a publisher's manifest data without loading any plugin code. */
export function checkLanguageSource({ pluginId, messageNamespace, descriptionKey, defaultMessages, operatorConsole, aiTasks, coreApiRange }) {
  assert.match(pluginId, /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/u);
  assert.ok(messageNamespace === pluginId || messageNamespace.startsWith(pluginId + '.'), 'The plugin must own its namespace');
  assert.ok(defaultMessages && typeof defaultMessages === 'object' && !Array.isArray(defaultMessages), 'Supply manifest.defaultMessages');
  validatePluginAiTasks(aiTasks, messageNamespace, coreApiRange ?? '*');
  for (const task of aiTasks ?? []) assert.ok(defaultMessages[task.descriptionKey]?.trim(), 'Missing AI task description: ' + task.descriptionKey);
  const contracts = new Map();
  for (const control of operatorConsole?.controls ?? []) {
    for (const definition of control.ui?.textDefinitions ?? []) {
      assert.ok(Object.hasOwn(defaultMessages, definition.key), 'Missing declared source message: ' + definition.key);
      assert.ok(Array.isArray(definition.variables) && definition.variables.every(token => typeof token === 'string'), 'Invalid variable list: ' + definition.key);
      const variables = new Set(definition.variables);
      if (contracts.has(definition.key)) assert.deepEqual(contracts.get(definition.key), variables, 'Conflicting variable declarations: ' + definition.key);
      contracts.set(definition.key, variables);
    }
  }
  for (const [key, text] of Object.entries(defaultMessages)) {
    assert.ok(key.startsWith(messageNamespace + '.'), 'Foreign source key: ' + key);
    assert.equal(typeof text, 'string', key);
    const contract = contracts.get(key);
    if ((contract || text.includes('{{')) && /[{}]/u.test(text)) {
      let tokens;
      try {
        ({ tokens } = valueTemplateReferences(text));
      } catch (error) {
        throw new Error(key + ' has invalid template syntax: ' + error.message, { cause: error });
      }
      if (contract) {
        for (const token of tokens) assert.ok(contract.has(token), key + ' uses undeclared variable {' + token + '}');
      }
    }
  }
  assert.ok(defaultMessages[descriptionKey]?.trim(), 'Missing source description');
  return Object.keys(defaultMessages).length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = checkLanguageSource(JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8')));
  console.log(count + ' source messages validated.');
}
