import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConfigurationGroupType, ConfigurationInputKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateProductModelDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  category: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultConstructionMethodId?: string;
}

export class UpdateProductModelDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  defaultConstructionMethodId?: string;
}

export class DuplicateModelDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;
}

export class CreateConfigurationGroupDto {
  @ApiProperty()
  @IsUUID()
  modelId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ enum: ConfigurationGroupType })
  @IsOptional()
  @IsEnum(ConfigurationGroupType)
  type?: ConfigurationGroupType;

  @ApiPropertyOptional({ enum: ConfigurationInputKind })
  @IsOptional()
  @IsEnum(ConfigurationInputKind)
  inputKind?: ConfigurationInputKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  parameterKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  validationJson?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  displayOrder?: number;
}

export class UpdateConfigurationGroupDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  modelId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ enum: ConfigurationGroupType })
  @IsOptional()
  @IsEnum(ConfigurationGroupType)
  type?: ConfigurationGroupType;

  @ApiPropertyOptional({ enum: ConfigurationInputKind })
  @IsOptional()
  @IsEnum(ConfigurationInputKind)
  inputKind?: ConfigurationInputKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  parameterKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  validationJson?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  displayOrder?: number;
}

export class ReorderConfigurationGroupsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsUUID('4', { each: true })
  groupIds: string[];
}

export class CreateConfigurationOptionDto {
  @ApiProperty()
  @IsUUID()
  groupId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  optionCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  value?: any;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  priceModifier?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  displayOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateConfigurationOptionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  groupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  optionCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  value?: any;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  priceModifier?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  displayOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateModelRuleDto {
  @ApiProperty()
  @IsUUID()
  modelId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty()
  @IsObject()
  conditionJson: Record<string, any>;

  @ApiProperty()
  @IsObject()
  actionJson: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateConfiguredItemDto {
  @ApiProperty()
  @IsUUID()
  modelId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  orderId?: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  estimatedUnitCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  sellingPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  lineCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  lineTotal?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  marginPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  costingJson?: Record<string, any>;
}

export class ConfiguredItemSummaryDto {
  @ApiProperty()
  @IsUUID()
  id: string;

  @ApiProperty()
  @IsString()
  generatedCode: string;

  @ApiProperty()
  @IsString()
  summary: string;
}

export class ConfigurationSummaryRequestDto {
  @ApiProperty()
  @IsUUID()
  modelId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  parameters?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  options?: Record<string, any>;
}
