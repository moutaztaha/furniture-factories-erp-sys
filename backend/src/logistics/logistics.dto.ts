import { IsString, IsOptional, IsEnum, IsInt } from 'class-validator';

export enum DeliveryStatus {
  PENDING = 'PENDING',
  PACKED = 'PACKED',
  LOADED = 'LOADED',
  IN_TRANSIT = 'IN_TRANSIT',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED'
}

export class CreateDeliveryNoteDto {
  @IsString()
  @IsOptional()
  orderId?: string;

  @IsString()
  @IsOptional()
  customerName?: string;

  @IsString()
  @IsOptional()
  deliveryDate?: string;

  @IsString()
  @IsOptional()
  driverName?: string;

  @IsString()
  @IsOptional()
  vehicleInfo?: string;

  @IsString()
  @IsOptional()
  deliveryAddress?: string;

  @IsString()
  @IsOptional()
  contactPhone?: string;

  @IsInt()
  @IsOptional()
  totalItems?: number;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class UpdateDeliveryNoteStatusDto {
  @IsEnum(DeliveryStatus)
  status: DeliveryStatus;
}
