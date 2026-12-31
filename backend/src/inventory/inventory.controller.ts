import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query,
  Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { diskStorage } from 'multer';
import * as path from 'path';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  CreateMaterialDto, CreatePurchaseOrderDto, CreateStockMovementDto,
  CreateSupplierDto, MaterialsQueryDto, UpdateMaterialDto,
  UpdatePurchaseOrderStatusDto, UpdateSupplierDto, UpsertStockLevelDto,
  CreateRequisitionDto, ApproveRequisitionDto, IssueRequisitionDto,
  CreateMaterialRequisitionDto,
  CreateMaterialTypeDto,
  UpdateMaterialTypeDto,
  CreateMaterialCategoryDto,
  UpdateMaterialCategoryDto,
  CreateMaterialSubCategoryDto,
  UpdateMaterialSubCategoryDto,
  CreateStockLocationDto,
  UpdateStockLocationDto,
  QuickReceiptDto,
} from './inventory.dto';
import { InventoryService } from './inventory.service';
import { QuickReceiptService } from './quick-receipt.service';

const tmpStorage = diskStorage({ destination: 'uploads/tmp', filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`) });
const imgStorage = diskStorage({ destination: 'uploads/tmp', filename: (_req, file, cb) => cb(null, `img-${Date.now()}${path.extname(file.originalname)}`) });

@ApiTags('Inventory')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller()
export class InventoryController {
  constructor(
    private readonly service: InventoryService,
    private readonly quickReceiptService: QuickReceiptService,
  ) {}

  // ─── Materials ─────────────────────────────────────────────────────────────

  @Get('materials')
  @Permissions('ORDERS_VIEW')
  listMaterials(@CurrentUser('tenantId') tenantId: string, @Query() query: MaterialsQueryDto) {
    return this.service.listMaterials(tenantId, query);
  }

  @Post('materials')
  @Permissions('ORDERS_EDIT')
  createMaterial(@Body() dto: CreateMaterialDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createMaterial(dto, tenantId);
  }

  @Get('materials/export-excel')
  @Permissions('ORDERS_VIEW')
  async exportMaterialsExcel(@CurrentUser('tenantId') tenantId: string, @Res() res: Response) {
    const buffer = await this.service.exportMaterialsExcel(tenantId);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="materials_${Date.now()}.xlsx"`,
    });
    res.end(buffer);
  }

  @Post('materials/import-excel')
  @Permissions('ORDERS_EDIT')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { storage: tmpStorage }))
  importMaterialsExcel(@UploadedFile() file: Express.Multer.File, @CurrentUser('tenantId') tenantId: string) {
    return this.service.importMaterialsExcel(file, tenantId);
  }

  @Post('materials/upload-image')
  @Permissions('ORDERS_EDIT')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('image', { storage: imgStorage }))
  async uploadMaterialImage(@UploadedFile() file: Express.Multer.File) {
    const imagePath = await this.service.uploadMaterialImage(file);
    return { imagePath };
  }

  // ─── Material Types ──────────────────────────────────────────────────────────

  @Get('materials/types')
  @Permissions('ORDERS_VIEW')
  getMaterialTypes(@CurrentUser('tenantId') tenantId: string) {
    return this.service.getMaterialTypes(tenantId);
  }

  @Post('materials/types')
  @Permissions('ORDERS_EDIT')
  createMaterialType(@Body() dto: CreateMaterialTypeDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createMaterialType(tenantId, dto);
  }

  @Patch('materials/types/:id')
  @Permissions('ORDERS_EDIT')
  updateMaterialType(@Param('id') id: string, @Body() dto: UpdateMaterialTypeDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateMaterialType(id, tenantId, dto);
  }

  @Delete('materials/types/:id')
  @Permissions('ORDERS_EDIT')
  deleteMaterialType(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteMaterialType(id, tenantId);
  }

  // ─── Categories & Sub-Categories ──────────────────────────────────────────

  @Get('materials/categories')
  @Permissions('ORDERS_VIEW')
  getCategories(@CurrentUser('tenantId') tenantId: string) {
    return this.service.getCategories(tenantId);
  }

  @Post('materials/categories')
  @Permissions('ORDERS_EDIT')
  createCategory(@Body() dto: CreateMaterialCategoryDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createCategory(tenantId, dto);
  }

  @Patch('materials/categories/:id')
  @Permissions('ORDERS_EDIT')
  updateCategory(@Param('id') id: string, @Body() dto: UpdateMaterialCategoryDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateCategory(id, tenantId, dto);
  }

  @Delete('materials/categories/:id')
  @Permissions('ORDERS_EDIT')
  deleteCategory(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteCategory(id, tenantId);
  }

  @Post('materials/subcategories')
  @Permissions('ORDERS_EDIT')
  createSubCategory(@Body() dto: CreateMaterialSubCategoryDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createSubCategory(tenantId, dto);
  }

  @Patch('materials/subcategories/:id')
  @Permissions('ORDERS_EDIT')
  updateSubCategory(@Param('id') id: string, @Body() dto: UpdateMaterialSubCategoryDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateSubCategory(id, tenantId, dto);
  }

  @Delete('materials/subcategories/:id')
  @Permissions('ORDERS_EDIT')
  deleteSubCategory(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteSubCategory(id, tenantId);
  }

  @Get('materials/:id')
  @Permissions('ORDERS_VIEW')
  getMaterial(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getMaterial(id, tenantId);
  }

  @Get('materials/:id/price-history')
  @Permissions('ORDERS_VIEW')
  getMaterialPriceHistory(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getMaterialPriceHistory(id, tenantId);
  }

  @Get('materials/:id/where-used')
  @Permissions('ORDERS_VIEW')
  getWhereUsed(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getWhereUsed(id, tenantId);
  }

  @Patch('materials/:id')
  @Permissions('ORDERS_EDIT')
  updateMaterial(@Param('id') id: string, @Body() dto: UpdateMaterialDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateMaterial(id, dto, tenantId);
  }

  @Delete('materials/:id')
  @Permissions('ORDERS_EDIT')
  deleteMaterial(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteMaterial(id, tenantId);
  }

  @Delete('materials')
  @Permissions('ORDERS_EDIT')
  deleteAllMaterials(@CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteAllMaterials(tenantId);
  }



  // ─── Stock Levels ──────────────────────────────────────────────────────────

  @Get('stock-levels')
  @Permissions('ORDERS_VIEW')
  listStockLevels(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listStockLevels(tenantId);
  }

  @Post('stock-levels')
  @Permissions('ORDERS_EDIT')
  upsertStockLevel(@Body() dto: UpsertStockLevelDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.upsertStockLevel(dto, tenantId);
  }

  // ─── Stock Movements ───────────────────────────────────────────────────────

  @Get('stock-movements')
  @Permissions('ORDERS_VIEW')
  listMovements(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listMovements(tenantId);
  }

  @Post('stock-movements')
  @Permissions('ORDERS_EDIT')
  createMovement(@Body() dto: CreateStockMovementDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createMovement(dto, tenantId);
  }

  // ─── Stock Locations ──────────────────────────────────────────────────────
  @Get('stock-locations')
  @Permissions('ORDERS_VIEW')
  listLocations(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listLocations(tenantId);
  }

  @Post('stock-locations')
  @Permissions('ORDERS_EDIT')
  createLocation(@Body() dto: CreateStockLocationDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createLocation(tenantId, dto);
  }

  @Patch('stock-locations/:id')
  @Permissions('ORDERS_EDIT')
  updateLocation(@Param('id') id: string, @Body() dto: UpdateStockLocationDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateLocation(id, tenantId, dto);
  }

  @Delete('stock-locations/:id')
  @Permissions('ORDERS_EDIT')
  deleteLocation(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteLocation(id, tenantId);
  }

  // ─── Suppliers ─────────────────────────────────────────────────────────────

  @Get('suppliers')
  @Permissions('ORDERS_VIEW')
  listSuppliers(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listSuppliers(tenantId);
  }

  @Post('suppliers')
  @Permissions('ORDERS_EDIT')
  createSupplier(@Body() dto: CreateSupplierDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createSupplier(dto, tenantId);
  }

  @Patch('suppliers/:id')
  @Permissions('ORDERS_EDIT')
  updateSupplier(@Param('id') id: string, @Body() dto: UpdateSupplierDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateSupplier(id, dto, tenantId);
  }

  @Delete('suppliers/:id')
  @Permissions('ORDERS_EDIT')
  deleteSupplier(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteSupplier(id, tenantId);
  }

  // ─── Purchase Orders ────────────────────────────────────────────────────────

  @Post('purchase-orders/quick-receipt')
  @Permissions('ORDERS_EDIT')
  quickReceipt(@CurrentUser() user: any, @Body() dto: QuickReceiptDto) {
    return this.quickReceiptService.quickReceipt(user.tenantId, dto, user.id);
  }

  @Get('purchase-orders')
  @Permissions('ORDERS_VIEW')
  listPurchaseOrders(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listPurchaseOrders(tenantId);
  }

  @Post('purchase-orders')
  @Permissions('ORDERS_EDIT')
  createPurchaseOrder(@Body() dto: CreatePurchaseOrderDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createPurchaseOrder(dto, tenantId);
  }

  @Patch('purchase-orders/:id/status')
  @Permissions('ORDERS_EDIT')
  updatePurchaseOrderStatus(@Param('id') id: string, @Body() dto: UpdatePurchaseOrderStatusDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updatePurchaseOrderStatus(id, dto, tenantId);
  }

  // ─── Material Sheet Sizes ─────────────────────────────────────────────────

  @Get('materials/:id/sheet-sizes')
  @Permissions('ORDERS_VIEW')
  listSheetSizes(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.listSheetSizes(id, tenantId);
  }

  @Post('materials/:id/sheet-sizes')
  @Permissions('ORDERS_EDIT')
  upsertSheetSize(@Param('id') id: string, @Body() body: any, @CurrentUser('tenantId') tenantId: string) {
    return this.service.upsertSheetSize(tenantId, { ...body, materialId: id });
  }

  @Delete('materials/:id/sheet-sizes/:sizeId')
  @Permissions('ORDERS_EDIT')
  deleteSheetSize(@Param('sizeId') sizeId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteSheetSize(sizeId, tenantId);
  }

  @Get('materials/sheet-reservations')
  @Permissions('ORDERS_VIEW')
  getSheetReservations(@CurrentUser('tenantId') tenantId: string) {
    return this.service.getSheetReservations(tenantId);
  }

  // ─── Material Requirements / Availability ──────────────────────────────────

  @Get('availability-control/material-requirements')
  @Permissions('ORDERS_VIEW')
  listMaterialRequirements(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listMaterialRequirements(tenantId);
  }

  @Post('availability-control/material-requirements/:configuredItemId')
  @Permissions('ORDERS_VIEW')
  calculateMaterialRequirements(@Param('configuredItemId') configuredItemId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.calculateMaterialRequirements(configuredItemId, tenantId);
  }

  @Get('availability-control/check/:orderId')
  @Permissions('ORDERS_VIEW')
  checkAvailability(@Param('orderId') orderId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.checkMaterialAvailability(orderId, tenantId);
  }

  @Get('availability-control/substitutions/:orderId')
  @Permissions('ORDERS_VIEW')
  suggestSubstitutions(@Param('orderId') orderId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.suggestThicknessSubstitutions(orderId, tenantId);
  }

  @Get('availability-control/sheet-check/:orderId')
  @Permissions('ORDERS_VIEW')
  checkSheetSizeAvailability(@Param('orderId') orderId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.checkSheetSizeAvailability(orderId, tenantId);
  }

  // ─── Generic Requisitions ────────────────────────────────────────────────


  @Get('requisitions')
  @Permissions('ORDERS_VIEW')
  listRequisitions(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listRequisitions(tenantId);
  }

  @Post('requisitions')
  @Permissions('ORDERS_EDIT')
  createRequisition(@Body() dto: CreateRequisitionDto, @CurrentUser('tenantId') tenantId: string, @CurrentUser('id') userId: string) {
    return this.service.createRequisition(dto, tenantId, userId);
  }

  @Post('requisitions/:id/submit')
  @Permissions('ORDERS_EDIT')
  submitRequisition(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.submitRequisition(id, tenantId);
  }

  @Post('requisitions/:id/approve')
  @Permissions('ORDERS_EDIT')
  approveRequisition(@Param('id') id: string, @Body() dto: ApproveRequisitionDto, @CurrentUser('tenantId') tenantId: string, @CurrentUser('id') userId: string) {
    return this.service.approveRequisition(id, dto, tenantId, userId);
  }

  @Post('requisitions/:id/issue')
  @Permissions('ORDERS_EDIT')
  issueRequisition(@Param('id') id: string, @Body() dto: IssueRequisitionDto, @CurrentUser('tenantId') tenantId: string, @CurrentUser('id') userId: string) {
    return this.service.issueRequisition(id, dto, tenantId, userId);
  }

  // ─── Material Requisitions ────────────────────────────────────────────────

  @Get('material-requisitions')
  @Permissions('ORDERS_VIEW')
  listMaterialRequisitions(@CurrentUser('tenantId') tenantId: string, @Query('orderId') orderId?: string) {
    return this.service.listMaterialRequisitions(tenantId, orderId);
  }

  @Post('material-requisitions')
  @Permissions('ORDERS_EDIT')
  createMaterialRequisition(@Body() dto: CreateMaterialRequisitionDto, @CurrentUser('tenantId') tenantId: string, @CurrentUser('id') userId: string) {
    return this.service.createMaterialRequisition(dto, tenantId, userId);
  }

  @Post('material-requisitions/:id/submit')
  @Permissions('ORDERS_EDIT')
  submitMaterialRequisition(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.submitMaterialRequisition(id, tenantId);
  }

  @Post('material-requisitions/:id/approve')
  @Permissions('ORDERS_EDIT')
  approveMaterialRequisition(@Param('id') id: string, @Body() dto: ApproveRequisitionDto, @CurrentUser('tenantId') tenantId: string, @CurrentUser('id') userId: string) {
    return this.service.approveMaterialRequisition(id, dto, tenantId, userId);
  }

  @Post('material-requisitions/:id/issue')
  @Permissions('ORDERS_EDIT')
  issueMaterialRequisition(@Param('id') id: string, @Body() dto: IssueRequisitionDto, @CurrentUser('tenantId') tenantId: string, @CurrentUser('id') userId: string) {
    return this.service.issueMaterialRequisition(id, dto, tenantId, userId);
  }

  @Get('material-requisitions/actual-cost/:orderId')
  @Permissions('ORDERS_VIEW')
  getActualCost(@Param('orderId') orderId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getActualCost(orderId, tenantId);
  }
}
