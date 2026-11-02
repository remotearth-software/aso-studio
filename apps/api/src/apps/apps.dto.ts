import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Store, STORES } from '../db/schema';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class CreateAppDto {
  @ApiProperty({ enum: STORES })
  @IsIn(STORES)
  store: Store;

  @ApiProperty({ description: 'Play package name (com.example.app), or App Store id / bundle id' })
  @IsString()
  @Length(1, 200)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  storeId: string;

  @ApiPropertyOptional({ example: 'ca' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  @Transform(lower)
  country?: string;

  @ApiPropertyOptional({ description: 'True for your own apps' })
  @IsOptional()
  @IsBoolean()
  isOwn?: boolean;

  @ApiPropertyOptional({ description: 'Own app this competitor is compared against' })
  @IsOptional()
  @IsString()
  competitorOfId?: string;

  @ApiPropertyOptional({ description: "Also track the own app's keywords for this competitor", default: true })
  @IsOptional()
  @IsBoolean()
  copyKeywords?: boolean;
}

export class UpdateAppDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isOwn?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  competitorOfId?: string | null;
}

export class AddKeywordsDto {
  @ApiProperty({ type: [String], example: ['habit tracker', 'daily planner'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  terms: string[];

  @ApiPropertyOptional({ description: "Defaults to the app's country" })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  @Transform(lower)
  country?: string;
}

export class SearchAppsQuery {
  @ApiProperty({ enum: STORES })
  @IsIn(STORES)
  store: Store;

  @ApiProperty()
  @IsString()
  @Length(1, 100)
  term: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 2)
  @Transform(lower)
  country?: string;
}

export class HistoryQuery {
  @ApiPropertyOptional({ default: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(730)
  days?: number;
}

export class LimitQuery {
  @ApiPropertyOptional({ default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export const STORE_ID_ANDROID = /^[a-zA-Z][\w]*(\.[\w]+)+$/;
export const STORE_ID_IOS = /^(\d+|[a-zA-Z][\w-]*(\.[\w-]+)+)$/;
