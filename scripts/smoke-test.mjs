import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(__dirname, '..', 'dist', 'index.js');

const client = new Client({ name: 'aoe4world-mcp-smoke-test', version: '0.1.0' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
});

async function main() {
  await client.connect(transport);

  const tools = await client.listTools();
  const toolNames = tools.tools.map((tool) => tool.name).sort();
  console.log('tools', toolNames);

  const status = await client.callTool({ name: 'aoe4_get_dataset_status', arguments: {} });
  console.log('dataset-status', JSON.stringify(status.structuredContent ?? status.content, null, 2));

  const civs = await client.callTool({ name: 'aoe4_list_civilizations', arguments: {} });
  console.log('civilizations-count', civs.structuredContent?.count ?? 'unknown');

  const civilization = await client.callTool({
    name: 'aoe4_get_civilization',
    arguments: { civ: 'en', includeTechtree: false },
  });
  console.log('civilization-name', civilization.structuredContent?.name ?? 'unknown');

  const units = await client.callTool({
    name: 'aoe4_search_entities',
    arguments: {
      civ: 'en',
      types: ['building'],
      availableInAge: 1,
      costWoodMax: 200,
      pageSize: 5,
      sortBy: 'name',
    },
  });
  console.log('sample-search', JSON.stringify(units.structuredContent ?? units.content, null, 2));

  const techtree = await client.callTool({
    name: 'aoe4_get_techtree',
    arguments: { civ: 'en', format: 'normalized' },
  });
  console.log('techtree-nodes', techtree.structuredContent?.nodes?.length ?? 'unknown');

  const entity = await client.callTool({
    name: 'aoe4_get_entity',
    arguments: { type: 'unit', id: 'archer', civ: 'en', age: 2 },
  });
  console.log('entity-title', entity.structuredContent?.base?.name ?? 'unknown');

  const relations = await client.callTool({
    name: 'aoe4_get_relations',
    arguments: { type: 'building', id: 'barracks', civ: 'en', direction: 'out' },
  });
  console.log('relations-count', relations.structuredContent?.count ?? 'unknown');

  await client.close();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
