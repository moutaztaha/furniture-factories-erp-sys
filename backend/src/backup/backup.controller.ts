import {
  Controller, Get, Post, Delete, Param, Res, Body,
  UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BackupService } from './backup.service';

@ApiTags('Backup')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('backup')
export class BackupController {
  constructor(private readonly backupService: BackupService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new database backup' })
  async createBackup(@Body() body: { label?: string }) {
    return this.backupService.createBackup(body?.label);
  }

  @Get()
  @ApiOperation({ summary: 'List all available backups' })
  async listBackups() {
    return this.backupService.listBackups();
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get current database record counts' })
  async getStats() {
    return this.backupService.getStats();
  }

  @Get(':filename/download')
  @ApiOperation({ summary: 'Download a backup file' })
  async downloadBackup(
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const filePath = this.backupService.getBackupPath(filename);
    res.download(filePath, filename);
  }

  @Post(':filename/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore database from a backup file' })
  async restoreBackup(@Param('filename') filename: string) {
    return this.backupService.restoreBackup(filename);
  }

  @Post('reset-orders')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete all orders and cascading data' })
  async resetOrders(@CurrentUser('tenantId') tenantId: string) {
    return this.backupService.resetOrders(tenantId);
  }

  @Delete(':filename')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a backup file' })
  async deleteBackup(@Param('filename') filename: string) {
    await this.backupService.deleteBackup(filename);
  }
}
