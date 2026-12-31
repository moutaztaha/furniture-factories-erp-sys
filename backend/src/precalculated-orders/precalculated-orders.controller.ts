import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  CreatePreCalculatedOrderDto,
  CreatePreCalculatedOrderItemDto,
  PreviewPreCalculatedOrderCostDto,
  UpdatePreCalculatedOrderDto,
} from './precalculated-orders.dto';
import { PreCalculatedOrdersService } from './precalculated-orders.service';
import { QuotePdfService } from './quote-pdf.service';

@ApiTags('Pre Calculated Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('precalculated-orders')
export class PreCalculatedOrdersController {
  constructor(
    private readonly service: PreCalculatedOrdersService,
    private readonly quotePdf: QuotePdfService,
  ) {}

  @Get()
  @Permissions('ORDERS_VIEW')
  list(
    @CurrentUser('tenantId') tenantId: string,
    @Query('createdById') createdById?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.service.list(tenantId, { createdById, status, search });
  }

  @Post()
  @Permissions('ORDERS_CREATE')
  create(@Body() dto: CreatePreCalculatedOrderDto, @CurrentUser() user: any) {
    return this.service.create(dto, user.tenantId, user.sub);
  }

  @Get(':id/quote-pdf')
  @Permissions('ORDERS_VIEW')
  async downloadQuotePdf(
    @Param('id') id: string,
    @CurrentUser('tenantId') tenantId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.quotePdf.render(id, tenantId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="quote-${id}.pdf"`);
    res.end(buffer);
  }

  @Get(':id')
  @Permissions('ORDERS_VIEW')
  findOne(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.findOne(id, tenantId);
  }

  @Patch(':id')
  @Permissions('ORDERS_EDIT')
  update(@Param('id') id: string, @Body() dto: UpdatePreCalculatedOrderDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.update(id, dto, tenantId);
  }

  @Delete(':id')
  @Permissions('ORDERS_DELETE')
  remove(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.remove(id, tenantId);
  }

  @Post(':id/items')
  @Permissions('ORDER_ITEMS_ADD')
  addItem(
    @Param('id') id: string,
    @Body() dto: CreatePreCalculatedOrderItemDto,
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('sub') userId: string,
  ) {
    return this.service.addItem(id, dto, tenantId, userId);
  }

  @Post('preview-cost')
  @Permissions('ORDERS_VIEW')
  previewCost(@Body() dto: PreviewPreCalculatedOrderCostDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.previewCost(dto, tenantId);
  }

  @Post('exact-sheet-cost')
  @Permissions('ORDERS_VIEW')
  calculateExactSheetCost(@Body() dto: PreviewPreCalculatedOrderCostDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.calculateExactSheetCost(dto, tenantId);
  }

  /**
   * Polled by the PCO UI to learn whether a saved item's cached nestingResult
   * is FRESH (matches current inputs), STALE (inputs changed since cache was
   * computed), or PENDING (background pass not finished yet).
   * See parametric-bom-cost spec §3.3.
   */
  @Get(':id/nesting-status')
  @Permissions('ORDERS_VIEW')
  nestingStatus(
    @Param('id') id: string,
    @Query('itemId') itemId: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.getNestingStatus(id, itemId, tenantId);
  }

  /**
   * Preview the nested sheet layout for an unsaved PCO payload — the rep
   * fills in items, hits "Preview Nesting", and we return per-sheet layouts
   * the SheetLayoutViewer can render. (parametric-bom-cost spec §7.3)
   */
  @Post('preview-nesting')
  @Permissions('ORDERS_VIEW')
  previewNestingUnsaved(
    @Body() body: { items: PreviewPreCalculatedOrderCostDto[] },
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.previewNesting(tenantId, { dtos: body.items || [] });
  }

  /**
   * Same preview but for a saved PCO — reads items from the DB so the rep
   * doesn't have to ship the entire payload back.
   */
  @Post(':id/preview-nesting')
  @Permissions('ORDERS_VIEW')
  previewNestingSaved(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.previewNesting(tenantId, { orderId: id });
  }

  /**
   * Pin the just-previewed nesting result onto the saved PCO so the cost
   * badge flips to "Exact (nested)" and downstream reads see the
   * authoritative number.
   */
  @Post(':id/pin-nesting')
  @Permissions('ORDERS_EDIT')
  pinNesting(
    @Param('id') id: string,
    @Query('itemId') itemId: string | undefined,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.pinNesting(id, tenantId, itemId);
  }

  @Delete(':id/items/:itemId')
  @Permissions('ORDER_ITEMS_DELETE')
  removeItem(@Param('id') id: string, @Param('itemId') itemId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.removeItem(id, itemId, tenantId);
  }

  @Patch(':id/items/:itemId')
  @Permissions('ORDER_ITEMS_ADD')
  updateItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: { quantity?: number },
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.updateItem(id, itemId, dto, tenantId);
  }

  @Post(':id/post')
  @Permissions('ORDERS_CREATE')
  post(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.post(id, user.tenantId, user.sub);
  }

  @Get(':id/preflight')
  @Permissions('ORDERS_VIEW')
  preflight(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.preflightPost(id, tenantId);
  }
}
