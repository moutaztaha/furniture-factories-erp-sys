import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BomConditionAction } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateBomTemplateDto {
  @ApiProperty()
  @IsUUID()
  modelId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;
}

export class UpdateBomTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isActive?: boolean;
}

export class CreateBomConditionDto {
  @ApiProperty()
  @IsObject()
  conditionJson: Record<string, any>;

  @ApiPropertyOptional({ enum: BomConditionAction })
  @IsOptional()
  @IsEnum(BomConditionAction)
  action?: BomConditionAction;
}

export class CreateBomPartDto {
  @ApiProperty()
  @IsUUID()
  bomTemplateId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  partName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  materialId?: string;

  @ApiProperty()
  @IsString()
  widthFormula: string;

  @ApiProperty()
  @IsString()
  heightFormula: string;

  @ApiProperty()
  @IsString()
  quantityFormula: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  thickness?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  edgeBand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  // ─── Manufacturing Detail ────────────────────────────

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  grainDirection?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  depthFormula?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  edgeBandMaterialId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  edgeBandThickness?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  edgeBandSides?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  constructionNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  constructionMethodId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapTop?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapBottom?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapLeft?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapRight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapBetween?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  placement?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  displayOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sourcingStrategy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  defaultColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fabricationNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  sheetRuleMaxWidth?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sheetRuleGroupBelow?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sheetRuleGroupAbove?: string;

  @ApiPropertyOptional({ description: 'Minutes to cut/drill/handle one part' })
  @IsOptional()
  @IsNumber()
  laborMinutesPerUnit?: number;

  @ApiPropertyOptional({ description: 'Minutes to apply one linear meter of edge banding' })
  @IsOptional()
  @IsNumber()
  laborEdgeBandMinutesPerMeter?: number;

  @ApiPropertyOptional({ description: 'Assembly minutes per unit (cabinet-level contribution)' })
  @IsOptional()
  @IsNumber()
  laborAssemblyMinutesPerUnit?: number;

  @ApiPropertyOptional({ type: [CreateBomConditionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateBomConditionDto)
  conditions?: CreateBomConditionDto[];
}

export class UpdateBomPartDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  materialId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  widthFormula?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  heightFormula?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  quantityFormula?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  thickness?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  edgeBand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  grainDirection?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  depthFormula?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  edgeBandMaterialId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  edgeBandThickness?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  edgeBandSides?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  constructionNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  constructionMethodId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapTop?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapBottom?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapLeft?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapRight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  gapBetween?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  placement?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  displayOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sourcingStrategy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  defaultColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fabricationNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  sheetRuleMaxWidth?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sheetRuleGroupBelow?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sheetRuleGroupAbove?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  laborMinutesPerUnit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  laborEdgeBandMinutesPerMeter?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  laborAssemblyMinutesPerUnit?: number;

  @ApiPropertyOptional({ type: [CreateBomConditionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateBomConditionDto)
  conditions?: CreateBomConditionDto[];
}

// ─── Accessories ─────────────────────────────────────────

export class CreateBomAccessoryDto {
  @ApiProperty()
  @IsUUID()
  bomTemplateId: string;

  @ApiProperty()
  @IsUUID()
  materialId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  quantityFormula?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conditionKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conditionValue?: string;
}

export class UpdateBomAccessoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  materialId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  quantityFormula?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conditionKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conditionValue?: string;
}

// ─── Parametric Inference ─────────────────────────────────

export class SetReferenceDimsDto {
  @ApiProperty({ example: { W: 800, H: 720, D: 560, T: 18, BACK_T: 3, KICK: 80 } })
  @IsObject()
  dims: Record<string, number>;
}

export class ObservedRowDto {
  @ApiProperty()
  @IsString()
  partName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  grainDirection?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  constructionNote?: string;

  @ApiProperty({ description: 'Observed part width in mm at the reference size' })
  @IsNumber()
  observedWidth: number;

  @ApiProperty({ description: 'Observed part height in mm at the reference size' })
  @IsNumber()
  observedHeight: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  observedQty?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  thickness?: number;
}

export class InferRowsDto {
  @ApiPropertyOptional({
    description: 'Reference dimensions — if omitted, the template referenceDims are used',
  })
  @IsOptional()
  @IsObject()
  dims?: Record<string, number>;

  @ApiProperty({ type: [ObservedRowDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ObservedRowDto)
  rows: ObservedRowDto[];
}

export class FromObservedDto {
  @ApiProperty({ description: 'Observed width in mm at the reference size' })
  @IsNumber()
  observedWidth: number;

  @ApiProperty({ description: 'Observed height in mm at the reference size' })
  @IsNumber()
  observedHeight: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  observedQty?: number;

  @ApiPropertyOptional({
    description: 'Override the template-level reference dims just for this call',
  })
  @IsOptional()
  @IsObject()
  dims?: Record<string, number>;

  /** If true, persist the suggested formulas onto the part. */
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  persist?: boolean;
}

export class AddSampleDto {
  @ApiProperty({ example: { W: 900, H: 900, D: 600, T: 18 } })
  @IsObject()
  dims: Record<string, number>;

  @ApiPropertyOptional({
    description: 'Observed part dimensions at this sample size, keyed by partId',
    example: { 'part-uuid-1': { observedWidth: 600, observedHeight: 900 } },
  })
  @IsOptional()
  @IsObject()
  partObservations?: Record<string, { observedWidth: number; observedHeight: number; observedQty?: number }>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  source?: string;
}
