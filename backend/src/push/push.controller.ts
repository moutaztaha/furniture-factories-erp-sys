// ============================================================
// Push Controller - Subscription management + VAPID public key
// ============================================================

import { Controller, Get, Post, Delete, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PushService } from './push.service';

@ApiTags('Push Notifications')
@ApiBearerAuth()
@Controller('push')
export class PushController {
  constructor(private pushService: PushService) {}

  @Get('vapid-key')
  @ApiOperation({ summary: 'Get VAPID public key for push subscription' })
  getVapidKey() {
    return { publicKey: this.pushService.getPublicKey() };
  }

  @Post('subscribe')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Register push subscription' })
  subscribe(
    @CurrentUser('sub') userId: string,
    @Body() dto: { endpoint: string; keys: { p256dh: string; auth: string } },
  ) {
    return this.pushService.subscribe(userId, dto);
  }

  @Delete('unsubscribe')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Remove push subscription' })
  unsubscribe(@Body() dto: { endpoint: string }) {
    return this.pushService.unsubscribe(dto.endpoint);
  }
}
