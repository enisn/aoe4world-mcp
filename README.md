# aoe4world-mcp

Data-only Model Context Protocol server for Age of Empires 4 game knowledge.

## Purpose

This server exposes factual AoE4 data for other AI agents and applications.

- It provides civilizations, units, buildings, technologies, abilities, upgrades, techtrees, and deterministic relations.
- It does not answer strategy questions.
- It does not create build orders.
- It does not simulate economy or timings.

The intended downstream flow is:

1. This MCP provides normalized latest AoE4 data.
2. Another agent or product consumes that data.
3. Higher-level reasoning such as build-order generation happens outside this repository.

## Sources

- `https://data.aoe4world.com`
- `https://github.com/aoe4world/data`

The server caches a normalized local snapshot and serves from that snapshot during tool calls.

## Features

- Latest-only dataset mode
- Local cache snapshot with stale fallback
- Civilization lookup
- Generic entity search across units, buildings, technologies, abilities, and upgrades
- Entity detail lookup with civ and age resolution
- Civ techtree retrieval in raw or normalized graph form
- Deterministic relation lookup
- Dataset status reporting

## Tool Set

- `aoe4_list_civilizations`
- `aoe4_get_civilization`
- `aoe4_search_entities`
- `aoe4_get_entity`
- `aoe4_get_techtree`
- `aoe4_get_relations`
- `aoe4_get_dataset_status`

## Configuration

The server uses global configuration, not per-tool dataset version parameters.

Supported configuration sources:

1. `aoe4world-mcp.config.json` in the current working directory
2. `AOE4WORLD_MCP_CONFIG` environment variable pointing to a config file
3. environment variable overrides

Example config file:

```json
{
  "sourceMode": "remote",
  "refreshOnStart": true,
  "allowStaleOnFailure": true,
  "requestTimeoutMs": 30000,
  "cacheDir": ".cache",
  "userAgent": "aoe4world-mcp/0.1.0 (+local-development)",
  "logLevel": "info"
}
```

Environment overrides:

- `AOE4WORLD_MCP_SOURCE_MODE`
- `AOE4WORLD_MCP_REFRESH_ON_START`
- `AOE4WORLD_MCP_ALLOW_STALE_ON_FAILURE`
- `AOE4WORLD_MCP_REQUEST_TIMEOUT_MS`
- `AOE4WORLD_MCP_CACHE_DIR`
- `AOE4WORLD_MCP_USER_AGENT`
- `AOE4WORLD_MCP_LOG_LEVEL`

## Development

Install dependencies:

```bash
npm install
```

Run in development mode:

```bash
npm run dev
```

Build:

```bash
npm run build
```

Smoke test:

```bash
npm run smoke
```

## Repository Layout

```text
src/
  config/
  data/
  domain/
  server/
  utils/
scripts/
```

## Roadmap

- Add optional snapshot pinning when versioned datasets become necessary
- Add optional direct extractor verification workflow using `AOEMods.Essence`
- TODO: Add patch-history support as a separate feature, not part of the latest-only core
