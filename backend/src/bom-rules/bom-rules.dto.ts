import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateBomRulesSettingsDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10)
  thicknessToleranceMm?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  maxLayers?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  trimAllowanceMm?: number;

  @ApiPropertyOptional({ description: 'Labor rate code used to compute the labor bucket of PCO costs' })
  @IsOptional()
  @IsString()
  defaultLaborRateCode?: string | null;

  @ApiPropertyOptional({ description: 'If true, posting an order reserves BOM materials from stock.' })
  @IsOptional()
  autoReserveOnPost?: boolean;

  @ApiPropertyOptional({ description: 'If true, posting an order creates a DRAFT sales invoice.' })
  @IsOptional()
  autoInvoiceOnPost?: boolean;
}

class BomPreviewRowDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bomPartId?: string;

  @ApiProperty()
  @IsString()
  partName: string;

  @ApiProperty()
  @IsNumber()
  width: number;

  @ApiProperty()
  @IsNumber()
  height: number;

  @ApiProperty()
  @IsNumber()
  quantity: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  thickness?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  materialId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAccessory?: boolean;
}

export class SheetFitCheckDto {
  @ApiProperty({ type: [BomPreviewRowDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomPreviewRowDto)
  rows: BomPreviewRowDto[];
}

export class ThicknessSubstituteDto {
  @ApiProperty({ type: [BomPreviewRowDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BomPreviewRowDto)
  rows: BomPreviewRowDto[];
}

const BOM_RULE_TYPES = ['COST_MARKUP', 'MATERIAL_SUBSTITUTE', 'THICKNESS_SUBSTITUTE', 'CONSTRAINT', 'AUTO_INCLUDE', 'QUANTITY_MULTIPLIER', 'EDGE_BAND_AUTO', 'GRAIN_OVERRIDE', 'WASTE_FACTOR', 'MIN_OFFCUT'] as const;
const BOM_RULE_OPERATORS = ['==', '!=', 'contains', 'startsWith', 'endsWith', '>', '<', '>=', '<='] as const;

export class CreateBomRuleDto {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiProperty({ enum: BOM_RULE_TYPES })
  @IsString()
  type: (typeof BOM_RULE_TYPES)[number];

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @IsInt()
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conditionKey?: string;

  @ApiPropertyOptional({ enum: BOM_RULE_OPERATORS })
  @IsOptional()
  @IsString()
  conditionOperator?: (typeof BOM_RULE_OPERATORS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conditionValue?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actionValue?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBomRuleDto extends CreateBomRuleDto {}
