import { Controller, Get, Post, Param, Query, UseGuards, Patch, Body, Delete } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { MachinesService } from './machines.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Machines')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('machines')
export class MachinesController {
  constructor(private machinesService: MachinesService) {}

  @Post()
  @Permissions('MACHINES_CREATE')
  @ApiOperation({ summary: 'Create new machine' })
  create(@Body() payload: any, @CurrentUser('tenantId') tenantId: string) {
    return this.machinesService.create(payload, tenantId);
  }

  @Get()
  @Permissions('MACHINES_VIEW', 'MACHINE_ASSIGN')
  @ApiOperation({ summary: 'List all machines' })
  findAll(@CurrentUser('tenantId') tenantId: string) {
    return this.machinesService.findAll(tenantId);
  }

  @Get(':id')
  @Permissions('MACHINES_VIEW')
  @ApiOperation({ summary: 'Get machine details with recent capacity data' })
  findOne(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.machinesService.findOne(id, tenantId);
  }

  @Get(':id/availability')
  @ApiOperation({ summary: 'Get machine availability for date range' })
  @ApiQuery({ name: 'startDate', required: true, example: '2026-03-01' })
  @ApiQuery({ name: 'endDate', required: true, example: '2026-03-31' })
  getAvailability(
    @Param('id') id: string,
    @CurrentUser('tenantId') tenantId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.machinesService.getAvailability(id, tenantId, startDate, endDate);
  }

  @Patch(':id')
  @Permissions('MACHINES_EDIT')
  @ApiOperation({ summary: 'Update machine status or specs' })
  updateMachine(
    @Param('id') id: string,
    @Body() payload: any,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.machinesService.updateMachine(id, payload, tenantId);
  }

  @Delete(':id')
  @Permissions('MACHINES_DELETE')
  @ApiOperation({ summary: 'Delete machine' })
  remove(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.machinesService.remove(id, tenantId);
  }
}
