# aoe4world-mcp

Data-only Model Context Protocol server for Age of Empires 4 game knowledge.

## Install

Run as an npm package with `npx`:

```bash
npx @enisn/aoe4world-mcp
```

This starts the MCP server on stdio for a compatible client.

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

## Legal Notes

This repository is intended to stay as a code-only, non-commercial fan project.

- The source code in this repository is licensed under the MIT License. See `LICENSE`.
- The MIT License applies to this repository's code only, not to Microsoft-owned Age of Empires IV content.
- See `NOTICE` for the project disclaimer and IP boundary statement.

- Do not commit or redistribute raw game archives or other original game files.
- Prefer runtime fetching and local cache generation over bundling copied datasets or icons into the repository.
- Review Microsoft's Game Content Usage Rules before publishing or monetizing anything built on top of Age of Empires IV content.

Attribution and disclaimer:

> Age of Empires IV Copyright Microsoft Corporation.
> aoe4world-mcp was created under Microsoft's "Game Content Usage Rules" using assets from Age of Empires IV, and it is not endorsed by or affiliated with Microsoft.

Reference:

- `https://www.xbox.com/en-US/developers/rules`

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

## Testing With MCP Clients

Build the server first:

```bash
npm install
npm run build
```

Optional local server config file in the repo root:

```bash
copy aoe4world-mcp.config.example.json aoe4world-mcp.config.json
```

### OpenAI Codex CLI

Codex CLI can run local stdio MCP servers directly.

Config file:

```text
C:\Users\<you>\.codex\config.toml
```

Add:

```toml
[mcp_servers.aoe4world]
command = "npx"
args = ["-y", "@enisn/aoe4world-mcp"]
```

Then start a new Codex session. The CLI should discover the server and expose its tools.

If you want custom runtime settings, add environment variables in the same MCP entry or use a local `aoe4world-mcp.config.json` in the process working directory.

### Gemini CLI

Gemini CLI supports MCP settings globally or per project.

Global config file:

```text
C:\Users\<you>\.gemini\settings.json
```

Project config file:

```text
<project>\\.gemini\\settings.json
```

Add:

```json
{
  "mcpServers": {
    "aoe4world": {
      "command": "npx",
      "args": ["-y", "@enisn/aoe4world-mcp"]
    }
  }
}
```

Then restart Gemini CLI or reload MCP settings from the CLI.

### Notes

- This server uses stdio transport.
- For installed client configs, `npx -y @enisn/aoe4world-mcp` is the simplest public setup.
- For local development, `node dist/index.js` is more reliable than wrapping through `npm start`.
- If you use a repo-local config file, the server will load it automatically when `cwd` points at that directory.
- `npm run smoke` is the fastest way to verify the server itself before wiring a client.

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
