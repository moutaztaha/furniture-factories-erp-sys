// ============================================================
// Workflow DTOs - Manufacturing Execution System
// ============================================================

import { IsString, IsOptional, IsNumber, IsArray, ValidateNested, IsEnum, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StepType, ProductionRoute, MaterialType } from '@prisma/client';

// -- Template DTOs -----------------------------------------

export class CreateWorkflowStepDto {
  @ApiProperty() @IsString() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nameAr?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() nameHi?: string;
  @ApiProperty({ enum: StepType }) @IsEnum(StepType) stepType: StepType;
  @ApiProperty() @IsString() departmentId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() machineId?: string;
  @ApiProperty() @IsNumber() sequenceOrder: number;
  @ApiProperty() @IsNumber() estimatedDurationMinutes: number;
  @ApiPropertyOptional() @IsOptional() @IsArray() validStatuses?: string[];
}

export class CreateWorkflowDto {
  @ApiProperty() @IsString() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional({ enum: MaterialType }) @IsOptional() @IsEnum(MaterialType) materialType?: MaterialType;
  @ApiPropertyOptional({ enum: ProductionRoute }) @IsOptional() @IsEnum(ProductionRoute) route?: ProductionRoute;
  @ApiProperty({ type: [CreateWorkflowStepDto] })
  @IsArray() @ValidateNested({ each: true }) @Type(() => CreateWorkflowStepDto)
  steps: CreateWorkflowStepDto[];
}

export class UpdateWorkflowDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional({ enum: MaterialType }) @IsOptional() @IsEnum(MaterialType) materialType?: MaterialType;
  @ApiPropertyOptional({ enum: ProductionRoute }) @IsOptional() @IsEnum(ProductionRoute) route?: ProductionRoute;
  @ApiPropertyOptional({ type: [CreateWorkflowStepDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CreateWorkflowStepDto)
  steps?: CreateWorkflowStepDto[];
}

// -- Assignment DTOs ---------------------------------------

export class AssignWorkflowDto {
  @ApiProperty() @IsString() itemId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() workflowId?: string;
  
  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  routeAssignments?: { route: ProductionRoute; workflowId: string; dependsOnIndex?: number }[];

  @ApiPropertyOptional({ description: 'If true, existing workflows for the item will be deleted and reset' })
  @IsOptional()
  forceReset?: boolean;
}

export class AutoAssignOrderDto {
  @ApiProperty() @IsString() orderId: string;
}

// -- Step Operation DTOs -----------------------------------

export class AcknowledgeStepDto {
  @ApiPropertyOptional() @IsOptional() @IsString() stepId?: string;
}

export class UpdateStepStatusDto {
  @ApiPropertyOptional() @IsOptional() @IsString() stepId?: string;
  @ApiProperty({ description: 'Step-specific status value' }) @IsString() customStatus: string;
  @ApiPropertyOptional() @IsOptional() @IsString() machineId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() operatorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsArray() qualityImages?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() qualityNotes?: string;

  @ApiPropertyOptional({ description: 'Number of pieces completed in this batch (partial handoff)' })
  @IsOptional() @IsInt() @Min(1) @Type(() => Number)
  completedQty?: number;
}

export class ReceiveHandoffDto {
  @ApiProperty({ description: 'ID of the quantity handoff to confirm receipt' })
  @IsString() handoffId: string;

  @ApiPropertyOptional({ description: 'Notes about the received quantity' })
  @IsOptional() @IsString() notes?: string;
}

export class QualityIssueDto {
  @ApiPropertyOptional() @IsOptional() @IsString() stepId?: string;
  @ApiPropertyOptional() @IsOptional() @IsArray() images?: string[];
  @ApiProperty() @IsString() notes: string;
}
