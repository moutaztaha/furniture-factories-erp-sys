import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SuggestionsService {
  constructor(private prisma: PrismaService) {}

  async search(tenantId: string, type: string, query: string) {
    return this.prisma.suggestion.findMany({
      where: {
        tenantId,
        type,
        value: { startsWith: query, mode: 'insensitive' },
      },
      orderBy: { value: 'asc' },
      take: 20,
      select: { value: true },
    });
  }

  async upsert(tenantId: string, type: string, value: string) {
    if (!value?.trim()) return;
    const trimmed = value.trim();
    await this.prisma.suggestion.upsert({
      where: { tenantId_type_value: { tenantId, type, value: trimmed } },
      create: { tenantId, type, value: trimmed },
      update: {},
    });
  }
}
