import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FileFieldsInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PolyBoardService, CommitOptions } from './polyboard.service';
import { CommitPolyBoardDto, SaveAliasDto } from './polyboard.dto';

@ApiTags('PolyBoard Import')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('imports/polyboard')
export class PolyBoardController {
  constructor(private readonly service: PolyBoardService) {}

  @Post()
  @Permissions('ORDERS_EDIT')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a PolyBoard CSV (+ optional DXF zip) and get a parsed + matched preview' })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'file', maxCount: 1 },
        { name: 'dxfZip', maxCount: 1 },
      ],
      {
        storage: memoryStorage(),
        limits: { fileSize: 128 * 1024 * 1024 },
        fileFilter: (_req, file, cb) => {
          const ok =
            (file.fieldname === 'file' && /\.(csv|txt|dat|pdf)$/i.test(file.originalname || '')) ||
            (file.fieldname === 'dxfZip' && /\.zip$/i.test(file.originalname || ''));
          if (!ok) return cb(new Error(`Unsupported file for field ${file.fieldname}`), false);
          cb(null, true);
        },
      },
    ),
  )
  async upload(
    @UploadedFiles() files: { file?: Express.Multer.File[]; dxfZip?: Express.Multer.File[] },
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('sub') userId: string,
  ) {
    const csv = files.file?.[0];
    const zip = files.dxfZip?.[0];
    if (!csv) throw new BadRequestException('CSV file is required');
    return this.service.uploadAndPreview(tenantId, userId, csv, zip);
  }

  @Get()
  @Permissions('ORDERS_VIEW')
  list(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listImports(tenantId);
  }

  @Get('aliases')
  @Permissions('ORDERS_VIEW')
  listAliases(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listAliases(tenantId);
  }

  @Post('aliases')
  @Permissions('ORDERS_EDIT')
  saveAlias(@Body() dto: SaveAliasDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.saveAlias(tenantId, dto.alias, dto.materialId);
  }

  @Get(':id')
  @Permissions('ORDERS_VIEW')
  getPreview(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getPreview(tenantId, id);
  }

  @Post(':id/commit')
  @Permissions('ORDERS_EDIT')
  async commit(
    @Param('id') id: string,
    @Body() dto: CommitPolyBoardDto,
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('sub') userId: string,
  ) {
    const opts = this.buildCommitOptions(dto);
    return this.service.commit(tenantId, userId, id, opts);
  }

  private buildCommitOptions(dto: CommitPolyBoardDto): CommitOptions {
    if (dto.target === 'BOM_TEMPLATE') {
      if (dto.cabinetIndex == null) throw new BadRequestException('cabinetIndex is required for BOM_TEMPLATE target');
      if (!dto.existingModelId && (!dto.modelCode || !dto.modelName)) {
        throw new BadRequestException('Either existingModelId or modelCode + modelName is required');
      }
      return {
        target: 'BOM_TEMPLATE',
        cabinetIndex: dto.cabinetIndex,
        existingModelId: dto.existingModelId,
        modelCode: dto.modelCode,
        modelName: dto.modelName,
        templateName: dto.templateName,
        aliasesToSave: dto.aliasesToSave,
      };
    }
    if (dto.target === 'ADD_SAMPLE') {
      if (dto.cabinetIndex == null || !dto.bomTemplateId) {
        throw new BadRequestException('cabinetIndex and bomTemplateId are required for ADD_SAMPLE target');
      }
      return {
        target: 'ADD_SAMPLE',
        cabinetIndex: dto.cabinetIndex,
        bomTemplateId: dto.bomTemplateId,
        aliasesToSave: dto.aliasesToSave,
      };
    }
    if (dto.target === 'PCO') {
      if (!dto.clientName || !dto.dueDate || !dto.modelId) {
        throw new BadRequestException('clientName, dueDate, and modelId are required for PCO target');
      }
      return {
        target: 'PCO',
        clientName: dto.clientName,
        dueDate: dto.dueDate,
        modelId: dto.modelId,
        salesRep: dto.salesRep,
        notes: dto.notes,
        aliasesToSave: dto.aliasesToSave,
      };
    }
    // PRODUCTION_ORDER
    if (!dto.clientName || !dto.dueDate) {
      throw new BadRequestException('clientName and dueDate are required for PRODUCTION_ORDER target');
    }
    return {
      target: 'PRODUCTION_ORDER',
      clientName: dto.clientName,
      dueDate: dto.dueDate,
      notes: dto.notes,
      aliasesToSave: dto.aliasesToSave,
    };
  }
}
