// ============================================================
// Import Controller - File upload + parse + confirm import
// ============================================================

import {
  Controller,
  Post,
  Get,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  Body,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  ConfirmImportDto,
  ParseImportResponseDto,
  SaveTranslationCorrectionDto,
  SaveTranslationCorrectionResponseDto,
  TranslatePreviewDto,
  TranslatePreviewResponseDto,
} from './import.dto';
import { ImportPipelineService } from './import-pipeline.service';
import { sanitizeUploadedFileName } from '../common/filename-utils';

@ApiTags('Import')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('import')
export class ImportController {
  constructor(private importService: ImportPipelineService) {}

  @Get('ai-models')
  @ApiOperation({ summary: 'List all available AI models from LM Studio and Ollama' })
  async listAiModels() {
    return this.importService.listAiModels();
  }

  @Post('parse')
  @ApiOperation({ summary: 'Upload and parse an Excel/PDF order file' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    fileFilter: (req, file, cb) => {
      const allowed = [
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel',
        'application/pdf',
        'application/octet-stream',
      ];
      // Also check extension
      const ext = file.originalname.split('.').pop()?.toLowerCase();
      if (allowed.includes(file.mimetype) || ['xlsx', 'xls', 'pdf'].includes(ext || '')) {
        cb(null, true);
      } else {
        cb(new BadRequestException(`Unsupported file type: ${file.mimetype} (${ext})`), false);
      }
    },
  }))
  async parseFile(
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('id') userId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('excelTemplate') excelTemplate?: string,
    @Body('skipTranslation') skipTranslation?: string,
    @Body('aiProvider') aiProvider?: string,
    @Body('aiModel') aiModel?: string,
  ): Promise<ParseImportResponseDto> {
    if (!file) throw new BadRequestException('No file uploaded');

    const originalName = sanitizeUploadedFileName(file.originalname);
    const ext = originalName.split('.').pop()?.toLowerCase();
    const mime = file.mimetype;
    const skip = skipTranslation === 'true' || skipTranslation === '1';

    console.log(`[Import] File: "${originalName}", ext: ${ext}, mime: ${mime}, skipTranslation: ${skip}, provider: ${aiProvider || 'default'}, model: ${aiModel || 'auto'}`);
    return this.importService.parseFile(file.buffer, originalName, tenantId, userId, excelTemplate, skip, aiProvider, aiModel);
  }

  @Post('batch')
  @ApiOperation({ summary: 'Upload and import multiple order files in one batch' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @UseInterceptors(FilesInterceptor('files', 20, {
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      const allowed = [
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel',
        'application/pdf',
        'application/octet-stream',
      ];
      const ext = file.originalname.split('.').pop()?.toLowerCase();
      if (allowed.includes(file.mimetype) || ['xlsx', 'xls', 'pdf'].includes(ext || '')) {
        cb(null, true);
      } else {
        cb(new BadRequestException(`Unsupported file type: ${file.mimetype} (${ext})`), false);
      }
    },
  }))
  async batchImport(
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('id') userId: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Body('excelTemplate') excelTemplate?: string,
    @Body('skipTranslation') skipTranslation?: string,
  ) {
    if (!files?.length) throw new BadRequestException('No files uploaded');
    const skip = skipTranslation === 'true' || skipTranslation === '1';
    return this.importService.batchImport(tenantId, userId, files, excelTemplate, skip);
  }

  @Post('confirm')
  @ApiOperation({ summary: 'Confirm and import parsed order into database' })
  async confirmImport(
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() body: ConfirmImportDto,
  ) {
    return this.importService.confirmImport(tenantId, userId, body);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'Get recent import sessions' })
  async getSessions(@CurrentUser('tenantId') tenantId: string) {
    return this.importService.getSessions(tenantId);
  }

  @Get('ai-logs')
  @ApiOperation({ summary: 'Get recent AI request logs for debugging' })
  async getAiLogs(@CurrentUser('tenantId') tenantId: string) {
    return this.importService.getAiLogs(tenantId);
  }

  @Get('library')
  @ApiOperation({ summary: 'Get item library overview for AI imports' })
  async getLibrary(@CurrentUser('tenantId') tenantId: string) {
    return this.importService.getLibraryOverview(tenantId);
  }

  @Post('translate-preview')
  @ApiOperation({ summary: 'Translate Arabic item text or notes into supervisor-friendly English' })
  async translatePreview(
    @CurrentUser('tenantId') tenantId: string,
    @Body() body: TranslatePreviewDto,
  ): Promise<TranslatePreviewResponseDto> {
    return this.importService.translatePreview(tenantId, body.text, body.context);
  }

  @Post('translation-correction')
  @ApiOperation({ summary: 'Save corrected English meaning for Arabic source text (Admin/Production Manager)' })
  async saveTranslationCorrection(
    @CurrentUser('tenantId') tenantId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Body() body: SaveTranslationCorrectionDto,
  ): Promise<SaveTranslationCorrectionResponseDto> {
    return this.importService.saveTranslationCorrection(tenantId, userId, role, body.sourceText, body.englishText);
  }
}
