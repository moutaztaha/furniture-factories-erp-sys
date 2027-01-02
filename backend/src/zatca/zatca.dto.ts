import { Type } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, ValidateNested } from 'class-validator';
import { ZatcaEnvString, ZatcaSubTypeString } from './fatoority-sdk.service';

/** Only what the seller may edit: never the keys, credentials, counter or hash. */
export class UpsertZatcaConfigDto {
  @IsString()
  @IsNotEmpty()
  sellerName: string;

  @IsString()
  sellerNameAr: string;

  @IsString()
  @IsNotEmpty()
  vatNumber: string;

  @IsString()
  crNumber: string;

  @IsString()
  @IsOptional()
  streetAddress?: string | null;

  @IsString()
  @IsOptional()
  buildingNumber?: string | null;

  @IsString()
  @IsOptional()
  city?: string | null;

  @IsString()
  @IsOptional()
  postalCode?: string | null;

  @IsString()
  @IsOptional()
  district?: string | null;

  @IsString()
  @IsOptional()
  countryCode?: string;

  @IsIn(['SIMPLIFIED', 'STANDARD'])
  @IsOptional()
  invoiceSubType?: ZatcaSubTypeString;
}

export class GenerateCsrDto {
  @IsString()
  @IsOptional()
  commonName?: string;

  @IsString()
  @IsOptional()
  serialNumber?: string;

  @IsString()
  @IsOptional()
  organizationUnitName?: string;

  @IsString()
  @IsOptional()
  locationAddress?: string;

  @IsString()
  @IsOptional()
  businessCategory?: string;

  @Matches(/^(1100|1000|0100)$/, { message: 'invoiceType must be 1100, 1000 or 0100' })
  @IsOptional()
  invoiceType?: string;

  @IsIn(['NON_PRODUCTION', 'SIMULATION', 'PRODUCTION'])
  @IsOptional()
  environment?: ZatcaEnvString;
}

export class OnboardComplianceDto {
  @IsString()
  @IsNotEmpty()
  otp: string;
}

export class ZatcaBuyerDto {
  @IsString()
  @IsOptional()
  vatNumber?: string;

  @IsString()
  @IsOptional()
  crNumber?: string;

  @IsString()
  @IsNotEmpty()
  street: string;

  @IsString()
  @IsNotEmpty()
  buildingNumber: string;

  @IsString()
  @IsNotEmpty()
  city: string;

  @IsString()
  @IsNotEmpty()
  postalCode: string;

  @IsString()
  @IsNotEmpty()
  district: string;

  @IsString()
  @IsOptional()
  countryCode?: string;
}

export class GenerateZatcaInvoiceDto {
  @IsIn(['SIMPLIFIED', 'STANDARD'])
  @IsOptional()
  invoiceSubType?: ZatcaSubTypeString;

  /** Needed for a standard invoice. The VAT number defaults to the tax ID of the customer. */
  @ValidateNested()
  @Type(() => ZatcaBuyerDto)
  @IsOptional()
  buyer?: ZatcaBuyerDto;
}
