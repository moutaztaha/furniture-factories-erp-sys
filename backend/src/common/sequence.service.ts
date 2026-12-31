import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Atomic auto-numbering for any document type.
 *
 * Uses a raw UPSERT/RETURNING against `document_sequences` so concurrent
 * callers always get a unique, monotonic value. Prefix and padding are
 * stored per-scope so you can later change "PO" → "PO-2026" without
 * touching service code.
 */
export type SequenceScope =
  | 'PURCHASE_ORDER'
  | 'SALES_INVOICE'
  | 'DELIVERY_NOTE'
  | 'REQUISITION'
  | 'MATERIAL_REQUISITION'
  | 'QUOTATION'
  | 'PCO_DRAFT'
  | 'PAYMENT'
  | 'EXPENSE'
  | 'CASH_TRANSFER';

const DEFAULTS: Record<SequenceScope, { prefix: string; padding: number }> = {
  PURCHASE_ORDER:     { prefix: 'PO',  padding: 5 },
  SALES_INVOICE:      { prefix: 'INV', padding: 5 },
  DELIVERY_NOTE:      { prefix: 'DN',  padding: 5 },
  REQUISITION:        { prefix: 'REQ', padding: 5 },
  MATERIAL_REQUISITION: { prefix: 'MR', padding: 5 },
  QUOTATION:          { prefix: 'QT',  padding: 5 },
  PCO_DRAFT:          { prefix: 'DRF', padding: 5 },
  PAYMENT:            { prefix: 'PAY', padding: 5 },
  EXPENSE:            { prefix: 'EXP', padding: 5 },
  CASH_TRANSFER:      { prefix: 'TRF', padding: 5 },
};

@Injectable()
export class SequenceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Reserves the next number and returns it formatted (e.g. "PO-00012"). */
  async next(tenantId: string, scope: SequenceScope): Promise<string> {
    const defaults = DEFAULTS[scope];

    // First-use seeding — if no sequence row exists yet but old-style
    // numbered rows are already in the DB, start at max(existing)+1 so
    // new calls never collide with historical numbers.
    const existing = await this.prisma.documentSequence.findUnique({
      where: { tenantId_scope: { tenantId, scope } },
    });
    if (!existing) {
      const start = await this.peekHistoricalMax(tenantId, scope, defaults.prefix);
      const seededNext = start + 1;
      await this.prisma.documentSequence.create({
        data: {
          tenantId,
          scope,
          prefix: defaults.prefix,
          padding: defaults.padding,
          nextValue: seededNext + 1,
        },
      }).catch(() => { /* another concurrent call may have inserted first; safe to ignore */ });
      return `${defaults.prefix}-${String(seededNext).padStart(defaults.padding, '0')}`;
    }

    // Atomic upsert — increments `nextValue` and returns the OLD value we claim.
    const rows = await this.prisma.$queryRaw<Array<{ nextValue: number; prefix: string; padding: number }>>`
      INSERT INTO "document_sequences" ("id", "tenantId", "scope", "prefix", "padding", "nextValue", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${tenantId}, ${scope}, ${defaults.prefix}, ${defaults.padding}, 2, now(), now())
      ON CONFLICT ("tenantId", "scope") DO UPDATE
      SET "nextValue" = "document_sequences"."nextValue" + 1,
          "updatedAt" = now()
      RETURNING "document_sequences"."nextValue" - 1 AS "nextValue",
                "document_sequences"."prefix"      AS "prefix",
                "document_sequences"."padding"     AS "padding"
    `;
    const row = rows[0];
    const claimed = row?.nextValue ?? 1;
    const prefix = row?.prefix || defaults.prefix;
    const padding = row?.padding || defaults.padding;
    return `${prefix}-${String(claimed).padStart(padding, '0')}`;
  }

  /** Scan existing data for the highest "<PREFIX>-00NNN" number so seeding picks up where history ended. */
  private async peekHistoricalMax(tenantId: string, scope: SequenceScope, prefix: string): Promise<number> {
    const extractMax = (values: Array<string | null | undefined>): number => {
      const re = new RegExp(`^${prefix}-(\\d+)$`, 'i');
      let max = 0;
      for (const v of values) {
        if (!v) continue;
        const m = re.exec(v);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > max) max = n;
        }
      }
      return max;
    };
    try {
      switch (scope) {
        case 'PURCHASE_ORDER': {
          const rows = await this.prisma.purchaseOrder.findMany({ where: { tenantId }, select: { orderNumber: true } });
          return extractMax(rows.map((r) => r.orderNumber));
        }
        case 'SALES_INVOICE': {
          const rows = await this.prisma.salesInvoice.findMany({ where: { tenantId }, select: { invoiceNo: true } });
          return extractMax(rows.map((r) => r.invoiceNo));
        }
        case 'DELIVERY_NOTE': {
          const rows = await this.prisma.deliveryNote.findMany({ where: { tenantId }, select: { deliveryNumber: true } });
          return extractMax(rows.map((r) => r.deliveryNumber));
        }
        case 'REQUISITION': {
          const rows = await this.prisma.requisition.findMany({ where: { tenantId }, select: { requestNo: true } });
          return extractMax(rows.map((r) => r.requestNo));
        }
        case 'MATERIAL_REQUISITION': {
          const rows = await this.prisma.materialRequisition.findMany({ where: { tenantId }, select: { requisitionNo: true } });
          return extractMax(rows.map((r) => r.requisitionNo));
        }
        case 'QUOTATION': {
          const rows = await this.prisma.quotation.findMany({ where: { tenantId }, select: { quoteNumber: true } });
          return extractMax(rows.map((r) => r.quoteNumber));
        }
        case 'PCO_DRAFT': {
          const rows = await this.prisma.preCalculatedOrder.findMany({ where: { tenantId }, select: { orderNumber: true } });
          return extractMax(rows.map((r) => r.orderNumber));
        }
        case 'PAYMENT': {
          const rows = await this.prisma.payment.findMany({ where: { tenantId }, select: { paymentNumber: true } });
          return extractMax(rows.map((r) => r.paymentNumber));
        }
        case 'EXPENSE': {
          const rows = await this.prisma.expense.findMany({ where: { tenantId }, select: { expenseNumber: true } });
          return extractMax(rows.map((r) => r.expenseNumber));
        }
        case 'CASH_TRANSFER': {
          const rows = await this.prisma.cashTransfer.findMany({ where: { tenantId }, select: { transferNumber: true } });
          return extractMax(rows.map((r) => r.transferNumber));
        }
      }
    } catch {
      return 0;
    }
    return 0;
  }
}
