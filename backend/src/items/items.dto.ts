import { IsString, IsNotEmpty, IsOptional, IsEnum, IsInt, IsNumber, Min, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationDto } from '../common/dto/pagination.dto';
import { ItemType, MaterialType } from '@prisma/client';

export class CreateItemDto {
  @ApiProperty() @IsUUID()
  orderId: string;

  @ApiProperty({ example: 'Office Desk Top' })
  @IsString() @IsNotEmpty()
  productName: string;

  @ApiPropertyOptional({ enum: ItemType, default: 'STANDARD' })
  @IsOptional() @IsEnum(ItemType)
  type?: ItemType;

  @ApiProperty({ example: 1 }) @IsInt() @Min(1)
  quantity: number;

  @ApiPropertyOptional({ example: 1200 })
  @IsOptional() @IsNumber()
  length?: number;

  @ApiPropertyOptional({ example: 600 })
  @IsOptional() @IsNumber()
  width?: number;

  @ApiPropertyOptional({ example: 750 })
  @IsOptional() @IsNumber()
  height?: number;

  @ApiPropertyOptional({ example: 18 })
  @IsOptional() @IsNumber()
  thickness?: number;

  @ApiPropertyOptional({ example: 'White Oak' })
  @IsOptional() @IsString()
  color?: string;

  @ApiPropertyOptional({ enum: MaterialType, default: 'WOOD' })
  @IsOptional() @IsEnum(MaterialType)
  material?: MaterialType;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  managerNotes?: any;
}

export class UpdateItemDto {
  @ApiPropertyOptional() @IsOptional() @IsString()
  productName?: string;

  @ApiPropertyOptional({ enum: ItemType })
  @IsOptional() @IsEnum(ItemType)
  type?: ItemType;

  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1)
  quantity?: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber()
  length?: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber()
  width?: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber()
  height?: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber()
  thickness?: number;

  @ApiPropertyOptional() @IsOptional() @IsString()
  color?: string;

  @ApiPropertyOptional({ enum: MaterialType })
  @IsOptional() @IsEnum(MaterialType)
  material?: MaterialType;

  @ApiPropertyOptional() @IsOptional() @IsString()
  notes?: string;

  @ApiPropertyOptional() @IsOptional()
  managerNotes?: any;

  @ApiPropertyOptional({ example: '1-3' }) @IsOptional() @IsString()
  sortLabel?: string;

  @ApiPropertyOptional({ example: 1.003 }) @IsOptional() @IsNumber()
  sortOrder?: number;
}

export class ListItemsDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ enum: MaterialType })
  @IsOptional() @IsEnum(MaterialType)
  material?: MaterialType;
}
