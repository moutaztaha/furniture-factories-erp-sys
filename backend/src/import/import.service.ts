// ============================================================
// Import Service - Excel/PDF parser for Arabic production orders
// ============================================================

import { Injectable, BadRequestException } from '@nestjs/common';
import { MaterialType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SuggestionsService } from '../suggestions/suggestions.service';
import * as XLSX from 'xlsx';
import * as path from 'path';

// Column indices in the real Excel format (RTL - rightmost col = index 16)
const COL = {
  ITEM_NUMBER: 16,   // م
  DEPARTMENT: 14,     // القسم
  QUANTITY: 11,       // الكمية
  DESCRIPTION: 7,     // الوصف (spans cols 7-10)
  LENGTH: 6,          // الطول
  WIDTH: 5,           // العرض/عمق
  HEIGHT: 4,          // الارتفاع
  THICKNESS: 3,       // السمك
  COLOR: 2,           // اللون
  NOTES: 0,           // ملاحظات
};

// Arabic department name mapping
const DEPT_MAP: Record<string, string> = {
  'الاخشاب': 'WOOD',
  'الأخشاب': 'WOOD',
  'خشب': 'WOOD',
  'الدهانات': 'PAINTING',
  'دهانات': 'PAINTING',
  'المستودع': 'WAREHOUSE',
  'مستودع': 'WAREHOUSE',
  'الحدادة': 'METAL',
  'حدادة': 'METAL',
  'التنجيد': 'UPHOLSTERY',
  'تنجيد': 'UPHOLSTERY',
  'الجودة': 'QC',
  'التعبئة': 'PACKAGING',
  'التغليف': 'PACKAGING',
};

export interface ParsedOrderMeta {
  orderNumber: string;
  clientName: string;
  clientNameAr: string;
  salesRep: string;
  quoteNumber: string;
  workOrderDate: string;
  deliveryDate: string;
  companyName: string;
  companyNameAr: string;
}

export interface ParsedItem {
  rowIndex: number;
  itemNumber: number;
  description: string;
  department: string;
  departmentAr: string;
  quantity: number;
  length: number | null;
  width: number | null;
  height: number | null;
  thickness: number | null;
  color: string;
  notes: string;
}

export interface ParseResult {
  meta: ParsedOrderMeta;
  items: ParsedItem[];
  warnings: string[];
}

@Injectable()
export class ImportService {
  constructor(
    private prisma: PrismaService,
    private suggestionsService: SuggestionsService,
  ) {}

  // -- Parse Excel File --------------------------------------

  parseExcel(buffer: Buffer, filename: string): ParseResult {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) throw new BadRequestException('Empty Excel file');

    const data: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const warnings: string[] = [];

    // -- Extract Order Metadata (rows 0-7) -----------------
    const meta = this.extractMeta(data, warnings);

    // -- Find header row (row 8 typically) ------------------
    const headerRowIdx = this.findHeaderRow(data);
    if (headerRowIdx < 0) {
      warnings.push('Could not find header row - looking for "الوصف" or "م"');
    }

    // -- Parse Items (starting after header row) ------------
    const items = this.extractItems(data, headerRowIdx + 1, warnings);

