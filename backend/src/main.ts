// ============================================================
// NestJS Application Entry Point - Trigger Restart
// NestJS Application Entry Point
// ============================================================

import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import * as path from 'path';
import * as os from 'os';

const bootstrapLogger = new Logger('Bootstrap');

export async function configureApp(app: NestExpressApplication) {
  // Global prefix with API versioning
  app.setGlobalPrefix('api/v1');

  // Serve uploaded files (chat attachments, etc.)
  const uploadsPath = path.join(process.cwd(), 'uploads');
  app.useStaticAssets(uploadsPath, { prefix: '/uploads/' });

  // CORS - allow all origins in dev, restrict in prod
  app.enableCors({
    origin: process.env.NODE_ENV === 'production'
      ? process.env.CORS_ORIGIN?.split(',') || []
      : true,
    credentials: true,
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Swagger API docs
  const config = new DocumentBuilder()
    .setTitle('PMS API')
    .setDescription('Production Management System for Furniture Manufacturing')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);
}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(bootstrapLogger);
  await configureApp(app);
  return app;
}

function startMdnsAdvertiser(port: number) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Bonjour } = require('bonjour-service');
    const bonjour = new Bonjour();
    const hostname = os.hostname().toLowerCase();

    // Advertise the HTTP service so devices can discover it
    bonjour.publish({
      name: `PMS (${hostname})`,
      type: 'http',
      port,
      host: `${hostname}.local`,
      txt: { path: '/', app: 'pms' },
    });

    // Get current local IP for logging
    const interfaces = os.networkInterfaces();
    const ips: string[] = [];
    for (const nets of Object.values(interfaces)) {
      for (const net of nets || []) {
        if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
      }
    }

    bootstrapLogger.log(JSON.stringify({
      event: 'mdns_advertiser_started',
      hostname: `${hostname}.local`,
      accessUrls: [
        `http://${hostname}.local:5173`,
        ...ips.map(ip => `http://${ip}:5173`),
      ],
    }));
  } catch (err) {
    bootstrapLogger.warn(`mDNS advertiser failed to start: ${err}`);
  }
}

async function bootstrap() {
  // Auto-migrate database on startup (safe for both dev and live PCs)
  try {
    const { execSync } = require('child_process');
    bootstrapLogger.log('Checking database schema...');

    // 1. Run prisma migrate deploy (applies any pending migrations)
    execSync('npx prisma migrate deploy', {
      cwd: process.cwd(),
      timeout: 60000,
      stdio: 'pipe',
      env: process.env,
    });
    bootstrapLogger.log('Database migrations: up to date');
  } catch (migrateErr: any) {
    const stderr = migrateErr.stderr?.toString() || '';
    bootstrapLogger.warn('Migration check: ' + (stderr.slice(0, 300) || migrateErr.message));
  }

  // Always run catch-up SQL to guarantee all columns and tables exist (safe IF NOT EXISTS)
  try {
    const fs = require('fs');
    const catchUpPath = path.join(process.cwd(), 'prisma', 'catch-up.sql');
    if (fs.existsSync(catchUpPath)) {
      const { PrismaClient } = require('@prisma/client');
      const prisma = new PrismaClient();
      const sql = fs.readFileSync(catchUpPath, 'utf-8');
      await prisma.$executeRawUnsafe(sql);
      await prisma.$disconnect();
      bootstrapLogger.log('Database catch-up verified: all columns present');
    }
  } catch (catchUpErr: any) {
    bootstrapLogger.warn('Catch-up notice: ' + (catchUpErr.message || '').slice(0, 200));
  }

  // Clean up any historical false amendments for Order 1603 caused by previous import matching bug
  try {
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();
    const amd = await prisma.orderAmendment.findFirst({
      where: { amendmentNumber: '1603-AMD-V3' },
    });
    if (amd && Array.isArray(amd.changesJson) && amd.changesJson.length > 4) {
      bootstrapLogger.log('Healing Order 1603 amendment history...');
      const validChanges = (amd.changesJson as any[]).filter(
        (c: any) => (c.field === 'newItem' && c.itemName?.includes('ميلو')) ||
                    (c.field === 'deletedItem' && c.itemName?.includes('بود'))
      );
      await prisma.orderAmendment.update({
        where: { id: amd.id },
        data: {
          reason: `Re-imported updated order document (Version v3.0 — ${validChanges.length} changes logged)`,
          changesJson: validChanges,
        },
      });

      const order = await prisma.productionOrder.findFirst({
        where: { orderNumber: { contains: '1603' } },
        include: { items: true },
      });
      if (order) {
        for (const item of order.items) {
          if (item.notes && item.notes.includes('[v3.0 AMENDED]')) {
            const cleanedNotes = item.notes
              .replace(/\[v3\.0 AMENDED\]/g, '')
              .replace(/\s*\|\s*$/, '')
              .replace(/^\s*\|\s*/, '')
              .trim();
            await prisma.item.update({
              where: { id: item.id },
              data: { notes: cleanedNotes || null },
            });
          }
        }
      }
      bootstrapLogger.log('Order 1603 amendment history healed successfully.');
    }
    await prisma.$disconnect();
  } catch (healErr: any) {
    bootstrapLogger.warn('Amendment history check: ' + (healErr.message || ''));
  }

  const app = await createApp();

  const port = process.env.PORT || 3000;
  await app.listen(port);

  // Start mDNS/Bonjour so devices can reach this PC via pms.local
  startMdnsAdvertiser(Number(port));

  bootstrapLogger.log(JSON.stringify({
    event: 'app_started',
    port: Number(port),
    environment: process.env.NODE_ENV || 'development',
    apiDocsUrl: `http://localhost:${port}/api/docs`,
    apiBaseUrl: `http://localhost:${port}/api/v1`,
  }));
}

if (require.main === module) {
  bootstrap();
}

