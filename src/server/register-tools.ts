import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import { ENTITY_TYPES } from '../domain/types.js';
import type { DataStore } from '../data/store.js';

const entityTypeEnum = z.enum(ENTITY_TYPES);
const relationTypeEnum = z.enum([
  'available_to',
  'produced_by',
  'produces',
  'techtree_parent',
  'techtree_child',
  'activated_on',
  'unlocked_by',
  'affects',
]);

function toolResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data as Record<string, unknown>,
  };
}

function toolError(message: string) {
  return {
    content: [{ type: 'text' as const, text: message }],
    isError: true,
  };
}

export function registerTools(server: McpServer, store: DataStore): void {
  const annotations = {
    readOnlyHint: true,
    idempotentHint: true,
  };

  server.registerTool(
    'aoe4_list_civilizations',
    {
      title: 'List Civilizations',
      description: 'List all supported Age of Empires 4 civilizations in the latest dataset.',
      annotations,
    },
    async () => toolResult(store.listCivilizations()),
  );

  server.registerTool(
    'aoe4_get_civilization',
    {
      title: 'Get Civilization',
      description: 'Get civilization metadata, overview, and optional techtree.',
      inputSchema: {
        civ: z.string().describe('Civilization abbreviation, for example en, fr, ja, or by.'),
        includeTechtree: z.boolean().optional(),
      },
      annotations,
    },
    async (input) => {
      try {
        return toolResult(store.getCivilization(input));
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'aoe4_search_entities',
    {
      title: 'Search Entities',
      description:
        'Search units, buildings, technologies, abilities, and upgrades. When civ is provided, the search resolves civ-specific variants.',
      inputSchema: {
        types: z.array(entityTypeEnum).optional(),
        civ: z.string().optional(),
        query: z.string().optional(),
        availableInAge: z.number().int().min(1).max(4).optional(),
        classesAny: z.array(z.string()).optional(),
        classesAll: z.array(z.string()).optional(),
        displayClassesAny: z.array(z.string()).optional(),
        producedBy: z.array(z.string()).optional(),
        unique: z.boolean().optional(),
        costFoodMin: z.number().optional(),
        costFoodMax: z.number().optional(),
        costWoodMin: z.number().optional(),
        costWoodMax: z.number().optional(),
        costGoldMin: z.number().optional(),
        costGoldMax: z.number().optional(),
        costStoneMin: z.number().optional(),
        costStoneMax: z.number().optional(),
        costTotalMin: z.number().optional(),
        costTotalMax: z.number().optional(),
        timeMin: z.number().optional(),
        timeMax: z.number().optional(),
        page: z.number().int().min(1).optional(),
        pageSize: z.number().int().min(1).max(100).optional(),
        sortBy: z.enum(['name', 'age', 'costTotal', 'time', 'type']).optional(),
        sortDirection: z.enum(['asc', 'desc']).optional(),
      },
      annotations,
    },
    async (input) => {
      try {
        return toolResult(store.searchEntities(input));
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'aoe4_get_entity',
    {
      title: 'Get Entity',
      description:
        'Get detailed entity data. The id may be a base id like archer or a raw variant id like archer-2.',
      inputSchema: {
        type: entityTypeEnum,
        id: z.string(),
        civ: z.string().optional(),
        age: z.number().int().min(1).max(4).optional(),
        includeVariants: z.boolean().optional(),
      },
      annotations,
    },
    async (input) => {
      try {
        return toolResult(store.getEntity(input));
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'aoe4_get_techtree',
    {
      title: 'Get Techtree',
      description: 'Get a civilization techtree in raw or normalized graph form.',
      inputSchema: {
        civ: z.string(),
        format: z.enum(['raw', 'normalized']).optional(),
      },
      annotations,
    },
    async (input) => {
      try {
        return toolResult(store.getTechtree(input));
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'aoe4_get_relations',
    {
      title: 'Get Relations',
      description:
        'Get deterministic relations for an entity, such as produced_by, techtree_parent, techtree_child, activated_on, unlocked_by, or affects.',
      inputSchema: {
        type: entityTypeEnum,
        id: z.string(),
        civ: z.string().optional(),
        age: z.number().int().min(1).max(4).optional(),
        direction: z.enum(['in', 'out', 'both']).optional(),
        relationTypes: z.array(relationTypeEnum).optional(),
      },
      annotations,
    },
    async (input) => {
      try {
        return toolResult(store.getRelations(input));
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'aoe4_get_dataset_status',
    {
      title: 'Get Dataset Status',
      description: 'Get server dataset metadata, cache metadata, and entity counts.',
      annotations,
    },
    async () => toolResult(store.getDatasetStatus()),
  );
}
