// ============================================================
// Chat Controller - REST endpoints for chat
// ============================================================

import {
  Controller, Get, Post, Body, Param, Query,
  UseGuards, UseInterceptors, UploadedFile, BadRequestException
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { ChatGateway } from './chat.gateway';
import { PushService } from '../push/push.service';
import { SettingsService } from '../settings/settings.service';
import * as crypto from 'crypto';
import * as path from 'path';

@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('chat')
export class ChatController {
  constructor(
    private chatService: ChatService,
    private chatGateway: ChatGateway,
    private pushService: PushService,
    private settingsService: SettingsService,
  ) {}

  @Get('rooms')
  @ApiOperation({ summary: 'List chat rooms for current user' })
  getRooms(@CurrentUser('sub') userId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.chatService.getRooms(userId, tenantId);
  }

  @Get('unread')
  @ApiOperation({ summary: 'Get total unread message count' })
  getUnreadCount(@CurrentUser('sub') userId: string) {
    return this.chatService.getRoomWithUnreadCounts(userId);
  }

  @Post('rooms')
  @ApiOperation({ summary: 'Create a chat room (1:1 or group)' })
  createRoom(
    @Body() dto: { name?: string; memberIds: string[]; isGroup?: boolean },
    @CurrentUser('sub') userId: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    return this.chatService.createRoom(dto, userId, tenantId);
  }

  @Get('rooms/:id/messages')
  @ApiOperation({ summary: 'Get messages in a room (paginated)' })
  getMessages(
    @Param('id') roomId: string,
    @CurrentUser('sub') userId: string,
    @Query('page') page?: string,
  ) {
    return this.chatService.getMessages(roomId, userId, parseInt(page || '1'));
  }

  @Post('rooms/:id/messages')
  @ApiOperation({ summary: 'Send a text message' })
  async sendMessage(
    @Param('id') roomId: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('tenantId') tenantId: string,
    @Body() dto: { text?: string; orderNumber: string },
  ) {
    if (!dto.orderNumber || dto.orderNumber.trim() === '') {
      throw new BadRequestException('Order Number is required to post messages in chat');
    }
    const message = await this.chatService.sendMessage(roomId, userId, dto.text, dto.orderNumber.trim());
    await this.chatGateway.emitMessage(tenantId, roomId, message);

    const chatEnabled = await this.settingsService.isChatEnabledForTenant(tenantId);
    // Push to other members
    if (chatEnabled) {
      const rooms = await this.chatService.getMessages(roomId, userId, 1, 0);
      const otherMembers = (rooms.members || []).filter((m: any) => m.userId !== userId);
      for (const m of otherMembers) {
        this.pushService.sendToUser(m.userId, {
          title: `💬 ${message.sender.name}`,
          body: dto.text || '📎 Attachment',
          url: '/chat',
          tag: `chat-${roomId}`,
        }).catch(() => {});
      }
    }
    return message;
  }

  @Post('rooms/:id/upload')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Send a message with file attachment' })
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: './uploads/chat',
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, `${crypto.randomUUID()}${ext}`);
      },
    }),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  }))
  async uploadMessage(
    @Param('id') roomId: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('tenantId') tenantId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: { text?: string; orderNumber: string },
  ) {
    if (!dto.orderNumber || dto.orderNumber.trim() === '') {
      throw new BadRequestException('Order Number is required to upload attachments');
    }
    const message = await this.chatService.sendMessage(roomId, userId, dto.text, dto.orderNumber.trim(), {
      fileName: file.originalname,
      filePath: `/uploads/chat/${file.filename}`,
      fileSize: file.size,
      mimeType: file.mimetype,
    });
    await this.chatGateway.emitMessage(tenantId, roomId, message);
    return message;
  }

  @Post('rooms/:id/read')
  @ApiOperation({ summary: 'Mark room as read' })
  async markAsRead(
    @Param('id') roomId: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    const result = await this.chatService.markAsRead(roomId, userId);
    await this.chatGateway.emitRead(tenantId, roomId, userId);
    return result;
  }

  @Post('rooms/:id/nudge')
  @ApiOperation({ summary: 'Send ring-bell nudge to room members' })
  async nudge(
    @Param('id') roomId: string,
    @CurrentUser('sub') userId: string,
    @CurrentUser('tenantId') tenantId: string,
  ) {
    await this.chatGateway.emitNudge(tenantId, roomId, userId);
    const chatEnabled = await this.settingsService.isChatEnabledForTenant(tenantId);
    // Push nudge to other members
    if (chatEnabled) {
      const rooms = await this.chatService.getMessages(roomId, userId, 1, 0);
      const otherMembers = (rooms.members || []).filter((m: any) => m.userId !== userId);
      for (const m of otherMembers) {
        this.pushService.sendToUser(m.userId, {
          title: '🔔 Ring Ring!',
          body: 'Someone needs your attention',
          url: '/chat',
          tag: `nudge-${roomId}`,
        }).catch(() => {});
      }
    }
    return { ok: true };
  }

  @Get('users')
  @ApiOperation({ summary: 'List users available for new chat' })
  getUsers(@CurrentUser('sub') userId: string, @CurrentUser('tenantId') tenantId: string) {
    return this.chatService.getAvailableUsers(userId, tenantId);
  }
}
