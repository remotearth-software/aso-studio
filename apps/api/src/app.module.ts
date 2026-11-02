import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { LoggerModule } from 'nestjs-pino';
import { AppsController } from './apps/apps.controller';
import { AppsService } from './apps/apps.service';
import { CommonModule } from './common/common.module';
import { validateEnv } from './config/env';
import { DashboardController } from './dashboard/dashboard.controller';
import { HealthController } from './health/health.controller';
import { InsightsService } from './insights/insights.service';
import { JobsModule } from './jobs/jobs.module';
import { ResearchController } from './research/research.controller';
import { ResearchService } from './research/research.service';

const env = validateEnv(process.env);

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv, envFilePath: ['.env', '../../.env'] }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: env.LOG_LEVEL,
        transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
        autoLogging: { ignore: (req) => req.url === '/api/health' },
        redact: ['req.headers.authorization', 'req.headers.cookie'],
      },
    }),
    ScheduleModule.forRoot(),
    CommonModule,
    JobsModule.register({ workers: env.WORKER_ENABLED }),
  ],
  controllers: [AppsController, ResearchController, DashboardController, HealthController],
  providers: [AppsService, ResearchService, InsightsService],
})
export class AppModule {}
