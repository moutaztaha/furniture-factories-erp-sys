import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  AddSampleDto,
  CreateBomAccessoryDto,
  CreateBomPartDto,
  CreateBomTemplateDto,
  FromObservedDto,
  InferRowsDto,
  SetReferenceDimsDto,
  UpdateBomAccessoryDto,
  UpdateBomPartDto,
  UpdateBomTemplateDto,
} from './bom.dto';
import { BomService } from './bom.service';

@ApiTags('BOM')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('bom')
export class BomController {
  constructor(private readonly service: BomService) {}

  @Get('templates')
  @Permissions('ORDERS_VIEW')
  listTemplates(@CurrentUser('tenantId') tenantId: string, @Query('modelId') modelId?: string) {
    return this.service.listTemplates(tenantId, modelId);
  }

  @Post('templates')
  @Permissions('ORDERS_EDIT')
  createTemplate(@Body() dto: CreateBomTemplateDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createTemplate(dto, tenantId);
  }

  @Post('templates/import-excel')
  @Permissions('ORDERS_EDIT')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 16 * 1024 * 1024 },
    }),
  )
  async importTemplateExcel(
    @UploadedFile() file: Express.Multer.File,
    @Body('modelId') modelId: string,
    @Body('templateName') templateName: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    if (!file) throw new BadRequestException('Excel file is required');
    if (!modelId) throw new BadRequestException('modelId is required');
    return this.service.importTemplateFromExcel(file, tenantId, modelId, templateName);
  }

  @Delete('templates/:id')
  @Permissions('ORDERS_EDIT')
  deleteTemplate(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteTemplate(id, tenantId);
  }

  @Patch('templates/:id')
  @Permissions('ORDERS_EDIT')
  updateTemplate(
    @Param('id') id: string,
    @Body() dto: UpdateBomTemplateDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.updateTemplate(id, dto, tenantId);
  }

  @Post('templates/:id/duplicate')
  @Permissions('ORDERS_EDIT')
  duplicateTemplate(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.duplicateTemplate(id, tenantId);
  }

  /**
   * Run every formula on the template against the reference dims (W:800, H:720,
   * D:600, T:18, BACK_T:3, KICK:80, qty:1) and return any errors so the editor
   * can flag offending fields. Pure read — never mutates anything.
   */
  @Post('templates/:id/validate')
  @Permissions('ORDERS_VIEW')
  validateTemplate(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.validateTemplate(id, tenantId);
  }

  // ─── Parametric Inference (shared by manual + import) ─────

  @Post('templates/:id/reference-dims')
  @Permissions('ORDERS_EDIT')
  setReferenceDims(
    @Param('id') id: string,
    @Body() dto: SetReferenceDimsDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.setReferenceDims(id, dto.dims as any, tenantId);
  }

  @Post('templates/:id/samples')
  @Permissions('ORDERS_EDIT')
  addSample(
    @Param('id') id: string,
    @Body() dto: AddSampleDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.addSample(id, dto as any, tenantId);
  }

  @Post('templates/:id/infer')
  @Permissions('ORDERS_EDIT')
  inferRows(
    @Param('id') id: string,
    @Body() dto: InferRowsDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.inferRows(id, dto.rows as any, dto.dims as any, tenantId);
  }

  @Post('parts/:id/from-observed')
  @Permissions('ORDERS_EDIT')
  fromObserved(
    @Param('id') id: string,
    @Body() dto: FromObservedDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.fromObserved(id, dto as any, tenantId);
  }

  // ─── Parts ────────────────────────────────────────────────

  @Post('parts')
  @Permissions('ORDERS_EDIT')
  addPart(@Body() dto: CreateBomPartDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.addPart(dto, tenantId);
  }

  @Patch('parts/:id')
  @Permissions('ORDERS_EDIT')
  updatePart(@Param('id') id: string, @Body() dto: UpdateBomPartDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updatePart(id, dto, tenantId);
  }

  @Delete('parts/:id')
  @Permissions('ORDERS_EDIT')
  deletePart(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deletePart(id, tenantId);
  }

  // ─── Accessories ──────────────────────────────────────────

  @Post('accessories')
  @Permissions('ORDERS_EDIT')
  addAccessory(@Body() dto: CreateBomAccessoryDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.addAccessory(dto, tenantId);
  }

  @Patch('accessories/:id')
  @Permissions('ORDERS_EDIT')
  updateAccessory(@Param('id') id: string, @Body() dto: UpdateBomAccessoryDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateAccessory(id, dto, tenantId);
  }

  @Delete('accessories/:id')
  @Permissions('ORDERS_EDIT')
  deleteAccessory(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteAccessory(id, tenantId);
  }

  // ─── Generation & Reports ─────────────────────────────────

  @Post('templates/:id/preview')
  @Permissions('ORDERS_VIEW')
  previewTemplate(
    @Param('id') id: string,
    @Body() body: { W: number; H: number; D: number; T?: number; BACK_T?: number; KICK?: number },
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.previewTemplate(id, body, tenantId);
  }

  @Post('generate/:configuredItemId')
  @Permissions('ORDERS_VIEW')
  generate(@Param('configuredItemId') configuredItemId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.generateBOM(configuredItemId, tenantId);
  }

  @Get('cost-report/:orderId')
  @Permissions('ORDERS_VIEW')
  getCostReport(@Param('orderId') orderId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.generateCostReport(orderId, tenantId);
  }

  @Get('edge-band-plan/:orderId')
  @Permissions('ORDERS_VIEW')
  getEdgeBandPlan(@Param('orderId') orderId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.generateEdgeBandPlan(orderId, tenantId);
  }

  @Post('cost-comparison')
  @Permissions('ORDERS_VIEW')
  costComparison(@Body() body: { orderIds: string[] }, @CurrentUser('tenantId') tenantId: string) {
    return this.service.compareCosts(body.orderIds, tenantId);
  }

  @Get(':configuredItemId')
  @Permissions('ORDERS_VIEW')
  getGenerated(@Param('configuredItemId') configuredItemId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getGeneratedBom(configuredItemId, tenantId);
  }

  // ─── Construction Methods ─────────────────────────────────

  @Get('construction-methods/list')
  @Permissions('ORDERS_VIEW')
  listMethods(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listConstructionMethods(tenantId);
  }

  @Post('construction-methods')
  @Permissions('ORDERS_EDIT')
  createMethod(@Body() body: any, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createConstructionMethod(tenantId, body);
  }

  @Patch('construction-methods/:id')
  @Permissions('ORDERS_EDIT')
  updateMethod(@Param('id') id: string, @Body() body: any, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateConstructionMethod(id, tenantId, body);
  }

  @Delete('construction-methods/:id')
  @Permissions('ORDERS_EDIT')
  deleteMethod(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteConstructionMethod(id, tenantId);
  }

  // ─── Formula Presets ──────────────────────────────────────

  @Get('formula-presets/list')
  @Permissions('ORDERS_VIEW')
  listPresets(@CurrentUser('tenantId') tenantId: string, @Query('constructionMethodId') methodId?: string) {
    return this.service.listFormulaPresets(tenantId, methodId);
  }

  @Post('formula-presets')
  @Permissions('ORDERS_EDIT')
  createPreset(@Body() body: any, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createFormulaPreset(tenantId, body);
  }

  @Patch('formula-presets/:id')
  @Permissions('ORDERS_EDIT')
  updatePreset(@Param('id') id: string, @Body() body: any, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateFormulaPreset(id, tenantId, body);
  }

  @Delete('formula-presets/:id')
  @Permissions('ORDERS_EDIT')
  deletePreset(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteFormulaPreset(id, tenantId);
  }
}

