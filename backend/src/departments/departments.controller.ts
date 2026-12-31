import {
  Controller, Get, Post, Put, Delete,
  Param, Body, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { DepartmentsService, CreateDepartmentDto, UpdateDepartmentDto } from './departments.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Departments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('departments')
export class DepartmentsController {
  constructor(private deptService: DepartmentsService) {}

  @Get()
  @ApiOperation({ summary: 'List all departments' })
  findAll(@CurrentUser('tenantId') tenantId: string) {
    return this.deptService.findAll(tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get department with machines and staff' })
  findOne(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.deptService.findOne(id, tenantId);
  }

  @Get(':id/workload')
  @ApiOperation({ summary: 'Get department workload summary' })
  getWorkload(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.deptService.getWorkload(id, tenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new department' })
  create(
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: CreateDepartmentDto,
  ) {
    return this.deptService.create(tenantId, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a department' })
  update(
    @Param('id') id: string,
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.deptService.update(id, tenantId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a department' })
  remove(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.deptService.remove(id, tenantId);
  }
}
