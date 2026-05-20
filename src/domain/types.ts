export const ENTITY_TYPES = [
  'unit',
  'building',
  'technology',
  'ability',
  'upgrade',
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type SourceMode = 'remote' | 'snapshot';
export type DatasetMode = 'latest';
export type TechtreeFormat = 'raw' | 'normalized';
export type RelationDirection = 'in' | 'out' | 'both';
export type RelationType =
  | 'available_to'
  | 'produced_by'
  | 'produces'
  | 'techtree_parent'
  | 'techtree_child'
  | 'activated_on'
  | 'unlocked_by'
  | 'affects';

export interface AppConfig {
  sourceMode: SourceMode;
  datasetMode: DatasetMode;
  refreshOnStart: boolean;
  allowStaleOnFailure: boolean;
  requestTimeoutMs: number;
  cacheDir: string;
  cacheFile: string;
  userAgent: string;
  logLevel: LogLevel;
  configFilePath: string | null;
}

export type JsonValue = unknown;
export type JsonObject = Record<string, unknown>;

export interface CivilizationIndexRecord {
  id: string;
  name: string;
  abbr: string;
  slug: string;
  attribName: string;
  expansion: string[];
}

export interface CivilizationRecord extends CivilizationIndexRecord {
  description: string | null;
  classes: string[];
  overview: JsonValue[];
  techtree: JsonObject;
  raw: JsonObject;
}

export type ResourceCosts = Record<string, number>;

export interface EntityRef {
  type: EntityType;
  baseId: string;
  civ?: string;
  age?: number | null;
  variantId?: string;
}

export interface NormalizedBaseEntity {
  type: EntityType;
  baseId: string;
  name: string;
  minAge: number | null;
  age: number | null;
  civs: string[];
  unique: boolean;
  classes: string[];
  displayClasses: string[];
  icon: string | null;
  description: string | null;
  raw: JsonObject;
  shared: JsonObject | null;
  variationKeys: string[];
}

export interface NormalizedVariantEntity {
  key: string;
  type: EntityType;
  baseId: string;
  id: string;
  name: string;
  civ: string;
  age: number | null;
  pbgid: number | null;
  attribName: string | null;
  unique: boolean;
  classes: string[];
  displayClasses: string[];
  costs: ResourceCosts | null;
  producedBy: string[];
  icon: string | null;
  description: string | null;
  raw: JsonObject;
}

export interface DatasetMeta {
  datasetMode: DatasetMode;
  sourceRepo: string;
  sourceCommit: string | null;
  fetchedAt: string;
  generatedAt: string;
  datasetHash: string;
}

export interface DatasetSnapshot {
  meta: DatasetMeta;
  civilizations: CivilizationRecord[];
  entities: NormalizedBaseEntity[];
  variants: NormalizedVariantEntity[];
}

export interface SearchInput {
  types?: EntityType[];
  civ?: string;
  query?: string;
  availableInAge?: number;
  classesAny?: string[];
  classesAll?: string[];
  displayClassesAny?: string[];
  producedBy?: string[];
  unique?: boolean;
  costFoodMin?: number;
  costFoodMax?: number;
  costWoodMin?: number;
  costWoodMax?: number;
  costGoldMin?: number;
  costGoldMax?: number;
  costStoneMin?: number;
  costStoneMax?: number;
  costTotalMin?: number;
  costTotalMax?: number;
  timeMin?: number;
  timeMax?: number;
  page?: number;
  pageSize?: number;
  sortBy?: 'name' | 'age' | 'costTotal' | 'time' | 'type';
  sortDirection?: 'asc' | 'desc';
}

export interface GetEntityInput {
  type: EntityType;
  id: string;
  civ?: string;
  age?: number;
  includeVariants?: boolean;
}

export interface GetCivilizationInput {
  civ: string;
  includeTechtree?: boolean;
}

export interface GetTechtreeInput {
  civ: string;
  format?: TechtreeFormat;
}

export interface GetRelationsInput {
  type: EntityType;
  id: string;
  civ?: string;
  age?: number;
  direction?: RelationDirection;
  relationTypes?: RelationType[];
}
