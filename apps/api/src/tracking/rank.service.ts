import { Injectable, Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { EntityGoneError } from '../common/errors';
import { AppConfig } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { keywords, rankSnapshots } from '../db/schema';
import { findRank } from '../scoring/visibility';
import { StoresService } from '../stores/stores.service';

@Injectable()
export class RankService {
  private readonly logger = new Logger(RankService.name);

  constructor(
    private readonly stores: StoresService,
    private readonly dbs: DbService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Runs one search for the keyword and records the position of every app tracking it,
   * so your app and its competitors are measured from the exact same results page.
   */
  async checkKeyword(keywordId: string, opts: { fresh?: boolean } = {}): Promise<number> {
    const kw = await this.dbs.db.query.keywords.findFirst({
      where: eq(keywords.id, keywordId),
      with: { trackedBy: { with: { app: true } } },
    });
    if (!kw) throw new EntityGoneError('Keyword', keywordId);
    if (!kw.trackedBy.length) return 0;

    const depth = Math.min(this.config.get('RANK_SEARCH_DEPTH'), this.stores.maxDepth(kw.store));
    const locale = { country: kw.country, lang: this.config.get('DEFAULT_LANGUAGE') };
    const results = await this.stores.search(kw.store, kw.term, locale, depth, opts);
    if (results.length === 0) {
      // An empty page is far more often a blocked or changed store page than a real answer.
      // Recording it would show every app as "not ranked" and corrupt the history, so skip it.
      this.logger.warn(`No results for "${kw.term}" (${kw.store}/${kw.country}); rank not recorded`);
      return 0;
    }
    const checkedAt = new Date();

    await this.dbs.db.insert(rankSnapshots).values(
      kw.trackedBy.map(({ app }) => ({
        appId: app.id,
        keywordId: kw.id,
        rank: findRank(results, app),
        depth: results.length,
        checkedAt,
      })),
    );
    this.logger.debug(`Ranked "${kw.term}" (${kw.store}/${kw.country}) for ${kw.trackedBy.length} app(s)`);
    return kw.trackedBy.length;
  }
}
