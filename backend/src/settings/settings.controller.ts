import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { ManageClientNameDto, ManageItemLibraryDto, ResetImportDataDto, UpdateAppSettingsDto } from './settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('settings')
export class SettingsController {
  constructor(private settingsService: SettingsService) {}

  @Get('runtime')
  @ApiOperation({ summary: 'Get tenant runtime settings for authenticated users' })
  getRuntimeSettings(@CurrentUser('tenantId') tenantId: string) {
    return this.settingsService.getForTenant(tenantId);
  }

  @Get('operations')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Get tenant operational settings' })
  getSettings(@CurrentUser('tenantId') tenantId: string) {
    return this.settingsService.getForTenant(tenantId);
  }

  @Put('operations')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Update tenant operational settings' })
  updateSettings(
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: UpdateAppSettingsDto,
  ) {
    return this.settingsService.updateForTenant(tenantId, dto);
  }

  @Get('branding')
  @ApiOperation({ summary: 'Get tenant branding + quote defaults' })
  getBranding(@CurrentUser('tenantId') tenantId: string) {
    return this.settingsService.getBranding(tenantId);
  }

  @Put('branding')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Update tenant branding + quote defaults' })
  updateBranding(
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: { branding?: Record<string, any>; quoteDefaults?: Record<string, any> },
  ) {
    return this.settingsService.updateBranding(tenantId, dto);
  }

  @Get('client-library')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'List editable client-name library entries' })
  getClientLibrary(
    @CurrentUser('tenantId') tenantId: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.settingsService.listClientNames(tenantId, q, Number(page), Number(limit));
  }

  @Post('client-library')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Create a client-name library entry' })
  createClientLibraryEntry(
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: ManageClientNameDto,
  ) {
    return this.settingsService.createClientName(tenantId, dto);
  }

  @Put('client-library/:id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Update a client-name library entry' })
  updateClientLibraryEntry(
    @CurrentUser('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() dto: ManageClientNameDto,
  ) {
    return this.settingsService.updateClientName(tenantId, id, dto);
  }

  @Delete('client-library/:id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Delete a client-name library entry' })
  deleteClientLibraryEntry(
    @CurrentUser('tenantId') tenantId: string,
    @Param('id') id: string,
  ) {
    return this.settingsService.deleteClientName(tenantId, id);
  }

  @Get('item-library')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'List editable imported item-library entries' })
  getItemLibrary(
    @CurrentUser('tenantId') tenantId: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.settingsService.listItemLibrary(tenantId, q, Number(page), Number(limit));
  }

  @Post('item-library')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Create an item-library entry' })
  createItemLibraryEntry(
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: ManageItemLibraryDto,
  ) {
    return this.settingsService.createItemLibrary(tenantId, dto);
  }

  @Put('item-library/:id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Update an item-library entry' })
  updateItemLibraryEntry(
    @CurrentUser('tenantId') tenantId: string,
    @Param('id') id: string,
    @Body() dto: ManageItemLibraryDto,
  ) {
    return this.settingsService.updateItemLibrary(tenantId, id, dto);
  }

  @Delete('item-library/:id')
  @UseGuards(RolesGuard)
  @Roles('ADMIN', 'PRODUCTION_MANAGER')
  @ApiOperation({ summary: 'Delete an item-library entry' })
  deleteItemLibraryEntry(
    @CurrentUser('tenantId') tenantId: string,
    @Param('id') id: string,
  ) {
    return this.settingsService.deleteItemLibrary(tenantId, id);
  }

  @Post('reset-import-data')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'ADMIN ONLY: clear tenant items, item-library, client-name suggestions, and reset item-code sequence' })
  resetImportData(
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: ResetImportDataDto,
  ) {
    return this.settingsService.resetImportData(tenantId, dto.confirmText);
  }
}
