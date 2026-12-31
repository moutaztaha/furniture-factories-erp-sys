import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AmendmentsService } from './amendments.service';

@ApiTags('Order Amendments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('orders/:orderId/amendments')
export class AmendmentsController {
  constructor(private service: AmendmentsService) {}

  @Get()
  @Permissions('ORDERS_VIEW')
  @ApiOperation({ summary: 'List amendments for an order' })
  list(
    @Param('orderId') orderId: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.list(orderId, tenantId);
  }

  @Get(':amendmentId')
  @Permissions('ORDERS_VIEW')
  @ApiOperation({ summary: 'Get amendment detail' })
  getOne(
    @Param('orderId') orderId: string,
    @Param('amendmentId') amendmentId: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.getOne(orderId, amendmentId, tenantId);
  }

  @Post()
  @Permissions('ORDERS_EDIT')
  @ApiOperation({ summary: 'Create amendment request' })
  create(
    @Param('orderId') orderId: string,
    @Body() dto: { reason: string; itemChanges: any[]; autoApprove?: boolean },
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.service.create(orderId, dto, tenantId, userId);
  }

  @Post(':amendmentId/approve')
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Approve and apply amendment (manager only)' })
  approve(
    @Param('orderId') orderId: string,
    @Param('amendmentId') amendmentId: string,
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.service.approve(orderId, amendmentId, tenantId, userId);
  }

  @Post(':amendmentId/reject')
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Reject amendment (manager only)' })
  reject(
    @Param('orderId') orderId: string,
    @Param('amendmentId') amendmentId: string,
    @Body() dto: { reason?: string },
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.service.reject(orderId, amendmentId, tenantId, userId, dto.reason);
  }
}
