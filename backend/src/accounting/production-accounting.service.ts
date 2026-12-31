import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccountingService } from './accounting.service';
import { GlSettingsService } from './gl-settings.service';

/**
 * Stage 1 — centralised JE builders for the procurement & production loop.
 *
 * Every write path that moves physical goods flows through one of these
 * helpers so the ledger stays in lock-step with inventory state.
 *
 * All methods are **best-effort** in the following sense:
 *  - If the chart of accounts is missing (fresh tenant, Stage 3 seed not
 *    yet run), they emit an operator-visible Alert and resolve without
 *    throwing. The business operation (stock update) must always succeed.
 *  - If a required input (unit price, item qty) is zero, they skip and
 *    log an informative Alert. Skipping is always safer than half-posted.
 */
@Injectable()
export class ProductionAccountingService {
  private readonly logger = new Logger(ProductionAccountingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
    private readonly gl: GlSettingsService,
  ) {}

  /**
   * PO RECEIVED — one JE per PO covering every item with a non-zero unit price.
   *
   *   Dr Inventory (sum of line totals)
   *   Cr Accounts Payable
   *
   * Items without a unit price are skipped and an Alert is raised so
   * purchasing can go back and enter the price before reconciliation runs.
   */
  async postPurchaseReceivedJe(params: {
    tenantId: string;
    poId: string;
    poNumber: string | null;
    supplierId: string;
    supplierName: string | null;
    items: Array<{ materialId: string; materialName: string; quantity: number; unitPrice: number; stockUnit: string | null }>;
  }): Promise<string | null> {
    const priced = params.items.filter((i) => i.unitPrice > 0 && i.quantity > 0);
    const unpriced = params.items.filter((i) => i.unitPrice <= 0 && i.quantity > 0);

    for (const item of unpriced) {
      await this.raiseAlert(params.tenantId, {
        type: 'MISSING_PRICE',
        title: `Missing price on PO receipt`,
        message: `PO ${params.poNumber || params.poId} received ${item.quantity} × ${item.materialName} but unit price is 0. Edit the PO to enter a price so accounting can post the receipt JE.`,
      });
    }

    if (priced.length === 0) return null;

    const inventory = await this.gl.tryResolveAccount(params.tenantId, 'inventory');
    const ap = await this.gl.tryResolveAccount(params.tenantId, 'ap');
    if (!inventory || !ap) {
      await this.raiseAlert(params.tenantId, {
        type: 'MISSING_PRICE',
        title: `Chart of accounts incomplete`,
        message: `Cannot post PO ${params.poNumber || params.poId} receipt JE — Inventory or AP account missing. Seed the chart of accounts (Settings → Accounting → Seed Default COA).`,
      });
      return null;
    }

    const total = priced.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

    const je = await this.accounting.createJournalEntry(
      params.tenantId,
      {
        reference: `RCV-${params.poNumber || params.poId.slice(0, 8)}`,
        description: `PO receipt from ${params.supplierName || 'supplier'}`,
        lines: [
          { accountId: inventory.id, debit: total, credit: 0, description: `Inventory increase (${priced.length} item${priced.length > 1 ? 's' : ''})` },
          { accountId: ap.id, debit: 0, credit: total, description: `AP to ${params.supplierName || 'supplier'}` },
        ],
      },
      'PURCHASE_RECEIVED',
      params.poId,
    );

    // Store material-level qty/unit on each inventory line for later reconciliation.
    for (const item of priced) {
      await this.prisma.accountingJournalLine.updateMany({
        where: { entryId: je.id, accountId: inventory.id },
        data: { materialId: item.materialId, qty: item.quantity, unit: item.stockUnit || undefined },
      });
    }
    return je.id;
  }

