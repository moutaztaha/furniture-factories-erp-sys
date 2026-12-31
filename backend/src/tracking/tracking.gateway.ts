// ============================================================
// Tracking Gateway - WebSocket for real-time production updates
// ============================================================

import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import {
  TrackingAlertEvent,
  TrackingAmendmentEvent,
  TrackingOrderCompletedEvent,
  TrackingStepCompletedEvent,
  TrackingStepEvent,
  TrackingStepUpdateEvent,
} from '@pms/shared';
import { SettingsService } from '../settings/settings.service';

@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true },
  namespace: '/tracking',
})
export class TrackingGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private logger = new Logger('TrackingGateway');

  constructor(
    private jwtService: JwtService,
    private settingsService: SettingsService,
  ) {}

  afterInit() {
    this.logger.log('Tracking WebSocket initialized');
  }

  handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token;
      if (!token) throw new Error('No token provided');

      const payload = this.jwtService.verify(token);
      client.data.user = payload;

      if (payload.tenantId) {
        client.join(payload.tenantId);
      }
      this.logger.log(`Client authenticated: ${client.id} (Tenant: ${payload.tenantId})`);
    } catch (err) {
      this.logger.warn(`Unauthorized WS connection attempt: ${client.id}`);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // -- Emitters - called from WorkflowsService ------------

  emitStepUpdate(data: TrackingStepUpdateEvent) {
    this.server.to(data.tenantId).emit('step:update', data);
  }

  emitStepStarted(data: TrackingStepEvent) {
    this.server.to(data.tenantId).emit('step:started', data);
  }

  emitStepCompleted(data: TrackingStepCompletedEvent) {
    this.server.to(data.tenantId).emit('step:completed', data);
  }

  emitStepSkipped(data: TrackingStepEvent) {
    this.server.to(data.tenantId).emit('step:skipped', data);
  }

  emitOrderCompleted(data: TrackingOrderCompletedEvent) {
    this.server.to(data.tenantId).emit('order:completed', data);
  }

  async emitNewAlert(data: TrackingAlertEvent) {
    const alertsEnabled = await this.settingsService.isAlertBroadcastEnabledForTenant(data.tenantId);
    if (!alertsEnabled) {
      this.logger.log(`Alert broadcast skipped for tenant ${data.tenantId}: disabled by settings`);
      return;
    }

    this.server.to(data.tenantId).emit('alert:new', data);
  }

  emitAmendmentAlert(data: TrackingAmendmentEvent) {
    this.server.to(data.tenantId).emit('amendment:alert', data);
  }

  /**
   * Emit a live AI request log event so the Import page can show real-time
   * request/response activity from LM Studio or Ollama.
   */
  emitAiLog(tenantId: string, data: {
    id: string;
    model: string;
    purpose: string;
    status: string;
    durationMs?: number;
    errorMessage?: string;
    promptPreview?: string;
    responsePreview?: string;
    createdAt: string;
  }) {
    this.server.to(tenantId).emit('ai:log', data);
  }
}
