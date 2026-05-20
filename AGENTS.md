# AGENTS

## Scope

This repository hosts a data-only MCP server for Age of Empires 4.

- Do expose factual game data and deterministic relations.
- Do not add strategic advice, build-order recommendations, counters, or simulation logic.
- Keep the server latest-only unless the user explicitly asks to add versioned datasets.

## Source Policy

- Primary runtime source is `aoe4world/data` and `data.aoe4world.com`.
- Prefer normalized cached snapshots over ad hoc live requests during tool calls.
- Patch history is out of scope for now. Keep it as a roadmap item unless the user changes scope.

## Engineering Rules

- Keep MCP tool outputs machine-readable first.
- Favor deterministic filters and explicit relations over natural-language interpretation.
- Avoid expanding tool count unless a new dedicated tool is clearly better than extending an existing read-only query tool.
