import { IsString, IsOptional, IsNumber, IsBoolean, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateEmployeeDto {
  @IsString()
  fullName: string;

  @IsString()
  @IsOptional()
  employeeCode?: string;

  @IsString()
  @IsOptional()
  department?: string;

  @IsString()
  @IsOptional()
  role?: string;

  @IsNumber()
  @IsOptional()
  baseSalary?: number;

  @IsNumber()
  @IsOptional()
  taxRate?: number;

  @IsNumber()
  @IsOptional()
  deductionsRate?: number;

  // KSA fields
  @IsString()
  @IsOptional()
  nationalId?: string;

  @IsString()
  @IsOptional()
  nationality?: string;

  @IsBoolean()
  @IsOptional()
  isSaudi?: boolean;

  @IsString()
  @IsOptional()
  joinDate?: string;

  @IsString()
  @IsOptional()
  exitDate?: string;

  @IsString()
  @IsOptional()
  payCycle?: string;

  @IsString()
  @IsOptional()
  bankName?: string;

  @IsString()
  @IsOptional()
  iban?: string;
}

export class UpdateEmployeeDto {
  @IsString()
  @IsOptional()
  fullName?: string;

  @IsString()
  @IsOptional()
  employeeCode?: string;

  @IsString()
  @IsOptional()
  department?: string;

  @IsString()
  @IsOptional()
  role?: string;

  @IsNumber()
  @IsOptional()
  baseSalary?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsString()
  @IsOptional()
  nationalId?: string;

  @IsString()
  @IsOptional()
  nationality?: string;

  @IsBoolean()
  @IsOptional()
  isSaudi?: boolean;

  @IsString()
  @IsOptional()
  joinDate?: string;

  @IsString()
  @IsOptional()
  exitDate?: string;

  @IsString()
  @IsOptional()
  payCycle?: string;

  @IsString()
  @IsOptional()
  bankName?: string;

  @IsString()
  @IsOptional()
  iban?: string;
}

export class CreateAttendanceDto {
  @IsString()
  employeeId: string;

  @IsString()
  attendanceDate: string; // YYYY-MM-DD

  @IsString()
  @IsOptional()
  checkIn?: string; // HH:mm

  @IsString()
  @IsOptional()
  checkOut?: string; // HH:mm

  @IsNumber()
  @IsOptional()
  hours?: number;
}

export class CreatePayrollRunDto {
  @IsString()
  runDate: string; // YYYY-MM-DD

  @IsString()
  @IsOptional()
  description?: string;
}

export class GeneratePayrollDto {
  @IsString()
  from: string; // YYYY-MM-DD

  @IsString()
  to: string; // YYYY-MM-DD

  @IsString()
  @IsOptional()
  description?: string;

  @IsArray()
  @IsOptional()
  employeeIds?: string[];
}

export class PayRunDto {
  @IsString()
  cashAccountId: string;
}

export class UpsertSalaryStructureDto {
  @IsNumber()
  @IsOptional()
  basic?: number;

  @IsNumber()
  @IsOptional()
  housing?: number;

  @IsNumber()
  @IsOptional()
  transport?: number;

  @IsNumber()
  @IsOptional()
  food?: number;

  @IsOptional()
  otherAllowances?: any;

  @IsString()
  @IsOptional()
  effectiveFrom?: string;

  @IsString()
  @IsOptional()
  effectiveTo?: string;
}

export class CreateLoanDto {
  @IsString()
  employeeId: string;

  @IsString()
  @IsOptional()
  type?: string;

  @IsNumber()
  totalAmount: number;

  @IsNumber()
  monthlyDeduction: number;

  @IsString()
  startDate: string;

  @IsString()
  @IsOptional()
  endDate?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

