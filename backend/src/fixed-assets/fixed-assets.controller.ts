import { Controller, Get, Post, Put, Body, Param, Query, UseGuards } from '@nestjs/common';
import { FixedAssetsService, CreateFixedAssetDto, UpdateFixedAssetDto, DisposeAssetDto } from './fixed-assets.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Controller('fixed-assets')
export class FixedAssetsController {
  constructor(private readonly fixedAssetsService: FixedAssetsService) {}

  // ─── List assets ────────────────────────────────────────────────────────

  @Get()
  findAll(
    @CurrentUser() user: any,
    @Query('category') category?: string,
    @Query('status') status?: string,
  ) {
    return this.fixedAssetsService.findAll(user.tenantId, category, status);
  }

  // ─── Asset register report ──────────────────────────────────────────────

  @Get('register')
  getRegister(@CurrentUser() user: any) {
    return this.fixedAssetsService.getRegister(user.tenantId);
  }

  // ─── List depreciation runs ─────────────────────────────────────────────

  @Get('depreciation-runs')
  getDepreciationRuns(@CurrentUser() user: any) {
    return this.fixedAssetsService.getDepreciationRuns(user.tenantId);
  }

  // ─── Create asset ───────────────────────────────────────────────────────

  @Post()
  create(@CurrentUser() user: any, @Body() dto: CreateFixedAssetDto) {
    return this.fixedAssetsService.create(user.tenantId, dto);
  }

  // ─── Run monthly depreciation ───────────────────────────────────────────

  @Post('depreciation-run')
  runDepreciation(@CurrentUser() user: any, @Body() dto: { month: string }) {
    return this.fixedAssetsService.runDepreciation(user.tenantId, dto.month);
  }

  // ─── Get single asset ───────────────────────────────────────────────────

  @Get(':id')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.fixedAssetsService.findOne(user.tenantId, id);
  }

  // ─── Update asset ───────────────────────────────────────────────────────

  @Put(':id')
  update(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateFixedAssetDto) {
    return this.fixedAssetsService.update(user.tenantId, id, dto);
  }

  // ─── Dispose asset ──────────────────────────────────────────────────────

  @Post(':id/dispose')
  dispose(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: DisposeAssetDto) {
    return this.fixedAssetsService.dispose(user.tenantId, id, dto);
  }

  // ─── Depreciation schedule ──────────────────────────────────────────────

  @Get(':id/schedule')
  getSchedule(@CurrentUser() user: any, @Param('id') id: string) {
    return this.fixedAssetsService.getSchedule(user.tenantId, id);
  }
}
