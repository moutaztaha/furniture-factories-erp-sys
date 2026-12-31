// ============================================================
// Users Service - CRUD + pagination
// ============================================================

import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { buildPaginatedResponse } from '../common/dto/pagination.dto';
import { CreateUserDto, UpdateUserDto, ListUsersDto } from './users.dto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateUserDto, tenantId: string) {
    // Check unique email per tenant
    const existing = await this.prisma.user.findFirst({
      where: { tenantId, email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email already exists');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.user.create({
      data: {
        tenantId,
        email: dto.email,
        password: hashedPassword,
        name: dto.name,
        role: dto.role,
        departmentId: dto.departmentId,
        language: dto.language || 'en',
        permissions: dto.permissions || [],
      },
      include: { department: true },
    });

    const { password: _, ...result } = user;
    return result;
  }

  async findAll(dto: ListUsersDto, tenantId: string) {
    const { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc', search, role, departmentId } = dto;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (role) where.role = role;
    if (departmentId) where.departmentId = departmentId;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: { department: true },
      }),
      this.prisma.user.count({ where }),
    ]);

    const sanitized = users.map(({ password: _, ...u }) => u);
    return buildPaginatedResponse(sanitized, total, page, limit);
  }

  async findOne(id: string, tenantId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, tenantId },
      include: { department: true },
    });
    if (!user) throw new NotFoundException('User not found');
    const { password: _, ...result } = user;
    return result;
  }

  async updateProfile(id: string, tenantId: string, data: { name?: string; phone?: string; password?: string }) {
    await this.findOne(id, tenantId);
    const updateData: any = {};
    if (data.name) updateData.name = data.name;
    if (data.phone !== undefined) updateData.phone = data.phone;
    if (data.password) {
      updateData.password = await bcrypt.hash(data.password, 12);
    }
    const user = await this.prisma.user.update({
      where: { id },
      data: updateData,
    });
    const { password: _, ...result } = user;
    return result;
  }

  async updateAvatar(id: string, tenantId: string, avatarUrl: string) {
    const user = await this.prisma.user.update({
      where: { id, tenantId },
      data: { avatarUrl },
    });
    const { password: _, ...result } = user;
    return result;
  }

  async update(id: string, dto: UpdateUserDto, tenantId: string) {
    await this.findOne(id, tenantId);

    if (dto.email) {
      const existing = await this.prisma.user.findFirst({
        where: { tenantId, email: dto.email, id: { not: id } },
      });
      if (existing) {
        throw new ConflictException('Email already exists');
      }
    }

    const data: any = { ...dto };
    if (dto.password) {
      data.password = await bcrypt.hash(dto.password, 12);
    }
    if (dto.permissions) {
      data.permissions = dto.permissions;
    }

    const user = await this.prisma.user.update({
      where: { id },
      data,
      include: { department: true },
    });

    const { password: _, ...result } = user;
    return result;
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    await this.prisma.user.update({
      where: { id },
      data: { isActive: false },
    });
    return { message: 'User deactivated successfully' };
  }
}
