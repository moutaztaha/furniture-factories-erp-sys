import { IsString, IsNumber, IsOptional, IsDateString, IsIn, IsBoolean, Min } from 'class-validator';

// ─── Expense ────────────────────────────────────────────────────────

export class CreateExpenseDto {
  @IsOptional()
  @IsDateString()
  expenseDate?: string;

  @IsString()
  categoryId: string;

  @IsString()
  description: string;

  @IsOptional()
  @IsString()
  vendorName?: string;

  @IsIn(['CASH', 'BANK', 'CREDIT'])
  paymentMethod: string;

  @IsOptional()
  @IsString()
  cashAccountId?: string;

  @IsOptional()
  @IsString()
  creditorName?: string;

  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsNumber()
  vatRate?: number;

  @IsOptional()
  @IsString()
  costCentreId?: string;

  @IsOptional()
  @IsString()
  receiptPath?: string;
}

export class RejectExpenseDto {
  @IsString()
  reason: string;
}

// ─── Expense Category ───────────────────────────────────────────────

export class CreateExpenseCategoryDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  nameAr?: string;

  @IsString()
  glAccountId: string;

  @IsOptional()
  @IsNumber()
  vatDefault?: number;

  @IsOptional()
  @IsNumber()
  approvalThreshold?: number;
}

export class UpdateExpenseCategoryDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  nameAr?: string;

  @IsOptional()
  @IsString()
  glAccountId?: string;

  @IsOptional()
  @IsNumber()
  vatDefault?: number;

  @IsOptional()
  @IsNumber()
  approvalThreshold?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ─── Cash Account ───────────────────────────────────────────────────

export class CreateCashAccountDto {
  @IsString()
  name: string;

  @IsIn(['CASH', 'BANK'])
  type: string;

  @IsString()
  glAccountId: string;

  @IsOptional()
  @IsNumber()
  openingBalance?: number;

  @IsOptional()
  @IsString()
  custodianId?: string;
}

// ─── Cash Transfer ──────────────────────────────────────────────────

export class CreateCashTransferDto {
  @IsString()
  fromAccountId: string;

  @IsString()
  toAccountId: string;

  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsDateString()
  transferDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
