import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { DemandService } from './demand.service';

@ApiTags('Demand')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('demand')
export class DemandController {
  constructor(private readonly service: DemandService) {}

  @Get('aggregate')
  @Permissions('ORDERS_VIEW')
  aggregate(
    @CurrentUser('tenantId') tenantId: string,
    @Query('materialCategory') materialCategory?: string,
  ) {
    return this.service.aggregate(tenantId, { materialCategory });
  }

  @Post('generate-po')
  @Permissions('ORDERS_EDIT')
  generatePo(
    @Body() dto: { supplierId: string; materialIds: string[] },
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.generatePurchaseOrder(tenantId, dto.supplierId, dto.materialIds);
  }
}
