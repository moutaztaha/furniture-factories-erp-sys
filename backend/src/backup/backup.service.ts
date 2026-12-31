// ============================================================
// Backup Service — pg_dump / pg_restore based DB backup & restore
// ============================================================

import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

export interface BackupMeta {
  filename: string;
  sizeBytes: number;
  sizeFormatted: string;
  createdAt: string;
  label?: string;
}

@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  private readonly backupsDir: string;
  private readonly pgBinDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.backupsDir = path.join(process.cwd(), 'backups');
    if (!fs.existsSync(this.backupsDir)) {
      fs.mkdirSync(this.backupsDir, { recursive: true });
    }
    this.pgBinDir = this.findPgBinDir();
    this.logger.log(`PostgreSQL bin directory: ${this.pgBinDir || '(using PATH)'}`);
  }

  /** Auto-detect PostgreSQL bin directory on Windows */
  private findPgBinDir(): string {
    if (process.platform !== 'win32') return '';

    const pgBaseDirs = [
      'C:\\Program Files\\PostgreSQL',
      'C:\\Program Files (x86)\\PostgreSQL',
    ];

    for (const baseDir of pgBaseDirs) {
      if (!fs.existsSync(baseDir)) continue;
      // Find the highest version directory
      const versions = fs.readdirSync(baseDir)
        .filter(d => /^\d+/.test(d))
        .sort((a, b) => parseInt(b) - parseInt(a));
      for (const ver of versions) {
        const binDir = path.join(baseDir, ver, 'bin');
        if (fs.existsSync(path.join(binDir, 'pg_dump.exe'))) {
          return binDir;
        }
      }
    }
    return '';
  }

  /** Get full path to a PostgreSQL binary */
  private pgCmd(cmd: string): string {
    if (this.pgBinDir) {
      return `"${path.join(this.pgBinDir, cmd)}"`;
    }
    return cmd;
  }

  /** Parse DATABASE_URL into connection components */
  private parseDbUrl() {
    const url = this.config.get<string>('DATABASE_URL');
    if (!url) throw new BadRequestException('DATABASE_URL not configured');
    // postgresql://user:pass@host:port/dbname?schema=public
    const m = url.match(/postgresql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/([^?]+)/);
    if (!m) throw new BadRequestException('Could not parse DATABASE_URL');
    return { user: m[1], password: m[2], host: m[3], port: m[4], database: m[5] };
  }

  /** Format bytes to human-readable */
  private formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /** Create a new backup */
  async createBackup(label?: string): Promise<BackupMeta> {
    const db = this.parseDbUrl();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
    const filename = `pms_backup_${timestamp}.dump`;
    const filePath = path.join(this.backupsDir, filename);

    this.logger.log(`Creating backup: ${filename}`);

    try {
      const env = { ...process.env, PGPASSWORD: db.password };
      execSync(
        `${this.pgCmd('pg_dump')} --host=${db.host} --port=${db.port} --username=${db.user} --format=custom --no-owner --no-acl --file="${filePath}" ${db.database}`,
        { env, timeout: 120000, stdio: 'pipe' },
      );
    } catch (err: any) {
      this.logger.error('pg_dump failed', err.stderr?.toString() || err.message);
      throw new BadRequestException('Backup failed: ' + (err.stderr?.toString() || err.message));
    }

    const stat = fs.statSync(filePath);

    // Persist label as a sidecar JSON if provided
    if (label) {
      fs.writeFileSync(filePath + '.meta.json', JSON.stringify({ label }));
    }

    const meta: BackupMeta = {
      filename,
      sizeBytes: stat.size,
      sizeFormatted: this.formatSize(stat.size),
      createdAt: stat.birthtime.toISOString(),
      label,
    };

    this.logger.log(`Backup created: ${filename} (${meta.sizeFormatted})`);

    // Also archive uploads folder alongside the dump
    const uploadsDir = path.join(process.cwd(), 'uploads');
    const uploadsArchive = filePath.replace('.dump', '.uploads.zip');
    if (fs.existsSync(uploadsDir)) {
      try {
        const AdmZip = require('adm-zip');
        const zip = new AdmZip();
        zip.addLocalFolder(uploadsDir, 'uploads');
        zip.writeZip(uploadsArchive);
        this.logger.log(`Uploads archived: ${path.basename(uploadsArchive)} (${this.formatSize(fs.statSync(uploadsArchive).size)})`);
      } catch (err: any) {
        this.logger.warn(`Failed to archive uploads (non-critical): ${err.message || err}`);
      }
    }

    return meta;
  }

  /** List all backups */
  async listBackups(): Promise<BackupMeta[]> {
    if (!fs.existsSync(this.backupsDir)) return [];
    const files = fs.readdirSync(this.backupsDir).filter(f => f.endsWith('.dump'));

    return files
      .map(filename => {
        const filePath = path.join(this.backupsDir, filename);
        const stat = fs.statSync(filePath);

        let label: string | undefined;
        const metaPath = filePath + '.meta.json';
        if (fs.existsSync(metaPath)) {
          try { label = JSON.parse(fs.readFileSync(metaPath, 'utf-8')).label; } catch {}
        }

        return {
          filename,
          sizeBytes: stat.size,
          sizeFormatted: this.formatSize(stat.size),
          createdAt: stat.birthtime.toISOString(),
          label,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /** Get absolute path for download */
  getBackupPath(filename: string): string {
    const filePath = path.join(this.backupsDir, filename);
    if (!fs.existsSync(filePath)) throw new NotFoundException('Backup not found');
    return filePath;
  }

  /** Restore from a backup — creates a safety backup first */
  async restoreBackup(filename: string): Promise<{ success: boolean; safetyBackup: string }> {
    const filePath = path.join(this.backupsDir, filename);
    if (!fs.existsSync(filePath)) throw new NotFoundException('Backup not found');

    // 1. Safety backup before restore
    this.logger.warn(`Creating safety backup before restoring ${filename}`);
    const safety = await this.createBackup('auto-safety-before-restore');

    // 2. Disconnect all prisma connections
    await this.prisma.$disconnect();

    const db = this.parseDbUrl();

    try {
      const env = { ...process.env, PGPASSWORD: db.password };
      execSync(
        `${this.pgCmd('pg_restore')} --host=${db.host} --port=${db.port} --username=${db.user} --dbname=${db.database} --clean --if-exists --no-owner --no-acl "${filePath}"`,
        { env, timeout: 180000, stdio: 'pipe' },
      );
    } catch (err: any) {
      // pg_restore can emit warnings (e.g. "relation does not exist") which cause non-zero exit.
      // Check that actually critical lines exist.
      const stderr = err.stderr?.toString() || '';
      if (stderr.includes('FATAL') || stderr.includes('could not connect')) {
        this.logger.error('pg_restore FATAL failure', stderr);
        await this.prisma.$connect();
        throw new BadRequestException('Restore failed: ' + stderr);
      }
      this.logger.warn('pg_restore completed with warnings: ' + stderr.slice(0, 500));
    }

    // 3. Reconnect
    await this.prisma.$connect();

    // 4. Apply schema catch-up (adds columns/tables that dev has but live backup may not)
    const catchUpPath = path.join(process.cwd(), 'prisma', 'catch-up.sql');
    if (fs.existsSync(catchUpPath)) {
      try {
        const catchUpSql = fs.readFileSync(catchUpPath, 'utf-8');
        await this.prisma.$executeRawUnsafe(catchUpSql);
        this.logger.log('Schema catch-up applied successfully after restore');
      } catch (catchUpErr: any) {
        this.logger.warn('Schema catch-up had warnings (safe to ignore): ' + (catchUpErr.message || '').slice(0, 300));
      }
    }

    // 5. Restore uploads archive if it exists
    const uploadsArchive = filePath.replace('.dump', '.uploads.zip');
    if (fs.existsSync(uploadsArchive)) {
      try {
        const AdmZip = require('adm-zip');
        const zip = new AdmZip(uploadsArchive);
        zip.extractAllTo(process.cwd(), true);
        this.logger.log('Uploads restored from archive');
      } catch (err: any) {
        this.logger.warn('Failed to restore uploads (non-critical): ' + (err.message || ''));
      }
    }

    this.logger.log(`Restore from ${filename} completed successfully`);
    return { success: true, safetyBackup: safety.filename };
  }

  /** Delete a backup file */
  async deleteBackup(filename: string): Promise<void> {
    const filePath = path.join(this.backupsDir, filename);
    if (!fs.existsSync(filePath)) throw new NotFoundException('Backup not found');
    fs.unlinkSync(filePath);

    // Remove sidecar meta if exists
    const metaPath = filePath + '.meta.json';
    if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);

    this.logger.log(`Deleted backup: ${filename}`);
  }

  /** Get current DB record counts for stats display */
  async getStats(): Promise<Record<string, number>> {
    const [
      users, departments, machines, orders, items,
      workflows, workflowSteps, itemWorkflowSteps,
      itemSubProcesses, stepStatusHistory, quantityHandoffs,
      alerts, auditLogs, importSessions, chatRooms, chatMessages,
      appSettings,
      // Product Config
      productModels, configGroups, configOptions, modelRules,
      constructionMethods, formulaPresets,
      // BOM
      bomTemplates, bomParts, bomAccessories, bomConditions,
      // Materials & Inventory
      materials, materialCategories, materialSubCategories,
      materialSheetSizes, materialPriceHistory,
      // Stock & Purchasing
      stockLevels, stockMovements, stockLocations,
      suppliers, purchaseOrders, purchaseOrderItems,
      materialRequirements,
      // Cutting
      cuttingParts, cuttingBatches, cuttingLayouts,
      // HR
      employees, attendance, leaveRequests, payrollRuns, holidays,
      // Accounting
      accountingAccounts, journalEntries, salesInvoices,
      // CRM
      customers, quotations,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.department.count(),
      this.prisma.machine.count(),
      this.prisma.productionOrder.count(),
      this.prisma.item.count(),
      this.prisma.workflow.count(),
      this.prisma.workflowStep.count(),
      this.prisma.itemWorkflowStep.count(),
      this.prisma.itemSubProcess.count(),
      this.prisma.stepStatusHistory.count(),
      this.prisma.quantityHandoff.count(),
      this.prisma.alert.count(),
      this.prisma.auditLog.count(),
      this.prisma.importSession.count(),
      this.prisma.chatRoom.count(),
      this.prisma.chatMessage.count(),
      this.prisma.appSetting.count(),
      // Product Config
      this.prisma.productModel.count(),
      this.prisma.configurationGroup.count(),
      this.prisma.configurationOption.count(),
      this.prisma.modelRule.count(),
      this.prisma.constructionMethod.count(),
      this.prisma.formulaPreset.count(),
      // BOM
      this.prisma.bomTemplate.count(),
      this.prisma.bomPart.count(),
      this.prisma.bomAccessory.count(),
      this.prisma.bomCondition.count(),
      // Materials & Inventory
      this.prisma.material.count(),
      this.prisma.materialCategoryDef.count(),
      this.prisma.materialSubCategoryDef.count(),
      this.prisma.materialSheetSize.count(),
      this.prisma.materialPriceHistory.count(),
      // Stock & Purchasing
      this.prisma.stockLevel.count(),
      this.prisma.stockMovement.count(),
      this.prisma.stockLocation.count(),
      this.prisma.supplier.count(),
      this.prisma.purchaseOrder.count(),
      this.prisma.purchaseOrderItem.count(),
      this.prisma.materialRequirement.count(),
      // Cutting
      this.prisma.cuttingPart.count(),
      this.prisma.cuttingBatch.count(),
      this.prisma.cuttingLayout.count(),
      // HR
      this.prisma.employee.count(),
      this.prisma.attendance.count(),
      this.prisma.leaveRequest.count(),
      this.prisma.payrollRun.count(),
      this.prisma.holiday.count(),
      // Accounting
      this.prisma.accountingAccount.count(),
      this.prisma.accountingJournalEntry.count(),
      this.prisma.salesInvoice.count(),
      // CRM
      this.prisma.customer.count(),
      this.prisma.quotation.count(),
    ]);

    return {
      // Core
      users, departments, machines, orders, items,
      workflows, workflowSteps, itemWorkflowSteps,
      itemSubProcesses, stepStatusHistory, quantityHandoffs,
      alerts, auditLogs, importSessions, chatRooms, chatMessages,
      appSettings,
      // Product Config
      productModels, configGroups, configOptions, modelRules,
      constructionMethods, formulaPresets,
      // BOM
      bomTemplates, bomParts, bomAccessories, bomConditions,
      // Materials & Inventory
      materials, materialCategories, materialSubCategories,
      materialSheetSizes, materialPriceHistory,
      // Stock & Purchasing
      stockLevels, stockMovements, stockLocations,
      suppliers, purchaseOrders, purchaseOrderItems,
      materialRequirements,
      // Cutting
      cuttingParts, cuttingBatches, cuttingLayouts,
      // HR
      employees, attendance, leaveRequests, payrollRuns, holidays,
      // Accounting
      accountingAccounts, journalEntries, salesInvoices,
      // CRM
      customers, quotations,
    };
  }

  /** Reset only orders and all cascading data (items, steps, alerts, logs) */
  async resetOrders(tenantId: string) {
    this.logger.warn(`Resetting all orders for tenant: ${tenantId}`);

    // Delete in correct dependency order within a transaction
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Step-level children
      const deletedHandoffs = await tx.quantityHandoff.deleteMany({
        where: { step: { item: { order: { tenantId } } } },
      });
      const deletedHistory = await tx.stepStatusHistory.deleteMany({
        where: { step: { item: { order: { tenantId } } } },
      });
      const deletedDeps = await tx.stepDependency.deleteMany({
        where: { step: { item: { order: { tenantId } } } },
      });

      // 2. Item workflow steps
      const deletedIWS = await tx.itemWorkflowStep.deleteMany({
        where: { item: { order: { tenantId } } },
      });

      // 3. Item sub-processes
      const deletedISP = await tx.itemSubProcess.deleteMany({
        where: { item: { order: { tenantId } } },
      });

      // 4. Item attachments
      const deletedAttachments = await tx.itemAttachment.deleteMany({
        where: { item: { order: { tenantId } } },
      });

      // 5. Items
      const deletedItems = await tx.item.deleteMany({
        where: { order: { tenantId } },
      });

      // 6. Order-related alerts
      const deletedAlerts = await tx.alert.deleteMany({
        where: { tenantId, orderId: { not: null } },
      });

      // 7. Order-related audit logs
      const deletedLogs = await tx.auditLog.deleteMany({
        where: { tenantId, orderId: { not: null } },
      });

      // 8. Orders themselves
      const deletedOrders = await tx.productionOrder.deleteMany({
        where: { tenantId },
      });

      return {
        orders: deletedOrders.count,
        items: deletedItems.count,
        workflowSteps: deletedIWS.count,
        subProcesses: deletedISP.count,
        attachments: deletedAttachments.count,
        handoffs: deletedHandoffs.count,
        statusHistory: deletedHistory.count,
        dependencies: deletedDeps.count,
        alerts: deletedAlerts.count,
        auditLogs: deletedLogs.count,
      };
    });

    this.logger.log(`Orders reset complete: ${JSON.stringify(result)}`);
    return result;
  }

  // ─── Scheduled Backup (runs daily at 2:00 AM) ─────────────────────────────

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async handleScheduledBackup() {
    const enabled = this.config.get<string>('SCHEDULED_BACKUP_ENABLED');
    if (enabled !== 'true') return;

    this.logger.log('Running scheduled daily backup...');
    try {
      const meta = await this.createBackup('scheduled-daily');
      this.logger.log(`Scheduled backup complete: ${meta.filename} (${meta.sizeFormatted})`);

      // Retention: keep only the last N scheduled backups
      const maxKeep = parseInt(this.config.get<string>('BACKUP_RETENTION_COUNT') || '7', 10);
      await this.pruneOldBackups(maxKeep);
    } catch (err: any) {
      this.logger.error(`Scheduled backup failed: ${err.message}`);
    }
  }

  /** Remove old scheduled backups beyond the retention count */
  private async pruneOldBackups(maxKeep: number) {
    const all = await this.listBackups();
    const scheduled = all.filter(b => b.label === 'scheduled-daily');
    if (scheduled.length <= maxKeep) return;

    // Sort by date descending, remove the oldest
    const sorted = scheduled.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const toDelete = sorted.slice(maxKeep);
    for (const backup of toDelete) {
      try {
        await this.deleteBackup(backup.filename);
        this.logger.log(`Pruned old backup: ${backup.filename}`);
      } catch {
        // Non-fatal
      }
    }
  }
}
