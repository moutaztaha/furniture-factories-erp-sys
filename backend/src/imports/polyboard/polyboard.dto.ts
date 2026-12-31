import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

export class CommitPolyBoardDto {
  @ApiProperty({ enum: ['BOM_TEMPLATE', 'PCO', 'PRODUCTION_ORDER', 'ADD_SAMPLE'] })
  @IsIn(['BOM_TEMPLATE', 'PCO', 'PRODUCTION_ORDER', 'ADD_SAMPLE'])
  target: 'BOM_TEMPLATE' | 'PCO' | 'PRODUCTION_ORDER' | 'ADD_SAMPLE';

  // ─── BOM Template ─────────────────────────────────────
  @ApiPropertyOptional({ description: 'Cabinet index in the preview to turn into a template' })
  @IsOptional()
  @IsNumber()
  cabinetIndex?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  modelCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  modelName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  existingModelId?: string;

  @ApiPropertyOptional({ description: 'Target template id when reason=ADD_SAMPLE' })
  @IsOptional()
  @IsUUID()
  bomTemplateId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  templateName?: string;

  // ─── PCO & Production Order shared ────────────────────
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clientName?: string;

  @ApiPropertyOptional({ description: 'ISO date string' })
  @IsOptional()
  @IsString()
  dueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  salesRep?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  // PCO needs a target ProductModel to attach each cabinet as an item
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  modelId?: string;

  // ─── Alias confirmations ──────────────────────────────
  @ApiPropertyOptional({
    description: 'Map of raw PolyBoard material label → confirmed materialId. Persisted for future imports.',
  })
  @IsOptional()
  @IsObject()
  aliasesToSave?: Record<string, string>;
}

export class SaveAliasDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  alias: string;

  @ApiProperty()
  @IsUUID()
  materialId: string;
}
