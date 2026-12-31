import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Priority } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class SubstitutionLayerDto {
  @ApiProperty()
  @IsString()
  materialId: string;

  @ApiProperty()
  @IsNumber()
  thickness: number;
}

export class SubstitutionChoiceDto {
  @ApiProperty({ description: 'BomPart id this substitution applies to' })
  @IsString()
  bomPartId: string;

  @ApiProperty({ enum: ['SHEET_FIT', 'THICKNESS'] })
  @IsIn(['SHEET_FIT', 'THICKNESS'])
  reason: 'SHEET_FIT' | 'THICKNESS';

  @ApiPropertyOptional({ description: 'Selected MaterialSheetSize id (when reason=SHEET_FIT)' })
  @IsOptional()
  @IsString()
  chosenSheetSizeId?: string;

  @ApiPropertyOptional({
    description: 'Selected layer stack (when reason=THICKNESS). Length 1..maxLayers.',
    type: [SubstitutionLayerDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubstitutionLayerDto)
  chosenLayers?: SubstitutionLayerDto[];

  // Snapshot fields the UI sends so the server can persist what was shown at choice time.
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  deltaMm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  totalCostPerSquareMeter?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  costPerSheet?: number;
}

export class CreatePreCalculatedOrderDto {
  @ApiPropertyOptional({ description: 'Optional draft number — auto-generated if omitted' })
  @IsOptional()
  @IsString()
  orderNumber?: string;

  @ApiPropertyOptional({ description: 'Existing customer to link. When omitted, pickOrCreateCustomer uses clientName + mobile to match or create one.' })
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  clientName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clientMobile?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clientAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  salesRep?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  quoteNumber?: string;

  @ApiProperty()
  @IsDateString()
  orderDate: string;

  @ApiProperty()
  @IsDateString()
  dueDate: string;

  @ApiPropertyOptional({ enum: Priority })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

}

export class UpdatePreCalculatedOrderDto {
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
  dueDate?: string;

  @ApiPropertyOptional({ enum: Priority })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreatePreCalculatedOrderItemDto {
  @ApiProperty()
  @IsUUID()
  modelId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  parameters?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  options?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Color overrides for metal parts: { bomPartId: selectedColor }' })
  @IsOptional()
  @IsObject()
  metalColorOverrides?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Wood material overrides: { originalMaterialId: newMaterialId }' })
  @IsOptional()
  @IsObject()
  woodMaterialOverrides?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Edge band overrides: { originalMaterialId: newMaterialId }' })
  @IsOptional()
  @IsObject()
  edgeBandOverrides?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Dimension overrides: { width, height, depth }' })
  @IsOptional()
  @IsObject()
  dimensionOverrides?: Record<string, number>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: 'Markup percentage applied to calculated unit cost' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  profitPct?: number;

  @ApiPropertyOptional({ description: 'Waste percentage used for sheet/material costing' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  wastePct?: number;

  @ApiPropertyOptional({ description: 'Extra overhead cost per unit' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  overheadCost?: number;

  @ApiPropertyOptional({ description: 'Manually accepted unit cost' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedUnitCost?: number;

  @ApiPropertyOptional({ description: 'Manually accepted selling price' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  sellingPrice?: number;

  @ApiPropertyOptional({
    description: 'Sales-rep choices from the BOM rules checkers (sheet fit / thickness substitutes).',
    type: [SubstitutionChoiceDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubstitutionChoiceDto)
  substitutions?: SubstitutionChoiceDto[];

  @ApiPropertyOptional({
    enum: ['CHARGE_FULL_SHEET', 'POOL_BY_COLOR_WITHIN_ORDER'],
    description:
      'Per-item sheet pooling override. Defaults to the tenant setting in OperationalSettings.sheetWastePolicy.',
  })
  @IsOptional()
  @IsIn(['CHARGE_FULL_SHEET', 'POOL_BY_COLOR_WITHIN_ORDER'])
  sheetWastePolicy?: 'CHARGE_FULL_SHEET' | 'POOL_BY_COLOR_WITHIN_ORDER';
}

export class PreviewPreCalculatedOrderCostDto extends CreatePreCalculatedOrderItemDto {}
