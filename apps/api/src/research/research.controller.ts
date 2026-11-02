import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CompetitorKeywordsQuery, SuggestionsQuery, TermsBody } from './research.dto';
import { ResearchService } from './research.service';

@ApiTags('research')
@Controller('research')
export class ResearchController {
  constructor(private readonly research: ResearchService) {}

  @Get('suggestions')
  suggestions(@Query() q: SuggestionsQuery) {
    return this.research.suggestions(q.store, q.seed, q.country, q.deep);
  }

  @Post('analyze')
  @HttpCode(202)
  analyze(@Body() body: TermsBody) {
    return this.research.analyze(body.store, body.terms, body.country);
  }

  @Post('metrics')
  @HttpCode(200)
  metrics(@Body() body: TermsBody) {
    return this.research.metrics(body.store, body.terms, body.country);
  }

  @Get('competitor-keywords')
  competitorKeywords(@Query() q: CompetitorKeywordsQuery) {
    return this.research.competitorKeywords(q.appId);
  }
}
