import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Store, STORES } from '../db/schema';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const bool = ({ value }: { value: unknown }) => value === true || value === 'true' || value === '1';

export class SuggestionsQuery {
  @ApiProperty({ enum: STORES })
  @IsIn(STORES)
  store: Store;

  @ApiProperty({ example: 'habit' })
  @IsString()
  @Length(1, 80)
  seed: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 2)
  @Transform(lower)
  country?: string;

  @ApiPropertyOptional({ description: 'Also query "seed a" ... "seed z" (about 1 minute, cached for 24h)' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  deep?: boolean;
}

export class TermsBody {
  @ApiProperty({ enum: STORES })
  @IsIn(STORES)
  store: Store;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 2)
  @Transform(lower)
  country?: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  terms: string[];
}

export class CompetitorKeywordsQuery {
  @ApiProperty({ description: 'Own app id; its competitors are analysed' })
  @IsString()
  appId: string;
}
