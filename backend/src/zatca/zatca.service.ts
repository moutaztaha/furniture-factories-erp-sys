import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ZatcaQrService } from './zatca-qr.service';
import {
  FatooritySdkService,
  ZatcaEnvString,
  ZatcaSubTypeString,
} from './fatoority-sdk.service';
import * as crypto from 'crypto';

const INITIAL_PIH =
  'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

@Injectable()
export class ZatcaService {
  constructor(
    private prisma: PrismaService,
    private qrService: ZatcaQrService,
    private fatoority: FatooritySdkService,
  ) {}

  private sanitizeConfig(config: any) {
    if (!config) return null;
    const { privateKeyPem, csidSecret, ...safe } = config;
    return {
      ...safe,
      hasPrivateKey: Boolean(privateKeyPem),
      hasCsidSecret: Boolean(csidSecret),
      hasCertificate: Boolean(config.certificatePem),
      isOnboarded: Boolean(config.certificatePem && privateKeyPem && config.csidToken && csidSecret),
    };
  }

  async getConfig(tenantId: string) {
    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    return this.sanitizeConfig(config);
  }

  async upsertConfig(tenantId: string, dto: any) {
    const saved = await this.prisma.zatcaConfig.upsert({
      where: { tenantId },
      create: { tenantId, ...dto },
      update: dto,
    });
    return this.sanitizeConfig(saved);
  }

  async generateCsr(
    tenantId: string,
    dto: {
      commonName?: string;
      serialNumber?: string;
      organizationUnitName?: string;
      locationAddress?: string;
      businessCategory?: string;
      invoiceType?: string;
      environment?: ZatcaEnvString;
    } = {},
  ) {
    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    if (!config) {
      throw new BadRequestException(
        'ZATCA configuration not set. Go to Settings → ZATCA to configure.',
      );
    }

    const environment = (dto.environment || config.environment || 'NON_PRODUCTION') as ZatcaEnvString;
    const deviceSuffix = crypto.randomUUID().slice(0, 8).toUpperCase();

    const { privateKeyPem, csrPem } = await this.fatoority.generateCsrAndKey({
      commonName: dto.commonName || `PMS-${deviceSuffix}-${config.vatNumber}`,
      serialNumber: dto.serialNumber || `1-PMS|2-ERP|3-${deviceSuffix}`,
      organizationIdentifier: config.vatNumber,
      organizationUnitName: dto.organizationUnitName || 'Production',
      organizationName: config.sellerName,
      countryCode: config.countryCode || 'SA',
      invoiceType: dto.invoiceType || '1100',
      locationAddress: dto.locationAddress || config.city || 'Riyadh',
      businessCategory: dto.businessCategory || 'Manufacturing',
      environment,
    });

    const updated = await this.prisma.zatcaConfig.update({
      where: { tenantId },
      data: {
        environment,
        privateKeyPem,
        csrPem,
      },
    });

    return {
      csrPem,
      environment: updated.environment,
      hasPrivateKey: true,
    };
  }

  async onboardComplianceCsid(tenantId: string, otp: string) {
    if (!otp || !otp.trim()) {
      throw new BadRequestException('ZATCA Fatoora OTP is required for compliance onboarding.');
    }
    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    if (!config || !config.csrPem) {
      throw new BadRequestException('Generate a CSR first before requesting a Compliance CSID.');
    }

    const result = await this.fatoority.requestComplianceCsid(
      (config.environment || 'NON_PRODUCTION') as ZatcaEnvString,
      config.csrPem,
      otp.trim(),
    );

    const updated = await this.prisma.zatcaConfig.update({
      where: { tenantId },
      data: {
        csidToken: result.token,
        csidSecret: result.secret,
        certificatePem: result.certificatePem,
        complianceRequestId: result.requestId,
        isProductionCsid: false,
      },
    });

    return {
      requestId: result.requestId,
      isProductionCsid: updated.isProductionCsid,
      config: this.sanitizeConfig(updated),
    };
  }

  async onboardProductionCsid(tenantId: string) {
    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    if (
      !config ||
      !config.complianceRequestId ||
      !config.csidToken ||
      !config.csidSecret
    ) {
      throw new BadRequestException(
        'Complete Compliance CSID onboarding before requesting a Production CSID.',
      );
    }

    const result = await this.fatoority.requestProductionCsid(
      (config.environment || 'NON_PRODUCTION') as ZatcaEnvString,
      {
        requestId: config.complianceRequestId,
        token: config.csidToken,
        secret: config.csidSecret,
      },
    );

    const updated = await this.prisma.zatcaConfig.update({
      where: { tenantId },
      data: {
        csidToken: result.token,
        csidSecret: result.secret,
        certificatePem: result.certificatePem,
        productionRequestId: result.requestId,
        isProductionCsid: true,
      },
    });

    return {
      requestId: result.requestId,
      isProductionCsid: updated.isProductionCsid,
      config: this.sanitizeConfig(updated),
    };
  }

