import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { ChatService } from './chat.service';
import { ChatMessageEvent, ChatNudgeEvent, ChatReadEvent, ChatTypingEvent } from '@pms/shared';
import { SettingsService } from '../settings/settings.service';

@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true },
  namespace: '/chat',
})
export class ChatGateway implements OnGatewayInit {
  @WebSocketServer()
  server: Server;

  private logger = new Logger('ChatGateway');

  constructor(
    private jwtService: JwtService,
    private chatService: ChatService,
    private settingsService: SettingsService,
  ) {}

  private getUserRoom(userId: string) {
    return `user:${userId}`;
  }

  private emitToUsers(userIds: string[], event: string, payload: unknown) {
    for (const userId of new Set(userIds.filter(Boolean))) {
      this.server.to(this.getUserRoom(userId)).emit(event, payload);
    }
  }

  afterInit() {
    this.logger.log('Chat WebSocket initialized');
  }

  handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token;
      if (!token) throw new Error('No token provided');

      const payload = this.jwtService.verify(token);
      client.data.user = payload;

      if (payload.sub) {
        client.join(this.getUserRoom(payload.sub));
      }
      this.logger.log(`Client authenticated: ${client.id} (User: ${payload.sub}, Tenant: ${payload.tenantId})`);
    } catch (err) {
      this.logger.warn(`Unauthorized WS Chat connection attempt: ${client.id}`);
      client.disconnect();
    }
  }

  @SubscribeMessage('chat:typing')
  async handleTyping(
    @MessageBody() data: ChatTypingEvent,
    @ConnectedSocket() client: Socket,
  ) {
    const tenantId = client.data.user?.tenantId as string | undefined;
    if (tenantId) {
      const chatEnabled = await this.settingsService.isChatEnabledForTenant(tenantId);
      if (!chatEnabled) {
        return;
      }
    }

    if (data.roomId) {
      const memberIds = await this.chatService.getRoomMemberIds(data.roomId);
      this.emitToUsers(memberIds, 'chat:typing', data);
    }
  }

  async emitMessage(tenantId: string, roomId: string, message: any) {
    const chatEnabled = await this.settingsService.isChatEnabledForTenant(tenantId);
    if (!chatEnabled) {
      this.logger.log(`Chat message broadcast skipped for tenant ${tenantId}: disabled by settings`);
      return;
    }

    const memberIds = await this.chatService.getRoomMemberIds(roomId);
    const payload: ChatMessageEvent = { roomId, message };
    this.emitToUsers(memberIds, 'chat:message', payload);
  }

  async emitRead(tenantId: string, roomId: string, userId: string) {
    const chatEnabled = await this.settingsService.isChatEnabledForTenant(tenantId);
    if (!chatEnabled) {
      return;
    }

    const memberIds = await this.chatService.getRoomMemberIds(roomId);
    const payload: ChatReadEvent = { roomId, userId, readAt: new Date() };
    this.emitToUsers(memberIds, 'chat:read', payload);
  }

  async emitNudge(tenantId: string, roomId: string, fromUserId: string) {
    const chatEnabled = await this.settingsService.isChatEnabledForTenant(tenantId);
    if (!chatEnabled) {
      this.logger.log(`Chat nudge broadcast skipped for tenant ${tenantId}: disabled by settings`);
      return;
    }

    const memberIds = await this.chatService.getRoomMemberIds(roomId);
    const payload: ChatNudgeEvent = { roomId, fromUserId };
    this.emitToUsers(memberIds, 'chat:nudge', payload);
  }

  async emitTyping(tenantId: string, roomId: string, userId: string, userName: string) {
    const chatEnabled = await this.settingsService.isChatEnabledForTenant(tenantId);
    if (!chatEnabled) {
      return;
    }

    const memberIds = await this.chatService.getRoomMemberIds(roomId);
    const payload: ChatTypingEvent = { roomId, userId, userName };
    this.emitToUsers(memberIds, 'chat:typing', payload);
  }
}
