// ============================================================
// Chat Service - Rooms, Messages, Attachments, Read Receipts
// ============================================================

import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ChatService {
  constructor(private prisma: PrismaService) {}

  // -- Rooms ---------------------------------------------------

  async getRooms(userId: string, tenantId: string) {
    const memberships = await this.prisma.chatRoomMember.findMany({
      where: { userId },
      include: {
        room: {
          include: {
            members: {
              include: { user: { select: { id: true, name: true, role: true } } },
            },
            messages: {
              take: 1,
              orderBy: { createdAt: 'desc' },
              include: { sender: { select: { id: true, name: true } } },
            },
          },
        },
      },
      orderBy: { room: { updatedAt: 'desc' } },
    });

    return memberships.map(m => {
      const room = m.room;
      const lastMsg = room.messages[0] || null;
      const unreadCount = 0; // Will be calculated separately
      const otherMembers = room.members
        .filter(mem => mem.userId !== userId)
        .map(mem => mem.user);

      return {
        id: room.id,
        name: room.isGroup ? room.name : otherMembers[0]?.name || 'Unknown',
        isGroup: room.isGroup,
        members: room.members.map(mem => mem.user),
        lastMessage: lastMsg ? {
          text: lastMsg.text,
          senderName: lastMsg.sender.name,
          createdAt: lastMsg.createdAt,
        } : null,
        lastReadAt: m.lastReadAt,
        updatedAt: room.updatedAt,
      };
    });
  }

  async getRoomWithUnreadCounts(userId: string) {
    const rooms = await this.prisma.chatRoomMember.findMany({
      where: { userId },
      select: {
        roomId: true,
        lastReadAt: true,
        room: {
          select: {
            _count: { select: { messages: true } },
          },
        },
      },
    });

    let total = 0;
    for (const r of rooms) {
      const unread = await this.prisma.chatMessage.count({
        where: {
          roomId: r.roomId,
          createdAt: { gt: r.lastReadAt },
          senderId: { not: userId },
        },
      });
      total += unread;
    }
    return { totalUnread: total };
  }

  async createRoom(dto: { name?: string; memberIds: string[]; isGroup?: boolean }, userId: string, tenantId: string) {
    // For 1:1, check if room already exists
    if (!dto.isGroup && dto.memberIds.length === 1) {
      const otherId = dto.memberIds[0];
      const existing = await this.prisma.chatRoom.findFirst({
        where: {
          tenantId,
          isGroup: false,
          AND: [
            { members: { some: { userId } } },
            { members: { some: { userId: otherId } } },
          ],
        },
      });
      if (existing) return existing;
    }

    const allMembers = [...new Set([userId, ...dto.memberIds])];

    return this.prisma.chatRoom.create({
      data: {
        tenantId,
        name: dto.name || null,
        isGroup: dto.isGroup || false,
        members: {
          create: allMembers.map(id => ({ userId: id })),
        },
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
      },
    });
  }

  // -- Messages ------------------------------------------------

  async getMessages(roomId: string, userId: string, page = 1, limit = 50) {
    // Verify membership
    const membership = await this.prisma.chatRoomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (!membership) throw new ForbiddenException('Not a member of this room');

    const messages = await this.prisma.chatMessage.findMany({
      where: { roomId },
      include: {
        sender: { select: { id: true, name: true, role: true } },
        attachments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: (page - 1) * limit,
    });

    // Get read status of other members
    const members = await this.prisma.chatRoomMember.findMany({
      where: { roomId },
      include: { user: { select: { id: true, name: true } } },
    });

    return {
      messages: messages.reverse(),
      members: members.map(m => ({
        userId: m.userId,
        name: m.user.name,
        lastReadAt: m.lastReadAt,
      })),
    };
  }

  async sendMessage(roomId: string, userId: string, text?: string, orderNumber: string = '', attachmentData?: {
    fileName: string;
    filePath: string;
    fileSize: number;
    mimeType: string;
  }) {
    // Verify membership
    const membership = await this.prisma.chatRoomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (!membership) throw new ForbiddenException('Not a member of this room');

    const message = await this.prisma.chatMessage.create({
      data: {
        roomId,
        senderId: userId,
        text: text || null,
        orderNumber,
        ...(attachmentData ? {
          attachments: {
            create: [attachmentData],
          },
        } : {}),
      },
      include: {
        sender: { select: { id: true, name: true, role: true } },
        attachments: true,
      },
    });

    // Update room timestamp
    await this.prisma.chatRoom.update({
      where: { id: roomId },
      data: { updatedAt: new Date() },
    });

    // Auto-mark as read for sender
    await this.prisma.chatRoomMember.update({
      where: { roomId_userId: { roomId, userId } },
      data: { lastReadAt: new Date() },
    });

    return message;
  }

  // -- Read Receipts -------------------------------------------

  async markAsRead(roomId: string, userId: string) {
    return this.prisma.chatRoomMember.update({
      where: { roomId_userId: { roomId, userId } },
      data: { lastReadAt: new Date() },
    });
  }

  async getRoomMemberIds(roomId: string) {
    const members = await this.prisma.chatRoomMember.findMany({
      where: { roomId },
      select: { userId: true },
    });

    return members.map((member) => member.userId);
  }

  // -- Users for new chat --------------------------------------

  async getAvailableUsers(userId: string, tenantId: string) {
    return this.prisma.user.findMany({
      where: { tenantId, isActive: true, id: { not: userId } },
      select: { id: true, name: true, role: true, email: true },
      orderBy: { name: 'asc' },
    });
  }
}
