import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { loadConfig } from './config/load-config.js';
import { DataStore } from './data/store.js';
import { Logger } from './utils/logger.js';
import { registerTools } from './server/register-tools.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = new Logger(config.logLevel);

  logger.info('Starting aoe4world-mcp.', {
    sourceMode: config.sourceMode,
    datasetMode: config.datasetMode,
    configFilePath: config.configFilePath,
  });

  const store = await DataStore.create(config, logger);

  const server = new McpServer({
    name: 'aoe4world-mcp',
    version: '0.1.0',
  });

  registerTools(server, store);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.on('SIGINT', async () => {
    logger.info('Shutting down aoe4world-mcp.');
    await server.close();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
