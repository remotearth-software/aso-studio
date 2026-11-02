import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { AppConfig } from '../config/app-config.service';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

/** Migrations ship next to the build; resolved for both `nest start` (src) and `node dist`. */
function migrationsFolder(): string {
  const candidates = [resolve(__dirname, '../../drizzle'), resolve(process.cwd(), 'drizzle'), resolve(process.cwd(), 'apps/api/drizzle')];
  const found = candidates.find((p) => existsSync(resolve(p, 'meta/_journal.json')));
  if (!found) throw new Error(`Database migrations not found (looked in ${candidates.join(', ')})`);
  return found;
}

/** Owns the Postgres pool and applies pending migrations on startup. */
@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  readonly pool: Pool;
  readonly db: Database;

  constructor(config: AppConfig) {
    this.pool = new Pool({ connectionString: config.get('DATABASE_URL'), max: 10 });
    this.pool.on('error', (err) => this.logger.error(`Postgres pool error: ${err.message}`));
    this.db = drizzle(this.pool, { schema });
  }

  async onModuleInit(): Promise<void> {
    await migrate(this.db, { migrationsFolder: migrationsFolder() });
    this.logger.log('Database migrations up to date');
  }

  async ping(): Promise<boolean> {
    try {
      await this.db.execute(sql`select 1`);
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
