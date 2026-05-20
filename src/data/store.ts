import type {
  AppConfig,
  CivilizationRecord,
  DatasetSnapshot,
  EntityRef,
  EntityType,
  GetCivilizationInput,
  GetEntityInput,
  GetRelationsInput,
  GetTechtreeInput,
  JsonObject,
  JsonValue,
  NormalizedBaseEntity,
  NormalizedVariantEntity,
  RelationType,
  ResourceCosts,
  SearchInput,
  TechtreeFormat,
} from '../domain/types.js';
import { compactObject, stableUniqueStrings, toJsonObject } from '../utils/json.js';
import type { Logger } from '../utils/logger.js';
import { loadSnapshot, saveSnapshot } from './cache.js';
import { normalizeSnapshot } from './normalize.js';
import { fetchUpstreamPayload } from './upstream.js';

type RelationEdge = {
  relation: RelationType;
  direction: 'in' | 'out';
  from: EntityRef | { rawId: string };
  to: EntityRef | { rawId: string };
  data?: JsonValue;
};

type SearchSummary = {
  ref: EntityRef;
  title: string;
  type: EntityType;
  civ?: string;
  age?: number | null;
  unique: boolean;
  classes: string[];
  displayClasses: string[];
  costs?: ResourceCosts | null;
  producedBy?: string[];
  description?: string | null;
  availableCivs?: string[];
  minAge?: number | null;
};

export class DataStore {
  private readonly basesByType = new Map<EntityType, Map<string, NormalizedBaseEntity>>();
  private readonly baseByAnyId = new Map<string, NormalizedBaseEntity[]>();
  private readonly variantsByBase = new Map<string, NormalizedVariantEntity[]>();
  private readonly variantsByCivAndId = new Map<string, NormalizedVariantEntity[]>();
  private readonly variantsByAnyId = new Map<string, NormalizedVariantEntity[]>();
  private readonly civilizationsByAbbr = new Map<string, CivilizationRecord>();

