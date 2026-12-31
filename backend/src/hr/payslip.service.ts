import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import puppeteer from 'puppeteer-core';
import { PrismaService } from '../prisma/prisma.service';

const FONT_DIR = path.resolve(process.cwd(), 'uploads/assets/fonts');

function loadFontBase64(filename: string): string | null {
  try {
    const p = path.join(FONT_DIR, filename);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p).toString('base64');
  } catch {
    return null;
  }
}

function findBrowserBinary(): string | null {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean) as string[];

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      /* ignore */
    }
  }
  return null;
}

@Injectable()
export class PayslipService {
  constructor(private prisma: PrismaService) {}

  async generatePayslip(tenantId: string, runId: string, employeeId: string): Promise<Buffer> {
    // 1. Fetch payroll run
    const run = await this.prisma.payrollRun.findUnique({
      where: { id: runId },
      select: {
        id: true,
        runDate: true,
        description: true,
        periodFrom: true,
        periodTo: true,
        currency: true,
        tenantId: true,
      },
    });
    if (!run || run.tenantId !== tenantId) throw new NotFoundException('Payroll run not found');

    // 2. Fetch the specific employee's item
    const item = await this.prisma.payrollItem.findFirst({
      where: { runId, employeeId },
      include: { employee: true },
    });
    if (!item) throw new NotFoundException('Employee not found in this payroll run');

    // 3. Fetch payroll lines for this employee
    const lines = await this.prisma.payrollLine.findMany({
      where: { runId, employeeId },
      orderBy: { createdAt: 'asc' },
    });

    const earnings = lines.filter(l => l.type === 'EARNING');
    const deductions = lines.filter(l => l.type === 'DEDUCTION');
    const employerCosts = lines.filter(l => l.type === 'EMPLOYER_COST');

    // 4. Get company branding
    const settings = await this.prisma.appSetting.findUnique({ where: { tenantId } });
    const branding = (settings?.branding as any) || {};

    // 5. Render HTML
    const html = this.renderPayslipHtml({
      company: {
        nameEn: branding.companyNameEn || 'Company',
        nameAr: branding.companyNameAr || 'الشركة',
        crNumber: branding.crNumber || '',
        vatNumber: branding.vatNumber || '',
      },
      employee: item.employee,
      run,
      item,
      earnings,
      deductions,
      employerCosts,
    });

    // 6. Generate PDF with Puppeteer
    const binary = findBrowserBinary();
    if (!binary) {
      throw new BadRequestException(
        'No Chrome/Edge found for PDF rendering. Set PUPPETEER_EXECUTABLE_PATH or install Chrome/Edge.',
      );
    }

    const browser = await puppeteer.launch({
      executablePath: binary,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      const pdf = await page.pdf({
        format: 'A4',
        margin: { top: '15mm', bottom: '15mm', left: '12mm', right: '12mm' },
        printBackground: true,
      });
      return Buffer.from(pdf);
    } finally {
      await browser.close().catch(() => {});
    }
  }

  async generateBulkPayslips(tenantId: string, runId: string): Promise<Buffer> {
    // Get all employees in this run
    const items = await this.prisma.payrollItem.findMany({
      where: { runId },
      include: { employee: true },
    });

    if (items.length === 0) throw new NotFoundException('No payroll items found for this run');

    const pdfBuffers: { name: string; data: Buffer }[] = [];
    for (const item of items) {
      const pdf = await this.generatePayslip(tenantId, runId, item.employeeId);
      const filename = `payslip_${item.employee?.employeeCode || item.employee?.fullName?.replace(/\s+/g, '_') || item.employeeId}.pdf`;
      pdfBuffers.push({ name: filename, data: pdf });
    }

    // Create ZIP archive using dynamic import (archiver is ESM-only in v7+)
    const archiverModule = await import('archiver');
    const archiverFn = archiverModule.default || archiverModule;
    return new Promise((resolve, reject) => {
      const archive = archiverFn('zip', { zlib: { level: 9 } });
      const chunks: Buffer[] = [];

      archive.on('data', (chunk: Buffer) => chunks.push(chunk));
      archive.on('end', () => resolve(Buffer.concat(chunks)));
      archive.on('error', (err: Error) => reject(err));

      for (const buf of pdfBuffers) {
        archive.append(buf.data, { name: buf.name });
      }
      archive.finalize();
    });
  }

  private renderPayslipHtml(data: {
    company: { nameEn: string; nameAr: string; crNumber: string; vatNumber: string };
    employee: any;
    run: any;
    item: any;
    earnings: any[];
    deductions: any[];
    employerCosts: any[];
  }): string {
    const { company, employee, run, item, earnings, deductions, employerCosts } = data;
    const periodFrom = run.periodFrom ? new Date(run.periodFrom).toLocaleDateString('en-GB') : '';
    const periodTo = run.periodTo ? new Date(run.periodTo).toLocaleDateString('en-GB') : '';
    const currency = run.currency || 'SAR';

    // Embed fonts as base64 for offline rendering
    const fontRegularBase64 = loadFontBase64('NotoNaskhArabic-Regular.ttf');
    const fontBoldBase64 = loadFontBase64('NotoNaskhArabic-Bold.ttf');

    const fontFaces = `
      ${fontRegularBase64 ? `@font-face { font-family: 'Noto Naskh Arabic'; font-weight: 400; src: url(data:font/truetype;base64,${fontRegularBase64}) format('truetype'); }` : ''}
      ${fontBoldBase64 ? `@font-face { font-family: 'Noto Naskh Arabic'; font-weight: 700; src: url(data:font/truetype;base64,${fontBoldBase64}) format('truetype'); }` : ''}
    `;

    // Build QR data
    const qrData = `PayRun:${run.id}|Emp:${employee.id}|Net:${item.netAmount}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(qrData)}`;

    return `<!DOCTYPE html>
<html dir="ltr">
<head>
<meta charset="UTF-8">
<style>
  ${fontFaces}
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Inter', 'Noto Naskh Arabic', sans-serif; font-size: 11px; color: #1a1a1a; line-height: 1.5; }
  .container { padding: 0; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1a56db; padding-bottom: 12px; margin-bottom: 16px; }
  .company-name { font-size: 18px; font-weight: 700; color: #1a56db; }
  .company-name-ar { font-family: 'Noto Naskh Arabic', serif; font-size: 16px; direction: rtl; color: #374151; }
  .company-meta { font-size: 9px; color: #6b7280; margin-top: 4px; }
  .section { margin-bottom: 16px; }
  .section-title { font-size: 12px; font-weight: 700; color: #1a56db; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; margin-bottom: 8px; }
  .info-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px 16px; }
  .info-item { display: flex; flex-direction: column; }
  .info-label { font-size: 9px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; }
  .info-value { font-size: 11px; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th { background: #f3f4f6; padding: 6px 8px; text-align: left; font-size: 10px; font-weight: 600; color: #374151; border-bottom: 1px solid #d1d5db; }
  td { padding: 5px 8px; border-bottom: 1px solid #f3f4f6; font-size: 10px; }
  .amount { text-align: right; font-family: monospace; font-weight: 600; }
  .total-row { background: #f0f9ff; font-weight: 700; }
  .net-pay { background: #1a56db; color: white; padding: 12px; border-radius: 6px; text-align: center; margin-top: 16px; }
  .net-pay .label { font-size: 11px; opacity: 0.9; }
  .net-pay .value { font-size: 22px; font-weight: 700; }
  .footer { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 20px; padding-top: 12px; border-top: 1px solid #e5e7eb; }
  .qr { width: 80px; height: 80px; }
  .signatures { display: flex; gap: 60px; }
  .sig-line { border-top: 1px solid #9ca3af; width: 120px; padding-top: 4px; font-size: 9px; color: #6b7280; text-align: center; }
  .ar { font-family: 'Noto Naskh Arabic', serif; direction: rtl; }
</style>
</head>
<body>
<div class="container">
  <!-- Header -->
  <div class="header">
    <div>
      <div class="company-name">${this.escapeHtml(company.nameEn)}</div>
      <div class="company-name-ar">${this.escapeHtml(company.nameAr)}</div>
      <div class="company-meta">${company.crNumber ? `CR: ${this.escapeHtml(company.crNumber)} | ` : ''}${company.vatNumber ? `VAT: ${this.escapeHtml(company.vatNumber)}` : ''}</div>
    </div>
    <div style="text-align: right;">
      <div style="font-size: 14px; font-weight: 700;">PAYSLIP</div>
      <div class="ar" style="font-size: 12px;">كشف الراتب</div>
      <div style="font-size: 9px; color: #6b7280; margin-top: 4px;">Period: ${periodFrom} – ${periodTo}</div>
    </div>
  </div>

  <!-- Employee Info -->
  <div class="section">
    <div class="section-title">Employee Information / معلومات الموظف</div>
    <div class="info-grid">
      <div class="info-item"><span class="info-label">Name</span><span class="info-value">${this.escapeHtml(employee.fullName)}</span></div>
      <div class="info-item"><span class="info-label">Employee Code</span><span class="info-value">${this.escapeHtml(employee.employeeCode || '—')}</span></div>
      <div class="info-item"><span class="info-label">National ID</span><span class="info-value">${this.escapeHtml(employee.nationalId || '—')}</span></div>
      <div class="info-item"><span class="info-label">Department</span><span class="info-value">${this.escapeHtml(employee.department || '—')}</span></div>
      <div class="info-item"><span class="info-label">Nationality</span><span class="info-value">${employee.isSaudi ? 'Saudi' : this.escapeHtml(employee.nationality || 'Non-Saudi')}</span></div>
      <div class="info-item"><span class="info-label">Bank / IBAN</span><span class="info-value">${this.escapeHtml(employee.bankName || '')} ${this.escapeHtml(employee.iban || '—')}</span></div>
    </div>
  </div>

  <!-- Attendance Summary -->
  <div class="section">
    <div class="section-title">Attendance / الحضور</div>
    <div class="info-grid">
      <div class="info-item"><span class="info-label">Worked Days</span><span class="info-value">${item.workedDays ?? 0}</span></div>
      <div class="info-item"><span class="info-label">Absent Days</span><span class="info-value">${item.absentDays ?? 0}</span></div>
      <div class="info-item"><span class="info-label">Overtime Hours</span><span class="info-value">${item.overtimeHours?.toFixed(1) || '0.0'}</span></div>
    </div>
  </div>

  <!-- Earnings -->
  <div class="section">
    <div class="section-title">Earnings / المستحقات</div>
    <table>
      <thead><tr><th>Component</th><th class="ar">البند</th><th class="amount">Amount (${currency})</th></tr></thead>
      <tbody>
        ${earnings.map(l => `<tr><td>${this.escapeHtml(l.label)}</td><td class="ar">${this.escapeHtml(l.labelAr || '')}</td><td class="amount">${Number(l.amount).toFixed(2)}</td></tr>`).join('')}
        <tr class="total-row"><td colspan="2"><strong>Total Earnings / إجمالي المستحقات</strong></td><td class="amount">${Number(item.earnings).toFixed(2)}</td></tr>
      </tbody>
    </table>
  </div>

  <!-- Deductions -->
  <div class="section">
    <div class="section-title">Deductions / الاستقطاعات</div>
    <table>
      <thead><tr><th>Component</th><th class="ar">البند</th><th class="amount">Amount (${currency})</th></tr></thead>
      <tbody>
        ${deductions.map(l => `<tr><td>${this.escapeHtml(l.label)}</td><td class="ar">${this.escapeHtml(l.labelAr || '')}</td><td class="amount">${Math.abs(Number(l.amount)).toFixed(2)}</td></tr>`).join('')}
        <tr class="total-row"><td colspan="2"><strong>Total Deductions / إجمالي الاستقطاعات</strong></td><td class="amount">${Number(item.deductions).toFixed(2)}</td></tr>
      </tbody>
    </table>
  </div>

  ${employerCosts.length > 0 ? `
  <!-- Employer Costs (info only) -->
  <div class="section">
    <div class="section-title">Employer Costs / تكاليف صاحب العمل</div>
    <table>
      <thead><tr><th>Component</th><th class="ar">البند</th><th class="amount">Amount (${currency})</th></tr></thead>
      <tbody>
        ${employerCosts.map(l => `<tr><td>${this.escapeHtml(l.label)}</td><td class="ar">${this.escapeHtml(l.labelAr || '')}</td><td class="amount">${Number(l.amount).toFixed(2)}</td></tr>`).join('')}
        <tr class="total-row"><td colspan="2"><strong>Total Employer Cost</strong></td><td class="amount">${Number(item.employerCost).toFixed(2)}</td></tr>
      </tbody>
    </table>
  </div>
  ` : ''}

  <!-- Net Pay -->
  <div class="net-pay">
    <div class="label">Net Pay / صافي الراتب</div>
    <div class="value">${currency} ${Number(item.netAmount).toFixed(2)}</div>
  </div>

  <!-- Footer -->
  <div class="footer">
    <img src="${qrUrl}" class="qr" alt="QR" />
    <div class="signatures">
      <div><div class="sig-line">Employee Signature<br/>توقيع الموظف</div></div>
      <div><div class="sig-line">Authorized Signature<br/>التوقيع المعتمد</div></div>
    </div>
  </div>
</div>
</body>
</html>`;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
