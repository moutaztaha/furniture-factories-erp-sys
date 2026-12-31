import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { ItemsService } from './items.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { FileDedupService } from '../common/file-dedup.service';
import { sanitizeUploadedFileName } from '../common/filename-utils';
import { CreateItemDto, UpdateItemDto, ListItemsDto } from './items.dto';

@ApiTags('Items')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('items')
export class ItemsController {
  constructor(
    private itemsService: ItemsService,
    private fileDedup: FileDedupService,
  ) {}

  @Post()
  @Permissions('ORDER_ITEMS_ADD')
  @ApiOperation({ summary: 'Create item in order' })
  create(@Body() dto: CreateItemDto, @CurrentUser() user: any) {
    return this.itemsService.create(dto, user.tenantId || 'default-tenant', user);
  }

  @Post('bulk')
  @Permissions('ORDER_ITEMS_ADD')
  @ApiOperation({ summary: 'Bulk create items' })
  bulkCreate(@Body() items: CreateItemDto[], @CurrentUser() user: any) {
    return this.itemsService.bulkCreate(items, user.tenantId || 'default-tenant', user);
  }

  @Get('my-work')
  @ApiOperation({ summary: 'Get items assigned to the current user\'s department' })
  findMyWork(@CurrentUser() user: any) {
    return this.itemsService.findMyWork(user.tenantId, user.departmentId);
  }

  @Get()
  @ApiOperation({ summary: 'List items with filters (department-scoped for non-admin users)' })
  findAll(@Query() dto: ListItemsDto, @CurrentUser() user: any) {
    return this.itemsService.findAll(dto, user.tenantId, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get item with workflow progress (department-scoped)' })
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.itemsService.findOne(id, user.tenantId, user);
  }

  @Patch(':id')
  @Permissions('ORDER_ITEMS_EDIT')
  @ApiOperation({ summary: 'Update item' })
  update(@Param('id') id: string, @Body() dto: UpdateItemDto, @CurrentUser() user: any) {
    return this.itemsService.update(id, dto, user);
  }

  @Delete(':id')
  @Permissions('ORDER_ITEMS_DELETE')
  @ApiOperation({ summary: 'Delete item' })
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.itemsService.remove(id, user.tenantId || 'default-tenant', user);
  }

  // ── Item Attachments ──────────────────────────────────────

  @Get(':id/attachments')
  @ApiOperation({ summary: 'List attachments for an item' })
  getAttachments(@Param('id') id: string) {
    return this.itemsService.getAttachments(id);
  }

  @Post(':id/attachments')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload an attachment to an item' })
  @UseInterceptors(FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  }))
  uploadAttachment(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser('sub') userId: string,
  ) {
    const fileName = sanitizeUploadedFileName(file.originalname);
    const relativePath = this.fileDedup.storeFile(file.buffer, fileName);
    return this.itemsService.addAttachment(id, {
      fileName,
      filePath: `/uploads/${relativePath}`,
      fileSize: file.size,
      mimeType: file.mimetype,
    }, userId);
  }

  @Delete(':id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Delete an item attachment' })
  removeAttachment(@Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.itemsService.removeAttachment(id, attachmentId);
  }

  @Get(':id/attachments/:attachmentId/preview')
  @ApiOperation({ summary: 'Get attachment content as base64 data URL (IDM-proof)' })
  previewAttachment(@Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.itemsService.getAttachmentPreview(id, attachmentId);
  }
}