  /**
   * Material issue to production — Dr WIP / Cr Inventory (WIP mode)
   * or Dr COGS / Cr Inventory (DIRECT_COGS mode).
   *
   * Called from inventory.service.issueMaterialRequisition with the
   * aggregate cost of this issue run. A single JE per requisition
   * call keeps things auditable.
   */
  async postMaterialIssueJe(params: {
    tenantId: string;
    requisitionId: string;
    requisitionNo: string | null;
    workOrderId: string | null;
    totalValue: number;
    lines: Array<{ materialId: string; materialName: string; quantity: number; unitCost: number; stockUnit: string | null }>;
  }): Promise<string | null> {
    if (params.totalValue <= 0 || params.lines.length === 0) return null;

    const glSettings = await this.gl.getOrCreate(params.tenantId);
    const debitSlot = glSettings.wipMode === 'DIRECT_COGS' ? 'cogs' : 'wip';
    const debit = await this.gl.tryResolveAccount(params.tenantId, debitSlot);
    const inventory = await this.gl.tryResolveAccount(params.tenantId, 'inventory');
    if (!debit || !inventory) {
      await this.raiseAlert(params.tenantId, {
        type: 'MISSING_PRICE',
        title: `Chart of accounts incomplete`,
        message: `Cannot post material-issue JE for ${params.requisitionNo || params.requisitionId} — ${debitSlot.toUpperCase()} or Inventory account missing. Seed the chart of accounts first.`,
      });
      return null;
    }

    const je = await this.accounting.createJournalEntry(
      params.tenantId,
      {
        reference: `ISS-${params.requisitionNo || params.requisitionId.slice(0, 8)}`,
        description:
          glSettings.wipMode === 'DIRECT_COGS'
            ? `Material issue (direct COGS) for requisition ${params.requisitionNo || params.requisitionId}`
            : `Material issue to WIP for requisition ${params.requisitionNo || params.requisitionId}`,
        lines: [
          { accountId: debit.id, debit: params.totalValue, credit: 0, description: `${debitSlot.toUpperCase()} — ${params.lines.length} line${params.lines.length > 1 ? 's' : ''}` },
          { accountId: inventory.id, debit: 0, credit: params.totalValue, description: `Inventory decrease` },
        ],
      },
      'MATERIAL_ISSUE',
      params.requisitionId,
    );

    for (const line of params.lines) {
      await this.prisma.accountingJournalLine.updateMany({
        where: { entryId: je.id, accountId: inventory.id },
        data: { materialId: line.materialId, qty: line.quantity, unit: line.stockUnit || undefined },
      });
    }
    return je.id;
  }

  /**
   * Production order COMPLETED — transfer accumulated WIP → COGS.
   *
   *   Dr Cost of Goods Sold  (sum of MaterialRequisitionItem.lineCost for this order)
   *   Cr Work in Process
   *
   * Skipped entirely when wipMode = DIRECT_COGS (the cost was already on
   * COGS at issue time).  Skipped when the WIP→COGS JE has already been
   * posted for this order (idempotent).
   */
  async postWipToCogsTransfer(params: {
    tenantId: string;
    orderId: string;
    orderNumber: string | null;
  }): Promise<string | null> {
    const glSettings = await this.gl.getOrCreate(params.tenantId);
    if (glSettings.wipMode !== 'WIP') return null;

    const existing = await this.prisma.productionOrder.findUnique({
      where: { id: params.orderId },
      select: { cogsJournalEntryId: true },
    });
    if (existing?.cogsJournalEntryId) return existing.cogsJournalEntryId;

    const issued = await this.prisma.materialRequisitionItem.findMany({
      where: { requisition: { tenantId: params.tenantId, workOrderId: params.orderId } },
    });
    const wipValue = issued.reduce((s, it) => s + Number(it.lineCost || 0), 0);
    if (wipValue <= 0) return null;

    const wip = await this.gl.tryResolveAccount(params.tenantId, 'wip');
    const cogs = await this.gl.tryResolveAccount(params.tenantId, 'cogs');
    if (!wip || !cogs) {
      await this.raiseAlert(params.tenantId, {
        type: 'MISSING_PRICE',
        title: `Chart of accounts incomplete`,
        message: `Cannot transfer WIP→COGS for order ${params.orderNumber || params.orderId} — WIP or COGS account missing. Seed the chart of accounts first.`,
      });
      return null;
    }

    const je = await this.accounting.createJournalEntry(
      params.tenantId,
      {
        reference: `WIP-${params.orderNumber || params.orderId.slice(0, 8)}`,
        description: `WIP → COGS transfer on completion of order ${params.orderNumber || params.orderId}`,
        lines: [
          { accountId: cogs.id, debit: wipValue, credit: 0, description: 'COGS from completed production' },
          { accountId: wip.id, debit: 0, credit: wipValue, description: 'WIP clearance' },
        ],
      },
      'PRODUCTION_COMPLETED',
      params.orderId,
    );

    await this.prisma.productionOrder.update({
      where: { id: params.orderId },
      data: { cogsJournalEntryId: je.id },
    });
    return je.id;
  }

