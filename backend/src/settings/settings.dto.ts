import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, ValidateNested } from 'class-validator';

class UpdateAcknowledgementSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  firstStepRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  woodRouteRequiresEveryStep?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  nonWoodIntermediateAutoAcknowledge?: boolean;
}

class UpdateOperationalSettingsDto {
  @ApiPropertyOptional({ type: UpdateAcknowledgementSettingsDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateAcknowledgementSettingsDto)
  acknowledgements?: UpdateAcknowledgementSettingsDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  excelMapping?: {
    orderNumber?: string;
    clientName?: string;
    salesRep?: string;
    quoteNumber?: string;
    workOrderDate?: string;
    deliveryDate?: string;
    qtyColumn?: string;
  };

  @ApiPropertyOptional({ enum: ['CHARGE_FULL_SHEET', 'POOL_BY_COLOR_WITHIN_ORDER'] })
  @IsOptional()
  @IsString()
  sheetWastePolicy?: 'CHARGE_FULL_SHEET' | 'POOL_BY_COLOR_WITHIN_ORDER';

  @ApiPropertyOptional({ description: 'Trim allowance per edged side in centimeters', example: 6 })
  @IsOptional()
  edgeBandTrimCmPerSide?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  excelStatusDropdowns?: {
    woodPanels?: string[];
    carpentry?: string[];
    upholstery?: string[];
    metal?: string[];
  };

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  delayReasons?: string[];
}

class UpdateNotificationSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  pushEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  chatEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  alertBroadcastEnabled?: boolean;
}

class UpdateRegionalSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currency?: string;
}

export class UpdateAppSettingsDto {
  @ApiPropertyOptional({ type: UpdateOperationalSettingsDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateOperationalSettingsDto)
  operations?: UpdateOperationalSettingsDto;

  @ApiPropertyOptional({ type: UpdateNotificationSettingsDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateNotificationSettingsDto)
  notifications?: UpdateNotificationSettingsDto;

  @ApiPropertyOptional({ type: UpdateRegionalSettingsDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateRegionalSettingsDto)
  regional?: UpdateRegionalSettingsDto;
}

export class ManageClientNameDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  value!: string;
}

export class ManageItemLibraryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  itemCode!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  normalizedName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  normalizedNameAr?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productType!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  category!: string;
}

export class ResetImportDataDto {
  @ApiProperty({ example: 'RESET_IMPORT_DATA' })
  @IsString()
  @IsNotEmpty()
  confirmText!: string;
}
