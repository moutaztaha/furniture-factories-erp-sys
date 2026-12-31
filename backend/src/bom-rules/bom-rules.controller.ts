import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { SheetFitCheckDto, ThicknessSubstituteDto, UpdateBomRulesSettingsDto, CreateBomRuleDto, UpdateBomRuleDto } from './bom-rules.dto';
import { BomRulesService } from './bom-rules.service';
import { BomRuleEngineService } from './bom-rule-engine.service';
import { SheetFitCheckerService } from './sheet-fit-checker.service';
import { ThicknessSubstituterService } from './thickness-substituter.service';

@ApiTags('BOM Rules')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('bom-rules')
export class BomRulesController {
  constructor(
    private readonly service: BomRulesService,
    private readonly engine: BomRuleEngineService,
    private readonly sheetFitChecker: SheetFitCheckerService,
    private readonly thicknessSubstituter: ThicknessSubstituterService,
  ) {}

  @Get('settings')
  @Permissions('ORDERS_VIEW')
  getSettings(@CurrentUser('tenantId') tenantId: string) {
    return this.service.getOrCreateSettings(tenantId);
  }

  @Patch('settings')
  @Permissions('ORDERS_EDIT')
  updateSettings(
    @Body() dto: UpdateBomRulesSettingsDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.updateSettings(tenantId, dto);
  }

  @Post('fit-check')
  @Permissions('ORDERS_VIEW')
  async fitCheck(
    @Body() dto: SheetFitCheckDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    const settings = await this.service.getOrCreateSettings(tenantId);
    return this.sheetFitChecker.check(tenantId, dto.rows, {
      trimAllowanceMm: settings.trimAllowanceMm,
    });
  }

  @Post('thickness-substitute')
  @Permissions('ORDERS_VIEW')
  async thicknessSubstitute(
    @Body() dto: ThicknessSubstituteDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    const settings = await this.service.getOrCreateSettings(tenantId);
    return this.thicknessSubstituter.suggest(tenantId, dto.rows, {
      thicknessToleranceMm: settings.thicknessToleranceMm,
      maxLayers: settings.maxLayers,
    });
  }

  @Get('rules')
  @Permissions('ORDERS_VIEW')
  listRules(@CurrentUser('tenantId') tenantId: string, @Query('type') type?: string) {
    return this.service.listRules(tenantId, type);
  }

  @Post('rules')
  @Permissions('ORDERS_EDIT')
  createRule(@Body() dto: CreateBomRuleDto, @CurrentUser('tenantId') tenantId: string) {
    return this.service.createRule(tenantId, dto);
  }

  @Patch('rules/:id')
  @Permissions('ORDERS_EDIT')
  updateRule(
    @Param('id') id: string,
    @Body() dto: UpdateBomRuleDto,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.updateRule(tenantId, id, dto);
  }

  @Delete('rules/:id')
  @Permissions('ORDERS_EDIT')
  deleteRule(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.deleteRule(tenantId, id);
  }

  @Post('rules/evaluate')
  @Permissions('ORDERS_VIEW')
  async evaluateRules(
    @Body() body: { rows?: any[]; context?: any; draftRule?: any; draftRuleId?: string },
    @CurrentUser('tenantId') tenantId: string,
  ) {
    let rules = await this.service.listRules(tenantId);
    if (body.draftRule) {
      const draftId = body.draftRuleId || body.draftRule.id || 'draft';
      const draft = { id: draftId, createdAt: new Date(0).toISOString(), ...body.draftRule };
      rules = rules.filter((r: any) => r.id !== draftId).concat(draft);
      rules.sort((a: any, b: any) => a.priority - b.priority);
    }
    return this.engine.evaluateWithRules(body.rows || [], body.context, rules);
  }
}
