import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { EntityGoneError } from '../common/errors';
import { AppConfig } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { appChanges, apps, AppSnapshot, appSnapshots } from '../db/schema';
import { diffListings, ListingFields, listingHash } from '../scoring/listing-diff';
import { StoresService } from '../stores/stores.service';

export function snapshotToListing(s: AppSnapshot): ListingFields {
  return {
    title: s.title,
    subtitle: s.subtitle,
    description: s.description,
    iconUrl: s.iconUrl,
    screenshots: s.screenshots ?? [],
    version: s.version,
    price: s.price,
    genre: s.genre,
    releaseNotes: s.releaseNotes,
  };
}

@Injectable()
export class SnapshotService {
  constructor(
    private readonly stores: StoresService,
    private readonly dbs: DbService,
    private readonly config: AppConfig,
  ) {}

  /** Captures the current listing and records any field changes since the previous capture. */
  async snapshot(appId: string): Promise<{ changes: number }> {
    const db = this.dbs.db;
    const [app] = await db.select().from(apps).where(eq(apps.id, appId));
    if (!app) throw new EntityGoneError('App', appId);

    const d = await this.stores.app(
      app.store,
      app.storeId,
      { country: app.country, lang: this.config.get('DEFAULT_LANGUAGE') },
      { fresh: true },
    );

    const listing: ListingFields = {
      title: d.title,
      subtitle: d.subtitle ?? null,
      description: d.description,
      iconUrl: d.iconUrl ?? null,
      screenshots: d.screenshots,
      version: d.version ?? null,
      price: d.price ?? null,
      genre: d.genre ?? null,
      releaseNotes: d.releaseNotes ?? null,
    };
    const contentHash = listingHash(listing);
    const [prev] = await db.select().from(appSnapshots).where(eq(appSnapshots.appId, appId)).orderBy(desc(appSnapshots.capturedAt)).limit(1);
    const changes = prev && prev.contentHash !== contentHash ? diffListings(snapshotToListing(prev), listing) : [];

    await db.transaction(async (tx) => {
      await tx.insert(appSnapshots).values({
        appId,
        title: listing.title,
        subtitle: listing.subtitle ?? null,
        description: listing.description,
        iconUrl: listing.iconUrl ?? null,
        screenshots: listing.screenshots,
        version: listing.version ?? null,
        price: listing.price ?? null,
        genre: listing.genre ?? null,
        releaseNotes: listing.releaseNotes ?? null,
        rating: d.rating ?? null,
        ratingCount: d.ratingCount ?? null,
        installs: d.installs ?? null,
        minInstalls: d.minInstalls ?? null,
        // Cached responses come back from JSON, so dates may be strings.
        storeUpdatedAt: d.storeUpdatedAt ? new Date(d.storeUpdatedAt) : null,
        contentHash,
      });
      if (changes.length) await tx.insert(appChanges).values(changes.map((c) => ({ appId, ...c })));
      await tx
        .update(apps)
        .set({ name: d.title, developer: d.developer ?? null, iconUrl: d.iconUrl ?? null, bundleId: d.bundleId ?? app.bundleId })
        .where(eq(apps.id, appId));
    });
    return { changes: changes.length };
  }
}
