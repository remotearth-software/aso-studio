import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InsightsService } from '../insights/insights.service';
import { AddKeywordsDto, CreateAppDto, HistoryQuery, LimitQuery, SearchAppsQuery, UpdateAppDto } from './apps.dto';
import { AppsService } from './apps.service';

@ApiTags('apps')
@Controller('apps')
export class AppsController {
  constructor(
    private readonly apps: AppsService,
    private readonly insights: InsightsService,
  ) {}

  @Get()
  list() {
    return this.apps.list();
  }

  /** Look up apps in a store to add them (by name or keyword). */
  @Get('lookup')
  lookup(@Query() q: SearchAppsQuery) {
    return this.apps.searchStore(q.store, q.term, q.country);
  }

  @Post()
  create(@Body() dto: CreateAppDto) {
    return this.apps.create(dto);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.apps.get(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAppDto) {
    return this.apps.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.apps.remove(id);
  }

  @Post(':id/refresh')
  @HttpCode(202)
  async refresh(@Param('id') id: string) {
    await this.apps.refresh(id);
    return { queued: true };
  }

  @Get(':id/keywords')
  keywords(@Param('id') id: string) {
    return this.insights.keywordTable(id);
  }

  @Post(':id/keywords')
  addKeywords(@Param('id') id: string, @Body() dto: AddKeywordsDto) {
    return this.apps.addKeywords(id, dto);
  }

  @Delete(':id/keywords/:keywordId')
  @HttpCode(204)
  removeKeyword(@Param('id') id: string, @Param('keywordId') keywordId: string) {
    return this.apps.removeKeyword(id, keywordId);
  }

  @Get(':id/keywords/:keywordId/history')
  keywordHistory(@Param('id') id: string, @Param('keywordId') keywordId: string, @Query() q: HistoryQuery) {
    return this.apps.keywordHistory(id, keywordId, q.days);
  }

  @Get(':id/visibility')
  async visibility(@Param('id') id: string, @Query() q: HistoryQuery) {
    const app = await this.apps.get(id);
    const ids = [id, ...app.competitors.map((c) => c.id)];
    const history = await this.insights.visibilityHistory(ids, q.days ?? 90);
    const names = new Map([[id, app.name], ...app.competitors.map((c) => [c.id, c.name] as [string, string])]);
    return ids.map((appId) => ({ appId, name: names.get(appId), points: history[appId] ?? [] }));
  }

  @Get(':id/changes')
  changes(@Param('id') id: string, @Query() q: LimitQuery) {
    return this.apps.changes(id, q.limit);
  }

  @Get(':id/ratings')
  ratings(@Param('id') id: string, @Query() q: HistoryQuery) {
    return this.apps.ratingHistory(id, q.days ?? 180);
  }
}
