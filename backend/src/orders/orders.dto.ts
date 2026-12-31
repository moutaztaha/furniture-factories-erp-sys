import { IsString, IsNotEmpty, IsOptional, IsEnum, IsDateString, IsBoolean } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationDto } from '../common/dto/pagination.dto';
import { OrderStatus, Priority } from '@prisma/client';

export class CreateOrderDto {
  @ApiProperty({ example: 'ORD-2026-001' })
  @IsString() @IsNotEmpty()
  orderNumber: string;

  @ApiProperty({ example: 'ABC Furniture Co.' })
  @IsString() @IsNotEmpty()
  clientName: string;

  @ApiPropertyOptional({ example: 'Mohammed Shibl' })
  @IsOptional() @IsString()
  salesRep?: string;

  @ApiPropertyOptional({ example: '18202' })
  @IsOptional() @IsString()
  quoteNumber?: string;

  @ApiProperty({ example: '2026-03-26' })
  @IsDateString()
  orderDate: string;

  @ApiProperty({ example: '2026-04-15' })
  @IsDateString()
  dueDate: string;

  @ApiPropertyOptional({ enum: Priority, default: 'MEDIUM' })
  @IsOptional() @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  locationUrl?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  city?: string;

  @ApiPropertyOptional({ description: 'Assigned Wood Panels supervisor user ID' })
  @IsOptional() @IsString()
  woodPanelSupervisorId?: string;

  @ApiPropertyOptional({ description: 'Whether due date is the original client date (no 2-day buffer)' })
  @IsOptional() @IsBoolean()
  isOriginalDueDate?: boolean;

  @ApiPropertyOptional()
  @IsOptional() @IsDateString()
  completedAt?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  delayReason?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  delayDepartment?: string;
}

export class UpdateOrderDto {
  @ApiPropertyOptional() @IsOptional() @IsString()
  clientName?: string;

  @ApiPropertyOptional() @IsOptional() @IsString()
  salesRep?: string;

  @ApiPropertyOptional() @IsOptional() @IsString()
  quoteNumber?: string;

  @ApiPropertyOptional() @IsOptional() @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({ enum: Priority })
  @IsOptional() @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional() @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional() @IsOptional() @IsString()
  notes?: string;

  @ApiPropertyOptional() @IsOptional() @IsString()
  locationUrl?: string;

  @ApiPropertyOptional() @IsOptional() @IsString()
  city?: string;

  @ApiPropertyOptional({ description: 'Assigned Wood Panels supervisor user ID (null to clear)' })
  @IsOptional() @IsString()
  woodPanelSupervisorId?: string;

  @ApiPropertyOptional({ description: 'Whether due date is the original client date (no 2-day buffer)' })
  @IsOptional() @IsBoolean()
  isOriginalDueDate?: boolean;

  @ApiPropertyOptional()
  @IsOptional() @IsDateString()
  completedAt?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  delayReason?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  delayDepartment?: string;
}

export class UpdateDepartmentProgressDto {
  @ApiPropertyOptional()
  @IsOptional()
  deptUpdates?: Array<{ deptType: string; status: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING' }>;

  @ApiPropertyOptional()
  @IsOptional()
  itemStepUpdates?: Array<{ stepId: string; status: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING' }>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  delayDepartment?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  delayReason?: string;
}

import { Transform } from 'class-transformer';

export class ListOrdersDto extends PaginationDto {
  @ApiPropertyOptional({ enum: OrderStatus, isArray: true })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',') : value))
  @IsEnum(OrderStatus, { each: true })
  status?: OrderStatus | OrderStatus[];

  @ApiPropertyOptional({ enum: Priority, isArray: true })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',') : value))
  @IsEnum(Priority, { each: true })
  priority?: Priority | Priority[];

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  clientName?: string;
}
