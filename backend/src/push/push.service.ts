// ============================================================
// Push Notification Service - Web Push via VAPID
// ============================================================

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import * as webpush from 'web-push';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class PushService {
  private logger = new Logger('PushService');
  private vapidConfigured = false;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private settingsService: SettingsService,
  ) {
    const publicKey = this.config.get('VAPID_PUBLIC_KEY');
    const privateKey = this.config.get('VAPID_PRIVATE_KEY');
    const subject = this.config.get('VAPID_SUBJECT') || 'mailto:admin@pms.local';

    if (publicKey && privateKey) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.vapidConfigured = true;
      this.logger.log('VAPID configured for Web Push');
    } else {
      this.logger.warn('VAPID keys not set - Web Push disabled');
    }
  }

  getPublicKey(): string {
    return this.config.get('VAPID_PUBLIC_KEY') || '';
  }

  // -- Subscribe / Unsubscribe ---------------------

  async subscribe(userId: string, subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }) {
    // Upsert - replace if endpoint exists
    return this.prisma.pushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      update: {
        userId,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      create: {
        userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    });
  }

  async unsubscribe(endpoint: string) {
    try {
      await this.prisma.pushSubscription.delete({ where: { endpoint } });
    } catch { /* already deleted */ }
  }

  // -- Send Push -----------------------------------

  async sendToUser(userId: string, payload: {
    title: string;
    body: string;
    icon?: string;
    url?: string;
    tag?: string;
  }) {
    if (!this.vapidConfigured) return;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { tenantId: true },
    });

    if (user?.tenantId) {
      const pushEnabled = await this.settingsService.isPushEnabledForTenant(user.tenantId);
      if (!pushEnabled) {
        this.logger.log(`Push skipped for tenant ${user.tenantId}: push notifications disabled`);
        return;
      }
    }

    const subs = await this.prisma.pushSubscription.findMany({
      where: { userId },
    });

    const payloadStr = JSON.stringify(payload);

    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payloadStr,
        );
      } catch (err: any) {
        // If subscription is invalid/expired, remove it
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await this.prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          this.logger.warn(`Removed expired push subscription for user ${userId}`);
        } else {
          this.logger.error(`Push failed for user ${userId}: ${err?.message}`);
        }
      }
    }
  }

  async sendToMultipleUsers(userIds: string[], payload: {
    title: string;
    body: string;
    icon?: string;
    url?: string;
    tag?: string;
  }) {
    await Promise.allSettled(
      userIds.map(uid => this.sendToUser(uid, payload))
    );
  }
}
