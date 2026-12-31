import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ImportFileType, ImportStatus } from '@prisma/client';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ImportOrderMetaDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clientName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  salesRep?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  quoteNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  workOrderDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  deliveryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  companyName?: string;
}

export class ReviewImportItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  item_code?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  raw_text!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  normalized_name!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  product_type!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  category!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes_normalized?: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  length?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  width?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  height?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  thickness?: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  source!: string;

  @ApiProperty({ enum: ['item_list', 'notes'] })
  @IsIn(['item_list', 'notes'])
  source_type!: 'item_list' | 'notes';

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(['reused', 'created'])
  library_status?: 'reused' | 'created';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  sort_order?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sort_label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  images?: Array<{ filename: string; url: string }>;
}

export class ConfirmImportDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sessionId!: string;

  @ApiPropertyOptional({ type: ImportOrderMetaDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ImportOrderMetaDto)
  meta?: ImportOrderMetaDto;

  @ApiProperty({ type: [ReviewImportItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewImportItemDto)
  final_items!: ReviewImportItemDto[];
}

export class ImportAiStatusDto {
  @ApiProperty()
  reachable!: boolean;

  @ApiProperty()
  endpoint!: string;

  @ApiProperty()
  understandingModel!: string;

  @ApiProperty()
  structuringModel!: string;
}

export class ImportSummaryDto {
  @ApiProperty()
  extractedItems!: number;

  @ApiProperty()
  ignoredNotes!: number;

  @ApiProperty()
  reusedLibraryItems!: number;

  @ApiProperty()
  createdLibraryItems!: number;
}

export class ParseImportResponseDto {
  @ApiProperty()
  sessionId!: string;

  @ApiProperty({ enum: ImportFileType })
  fileType!: ImportFileType;

  @ApiProperty({ enum: ImportStatus })
  status!: ImportStatus;

  @ApiProperty({ type: ImportOrderMetaDto })
  meta!: ImportOrderMetaDto;

  @ApiProperty({ type: [ReviewImportItemDto] })
  final_items!: ReviewImportItemDto[];

  @ApiProperty({ type: [String] })
  warnings!: string[];

  @ApiProperty({ type: ImportAiStatusDto })
  ai!: ImportAiStatusDto;

  @ApiProperty({ type: ImportSummaryDto })
  summary!: ImportSummaryDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rawTextPreview?: string;

  @ApiPropertyOptional()
  @IsOptional()
  extracted_images?: Array<{ filename: string; url: string }>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  uploadedFilePath?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  uploadedFileSize?: number;
}

export class TranslatePreviewDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  text!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  context?: string;
}

export class TranslatePreviewResponseDto {
  @ApiProperty()
  sourceText!: string;

  @ApiProperty()
  englishText!: string;
}

export class SaveTranslationCorrectionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sourceText!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  englishText!: string;
}

export class SaveTranslationCorrectionResponseDto {
  @ApiProperty()
  sourceText!: string;

  @ApiProperty()
  englishText!: string;
}
