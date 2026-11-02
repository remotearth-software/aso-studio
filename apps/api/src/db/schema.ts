import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';

export const storeEnum = pgEnum('store', ['ANDROID', 'IOS']);
export type Store = (typeof storeEnum.enumValues)[number];
export const STORES = storeEnum.enumValues;

const id = () => text('id').primaryKey().$defaultFn(() => randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/** An app you track: one of yours (isOwn) or a competitor. */
export const apps = pgTable(
  'apps',
  {
    id: id(),
    store: storeEnum('store').notNull(),
    /** Play package name (com.example.app) or numeric App Store id. */
    storeId: text('store_id').notNull(),
    /** iOS bundle id; null on Android where storeId already is the package. */
    bundleId: text('bundle_id'),
    country: text('country').notNull().default('ca'),
    name: text('name').notNull(),
    developer: text('developer'),
    iconUrl: text('icon_url'),
    isOwn: boolean('is_own').notNull().default(false),
    /** The own app this competitor is compared against. */
    competitorOfId: text('competitor_of_id').references((): any => apps.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex('apps_store_store_id_country_uq').on(t.store, t.storeId, t.country)],
);

/** A search term in a store + country, shared by every app that tracks it. */
export const keywords = pgTable(
  'keywords',
  {
    id: id(),
    term: text('term').notNull(),
    store: storeEnum('store').notNull(),
    country: text('country').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('keywords_term_store_country_uq').on(t.term, t.store, t.country)],
);

export const trackedKeywords = pgTable(
  'tracked_keywords',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    keywordId: text('keyword_id')
      .notNull()
      .references(() => keywords.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.keywordId] }), index('tracked_keywords_keyword_idx').on(t.keywordId)],
);

/** One rank observation. rank = null means not found within `depth` results. */
export const rankSnapshots = pgTable(
  'rank_snapshots',
  {
    id: id(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    keywordId: text('keyword_id')
      .notNull()
      .references(() => keywords.id, { onDelete: 'cascade' }),
    rank: integer('rank'),
    depth: integer('depth').notNull(),
    checkedAt: ts('checked_at').notNull().defaultNow(),
  },
  (t) => [
    index('rank_snapshots_app_kw_checked_idx').on(t.appId, t.keywordId, t.checkedAt.desc()),
    index('rank_snapshots_kw_checked_idx').on(t.keywordId, t.checkedAt.desc()),
  ],
);

export const keywordMetrics = pgTable(
  'keyword_metrics',
  {
    id: id(),
    keywordId: text('keyword_id')
      .notNull()
      .references(() => keywords.id, { onDelete: 'cascade' }),
    /** 0-100, estimated from store autocomplete. */
    popularity: integer('popularity').notNull(),
    /** 0-100, strength of the current top 10. */
    difficulty: integer('difficulty').notNull(),
    resultCount: integer('result_count').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    capturedAt: ts('captured_at').notNull().defaultNow(),
  },
  (t) => [index('keyword_metrics_kw_captured_idx').on(t.keywordId, t.capturedAt.desc())],
);

/** Full store-listing snapshot at a point in time. */
export const appSnapshots = pgTable(
  'app_snapshots',
  {
    id: id(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    description: text('description').notNull(),
    iconUrl: text('icon_url'),
    screenshots: jsonb('screenshots').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    version: text('version'),
    rating: doublePrecision('rating'),
    ratingCount: integer('rating_count'),
    installs: text('installs'),
    minInstalls: bigint('min_installs', { mode: 'number' }),
    price: doublePrecision('price'),
    genre: text('genre'),
    releaseNotes: text('release_notes'),
    storeUpdatedAt: ts('store_updated_at'),
    contentHash: text('content_hash').notNull(),
    capturedAt: ts('captured_at').notNull().defaultNow(),
  },
  (t) => [index('app_snapshots_app_captured_idx').on(t.appId, t.capturedAt.desc())],
);

/** A detected listing change between two snapshots. */
export const appChanges = pgTable(
  'app_changes',
  {
    id: id(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    field: text('field').notNull(),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    detectedAt: ts('detected_at').notNull().defaultNow(),
  },
  (t) => [index('app_changes_app_detected_idx').on(t.appId, t.detectedAt.desc()), index('app_changes_detected_idx').on(t.detectedAt)],
);

/** Every outbound store call, so silent scraper breakage is visible. */
export const scraperCalls = pgTable(
  'scraper_calls',
  {
    id: id(),
    store: storeEnum('store').notNull(),
    operation: text('operation').notNull(),
    ok: boolean('ok').notNull(),
    /** Succeeded technically but returned implausible data (e.g. no results for a common term). */
    suspicious: boolean('suspicious').notNull().default(false),
    durationMs: integer('duration_ms').notNull(),
    error: text('error'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('scraper_calls_store_op_created_idx').on(t.store, t.operation, t.createdAt.desc()), index('scraper_calls_created_idx').on(t.createdAt)],
);

export const appsRelations = relations(apps, ({ one, many }) => ({
  competitorOf: one(apps, { fields: [apps.competitorOfId], references: [apps.id], relationName: 'competitors' }),
  competitors: many(apps, { relationName: 'competitors' }),
  keywords: many(trackedKeywords),
}));
export const keywordsRelations = relations(keywords, ({ many }) => ({ trackedBy: many(trackedKeywords) }));
export const trackedKeywordsRelations = relations(trackedKeywords, ({ one }) => ({
  app: one(apps, { fields: [trackedKeywords.appId], references: [apps.id] }),
  keyword: one(keywords, { fields: [trackedKeywords.keywordId], references: [keywords.id] }),
}));

export type App = typeof apps.$inferSelect;
export type Keyword = typeof keywords.$inferSelect;
export type AppSnapshot = typeof appSnapshots.$inferSelect;
export type KeywordMetric = typeof keywordMetrics.$inferSelect;