  private constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly snapshot: DatasetSnapshot,
  ) {
    this.indexSnapshot(snapshot);
  }

  static async create(config: AppConfig, logger: Logger): Promise<DataStore> {
    const cached = await loadSnapshot(config.cacheFile);
    let snapshot = cached;

    if (config.sourceMode === 'remote' && (!cached || config.refreshOnStart)) {
      try {
        logger.info('Refreshing local dataset snapshot from upstream.');
        const upstream = await fetchUpstreamPayload(config, logger);
        snapshot = normalizeSnapshot(upstream);
        await saveSnapshot(config.cacheFile, snapshot);
        logger.info('Dataset snapshot refreshed.', {
          cacheFile: config.cacheFile,
          datasetHash: snapshot.meta.datasetHash,
        });
      } catch (error) {
        if (!cached || !config.allowStaleOnFailure) {
          throw error;
        }

        logger.warn('Upstream refresh failed. Serving last cached snapshot.', {
          message: error instanceof Error ? error.message : String(error),
        });
        snapshot = cached;
      }
    }

    if (!snapshot) {
      throw new Error(
        'No local snapshot is available. Start in remote mode once to build the cache.',
      );
    }

    return new DataStore(config, logger, snapshot);
  }

  listCivilizations(): JsonObject {
    const items = [...this.civilizationsByAbbr.values()]
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((civilization) => ({
        abbr: civilization.abbr,
        id: civilization.id,
        name: civilization.name,
        slug: civilization.slug,
        attribName: civilization.attribName,
        expansion: civilization.expansion,
        classes: civilization.classes,
      }));

    return {
      items,
      count: items.length,
    };
  }

  getCivilization(input: GetCivilizationInput): JsonObject {
    const civilization = this.requireCivilization(input.civ);
    return compactObject({
      abbr: civilization.abbr,
      id: civilization.id,
      name: civilization.name,
      slug: civilization.slug,
      attribName: civilization.attribName,
      expansion: civilization.expansion,
      description: civilization.description,
      classes: civilization.classes,
      overview: civilization.overview,
      techtree: input.includeTechtree === false ? undefined : civilization.techtree,
      raw: civilization.raw,
    });
  }

  getDatasetStatus(): JsonObject {
    return {
      datasetMode: this.snapshot.meta.datasetMode,
      sourceMode: this.config.sourceMode,
      sourceRepo: this.snapshot.meta.sourceRepo,
      sourceCommit: this.snapshot.meta.sourceCommit,
      fetchedAt: this.snapshot.meta.fetchedAt,
      generatedAt: this.snapshot.meta.generatedAt,
      datasetHash: this.snapshot.meta.datasetHash,
      cacheFile: this.config.cacheFile,
      entityCounts: this.countEntities(),
      civilizationCount: this.snapshot.civilizations.length,
    };
  }

  searchEntities(input: SearchInput): JsonObject {
    const page = Math.max(1, input.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, input.pageSize ?? 25));
    const sortDirection = input.sortDirection ?? 'asc';
    const types = input.types?.length ? input.types : undefined;

    const items = input.civ
      ? this.searchVariants(input, types)
      : this.searchBases(input, types);

    const sorted = this.sortSearchSummaries(items, input.sortBy ?? 'name', sortDirection);
    const total = sorted.length;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const start = (page - 1) * pageSize;
    const pagedItems = sorted.slice(start, start + pageSize);

    return {
      page,
      pageSize,
      pageCount,
      total,
      items: pagedItems,
    };
  }

  getEntity(input: GetEntityInput): JsonObject {
    const base = this.requireBase(input.type, input.id);
    const variants = this.getVariantsForBase(base)
      .filter((variant) => (input.civ ? variant.civ === input.civ : true))
      .filter((variant) => (input.age !== undefined ? variant.age === input.age : true));

    const resolvedVariant = input.civ
      ? this.resolveVariantForContext(base, input.civ, input.age)
      : undefined;

    return compactObject({
      ref: this.makeBaseRef(base),
      base,
      resolvedVariant,
      variants: input.includeVariants ? variants : undefined,
    });
  }

  getTechtree(input: GetTechtreeInput): JsonObject {
    const civilization = this.requireCivilization(input.civ);
    const format = input.format ?? 'normalized';

    if (format === 'raw') {
      return {
        civ: civilization.abbr,
        techtree: civilization.techtree,
      };
    }

    return {
      civ: civilization.abbr,
      ...this.normalizeTechtree(civilization.abbr, civilization.techtree),
    };
  }

  getRelations(input: GetRelationsInput): JsonObject {
    const base = this.requireBase(input.type, input.id);
    const relationTypes = input.relationTypes?.length
      ? new Set(input.relationTypes)
      : new Set<RelationType>([
          'available_to',
          'produced_by',
          'produces',
          'techtree_parent',
          'techtree_child',
          'activated_on',
          'unlocked_by',
          'affects',
        ]);
    const direction = input.direction ?? 'both';
    const edges: RelationEdge[] = [];

    if (relationTypes.has('available_to') && direction !== 'in') {
      for (const civ of base.civs) {
        edges.push({
          relation: 'available_to',
          direction: 'out',
          from: this.makeBaseRef(base),
          to: { rawId: civ },
        });
      }
    }

    const contextVariant = input.civ ? this.resolveVariantForContext(base, input.civ, input.age) : null;
    const contextCiv = input.civ ?? contextVariant?.civ ?? null;

    if (contextVariant && relationTypes.has('produced_by') && direction !== 'in') {
      for (const producerId of contextVariant.producedBy) {
        edges.push({
          relation: 'produced_by',
          direction: 'out',
          from: this.makeVariantRef(contextVariant),
          to: this.resolveRawTechtreeNode(contextVariant.civ, producerId) ?? { rawId: producerId },
        });
      }
    }

    if (contextCiv) {
      const techtree = this.requireCivilization(contextCiv).techtree;
      const techtreeGraph = this.normalizeTechtree(contextCiv, techtree);
      const targetNodeIds = new Set<string>();
      for (const node of techtreeGraph.nodes) {
        if (node.ref && node.ref.type === base.type && node.ref.baseId === base.baseId) {
          targetNodeIds.add(node.rawId);
        }
      }

      for (const edge of techtreeGraph.edges) {
        if (
          relationTypes.has('techtree_parent') &&
          direction !== 'out' &&
          targetNodeIds.has(edge.childRawId)
        ) {
          edges.push({
            relation: 'techtree_parent',
            direction: 'in',
            from: edge.parentRef ?? { rawId: edge.parentRawId },
            to: edge.childRef ?? { rawId: edge.childRawId },
          });
        }

        if (
          relationTypes.has('techtree_child') &&
          direction !== 'in' &&
          targetNodeIds.has(edge.parentRawId)
        ) {
          edges.push({
            relation: 'techtree_child',
            direction: 'out',
            from: edge.parentRef ?? { rawId: edge.parentRawId },
            to: edge.childRef ?? { rawId: edge.childRawId },
          });
        }

        if (
          relationTypes.has('produces') &&
          direction !== 'in' &&
          targetNodeIds.has(edge.parentRawId)
        ) {
          edges.push({
            relation: 'produces',
            direction: 'out',
            from: edge.parentRef ?? { rawId: edge.parentRawId },
            to: edge.childRef ?? { rawId: edge.childRawId },
          });
        }
      }
    }

    const rawDetails = contextVariant?.raw ?? base.raw;
    if (relationTypes.has('activated_on') && direction !== 'in') {
      for (const target of this.stringArrayFromRaw(rawDetails.activatedOn)) {
        edges.push({
          relation: 'activated_on',
          direction: 'out',
          from: contextVariant ? this.makeVariantRef(contextVariant) : this.makeBaseRef(base),
          to: this.resolveRawPath(target) ?? { rawId: target },
        });
      }
    }

    if (relationTypes.has('unlocked_by') && direction !== 'in') {
      for (const target of this.stringArrayFromRaw(rawDetails.unlockedBy)) {
        edges.push({
          relation: 'unlocked_by',
          direction: 'out',
          from: contextVariant ? this.makeVariantRef(contextVariant) : this.makeBaseRef(base),
          to: this.resolveRawPath(target) ?? { rawId: target },
        });
      }
    }

    if (relationTypes.has('affects') && direction !== 'in') {
      const effectEdges = this.buildEffectEdges(contextVariant ? this.makeVariantRef(contextVariant) : this.makeBaseRef(base), rawDetails.effects);
      edges.push(...effectEdges);
    }

    return {
      ref: contextVariant ? this.makeVariantRef(contextVariant) : this.makeBaseRef(base),
      edges,
      count: edges.length,
    };
  }

  private indexSnapshot(snapshot: DatasetSnapshot): void {
    for (const civilization of snapshot.civilizations) {
      this.civilizationsByAbbr.set(civilization.abbr, civilization);
    }

    for (const base of snapshot.entities) {
      const byType = this.basesByType.get(base.type) ?? new Map<string, NormalizedBaseEntity>();
      byType.set(base.baseId, base);
      this.basesByType.set(base.type, byType);

      this.addMultiValue(this.baseByAnyId, `${base.type}:${base.baseId}`, base);
      this.addMultiValue(this.baseByAnyId, base.baseId, base);
    }

    for (const variant of snapshot.variants) {
      this.addMultiValue(this.variantsByBase, `${variant.type}:${variant.baseId}`, variant);
      this.addMultiValue(this.variantsByAnyId, `${variant.type}:${variant.id}`, variant);
      this.addMultiValue(this.variantsByAnyId, variant.id, variant);
      this.addMultiValue(this.variantsByAnyId, variant.baseId, variant);
      this.addMultiValue(this.variantsByCivAndId, `${variant.civ}:${variant.id}`, variant);
    }
  }

  private countEntities(): JsonObject {
    const counts: JsonObject = {};
    for (const type of this.basesByType.keys()) {
      counts[type] = this.basesByType.get(type)?.size ?? 0;
      counts[`${type}Variants`] = (this.snapshot.variants.filter((variant) => variant.type === type)).length;
    }

    return counts;
  }

  private requireCivilization(civ: string): CivilizationRecord {
    const record = this.civilizationsByAbbr.get(civ);
    if (!record) {
      throw new Error(`Unknown civilization abbreviation: ${civ}`);
    }

    return record;
  }

  private requireBase(type: EntityType, id: string): NormalizedBaseEntity {
    const direct = this.basesByType.get(type)?.get(id);
    if (direct) {
      return direct;
    }

    const variants = this.variantsByAnyId.get(`${type}:${id}`) ?? this.variantsByAnyId.get(id) ?? [];
    const matched = variants.find((variant) => variant.type === type);
    if (matched) {
      const base = this.basesByType.get(type)?.get(matched.baseId);
      if (base) {
        return base;
      }
    }

    throw new Error(`Unknown ${type} id: ${id}`);
  }

  private getVariantsForBase(base: NormalizedBaseEntity): NormalizedVariantEntity[] {
    return this.variantsByBase.get(`${base.type}:${base.baseId}`) ?? [];
  }

  private resolveVariantForContext(
    base: NormalizedBaseEntity,
    civ: string,
    age?: number,
  ): NormalizedVariantEntity | null {
    const matching = this.getVariantsForBase(base)
      .filter((variant) => variant.civ === civ)
      .sort((left, right) => (left.age ?? 0) - (right.age ?? 0));

    if (matching.length === 0) {
      return null;
    }

    if (age === undefined) {
      return matching[0] ?? null;
    }

    return matching.find((variant) => variant.age === age) ?? null;
  }

  private makeBaseRef(base: NormalizedBaseEntity): EntityRef {
    return {
      type: base.type,
      baseId: base.baseId,
    };
  }

  private makeVariantRef(variant: NormalizedVariantEntity): EntityRef {
    return {
      type: variant.type,
      baseId: variant.baseId,
      civ: variant.civ,
      age: variant.age,
      variantId: variant.id,
    };
  }

  private addMultiValue<T>(map: Map<string, T[]>, key: string, value: T): void {
    const collection = map.get(key) ?? [];
    collection.push(value);
    map.set(key, collection);
  }

  private normalizeTechtree(civ: string, techtree: JsonObject): {
    nodes: Array<{ rawId: string; ref: EntityRef | null; title: string }>;
    edges: Array<{
      parentRawId: string;
      childRawId: string;
      parentRef: EntityRef | null;
      childRef: EntityRef | null;
    }>;
  } {
    const nodes = new Map<string, { rawId: string; ref: EntityRef | null; title: string }>();
    const edges: Array<{
      parentRawId: string;
      childRawId: string;
      parentRef: EntityRef | null;
      childRef: EntityRef | null;
    }> = [];

    const visit = (subtree: JsonObject, parentRawId?: string): void => {
      for (const [rawId, childValue] of Object.entries(subtree)) {
        const ref = this.resolveRawTechtreeNode(civ, rawId);
        nodes.set(rawId, {
          rawId,
          ref,
          title: ref ? `${ref.type}:${ref.baseId}` : rawId,
        });

        if (parentRawId) {
          edges.push({
            parentRawId,
            childRawId: rawId,
            parentRef: this.resolveRawTechtreeNode(civ, parentRawId),
            childRef: ref,
          });
        }

        if (childValue && typeof childValue === 'object' && !Array.isArray(childValue)) {
          visit(toJsonObject(childValue), rawId);
        }
      }
    };

    visit(techtree);

    return {
      nodes: [...nodes.values()],
      edges,
    };
  }

  private resolveRawTechtreeNode(civ: string, rawId: string): EntityRef | null {
    const direct = this.variantsByCivAndId.get(`${civ}:${rawId}`)?.[0];
    if (direct) {
      return this.makeVariantRef(direct);
    }

    const anyVariant = this.variantsByAnyId.get(rawId)?.find((variant) => variant.civ === civ);
    if (anyVariant) {
      return this.makeVariantRef(anyVariant);
    }

    const bases = this.baseByAnyId.get(rawId) ?? [];
    if (bases.length > 0) {
      return this.makeBaseRef(bases[0]);
    }

    return null;
  }

  private resolveRawPath(value: string): EntityRef | null {
    const normalized = value.includes('/') ? value.split('/').pop() ?? value : value;
    const bases = this.baseByAnyId.get(normalized) ?? [];
    if (bases[0]) {
      return this.makeBaseRef(bases[0]);
    }

    const variants = this.variantsByAnyId.get(normalized) ?? [];
    if (variants[0]) {
      return this.makeVariantRef(variants[0]);
    }

    return null;
  }

  private buildEffectEdges(source: EntityRef, effects: JsonValue): RelationEdge[] {
    if (!Array.isArray(effects)) {
      return [];
    }

    const edges: RelationEdge[] = [];
    for (const effect of effects) {
      if (!effect || typeof effect !== 'object' || Array.isArray(effect)) {
        continue;
      }

      const record = toJsonObject(effect);
      const select = toJsonObject(record.select);
      const ids = this.stringArrayFromRaw(select.id);
      const classes = this.stringArrayFromRaw(select.class);

      for (const id of ids) {
        edges.push({
          relation: 'affects',
          direction: 'out',
          from: source,
          to: this.resolveRawPath(id) ?? { rawId: id },
          data: record,
        });
      }

      for (const entry of classes) {
        edges.push({
          relation: 'affects',
          direction: 'out',
          from: source,
          to: { rawId: `class:${entry}` },
          data: record,
        });
      }
    }

    return edges;
  }

  private stringArrayFromRaw(value: JsonValue): string[] {
    if (typeof value === 'string') {
      return [value];
    }

    if (!Array.isArray(value)) {
      return [];
    }

    const result: string[] = [];
    for (const entry of value) {
      if (typeof entry === 'string') {
        result.push(entry);
        continue;
      }

      if (Array.isArray(entry)) {
        for (const nested of entry) {
          if (typeof nested === 'string') {
            result.push(nested);
          }
        }
      }
    }

    return stableUniqueStrings(result);
  }

  private searchBases(input: SearchInput, types?: EntityType[]): SearchSummary[] {
    const items: SearchSummary[] = [];

    for (const base of this.snapshot.entities) {
      if (types && !types.includes(base.type)) {
        continue;
      }

      if (input.unique !== undefined && base.unique !== input.unique) {
        continue;
      }

      if (input.availableInAge !== undefined && base.minAge !== null && base.minAge > input.availableInAge) {
        continue;
      }

      if (!this.matchesStringFilters(base.name, base.baseId, base.description, base.classes, base.displayClasses, input.query)) {
        continue;
      }

      if (!this.matchesClassFilters(base.classes, base.displayClasses, input)) {
        continue;
      }

      items.push({
        ref: this.makeBaseRef(base),
        title: base.name,
        type: base.type,
        unique: base.unique,
        classes: base.classes,
        displayClasses: base.displayClasses,
        description: base.description,
        availableCivs: base.civs,
        minAge: base.minAge,
      });
    }

    return items;
  }

  private searchVariants(input: SearchInput, types?: EntityType[]): SearchSummary[] {
    const items: SearchSummary[] = [];

    for (const variant of this.snapshot.variants) {
      if (variant.civ !== input.civ) {
        continue;
      }

      if (types && !types.includes(variant.type)) {
        continue;
      }

      if (input.unique !== undefined && variant.unique !== input.unique) {
        continue;
      }

      if (input.availableInAge !== undefined && variant.age !== null && variant.age > input.availableInAge) {
        continue;
      }

      if (!this.matchesStringFilters(variant.name, variant.baseId, variant.description, variant.classes, variant.displayClasses, input.query)) {
        continue;
      }

      if (!this.matchesClassFilters(variant.classes, variant.displayClasses, input)) {
        continue;
      }

      if (input.producedBy?.length) {
        const intersection = input.producedBy.some((value) => variant.producedBy.includes(value));
        if (!intersection) {
          continue;
        }
      }

      if (!this.matchesCostFilters(variant.costs, input)) {
        continue;
      }

      items.push({
        ref: this.makeVariantRef(variant),
        title: variant.name,
        type: variant.type,
        civ: variant.civ,
        age: variant.age,
        unique: variant.unique,
        classes: variant.classes,
        displayClasses: variant.displayClasses,
        costs: variant.costs,
        producedBy: variant.producedBy,
        description: variant.description,
      });
    }

    return items;
  }

  private matchesStringFilters(
    name: string,
    id: string,
    description: string | null,
    classes: string[],
    displayClasses: string[],
    query?: string,
  ): boolean {
    if (!query) {
      return true;
    }

    const haystack = [name, id, description ?? '', ...classes, ...displayClasses]
      .join(' ')
      .toLowerCase();

    return haystack.includes(query.toLowerCase());
  }

  private matchesClassFilters(
    classes: string[],
    displayClasses: string[],
    input: SearchInput,
  ): boolean {
    if (input.classesAny?.length && !input.classesAny.some((value) => classes.includes(value))) {
      return false;
    }

    if (input.classesAll?.length && !input.classesAll.every((value) => classes.includes(value))) {
      return false;
    }

    if (
      input.displayClassesAny?.length &&
      !input.displayClassesAny.some((value) => displayClasses.includes(value))
    ) {
      return false;
    }

    return true;
  }

  private matchesCostFilters(costs: ResourceCosts | null, input: SearchInput): boolean {
    const values = costs ?? {};
    return (
      this.inRange(values.food, input.costFoodMin, input.costFoodMax) &&
      this.inRange(values.wood, input.costWoodMin, input.costWoodMax) &&
      this.inRange(values.gold, input.costGoldMin, input.costGoldMax) &&
      this.inRange(values.stone, input.costStoneMin, input.costStoneMax) &&
      this.inRange(values.total, input.costTotalMin, input.costTotalMax) &&
      this.inRange(values.time, input.timeMin, input.timeMax)
    );
  }

  private inRange(value: number | undefined, min?: number, max?: number): boolean {
    const numeric = value ?? 0;
    if (min !== undefined && numeric < min) {
      return false;
    }

    if (max !== undefined && numeric > max) {
      return false;
    }

    return true;
  }

  private sortSearchSummaries(
    items: SearchSummary[],
    sortBy: 'name' | 'age' | 'costTotal' | 'time' | 'type',
    direction: 'asc' | 'desc',
  ): SearchSummary[] {
    const multiplier = direction === 'asc' ? 1 : -1;
    return [...items].sort((left, right) => {
      const result = (() => {
        switch (sortBy) {
          case 'age':
            return (left.age ?? left.minAge ?? 0) - (right.age ?? right.minAge ?? 0);
          case 'costTotal':
            return (left.costs?.total ?? 0) - (right.costs?.total ?? 0);
          case 'time':
            return (left.costs?.time ?? 0) - (right.costs?.time ?? 0);
          case 'type':
            return left.type.localeCompare(right.type);
          case 'name':
          default:
            return left.title.localeCompare(right.title);
        }
      })();

      return result * multiplier;
    });
  }
}
