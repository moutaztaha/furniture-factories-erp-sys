// ============================================================
// Workflows Controller - MES template management + step operations
// ============================================================

import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, UploadedFiles, UseInterceptors, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery, ApiConsumes } from '@nestjs/swagger';
import { WorkflowsService } from './workflows.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  CreateWorkflowDto,
  UpdateWorkflowDto,
  AssignWorkflowDto,
  AutoAssignOrderDto,
  AcknowledgeStepDto,
  UpdateStepStatusDto,
  QualityIssueDto,
} from './workflows.dto';

@ApiTags('Workflows')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('workflows')
export class WorkflowsController {
  constructor(private wfService: WorkflowsService) {}

  // -- Templates ---------------------------------------------

  @Post('templates')
  @Permissions('WORKFLOWS_CREATE')
  @ApiOperation({ summary: 'Create workflow template' })
  createTemplate(@Body() dto: CreateWorkflowDto, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.createTemplate(dto, tenantId);
  }

  @Get()
  @ApiOperation({ summary: 'List all workflows (alias for templates)' })
  getAllWorkflows(@CurrentUser('tenantId') tenantId: string) {
    return this.wfService.getTemplates(tenantId);
  }

  @Get('templates')
  @ApiOperation({ summary: 'List all workflow templates' })
  getTemplates(@CurrentUser('tenantId') tenantId: string) {
    return this.wfService.getTemplates(tenantId);
  }

  @Get('templates/:id')
  @ApiOperation({ summary: 'Get workflow template details' })
  getTemplate(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.getTemplate(id, tenantId);
  }

  @Get('templates/:id/versions')
  @ApiOperation({ summary: 'Get workflow template version history' })
  getTemplateVersions(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.getTemplateVersions(id, tenantId);
  }

  @Put('templates/:id')
  @Permissions('WORKFLOWS_EDIT')
  @ApiOperation({ summary: 'Update workflow template' })
  updateTemplate(@Param('id') id: string, @Body() dto: UpdateWorkflowDto, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.updateTemplate(id, dto, tenantId);
  }

  @Delete('templates/:id')
  @Permissions('WORKFLOWS_DELETE')
  @ApiOperation({ summary: 'Delete workflow template' })
  deleteTemplate(@Param('id') id: string, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.deleteTemplate(id, tenantId);
  }

  // -- Assignment --------------------------------------------

  @Post('assign')
  @Permissions('WORKFLOW_ASSIGN')
  @ApiOperation({ summary: 'Assign workflow to item (auto-detects routes for MIXED items)' })
  assignToItem(@Body() dto: AssignWorkflowDto, @CurrentUser('tenantId') tenantId: string, @CurrentUser('id') userId: string) {
    return this.wfService.assignToItem(dto, tenantId, userId);
  }

  @Delete('assign/:itemId')
  @Permissions('WORKFLOW_ASSIGN')
  @ApiOperation({ summary: 'Remove all workflows from an item and reset progress' })
  removeWorkflowsFromItem(@Param('itemId') itemId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.removeWorkflowsFromItem(itemId, tenantId);
  }

  @Post('auto-assign')
  @Permissions('WORKFLOW_ASSIGN')
  @ApiOperation({ summary: 'Auto-assign workflows to all items in an order' })
  autoAssignToOrder(@Body() dto: AutoAssignOrderDto, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.autoAssignToOrder(dto.orderId, tenantId);
  }

  // -- Supervisor Acknowledgment -----------------------------

  @Post('steps/:id/acknowledge')
  @Permissions('STEP_ACKNOWLEDGE')
  @ApiOperation({ summary: 'Supervisor acknowledges receipt of item at work center' })
  acknowledgeStep(@Param('id') id: string, @CurrentUser() user: any) {
    return this.wfService.acknowledgeStep(id, user.sub || user.id, user);
  }

  // -- Step Status Update (Step-Specific) --------------------

  @Post('steps/:id/status')
  @Permissions('STEP_START', 'STEP_COMPLETE', 'STEP_PAUSE', 'QC_REPORT_ISSUE', 'HOLD_BYPASS', 'MACHINE_ASSIGN', 'STEP_SKIP')
  @ApiOperation({ summary: 'Update step-specific status (validated per step type)' })
  updateStepStatus(@Param('id') id: string, @Body() dto: UpdateStepStatusDto, @CurrentUser() user: any) {
    dto.stepId = id;
    return this.wfService.updateStepStatus(dto, user.sub || user.id, user);
  }

  @Post('steps/:id/admin-fast-forward')
  @Permissions('STEP_FAST_FORWARD')
  @ApiOperation({ summary: 'Complete this step and all previous steps (requires STEP_FAST_FORWARD)' })
  adminFastForward(@Param('id') id: string, @CurrentUser() user: any) {
    return this.wfService.adminFastForwardToStep(id, user.sub || user.id, user);
  }

  // -- Quality Issue ------------------------------------------

  @Post('steps/:id/quality-issue')
  @Permissions('QC_REPORT_ISSUE', 'QC_ADD_NOTES')
  @ApiOperation({ summary: 'Submit quality issue with notes (and optional images)' })
  submitQualityIssue(@Param('id') id: string, @Body() dto: QualityIssueDto) {
    dto.stepId = id;
    return this.wfService.submitQualityIssue(dto);
  }

  // -- Barcode Scanning --------------------------------------

  @Get('scan/:code')
  @ApiOperation({ summary: 'Resolve a barcode scan to its current step' })
  scanBarcode(@Param('code') code: string, @CurrentUser('tenantId') tenantId: string) {
    return this.wfService.scanBarcode(code, tenantId);
  }

  // -- Work Center View ---------------------------------------

  @Get('work-center/:departmentId')
  @ApiOperation({ summary: 'Get items visible to a specific department/work center' })
  getWorkCenterItems(
    @Param('departmentId') departmentId: string,
    @CurrentUser() user: any,
  ) {
    if (!['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role)) {
      if (user.departmentId && user.departmentId !== departmentId) {
        throw new ForbiddenException('You are not authorized to view this work center.');
      }
    }
    return this.wfService.getWorkCenterItems(departmentId, user.tenantId);
  }

  // -- Progress ----------------------------------------------

  @Get('progress/item/:itemId')
  @ApiOperation({ summary: 'Get item workflow progress (all sub-processes)' })
  getItemProgress(@Param('itemId') itemId: string) {
    return this.wfService.getItemProgress(itemId);
  }

  @Get('progress/order/:orderId')
  @ApiOperation({ summary: 'Get order workflow progress (all items + sub-processes)' })
  getOrderProgress(@Param('orderId') orderId: string) {
    return this.wfService.getOrderProgress(orderId);
  }

  @Get('sub-processes/:itemId')
  @ApiOperation({ summary: 'Get all sub-processes for an item (multi-route view)' })
  getItemSubProcesses(@Param('itemId') itemId: string) {
    return this.wfService.getItemSubProcesses(itemId);
  }
  @Get('active')
  @ApiOperation({ summary: 'Get all currently active steps (department-scoped for non-admin users)' })
  @ApiQuery({ name: 'departmentId', required: false })
  getActiveSteps(
    @CurrentUser() user: any,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.wfService.getActiveSteps(user.tenantId, departmentId, user);
  }

  @Get('item/:id/siblings')
  @ApiOperation({ summary: 'Get all batches belonging to the same root item family' })
  getBatchSiblings(@Param('id') id: string) {
    return this.wfService.getBatchSiblings(id);
  }
}
