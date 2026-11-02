import { Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service';
import { AppStoreAdapter } from './app-store.adapter';
import { PlayStoreAdapter } from './play-store.adapter';
import { STORE_ADAPTERS, StoresService } from './stores.service';

@Module({
  providers: [
    {
      provide: STORE_ADAPTERS,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => [
        new PlayStoreAdapter(),
        new AppStoreAdapter(config.get('STORE_REQUEST_TIMEOUT_MS')),
      ],
    },
    StoresService,
  ],
  exports: [StoresService],
})
export class StoresModule {}