  /**
   * Cost-variance adjusting JE emitted by FinancialsService.reconcileCost.
   *
   * Posts only the delta between estimated and actual material cost so
   * the books end up reflecting what was actually consumed. Idempotent —
   * writes `SalesInvoice.varianceJeId` once and skips on subsequent calls.
   */
  async postCostVarianceJe(params: {
    tenantId: string;
    invoiceId: string;
    invoiceNo: string | null;
    costVariance: number; // positive = actual > estimated (book extra cost); negative = actual < estimated
  }): Promise<string | null> {
    if (Math.abs(params.costVariance) < 0.01) return null;

    const existing = await this.prisma.salesInvoice.findUnique({
      where: { id: params.invoiceId },
      select: { varianceJeId: true },
    });
    if (existing?.varianceJeId) return existing.varianceJeId;

    const cogs = await this.gl.tryResolveAccount(params.tenantId, 'cogs');
    const variance = await this.gl.tryResolveAccount(params.tenantId, 'inventoryVariance');
    if (!cogs || !variance) {
      await this.raiseAlert(params.tenantId, {
        type: 'MISSING_PRICE',
        title: `Chart of accounts incomplete`,
        message: `Cannot post cost-variance JE for invoice ${params.invoiceNo || params.invoiceId} — COGS or Inventory Variance account missing.`,
      });
      return null;
    }

    const amount = Math.abs(params.costVariance);
    const lines =
      params.costVariance > 0
        ? [
            { accountId: cogs.id, debit: amount, credit: 0, description: 'Unfavourable cost variance' },
            { accountId: variance.id, debit: 0, credit: amount, description: 'Variance clearance' },
          ]
        : [
            { accountId: variance.id, debit: amount, credit: 0, description: 'Favourable cost variance' },
            { accountId: cogs.id, debit: 0, credit: amount, description: 'Variance clearance' },
          ];

    const je = await this.accounting.createJournalEntry(
      params.tenantId,
      {
        reference: `VAR-${params.invoiceNo || params.invoiceId.slice(0, 8)}`,
        description: `Cost variance adjustment on invoice ${params.invoiceNo || params.invoiceId}`,
        lines,
      },
      'COST_VARIANCE',
      params.invoiceId,
    );

    await this.prisma.salesInvoice.update({
      where: { id: params.invoiceId },
      data: { varianceJeId: je.id },
    });
    return je.id;
  }

  // ─── helpers ───────────────────────────────────────────────────────────

  private async raiseAlert(tenantId: string, payload: { type: string; title: string; message: string }) {
    try {
      await this.prisma.alert.create({
        data: {
          tenantId,
          type: payload.type as any,
          severity: 'WARNING',
          title: payload.title,
          message: payload.message,
        },
      });
    } catch (err) {
      this.logger.warn(`Failed to raise alert: ${(err as Error).message}`);
    }
  }
}
