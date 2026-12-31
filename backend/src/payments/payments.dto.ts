import { IsString, IsNumber, IsOptional, IsArray, ValidateNested, IsDateString, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class AllocationDto {
  @IsString()
  docType: string; // SALES_INVOICE | PURCHASE_ORDER

  @IsString()
  docId: string;

  @IsNumber()
  amount: number;
}

export class CreatePaymentDto {
  @IsIn(['RECEIPT', 'PAYMENT'])
  direction: string;

  @IsOptional()
  @IsDateString()
  paymentDate?: string;

  @IsIn(['CASH', 'BANK', 'CHEQUE', 'TRANSFER'])
  method: string;

  @IsOptional()
  @IsString()
  cashAccountId?: string;

  @IsOptional()
  @IsString()
  bankReference?: string;

  @IsIn(['CUSTOMER', 'SUPPLIER', 'EMPLOYEE'])
  partyType: string;

  @IsString()
  partyId: string;

  @IsString()
  partyName: string;

  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationDto)
  allocations?: AllocationDto[];
}
