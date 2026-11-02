import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { RedisCache } from './redis.service';

@Global()
@Module({
  providers: [AppConfig, DbService, RedisCache],
  exports: [AppConfig, DbService, RedisCache],
})
export class CommonModule {}
