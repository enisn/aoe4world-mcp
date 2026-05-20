import { createHash } from 'node:crypto';

import type {
  CivilizationRecord,
  DatasetSnapshot,
  EntityType,
  JsonObject,
  NormalizedBaseEntity,
  NormalizedVariantEntity,
  ResourceCosts,
} from '../domain/types.js';
import type { UpstreamPayload } from './upstream.js';
import {
  asBoolean,
  asNumber,
  asString,
  asStringArray,
  firstString,
  stableUniqueStrings,
  toJsonObject,
} from '../utils/json.js';

export function normalizeSnapshot(upstream: UpstreamPayload): DatasetSnapshot {
  const civilizations = normalizeCivilizations(upstream);
  const entities: NormalizedBaseEntity[] = [];
  const variants: NormalizedVariantEntity[] = [];

  for (const type of ['unit', 'building', 'technology', 'ability', 'upgrade'] as const) {
    const grouped = upstream.grouped[type].data;
    const full = upstream.full[type].data;

    const fullByBaseId = groupFullVariants(type, full);
    const groupedSeen = new Set<string>();

    for (const groupedEntry of grouped) {
      const groupedRecord = toJsonObject(groupedEntry);
      const baseId = String(groupedRecord.id ?? '');
      if (!baseId) {
        continue;
      }

      groupedSeen.add(baseId);
      const fullCandidates = [...(fullByBaseId.get(baseId) ?? [])];
      const consumed = new Set<string>();
      const base = normalizeBaseEntity(type, groupedRecord);
      const variationKeys: string[] = [];

      const variationRecords = Array.isArray(groupedRecord.variations)
        ? groupedRecord.variations.map((entry) => toJsonObject(entry))
        : [];

      for (const partial of variationRecords) {
        const candidate = findMatchingFullVariant(partial, fullCandidates, consumed);
        const rawVariant = candidate ?? mergeVariantFallback(groupedRecord, partial);
        const normalizedVariant = normalizeVariantEntity(type, baseId, rawVariant);
        variationKeys.push(normalizedVariant.key);
        variants.push(normalizedVariant);
      }

      for (const leftover of fullCandidates) {
        const leftoverKey = getFullVariantMatchKey(leftover);
        if (consumed.has(leftoverKey)) {
          continue;
        }

        const normalizedVariant = normalizeVariantEntity(type, baseId, leftover);
        variationKeys.push(normalizedVariant.key);
        variants.push(normalizedVariant);
      }

      base.variationKeys = stableUniqueStrings(variationKeys);
      entities.push(base);
    }

    for (const [baseId, leftovers] of fullByBaseId.entries()) {
      if (groupedSeen.has(baseId)) {
        continue;
      }

      const syntheticBase = normalizeSyntheticBase(type, baseId, leftovers);
      const variationKeys: string[] = [];
      for (const leftover of leftovers) {
        const normalizedVariant = normalizeVariantEntity(type, baseId, leftover);
        variationKeys.push(normalizedVariant.key);
        variants.push(normalizedVariant);
      }

      syntheticBase.variationKeys = stableUniqueStrings(variationKeys);
      entities.push(syntheticBase);
    }
  }

  const snapshot: DatasetSnapshot = {
    meta: {
      datasetMode: 'latest',
      sourceRepo: upstream.sourceRepo,
      sourceCommit: upstream.sourceCommit,
      fetchedAt: upstream.fetchedAt,
      generatedAt: new Date().toISOString(),
      datasetHash: '',
    },
    civilizations,
    entities,
    variants,
  };

  snapshot.meta.datasetHash = createHash('sha256')
    .update(JSON.stringify(snapshot.civilizations))
    .update(JSON.stringify(snapshot.entities))
    .update(JSON.stringify(snapshot.variants))
    .digest('hex');

  return snapshot;
}

function normalizeCivilizations(upstream: UpstreamPayload): CivilizationRecord[] {
  return upstream.civilizations.map((civilization) => {
    const raw = upstream.civilizationDetails[civilization.abbr] ?? {};
    const classes = String(raw.classes ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);

    return {
      ...civilization,
      description: asString(raw.description),
      classes,
      overview: Array.isArray(raw.overview) ? raw.overview : [],
      techtree: toJsonObject(raw.techtree),
      raw,
    };
  });
}

function groupFullVariants(type: EntityType, entries: unknown[]): Map<string, JsonObject[]> {
  const result = new Map<string, JsonObject[]>();

  for (const entry of entries) {
    const record = toJsonObject(entry);
    const baseId = String(record.baseId ?? record.id ?? '');
    if (!baseId) {
      continue;
    }

    const collection = result.get(baseId) ?? [];
    collection.push({ ...record, type });
    result.set(baseId, collection);
  }

  return result;
}

