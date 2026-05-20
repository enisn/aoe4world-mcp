import type { AppConfig, CivilizationIndexRecord, EntityType, JsonObject, JsonValue } from '../domain/types.js';
import { toJsonObject } from '../utils/json.js';
import type { Logger } from '../utils/logger.js';

const SOURCE_REPO = 'https://github.com/aoe4world/data';

type CollectionPayload = {
  __version__?: string;
  data: unknown[];
};

export interface UpstreamPayload {
  sourceRepo: string;
  sourceCommit: string | null;
  fetchedAt: string;
  grouped: Record<EntityType, CollectionPayload>;
  full: Record<EntityType, CollectionPayload>;
  civilizations: CivilizationIndexRecord[];
  civilizationDetails: Record<string, JsonObject>;
}

const GROUPED_URLS: Record<EntityType, string> = {
  unit: 'https://data.aoe4world.com/units/all-optimized.json',
  building: 'https://data.aoe4world.com/buildings/all-optimized.json',
  technology: 'https://data.aoe4world.com/technologies/all-optimized.json',
  ability: 'https://data.aoe4world.com/abilities/all-optimized.json',
  upgrade: 'https://data.aoe4world.com/upgrades/all-optimized.json',
};

const FULL_URLS: Record<EntityType, string> = {
  unit: 'https://data.aoe4world.com/units/all.json',
  building: 'https://data.aoe4world.com/buildings/all.json',
  technology: 'https://data.aoe4world.com/technologies/all.json',
  ability: 'https://data.aoe4world.com/abilities/all.json',
  upgrade: 'https://data.aoe4world.com/upgrades/all.json',
};

const CIV_INDEX_URL = 'https://raw.githubusercontent.com/aoe4world/data/main/civilizations/civs-index.json';
const COMMIT_URL = 'https://api.github.com/repos/aoe4world/data/commits/main';

export async function fetchUpstreamPayload(config: AppConfig, logger: Logger): Promise<UpstreamPayload> {
  const headers = {
    Accept: 'application/json',
    'User-Agent': config.userAgent,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);

  try {
    const [sourceCommit, civilizationsIndex, groupedEntries, fullEntries] = await Promise.all([
      fetchSourceCommit(headers, logger, controller.signal),
      fetchJson<Record<string, unknown>>(CIV_INDEX_URL, headers, controller.signal),
      Promise.all(
        Object.entries(GROUPED_URLS).map(async ([type, url]) => [
          type,
          await fetchJson<CollectionPayload>(url, headers, controller.signal),
        ]),
      ),
      Promise.all(
        Object.entries(FULL_URLS).map(async ([type, url]) => [
          type,
          await fetchJson<CollectionPayload>(url, headers, controller.signal),
        ]),
      ),
    ]);

    const civilizations = Object.values(civilizationsIndex)
      .map((entry) => normalizeCivilizationIndex(entry))
      .sort((left, right) => left.name.localeCompare(right.name));

    const civilizationDetailsEntries = await Promise.all(
      civilizations.map(async (civilization) => [
        civilization.abbr,
        await fetchJson<JsonValue>(
          `https://raw.githubusercontent.com/aoe4world/data/main/civilizations/${civilization.slug}.json`,
          headers,
          controller.signal,
        ),
      ]),
    );

    return {
      sourceRepo: SOURCE_REPO,
      sourceCommit,
      fetchedAt: new Date().toISOString(),
      grouped: Object.fromEntries(groupedEntries) as Record<EntityType, CollectionPayload>,
      full: Object.fromEntries(fullEntries) as Record<EntityType, CollectionPayload>,
      civilizations,
      civilizationDetails: Object.fromEntries(
        civilizationDetailsEntries.map(([abbr, detail]) => [abbr, toJsonObject(detail)]),
      ),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSourceCommit(
  headers: Record<string, string>,
  logger: Logger,
  signal: AbortSignal,
): Promise<string | null> {
  try {
    const payload = await fetchJson<{ sha?: string }>(COMMIT_URL, headers, signal);
    return typeof payload.sha === 'string' ? payload.sha : null;
  } catch (error) {
    logger.warn('Unable to fetch upstream commit metadata. Continuing without it.', {
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function fetchJson<T>(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(url, { headers, signal });
  if (!response.ok) {
    throw new Error(`Request failed for ${url} with status ${response.status}`);
  }

  return (await response.json()) as T;
}

function normalizeCivilizationIndex(value: unknown): CivilizationIndexRecord {
  const record = toJsonObject(value);
  return {
    id: String(record.id ?? ''),
    name: String(record.name ?? ''),
    abbr: String(record.abbr ?? ''),
    slug: String(record.slug ?? ''),
    attribName: String(record.attribName ?? ''),
    expansion: Array.isArray(record.expansion)
      ? record.expansion.filter((entry): entry is string => typeof entry === 'string')
      : [],
  };
}
