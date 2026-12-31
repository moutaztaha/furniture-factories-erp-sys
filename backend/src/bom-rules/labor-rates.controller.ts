import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { LaborRatesService } from './labor-rates.service';

@ApiTags('Labor Rates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('labor-rates')
export class LaborRatesController {
  constructor(private readonly service: LaborRatesService) {}

  @Get()
  @Permissions('ORDERS_VIEW')
  list(@CurrentUser('tenantId') tenantId: string) {
    return this.service.list(tenantId);
  }

  @Post()
  @Permissions('ORDERS_EDIT')
  create(
    @Body() body: { code: string; name: string; costPerHour: number; isActive?: boolean },
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.create(tenantId, body);
  }

  @Patch(':id')
  @Permissions('ORDERS_EDIT')
  update(
    @Param('id') id: string,
    @Body() body: Partial<{ code: string; name: string; costPerHour: number; isActive: boolean }>,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.update(id, tenantId, body);
  }

  @Delete(':id')
  @Permissions('ORDERS_EDIT')
  remove(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.remove(id, tenantId);
  }
}