function normalizeBaseEntity(type: EntityType, record: JsonObject): NormalizedBaseEntity {
  return {
    type,
    baseId: String(record.id ?? ''),
    name: String(record.name ?? ''),
    minAge: asNumber(record.minAge),
    age: asNumber(record.age),
    civs: asStringArray(record.civs),
    unique: asBoolean(record.unique) ?? false,
    classes: asStringArray(record.classes),
    displayClasses: asStringArray(record.displayClasses),
    icon: asString(record.icon),
    description: asString(record.description),
    raw: record,
    shared: toJsonObject(record.shared),
    variationKeys: [],
  };
}

function normalizeSyntheticBase(
  type: EntityType,
  baseId: string,
  variants: JsonObject[],
): NormalizedBaseEntity {
  const first = variants[0] ?? {};
  return {
    type,
    baseId,
    name: String(first.name ?? baseId),
    minAge: lowestAge(variants),
    age: lowestAge(variants),
    civs: stableUniqueStrings(variants.map((variant) => String(firstString(variant.civs) ?? '')).filter(Boolean)),
    unique: asBoolean(first.unique) ?? false,
    classes: asStringArray(first.classes),
    displayClasses: asStringArray(first.displayClasses),
    icon: asString(first.icon),
    description: asString(first.description),
    raw: first,
    shared: {},
    variationKeys: [],
  };
}

function normalizeVariantEntity(
  type: EntityType,
  baseId: string,
  record: JsonObject,
): NormalizedVariantEntity {
  const civ = firstString(record.civs) ?? 'unknown';
  const age = asNumber(record.age);
  const pbgid = asNumber(record.pbgid);
  const rawId = String(record.id ?? baseId);

  return {
    key: [type, baseId, civ, age ?? 'na', pbgid ?? rawId].join(':'),
    type,
    baseId,
    id: rawId,
    name: String(record.name ?? baseId),
    civ,
    age,
    pbgid,
    attribName: asString(record.attribName),
    unique: asBoolean(record.unique) ?? false,
    classes: asStringArray(record.classes),
    displayClasses: asStringArray(record.displayClasses),
    costs: normalizeCosts(record.costs),
    producedBy: asStringArray(record.producedBy),
    icon: asString(record.icon),
    description: asString(record.description),
    raw: record,
  };
}

function normalizeCosts(value: JsonObject[keyof JsonObject]): ResourceCosts | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const record = toJsonObject(value);
  const costs: ResourceCosts = {};
  for (const [key, entry] of Object.entries(record)) {
    const numeric = asNumber(entry);
    if (numeric !== null) {
      costs[key] = numeric;
    }
  }

  return Object.keys(costs).length > 0 ? costs : null;
}

function findMatchingFullVariant(
  partial: JsonObject,
  candidates: JsonObject[],
  consumed: Set<string>,
): JsonObject | null {
  const partialMatchKey = getPartialVariantMatchKey(partial);
  const partialCiv = firstString(partial.civs);

  for (const candidate of candidates) {
    const candidateKey = getFullVariantMatchKey(candidate);
    if (consumed.has(candidateKey)) {
      continue;
    }

    const candidateCiv = firstString(candidate.civs);
    if (partialCiv && candidateCiv && partialCiv !== candidateCiv) {
      continue;
    }

    if (
      partialMatchKey.pbgid !== null &&
      partialMatchKey.pbgid === asNumber(candidate.pbgid)
    ) {
      consumed.add(candidateKey);
      return candidate;
    }

    if (
      partialMatchKey.attribName !== null &&
      partialMatchKey.attribName === asString(candidate.attribName)
    ) {
      consumed.add(candidateKey);
      return candidate;
    }

    if (
      partialMatchKey.id !== null &&
      partialMatchKey.id === asString(candidate.id) &&
      partialMatchKey.age === asNumber(candidate.age)
    ) {
      consumed.add(candidateKey);
      return candidate;
    }
  }

  return null;
}

function getPartialVariantMatchKey(partial: JsonObject): {
  id: string | null;
  age: number | null;
  attribName: string | null;
  pbgid: number | null;
} {
  return {
    id: asString(partial.id),
    age: asNumber(partial.age),
    attribName: asString(partial.attribName),
    pbgid: asNumber(partial.pbgid),
  };
}

function getFullVariantMatchKey(record: JsonObject): string {
  return [
    firstString(record.civs) ?? 'unknown',
    asString(record.id) ?? 'unknown',
    asNumber(record.age) ?? 'na',
    asNumber(record.pbgid) ?? 'na',
    asString(record.attribName) ?? 'na',
  ].join(':');
}

function mergeVariantFallback(base: JsonObject, partial: JsonObject): JsonObject {
  return {
    ...base,
    ...partial,
    civs: partial.civs ?? base.civs ?? [],
    baseId: base.id ?? partial.baseId ?? partial.id,
    type: base.type ?? partial.type,
  };
}

function lowestAge(variants: JsonObject[]): number | null {
  const ages = variants
    .map((variant) => asNumber(variant.age))
    .filter((age): age is number => age !== null);

  return ages.length > 0 ? Math.min(...ages) : null;
}
