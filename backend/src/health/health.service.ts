import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as os from 'os';

@Injectable()
export class HealthService {
  constructor(private prisma: PrismaService) {}

  async getStatus() {
    let dbStatus = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'down';
    }

    const isHealthy = dbStatus === 'up';

    return {
      status: isHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      version: process.env.npm_package_version || 'unknown',
      hostname: os.hostname(),
      network: this.getNetworkAddresses(),
      services: {
        api: 'up',
        database: dbStatus,
      },
    };
  }

  private getNetworkAddresses() {
    const interfaces = os.networkInterfaces();
    const addresses: { name: string; ip: string }[] = [];
    for (const [name, nets] of Object.entries(interfaces)) {
      for (const net of nets || []) {
        if (net.family === 'IPv4' && !net.internal) {
          addresses.push({ name, ip: net.address });
        }
      }
    }
    return addresses;
  }
}
