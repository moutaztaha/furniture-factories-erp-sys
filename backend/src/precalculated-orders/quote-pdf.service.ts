import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import puppeteer from 'puppeteer-core';
import { PrismaService } from '../prisma/prisma.service';
import { renderQuoteHtml } from './quote-pdf.template';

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

/**
 * Finds a usable Chromium/Chrome/Edge binary on the host machine.
 * We ship `puppeteer-core` (no bundled Chromium) to keep the install small,
 * so we need to locate one of the common browser executables.
 */
function findBrowserBinary(): string | null {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    // Windows
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    // Linux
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
export class QuotePdfService {
  constructor(private readonly prisma: PrismaService) {}

  async render(pcoId: string, tenantId: string): Promise<Buffer> {
    const pco = await this.prisma.preCalculatedOrder.findFirst({
      where: { id: pcoId, tenantId },
      include: {
        items: {
          include: { model: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!pco) throw new NotFoundException('Pre calculated order not found');

    const settings = await this.prisma.appSetting.findUnique({ where: { tenantId } });
    const branding = (settings?.branding as any) || {};
    const quoteDefaults = (settings?.quoteDefaults as any) || {};
    const currency = (settings?.regional as any)?.currency || 'SAR';

    const html = renderQuoteHtml({
      pco: pco as any,
      branding,
      quoteDefaults,
      currency,
      apiBase: process.env.API_PUBLIC_BASE || 'http://localhost:3000',
      fontRegularBase64: loadFontBase64('NotoNaskhArabic-Regular.ttf'),
      fontBoldBase64: loadFontBase64('NotoNaskhArabic-Bold.ttf'),
    });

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
        printBackground: true,
        margin: { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' },
      });
      return Buffer.from(pdf);
    } finally {
      await browser.close().catch(() => {});
    }
  }
}