    return { meta, items, warnings };
  }

  // -- Extract Metadata --------------------------------------

  private extractMeta(data: any[][], warnings: string[]): ParsedOrderMeta {
    const str = (row: number, col: number): string =>
      data[row]?.[col] != null ? String(data[row][col]).trim() : '';

    // Row 0: Company name
    const companyName = str(0, 0);
    const companyNameAr = str(0, 16);

    // Row 4: Order metadata
    const orderNumber = str(4, 14) || str(4, 16) || '';  // رقم أمر الشغل
    const clientNameAr = str(4, 6) || '';                 // اسم العميل value
    const salesRep = str(4, 10) || '';                     // اسم المندوب value

    // Row 6: More metadata
    const quoteNumber = str(6, 5) || '';                   // رقم عرض السعر
    const workOrderDateRaw = data[6]?.[14];
    // Delivery date: search row 6 for Excel serial date numbers (skip text cells)
    let deliveryDateRaw: any = null;
    for (const cell of [data[6]?.[2], data[6]?.[3], data[6]?.[4]]) {
      if (typeof cell === 'number' && cell > 40000 && cell < 60000) {
        deliveryDateRaw = cell;
        break;
      }
    }

    // Convert Excel serial dates
    const workOrderDate = this.parseExcelDate(workOrderDateRaw);
    const deliveryDate = this.parseExcelDate(deliveryDateRaw);

    // Try to get client name in English (search surrounding cells)
    const clientName = clientNameAr;

    if (!orderNumber) warnings.push('Could not extract order number');
    if (!clientNameAr) warnings.push('Could not extract client name');

    return {
      orderNumber: String(orderNumber),
      clientName,
      clientNameAr,
      salesRep,
      quoteNumber: String(quoteNumber),
      workOrderDate,
      deliveryDate,
      companyName,
      companyNameAr,
    };
  }

  // -- Find Header Row ---------------------------------------

  private findHeaderRow(data: any[][]): number {
    for (let i = 0; i < Math.min(data.length, 15); i++) {
      const row = data[i];
      const rowStr = row.map((c: any) => String(c).trim()).join(' ');
      if (rowStr.includes('الوصف') && rowStr.includes('م')) return i;
      if (rowStr.includes('الكمية') && rowStr.includes('الطول')) return i;
    }
    return 7; // default fallback
  }

  // -- Extract Items -----------------------------------------

  private extractItems(data: any[][], startRow: number, warnings: string[]): ParsedItem[] {
    const items: ParsedItem[] = [];
    let currentDept = '';
    let currentDeptAr = '';

    for (let i = startRow; i < data.length; i++) {
      const row = data[i];
      if (!row || row.every((c: any) => c === '' || c == null)) continue;

      const itemNumber = this.toNumber(row[COL.ITEM_NUMBER]);
      const description = String(row[COL.DESCRIPTION] ?? '').trim();
      const deptAr = String(row[COL.DEPARTMENT] ?? '').trim();
      const quantity = this.toNumber(row[COL.QUANTITY]);
      const length = this.toNumberOrNull(row[COL.LENGTH]);
      const width = this.toNumberOrNull(row[COL.WIDTH]);
      const height = this.toNumberOrNull(row[COL.HEIGHT]);
      const thickness = this.toNumberOrNull(row[COL.THICKNESS]);
      const color = String(row[COL.COLOR] ?? '').trim();
      const notes = String(row[COL.NOTES] ?? '').trim();

      // Update current department if specified
      if (deptAr) {
        currentDeptAr = deptAr;
        currentDept = DEPT_MAP[deptAr] || this.fuzzyDeptMatch(deptAr) || deptAr;
      }

      // Skip rows with no description - rows with only item numbers are empty template rows
      if (!description) continue;
      if (description === 'الوصف' || description === 'م') continue;

      items.push({
        rowIndex: i,
        itemNumber: itemNumber || items.length + 1,
        description,
        department: currentDept,
        departmentAr: currentDeptAr,
        quantity: quantity || 1,
        length,
        width,
        height,
        thickness,
        color,
        notes,
      });
    }

    if (items.length === 0) {
      warnings.push('No items could be extracted from the file');
    }

    return items;
  }

  // -- Import into Database ----------------------------------

  async importOrder(
    tenantId: string,
    userId: string,
    parsed: ParseResult,
    options: { autoAssignWorkflow?: boolean } = {},
  ) {
    // Check for duplicate order numbers and make unique if needed
    let orderNumber = parsed.meta.orderNumber || `ORD-${Date.now()}`;
    const existing = await this.prisma.productionOrder.findFirst({
      where: { tenantId, orderNumber },
    });
    if (existing) {
      const suffix = new Date().toISOString().slice(0, 16).replace(/[-T:]/g, '');
      orderNumber = `${orderNumber}-${suffix}`;
    }

    // Create the production order
    const order = await this.prisma.productionOrder.create({
      data: {
        tenantId,
        orderNumber,
        clientName: parsed.meta.clientNameAr || parsed.meta.clientName,
        salesRep: parsed.meta.salesRep || null,
        quoteNumber: parsed.meta.quoteNumber || null,
        orderDate: this.validDateOrDefault(parsed.meta.workOrderDate, new Date()),
        dueDate: this.validDateOrDefault(parsed.meta.deliveryDate, new Date(Date.now() + 30 * 86400000)),
        priority: 'MEDIUM',
        status: 'CONFIRMED',
        notes: null,
        createdBy: { connect: { id: userId } },
      },
    });

    // Create items
    const createdItems = [];
    for (const item of parsed.items) {
      const material = this.inferMaterial(item.department, item.description);
      const created = await this.prisma.item.create({
        data: {
          tenantId,
          orderId: order.id,
          productName: item.description,
          type: 'STANDARD',
          quantity: item.quantity,
          length: item.length,
          width: item.width,
          height: item.height,
          thickness: item.thickness,
          color: item.color || null,
          material,
          notes: [item.notes, item.departmentAr ? `قسم: ${item.departmentAr}` : ''].filter(Boolean).join(' | '),
        },
      });
      createdItems.push(created);
    }

    // -- Auto-assign workflows if requested ----------------
    const assignResults: any[] = [];
    if (options.autoAssignWorkflow) {
      // Find available workflow templates
      const templates = await this.prisma.workflow.findMany({
        where: { tenantId },
        select: { id: true, route: true, name: true },
      });

      for (const item of createdItems) {
        const routeMap: Record<string, string> = {
          WOOD: 'WOOD', METAL: 'METAL', UPHOLSTERY: 'UPHOLSTERY',
        };
        const materialRoute = routeMap[item.material] || null;

        // Find matching template by route
        let template = materialRoute
          ? templates.find(t => t.route === materialRoute)
          : templates.find(t => (t.route as string) === 'GENERAL' || !t.route);

        // Fallback to first available template
        if (!template && templates.length > 0) {
          template = templates[0];
        }

        if (template) {
          try {
            // Create workflow steps from template
            const templateWithSteps = await this.prisma.workflow.findUnique({
              where: { id: template.id },
              include: { steps: { orderBy: { sequenceOrder: 'asc' } } },
            });

            if (templateWithSteps?.steps?.length) {
              for (const step of templateWithSteps.steps) {
                await this.prisma.itemWorkflowStep.create({
                  data: {
                    itemId: item.id,
                    workflowStepId: step.id,
                    sequenceOrder: step.sequenceOrder,
                    status: 'PENDING',
                    stepType: (step as any).stepType || 'PROCESSING',
                  } as any,
                });
              }
              assignResults.push({ itemId: item.id, status: 'assigned', template: template.name });
            }
          } catch (err) {
            assignResults.push({ itemId: item.id, status: 'error', error: String(err) });
          }
        } else {
          assignResults.push({ itemId: item.id, status: 'no_template' });
        }
      }
    }

    await this.suggestionsService.upsert(tenantId, 'CLIENT_NAME', order.clientName);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      clientName: order.clientName,
      itemsCreated: createdItems.length,
      workflowAssignment: options.autoAssignWorkflow ? assignResults : undefined,
    };
  }

  // -- Get Import Sessions -----------------------------------

  async getSessions(tenantId: string) {
    return this.prisma.importSession.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { createdBy: { select: { name: true } } },
    });
  }

  // -- Helpers -----------------------------------------------

  private toNumber(val: any): number {
    if (val === '' || val == null) return 0;
    const n = Number(val);
    return isNaN(n) ? 0 : n;
  }

  private toNumberOrNull(val: any): number | null {
    if (val === '' || val == null) return null;
    const n = Number(val);
    return isNaN(n) ? null : n;
  }

  private parseExcelDate(val: any): string {
    if (!val) return '';
    if (typeof val === 'number') {
      // Excel serial date to JS date
      const date = new Date((val - 25569) * 86400000);
      return date.toISOString().split('T')[0];
    }
    if (typeof val === 'string') {
      // Check if it's a valid date string
      const d = new Date(val);
      if (!isNaN(d.getTime())) return val;
      return '';
    }
    return '';
  }

  private validDateOrDefault(dateStr: string, defaultDate: Date): Date {
    if (!dateStr) return defaultDate;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? defaultDate : d;
  }

  private fuzzyDeptMatch(arabic: string): string {
    const lower = arabic.toLowerCase();
    for (const [key, val] of Object.entries(DEPT_MAP)) {
      if (lower.includes(key)) return val;
    }
    return '';
  }

  private inferMaterial(dept: string, desc: string): MaterialType {
    if (dept === 'WOOD' || dept === 'PAINTING') return 'WOOD';
    if (dept === 'METAL') return 'METAL';
    if (dept === 'UPHOLSTERY') return 'UPHOLSTERY';
    if (dept === 'PURCHASING') return 'PURCHASING';
    // Check description keywords
    const d = desc.toLowerCase();
    if (d.includes('شراء') || d.includes('purchase') || d.includes('purchasing')) return 'PURCHASING';
    if (d.includes('خشب') || d.includes('سطح') || d.includes('فاصل')) return 'WOOD';
    if (d.includes('استيل') || d.includes('حديد')) return 'METAL';
    if (d.includes('كرسي') || d.includes('قماش')) return 'UPHOLSTERY';
    return 'MIXED';
  }
}
