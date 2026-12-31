import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PurchaseOrderStatus, StockMovementType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateMaterialDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  category: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subCategory?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  unit: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  thickness?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  defaultCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  defaultSheetWidth?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  defaultSheetHeight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  grainDirection?: string;

  // ── BOM-parity extended fields ──────────────────────────────────────────────
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  currentCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  purchaseUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  stockUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  issueUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bomUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  purchaseToStock?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  issueToStock?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  bomToStock?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  purchasePackSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unitCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imagePath?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  materialType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  colorVariantGroup?: string;
}

export class UpdateMaterialDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  thickness?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  defaultCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  defaultSheetWidth?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  defaultSheetHeight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  grainDirection?: string;

  // ── BOM-parity extended fields ──────────────────────────────────────────────
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  currentCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  purchaseUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  stockUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  issueUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bomUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  purchaseToStock?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  issueToStock?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  bomToStock?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  purchasePackSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unitCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imagePath?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  materialType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  colorVariantGroup?: string;
}

export class MaterialsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subCategory?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortField?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional()
  @IsOptional()
  page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  pageSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  minCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  maxCost?: number;
}

export class UpsertStockLevelDto {
  @ApiProperty()
  @IsUUID()
  materialId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  quantityAvailable?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  quantityReserved?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  quantityOnOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  locationId?: string;
}

export class CreateStockMovementDto {
  @ApiProperty()
  @IsUUID()
  materialId: string;

  @ApiProperty({ enum: StockMovementType })
  @IsEnum(StockMovementType)
  type: StockMovementType;

  @ApiProperty()
  @IsNumber()
  quantity: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  referenceType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  referenceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  transferLocationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  postToAccounting?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accountingType?: string; // 'OPENING', 'WASTAGE', 'ADJUSTMENT'
}

export class CreateSupplierDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactInfo?: string;
}

export class CreatePurchaseOrderItemDto {
  @ApiProperty()
  @IsUUID()
  materialId: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  quantity: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  unitPrice?: number;
}

export class CreatePurchaseOrderDto {
  @ApiProperty()
  @IsUUID()
  supplierId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expectedDate?: string;

  @ApiPropertyOptional({ enum: PurchaseOrderStatus })
  @IsOptional()
  @IsEnum(PurchaseOrderStatus)
  status?: PurchaseOrderStatus;

  @ApiProperty({ type: [CreatePurchaseOrderItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseOrderItemDto)
  items: CreatePurchaseOrderItemDto[];
}

export class UpdateSupplierDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactInfo?: string;
}

export class UpdatePurchaseOrderStatusDto {
  @ApiProperty({ enum: PurchaseOrderStatus })
  @IsEnum(PurchaseOrderStatus)
  status: PurchaseOrderStatus;
}

// ─── Requisitions ─────────────────────────────────────────────────────────────

export class CreateRequisitionItemDto {
  @ApiProperty()
  @IsUUID()
  materialId: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  requestedQty: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  remarks?: string;
}

export class CreateRequisitionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [CreateRequisitionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateRequisitionItemDto)
  items: CreateRequisitionItemDto[];
}

export class ApproveRequisitionItemDto {
  @ApiProperty()
  @IsUUID()
  itemId: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  approvedQty: number;
}

export class ApproveRequisitionDto {
  @ApiProperty({ type: [ApproveRequisitionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ApproveRequisitionItemDto)
  approvals: ApproveRequisitionItemDto[];
}

export class IssueRequisitionItemDto {
  @ApiProperty()
  @IsUUID()
  itemId: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  issueQty: number;
}

export class IssueRequisitionDto {
  @ApiProperty({ type: [IssueRequisitionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IssueRequisitionItemDto)
  issues: IssueRequisitionItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

// ─── Material Requisitions ──────────────────────────────────────────────────

export class CreateMaterialRequisitionItemDto {
  @ApiProperty()
  @IsUUID()
  materialId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  salesOrderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  workOrderId?: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  requestedQty: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateMaterialRequisitionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  workOrderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [CreateMaterialRequisitionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateMaterialRequisitionItemDto)
  items: CreateMaterialRequisitionItemDto[];
}

export class CreateMaterialCategoryDto {
  @ApiProperty() @IsString() @IsNotEmpty() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() systemType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}

export class UpdateMaterialCategoryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() systemType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}

export class CreateMaterialSubCategoryDto {
  @ApiProperty() @IsString() @IsNotEmpty() categoryId: string;
  @ApiProperty() @IsString() @IsNotEmpty() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}

export class UpdateMaterialSubCategoryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}


export class CreateMaterialTypeDto {
  @ApiProperty() @IsString() @IsNotEmpty() name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}

export class UpdateMaterialTypeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}


export class CreateStockLocationDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isDefault?: boolean;
}

export class UpdateStockLocationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isDefault?: boolean;
}


// ─── Quick Receipt ──────────────────────────────────────────────────────────

export class QuickReceiptItemDto {
  @ApiProperty()
  @IsUUID()
  materialId: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  quantity: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  unitPrice: number;
}

export class QuickReceiptDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supplierName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiProperty({ enum: ['CASH', 'BANK', 'CREDIT'] })
  @IsString()
  @IsNotEmpty()
  paymentMethod: 'CASH' | 'BANK' | 'CREDIT';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cashAccountId?: string;

  @ApiProperty({ type: [QuickReceiptItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuickReceiptItemDto)
  items: QuickReceiptItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
