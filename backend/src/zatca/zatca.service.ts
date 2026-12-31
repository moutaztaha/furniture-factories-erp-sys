import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ZatcaXmlService } from './zatca-xml.service';
import { ZatcaQrService } from './zatca-qr.service';
import * as crypto from 'crypto';

@Injectable()
export class ZatcaService {
  constructor(
    private prisma: PrismaService,
    private xmlService: ZatcaXmlService,
    private qrService: ZatcaQrService,
  ) {}

  async getConfig(tenantId: string) {
    return this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
  }

  async upsertConfig(tenantId: string, dto: any) {
    return this.prisma.zatcaConfig.upsert({
      where: { tenantId },
      create: { tenantId, ...dto },
      update: dto,
    });
  }

  async generateForInvoice(tenantId: string, salesInvoiceId: string) {
    // Check if already generated
    const existing = await this.prisma.zatcaInvoice.findFirst({
      where: { tenantId, salesInvoiceId },
    });
    if (existing) return existing;

    // Get config
    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    if (!config) {
      throw new BadRequestException(
        'ZATCA configuration not set. Go to Settings → ZATCA to configure.',
      );
    }

    // Get invoice
    const invoice = await this.prisma.salesInvoice.findUnique({
      where: { id: salesInvoiceId },
      include: { items: true },
    });
    if (!invoice || invoice.tenantId !== tenantId) {
      throw new NotFoundException('Invoice not found');
    }
    if (invoice.status === 'DRAFT') {
      throw new BadRequestException('Invoice must be posted before ZATCA generation');
    }

    // Generate UUID
    const uuid = crypto.randomUUID();

    // Increment counter
    const newCounter = config.invoiceCounter + 1;
    const previousHash = config.previousHash;

    // Build XML
    const issueDate = invoice.invoiceDate.toISOString().slice(0, 10);
    const issueTime = invoice.invoiceDate.toISOString().slice(11, 19);

    const xml = this.xmlService.generateInvoiceXml({
      uuid,
      invoiceNumber: invoice.invoiceNo,
      issueDate,
      issueTime,
      invoiceTypeCode: '388', // Standard invoice
      seller: {
        name: config.sellerName,
        nameAr: config.sellerNameAr,
        vatNumber: config.vatNumber,
        crNumber: config.crNumber,
        street: config.streetAddress || undefined,
        building: config.buildingNumber || undefined,
        city: config.city || undefined,
        postalCode: config.postalCode || undefined,
        district: config.district || undefined,
        country: config.countryCode,
      },
      buyer: {
        name: invoice.customerName || 'Walk-in Customer',
        vatNumber: undefined,
      },
      lineItems: invoice.items.map((item) => ({
        name: item.description || 'Item',
        quantity: item.quantity,
        unitPrice: item.sellingPrice,
        taxAmount: item.sellingPrice * item.quantity * (invoice.taxRate / 100),
        lineTotal: item.sellingPrice * item.quantity,
        taxPercent: invoice.taxRate || 15,
      })),
      subtotal: invoice.subtotal,
      taxTotal: invoice.taxAmount,
      total: invoice.totalAmount,
      previousHash,
      invoiceCounter: newCounter,
    });

    // Compute hash
    const invoiceHash = this.xmlService.computeHash(xml);

    // Generate QR
    const qrCode = this.qrService.generateQrBase64({
      sellerName: config.sellerName,
      vatNumber: config.vatNumber,
      timestamp: invoice.invoiceDate.toISOString(),
      totalWithVat: invoice.totalAmount,
      vatAmount: invoice.taxAmount,
      xmlHash: invoiceHash,
    });

    // Store
    const zatcaInvoice = await this.prisma.zatcaInvoice.create({
      data: {
        tenantId,
        salesInvoiceId,
        uuid,
        invoiceHash,
        previousHash,
        qrCode,
        xmlContent: xml,
        status: 'PENDING',
      },
    });

    // Update config with new counter and hash
    await this.prisma.zatcaConfig.update({
      where: { tenantId },
      data: {
        invoiceCounter: newCounter,
        previousHash: invoiceHash,
      },
    });

    return zatcaInvoice;
  }

  async submitToZatca(tenantId: string, zatcaInvoiceId: string) {
    const zatcaInvoice = await this.prisma.zatcaInvoice.findUnique({
      where: { id: zatcaInvoiceId },
    });
    if (!zatcaInvoice || zatcaInvoice.tenantId !== tenantId) {
      throw new NotFoundException('ZATCA invoice not found');
    }

    // PLACEHOLDER: In production, this would call the ZATCA Fatoora API
    // For now, simulate a successful submission
    console.log(`[ZATCA] Submitting invoice ${zatcaInvoice.uuid} to ZATCA sandbox...`);
    const mockResponse = {
      status: 'REPORTED',
      reportingStatus: 'REPORTED',
      clearanceStatus: null,
      validationResults: {
        status: 'PASS',
        infoMessages: [],
        warningMessages: [],
        errorMessages: [],
      },
      submittedAt: new Date().toISOString(),
    };

    return this.prisma.zatcaInvoice.update({
      where: { id: zatcaInvoiceId },
      data: {
        status: 'REPORTED',
        zatcaResponse: mockResponse,
        submittedAt: new Date(),
      },
    });
  }

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    return this.prisma.zatcaInvoice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const inv = await this.prisma.zatcaInvoice.findFirst({ where: { id, tenantId } });
    if (!inv) throw new NotFoundException('ZATCA invoice not found');
    return inv;
  }
}
