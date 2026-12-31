import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import * as path from 'path';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { sanitizeUploadedFileName } from '../common/filename-utils';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import {
  ConfigurationSummaryRequestDto,
  CreateConfigurationGroupDto,
  CreateConfigurationOptionDto,
  CreateConfiguredItemDto,
  CreateModelRuleDto,
  CreateProductModelDto,
  DuplicateModelDto,
  ReorderConfigurationGroupsDto,
  UpdateConfigurationGroupDto,
  UpdateConfigurationOptionDto,
  UpdateProductModelDto,
} from './product-config.dto';
import { ProductConfigService } from './product-config.service';

@ApiTags('Product Configuration')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller()
export class ProductConfigController {
  constructor(private readonly service: ProductConfigService) {}

  @Get('models')
  @Permissions('ORDERS_VIEW')
  @ApiOperation({ summary: 'List product models' })
  listModels(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listModels(tenantId);
  }

  @Post('models')
  @Permissions('ORDERS_EDIT')
  createModel(@Body() dto: CreateProductModelDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createModel(dto, tenantId);
  }

  @Patch('models/:id')
  @Permissions('ORDERS_EDIT')
  updateModel(@Param('id') id: string, @Body() dto: UpdateProductModelDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateModel(id, dto, tenantId);
  }

  @Delete('models/:id')
  @Permissions('ORDERS_EDIT')
  deleteModel(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteModel(id, tenantId);
  }

  @Post('models/:id/duplicate')
  @Permissions('ORDERS_EDIT')
  duplicateModel(@Param('id') id: string, @Body() dto: DuplicateModelDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.duplicateModel(id, dto, tenantId);
  }

  @Get('models/:id/config')
  @Permissions('ORDERS_VIEW')
  getModelConfig(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getModelConfig(id, tenantId);
  }

  @Post('models/configuration-summary')
  @Permissions('ORDERS_VIEW')
  getConfigurationSummary(@Body() dto: ConfigurationSummaryRequestDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.generateConfigurationSummary(tenantId, dto.modelId, dto.parameters, dto.options);
  }

  @Get('configuration-groups')
  @Permissions('ORDERS_VIEW')
  listGroups(@CurrentUser('tenantId') tenantId: string, @Query('modelId') modelId?: string) {
    return this.service.listGroups(tenantId, modelId);
  }

  @Post('configuration-groups')
  @Permissions('ORDERS_EDIT')
  createGroup(@Body() dto: CreateConfigurationGroupDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createGroup(dto, tenantId);
  }

  @Patch('configuration-groups/:id')
  @Permissions('ORDERS_EDIT')
  updateGroup(@Param('id') id: string, @Body() dto: UpdateConfigurationGroupDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateGroup(id, dto, tenantId);
  }

  @Post('models/:id/groups/reorder')
  @Permissions('ORDERS_EDIT')
  reorderGroups(@Param('id') id: string, @Body() dto: ReorderConfigurationGroupsDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.reorderGroups(id, dto, tenantId);
  }

  @Delete('configuration-groups/:id')
  @Permissions('ORDERS_EDIT')
  deleteGroup(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteGroup(id, tenantId);
  }

  @Get('configuration-options')
  @Permissions('ORDERS_VIEW')
  listOptions(@CurrentUser('tenantId') tenantId: string, @Query('groupId') groupId?: string) {
    return this.service.listOptions(tenantId, groupId);
  }

  @Post('configuration-options')
  @Permissions('ORDERS_EDIT')
  createOption(@Body() dto: CreateConfigurationOptionDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createOption(dto, tenantId);
  }

  @Patch('configuration-options/:id')
  @Permissions('ORDERS_EDIT')
  updateOption(@Param('id') id: string, @Body() dto: UpdateConfigurationOptionDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.updateOption(id, dto, tenantId);
  }

  @Delete('configuration-options/:id')
  @Permissions('ORDERS_EDIT')
  deleteOption(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteOption(id, tenantId);
  }

  @Get('model-rules')
  @Permissions('ORDERS_VIEW')
  listRules(@CurrentUser('tenantId') tenantId: string, @Query('modelId') modelId?: string) {
    return this.service.listRules(tenantId, modelId);
  }

  @Post('model-rules')
  @Permissions('ORDERS_EDIT')
  createRule(@Body() dto: CreateModelRuleDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createRule(dto, tenantId);
  }

  @Delete('model-rules/:id')
  @Permissions('ORDERS_EDIT')
  deleteRule(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteRule(id, tenantId);
  }

  @Get('configured-items')
  @Permissions('ORDERS_VIEW')
  previewConfiguredItems(@CurrentUser('tenantId') tenantId: string, @Query('orderId') orderId?: string) {
    return this.service.previewConfiguredItems(tenantId, orderId);
  }

  @Post('configured-items')
  @Permissions('ORDER_ITEMS_ADD')
  createConfiguredItem(@Body() dto: CreateConfiguredItemDto, @CurrentUser() user: any) {
    return this.service.createConfiguredItem(dto, user.tenantId, user.sub);
  }

  @Get('models/:id/sales-config')
  @Permissions('ORDERS_VIEW')
  @ApiOperation({ summary: 'Get full sales configuration for a model (images, dimensions, materials, metal parts)' })
  getSalesConfig(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getSalesConfig(id, tenantId);
  }

  @Get('models/:id/metal-parts')
  @Permissions('ORDERS_VIEW')
  @ApiOperation({ summary: 'Get metal BOM parts with available color variants for a model' })
  getMetalParts(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getMetalPartsForModel(id, tenantId);
  }

  // --- Model Images (reference drawings for sales) ---

  @Post('models/:id/images')
  @Permissions('ORDERS_EDIT')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a reference drawing image to a model' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: './uploads/models',
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, `${crypto.randomUUID()}${ext}`);
      },
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (file.mimetype.startsWith('image/')) cb(null, true);
      else cb(new Error('Only image files are allowed'), false);
    },
  }))
  async uploadModelImage(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    const model = await this.service.getModel(id, tenantId);
    const images: any[] = Array.isArray(model.imagesJson) ? model.imagesJson as any[] : [];
    const fileName = sanitizeUploadedFileName(file.originalname);
    images.push({
      fileName,
      filePath: `/uploads/models/${file.filename}`,
      mimeType: file.mimetype,
    });
    return this.service.updateModel(id, { imagesJson: images } as any, tenantId);
  }

  @Delete('models/:id/images/:idx')
  @Permissions('ORDERS_EDIT')
  @ApiOperation({ summary: 'Delete a reference drawing image from a model' })
  async deleteModelImage(
    @Param('id') id: string,
    @Param('idx') idx: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    const model = await this.service.getModel(id, tenantId);
    const images: any[] = Array.isArray(model.imagesJson) ? model.imagesJson as any[] : [];
    const index = parseInt(idx, 10);
    if (index >= 0 && index < images.length) {
      images.splice(index, 1);
    }
    return this.service.updateModel(id, { imagesJson: images } as any, tenantId);
  }
}
