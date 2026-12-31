// ============================================================
// Capacity Controller - Load, forecasting, and shift management
// ============================================================

import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CapacityService } from './capacity.service';
import { IsString, IsDateString, IsOptional, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

class UpsertCapacityDto {
  @IsString() machineId: string;
  @IsDateString() date: string;
  @IsOptional() @IsString() shiftStart?: string;
  @IsOptional() @IsString() shiftEnd?: string;
  @IsOptional() @IsNumber() @Min(0) availableMinutes?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) efficiencyFactor?: number;
  @IsOptional() @IsNumber() @Min(0) downtimeMinutes?: number;
  @IsOptional() @IsNumber() @Min(0) laborCount?: number;
}

@ApiTags('Capacity')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('capacity')
export class CapacityController {
  constructor(private capacityService: CapacityService) {}

  @Get('machines')
  @ApiOperation({ summary: 'Get machine load for date range' })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  async getMachineLoad(
    @CurrentUser('tenantId') tenantId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const start = startDate ? new Date(startDate) : new Date();
    const end = endDate ? new Date(endDate) : (() => {
      const d = new Date(); d.setDate(d.getDate() + 7); return d;
    })();
    return this.capacityService.calculateMachineLoad(tenantId, start, end);
  }

  @Get('departments')
  @ApiOperation({ summary: 'Get department-level load summary' })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  async getDepartmentLoad(
    @CurrentUser('tenantId') tenantId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const start = startDate ? new Date(startDate) : new Date();
    const end = endDate ? new Date(endDate) : (() => {
      const d = new Date(); d.setDate(d.getDate() + 7); return d;
    })();
    return this.capacityService.getDepartmentLoad(tenantId, start, end);
  }

  @Get('forecast')
  @ApiOperation({ summary: 'Forecast bottlenecks for next N days' })
  @ApiQuery({ name: 'days', required: false })
  async forecastBottlenecks(
    @CurrentUser('tenantId') tenantId: string,
    @Query('days') days?: string,
  ) {
    return this.capacityService.forecastBottlenecks(tenantId, days ? parseInt(days) : 7);
  }

  @Post('shift')
  @ApiOperation({ summary: 'Upsert machine shift/capacity for a date' })
  async upsertShift(
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: UpsertCapacityDto,
  ) {
    return this.capacityService.upsertCapacity(tenantId, {
      ...dto,
      date: new Date(dto.date),
    });
  }
}