  async generateForInvoice(
    tenantId: string,
    salesInvoiceId: string,
    options?: { invoiceSubType?: ZatcaSubTypeString },
  ) {
    const existing = await this.prisma.zatcaInvoice.findFirst({
      where: { tenantId, salesInvoiceId },
    });
    if (existing) return existing;

    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    if (!config) {
      throw new BadRequestException(
        'ZATCA configuration not set. Go to Settings → ZATCA to configure.',
      );
    }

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

    const uuid = crypto.randomUUID();
    const newCounter = config.invoiceCounter + 1;
    const previousHash = config.previousHash || INITIAL_PIH;
    const invoiceSubType = (options?.invoiceSubType ||
      config.invoiceSubType ||
      'SIMPLIFIED') as ZatcaSubTypeString;

    const built = await this.fatoority.buildAndSignInvoice({
      uuid,
      invoiceNumber: invoice.invoiceNo,
      issueDatetime: invoice.invoiceDate,
      currency: 'SAR',
      invoiceSubType,
      invoiceCounter: newCounter,
      previousHash,
      seller: {
        name: config.sellerName,
        vatNumber: config.vatNumber,
        crNumber: config.crNumber,
        countryCode: config.countryCode || 'SA',
        city: config.city || 'Riyadh',
        street: config.streetAddress || 'N/A',
        buildingNumber: config.buildingNumber || '0000',
        postalCode: config.postalCode || '00000',
        district: config.district || 'N/A',
      },
      buyer: {
        name: invoice.customerName || 'Walk-in Customer',
      },
      lineItems: invoice.items.map((item) => ({
        name: item.description || 'Item',
        quantity: item.quantity,
        unitPrice: item.sellingPrice,
        taxPercent: invoice.taxRate ?? 15,
      })),
      certificatePem: config.certificatePem,
      privateKeyPem: config.privateKeyPem,
      evaluatedAt: invoice.invoiceDate,
    });

    // If not signed yet (no CSID certificate), still generate Phase 1/TLV preview QR
    const qrCode =
      built.qrCode ||
      this.qrService.generateQrBase64({
        sellerName: config.sellerName,
        vatNumber: config.vatNumber,
        timestamp: invoice.invoiceDate.toISOString(),
        totalWithVat: Number(built.totals.payableAmount),
        vatAmount: Number(built.totals.taxAmount),
        xmlHash: built.invoiceHash,
      });

    const zatcaInvoice = await this.prisma.zatcaInvoice.create({
      data: {
        tenantId,
        salesInvoiceId,
        uuid,
        invoiceHash: built.invoiceHash,
        previousHash,
        qrCode,
        xmlContent: built.xml,
        invoiceSubType,
        isSigned: built.isSigned,
        validationReport: built.validationReport,
        status: 'PENDING',
      },
    });

    await this.prisma.zatcaConfig.update({
      where: { tenantId },
      data: {
        invoiceCounter: newCounter,
        previousHash: built.invoiceHash,
      },
    });

    return zatcaInvoice;
  }

  async validateInvoice(tenantId: string, zatcaInvoiceId: string) {
    const zatcaInvoice = await this.prisma.zatcaInvoice.findUnique({
      where: { id: zatcaInvoiceId },
    });
    if (!zatcaInvoice || zatcaInvoice.tenantId !== tenantId) {
      throw new NotFoundException('ZATCA invoice not found');
    }

    const report = await this.fatoority.validateInvoiceXml(
      zatcaInvoice.xmlContent,
      zatcaInvoice.previousHash,
    );

    await this.prisma.zatcaInvoice.update({
      where: { id: zatcaInvoiceId },
      data: { validationReport: report },
    });

    return report;
  }

  async submitToZatca(tenantId: string, zatcaInvoiceId: string) {
    const zatcaInvoice = await this.prisma.zatcaInvoice.findUnique({
      where: { id: zatcaInvoiceId },
    });
    if (!zatcaInvoice || zatcaInvoice.tenantId !== tenantId) {
      throw new NotFoundException('ZATCA invoice not found');
    }

    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    if (!config || !config.csidToken || !config.csidSecret) {
      throw new BadRequestException(
        'ZATCA CSID credentials are not configured. Complete CSR and CSID onboarding first.',
      );
    }
    if (!zatcaInvoice.isSigned) {
      throw new BadRequestException(
        'Invoice XML is not cryptographically signed. Onboard a CSID certificate and regenerate before submitting.',
      );
    }

    const submission = await this.fatoority.submitSignedInvoice({
      environment: (config.environment || 'NON_PRODUCTION') as ZatcaEnvString,
      invoiceSubType: (zatcaInvoice.invoiceSubType || 'SIMPLIFIED') as ZatcaSubTypeString,
      signedXml: zatcaInvoice.xmlContent,
      csidToken: config.csidToken,
      csidSecret: config.csidSecret,
      isProductionCsid: config.isProductionCsid,
      acceptLanguage: 'en',
    });

    const submittedAt = new Date();
    return this.prisma.zatcaInvoice.update({
      where: { id: zatcaInvoiceId },
      data: {
        status: submission.status,
        clearedXml: submission.clearedXml,
        zatcaResponse: {
          status: submission.status,
          reportingStatus: submission.reportingStatus,
          clearanceStatus: submission.clearanceStatus,
          validationResults: submission.validationResults,
          httpStatus: submission.httpStatus,
          outcome: submission.rawOutcome,
          submittedAt: submittedAt.toISOString(),
        },
        submittedAt,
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
