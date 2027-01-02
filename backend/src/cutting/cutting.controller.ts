import { Body, Controller, Get, Header, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CuttingService } from './cutting.service';
import type { CncExportOptions, CncSheetJob } from './post-processors/types';

@ApiTags('Cutting')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('cutting')
export class CuttingController {
  constructor(private readonly service: CuttingService) {}

  @Post('generate/:orderId')
  @Permissions('ORDERS_VIEW')
  generate(
    @Param('orderId') orderId: string,
    @CurrentUser('tenantId') tenantId: string,
    @Query('machineId') machineId?: string,
  ) {
    return this.service.optimizeOrder(orderId, tenantId, machineId);
  }

  @Post('batch-optimize')
  @Permissions('ORDERS_VIEW')
  batchOptimize(
    @CurrentUser('tenantId') tenantId: string,
    @Body() body: {
      selections: Array<{
        orderId: string;
        items: Array<{ configuredItemId: string; quantity: number }>;
      }>;
      machineId?: string;
    },
  ) {
    return this.service.batchOptimize(tenantId, body.selections, body.machineId);
  }

  @Get('batches/:id')
  @Permissions('ORDERS_VIEW')
  getBatch(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.service.getBatch(id, tenantId);
  }

  @Get('batches')
  @Permissions('ORDERS_VIEW')
  listRecent(@CurrentUser('tenantId') tenantId: string) {
    return this.service.listRecentBatches(tenantId);
  }

  @Get('export/formats')
  @Permissions('ORDERS_VIEW')
  listCncFormats() {
    return this.service.listCncExportFormats();
  }

  @Get('export/gabbiani/:batchId')
  @Permissions('ORDERS_VIEW')
  async exportGabbiani(
    @Param('batchId') batchId: string,
    @CurrentUser('tenantId') tenantId: string,
    @Res() res: Response,
  ) {
    const csv = await this.service.exportGabbianiCsv(batchId, tenantId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gabbiani-${batchId}.csv"`);
    // UTF-8 BOM for Maestro on Windows
    res.send('\uFEFF' + csv);
  }

  @Get('export/labels/:batchId')
  @Permissions('ORDERS_VIEW')
  async exportLabels(
    @Param('batchId') batchId: string,
    @CurrentUser('tenantId') tenantId: string,
    @Res() res: Response,
  ) {
    const html = await this.service.generateLabelsPdf(batchId, tenantId);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="labels-${batchId}.html"`);
    res.send(html);
  }

  @Get('export/:format/:batchId')
  @Permissions('ORDERS_VIEW')
  async exportCncFormat(
    @Param('format') format: string,
    @Param('batchId') batchId: string,
    @CurrentUser('tenantId') tenantId: string,
    @Query('toolDiameter') toolDiameter?: string,
    @Query('feedRate') feedRate?: string,
    @Query('spindleRpm') spindleRpm?: string,
    @Res() res?: Response,
  ) {
    const options: CncExportOptions = {};
    if (toolDiameter) options.toolDiameter = Number(toolDiameter);
    if (feedRate) options.feedRate = Number(feedRate);
    if (spindleRpm) options.spindleRpm = Number(spindleRpm);
    const result = await this.service.exportCncBatch(format, batchId, tenantId, options);
    res!.setHeader('Content-Type', result.mimeType);
    res!.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res!.send(result.content);
  }

  @Post('export/:format')
  @Permissions('ORDERS_VIEW')
  exportCncFromPayload(
    @Param('format') format: string,
    @Body() body: { sheets: CncSheetJob[]; baseName?: string; options?: CncExportOptions },
    @Res() res: Response,
  ) {
    const result = this.service.exportCncFromPayload(
      format,
      body.sheets || [],
      body.baseName || 'cnc-export',
      body.options,
    );
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.content);
  }

  @Post('dry-run')
  @Permissions('ORDERS_VIEW')
  dryRun(
    @Body() body: { bomRows: any[]; machineId?: string },
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.service.dryRunNesting(body.bomRows || [], tenantId, body.machineId);
  }
}
