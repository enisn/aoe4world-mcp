import { accessSync, constants, readFileSync } from 'node:fs';
import path from 'node:path';

import type { AppConfig, LogLevel, SourceMode } from '../domain/types.js';

const DEFAULT_CONFIG_FILE = 'aoe4world-mcp.config.json';

function fileExists(filePath: string): boolean {
  try {
    accessSync(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }

  return value === '1' || value.toLowerCase() === 'true';
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseLogLevel(value: string | undefined, fallback: LogLevel): LogLevel {
  if (value === 'debug' || value === 'info' || value === 'warn' || value === 'error') {
    return value;
  }

  return fallback;
}

function parseSourceMode(value: string | undefined, fallback: SourceMode): SourceMode {
  if (value === 'remote' || value === 'snapshot') {
    return value;
  }

  return fallback;
}

export function loadConfig(cwd = process.cwd()): AppConfig {
  const explicitConfigFile = process.env.AOE4WORLD_MCP_CONFIG;
  const inferredConfigFile = path.join(cwd, DEFAULT_CONFIG_FILE);
  const configFilePath = explicitConfigFile ?? (fileExists(inferredConfigFile) ? inferredConfigFile : null);

  let fileConfig: Record<string, unknown> = {};
  if (configFilePath && fileExists(configFilePath)) {
    const raw = JSON.parse(readFileSync(configFilePath, 'utf8'));
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      fileConfig = raw as Record<string, unknown>;
    }
  }

  const sourceMode = parseSourceMode(
    process.env.AOE4WORLD_MCP_SOURCE_MODE ?? coerceString(fileConfig.sourceMode),
    'remote',
  );
  const refreshOnStart = parseBoolean(
    process.env.AOE4WORLD_MCP_REFRESH_ON_START ?? coerceString(fileConfig.refreshOnStart),
    true,
  );
  const allowStaleOnFailure = parseBoolean(
    process.env.AOE4WORLD_MCP_ALLOW_STALE_ON_FAILURE ?? coerceString(fileConfig.allowStaleOnFailure),
    true,
  );
  const requestTimeoutMs = parseNumber(
    process.env.AOE4WORLD_MCP_REQUEST_TIMEOUT_MS ?? coerceString(fileConfig.requestTimeoutMs),
    30_000,
  );
  const cacheDir =
    process.env.AOE4WORLD_MCP_CACHE_DIR ?? coerceString(fileConfig.cacheDir) ?? '.cache';
  const userAgent =
    process.env.AOE4WORLD_MCP_USER_AGENT ??
    coerceString(fileConfig.userAgent) ??
    'aoe4world-mcp/0.1.0 (+local-development)';
  const logLevel = parseLogLevel(
    process.env.AOE4WORLD_MCP_LOG_LEVEL ?? coerceString(fileConfig.logLevel),
    'info',
  );

  return {
    sourceMode,
    datasetMode: 'latest',
    refreshOnStart,
    allowStaleOnFailure,
    requestTimeoutMs,
    cacheDir: path.resolve(cwd, cacheDir),
    cacheFile: path.resolve(cwd, cacheDir, 'dataset-latest.json'),
    userAgent,
    logLevel,
    configFilePath,
  };
}

function coerceString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return undefined;
}
