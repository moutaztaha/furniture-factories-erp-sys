import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile, Res } from '@nestjs/common';
import { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { FileDedupService } from '../common/file-dedup.service';
import { sanitizeUploadedFileName } from '../common/filename-utils';
import { CreateOrderDto, UpdateOrderDto, ListOrdersDto } from './orders.dto';

@ApiTags('Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('orders')
export class OrdersController {
  constructor(
    private ordersService: OrdersService,
    private fileDedup: FileDedupService,
  ) {}

  @Post()
  @Permissions('ORDERS_CREATE')
  @ApiOperation({ summary: 'Create production order' })
  create(@Body() dto: CreateOrderDto, @CurrentUser() user: any) {
    return this.ordersService.create(dto, user.sub, user.tenantId, user);
  }

  @Get()
  @ApiOperation({ summary: 'List production orders (department-scoped for non-admin users)' })
  findAll(@Query() dto: ListOrdersDto, @CurrentUser() user: any) {
    return this.ordersService.findAll(dto, user.tenantId, user);
  }

  // NOTE: Specific static routes MUST come before wildcard :id routes
  @Get('wood-panel-supervisors/list')
  @Permissions('ORDERS_VIEW', 'ORDERS_ASSIGN_WOOD_SUPERVISOR', 'ORDERS_EDIT')
  @ApiOperation({ summary: 'List active supervisors in Wood Panels department' })
  listWoodPanelSupervisors(@CurrentUser('tenantId') tenantId: string) {
    return this.ordersService.listWoodPanelSupervisors(tenantId);
  }

  @Post('export/excel')
  @Permissions('ORDERS_VIEW')
  @ApiOperation({ summary: 'Export orders to styled Excel' })
  async exportExcel(
    @Body() body: {
      range?: string;
      departmentId?: string;
      itemComments?: Record<string, string>;
      includeItems?: boolean;
      exportStatuses?: boolean;
      startDate?: string;
      endDate?: string;
      dateField?: 'dueDate' | 'orderDate' | 'updatedAt';
    },
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser() user: any,
    @Res() res: Response,
  ) {
    const buffer = await this.ordersService.exportExcel(
      tenantId,
      body.range,
      body.itemComments || {},
      user,
      body.departmentId,
      body.includeItems,
      body.exportStatuses,
      body.startDate,
      body.endDate,
      body.dateField,
    );
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="orders_report_${body.range || 'all'}.xlsx"`);
    res.send(buffer);
  }

  @Post(':id/complete-all')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Force-complete all items and mark order as COMPLETED (admin only)' })
  completeAll(
    @Param('id') id: string,
    @Body() body: { delayReason?: string; delayDepartment?: string } | undefined,
    @CurrentUser() user: any,
  ) {
    return this.ordersService.completeAll(id, user.tenantId, user.sub, body?.delayReason, body?.delayDepartment);
  }

  @Post(':id/department-progress')
  @Permissions('ORDERS_EDIT')
  @ApiOperation({ summary: 'Update department and item progress for an order' })
  updateDepartmentProgress(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    return this.ordersService.updateDepartmentProgress(id, user.tenantId, user.sub || user.id, body);
  }

  @Get(':id/attachments')
  @ApiOperation({ summary: 'List attachments for an order' })
  getAttachments(@Param('id') id: string) {
    return this.ordersService.getAttachments(id);
  }

  @Post(':id/attachments')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload attachment to an order' })
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
  }))
  uploadAttachment(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('version') version: string,
    @CurrentUser() user: any,
  ) {
    const fileName = sanitizeUploadedFileName(file.originalname);
    const relativePath = this.fileDedup.storeFile(file.buffer, fileName);
    const versionNum = version ? parseInt(version, 10) : undefined;
    return this.ordersService.addAttachment(id, {
      fileName,
      filePath: `/uploads/${relativePath}`,
      fileSize: file.size,
      mimeType: file.mimetype,
      version: versionNum,
    }, user?.id || user?.sub, user);
  }

  @Delete(':id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Delete an order attachment' })
  removeAttachment(@Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.ordersService.removeAttachment(id, attachmentId);
  }

  @Get(':id/attachments/:attachmentId/preview')
  @ApiOperation({ summary: 'Get attachment content as base64 data URL' })
  previewAttachment(@Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.ordersService.getAttachmentPreview(id, attachmentId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order with items (department-scoped)' })
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.ordersService.findOne(id, user.tenantId, user);
  }

  @Get(':id/logs')
  @ApiOperation({ summary: 'Get audit logs for an order' })
  findLogs(@Param('id') id: string, @Query('itemId') itemId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.ordersService.findLogs(id, itemId, tenantId);
  }

  @Patch(':id/wood-panel-supervisor')
  @Permissions('ORDERS_ASSIGN_WOOD_SUPERVISOR')
  @ApiOperation({ summary: 'Assign/Clear wood panel supervisor for an order' })
  updateWoodPanelSupervisor(
    @Param('id') id: string,
    @Body('woodPanelSupervisorId') woodPanelSupervisorId: string | null,
    @CurrentUser() user: any,
  ) {
    return this.ordersService.updateWoodPanelSupervisor(
      id,
      woodPanelSupervisorId ?? null,
      user.sub,
      user.tenantId,
      user,
    );
  }

  @Patch(':id')
  @Permissions('ORDERS_EDIT')
  @ApiOperation({ summary: 'Update order' })
  update(@Param('id') id: string, @Body() dto: UpdateOrderDto, @CurrentUser() user: any) {
    return this.ordersService.update(id, dto, user.sub, user.tenantId, user);
  }

  @Delete(':id')
  @Permissions('ORDERS_DELETE')
  @ApiOperation({ summary: 'Cancel order' })
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.ordersService.remove(id, user.tenantId, user.sub);
  }
}
