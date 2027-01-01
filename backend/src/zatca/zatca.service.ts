import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SalesInvoice, ZatcaConfig } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import {
  FatooritySdkService,
  ZatcaEnvString,
  ZatcaParty,
  ZatcaSubTypeString,
} from './fatoority-sdk.service';
import { GenerateCsrDto, GenerateZatcaInvoiceDto, UpsertZatcaConfigDto, ZatcaBuyerDto } from './zatca.dto';

const INITIAL_PIH =
  'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

@Injectable()
export class ZatcaService {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private fatoority: FatooritySdkService,
  ) {}

  private sanitizeConfig(config: ZatcaConfig | null) {
    if (!config) return null;
    const {
      privateKeyPem,
      csidToken,
      csidSecret,
      pendingPrivateKeyPem,
      complianceToken,
      complianceSecret,
      ...safe
    } = config;
    return {
      ...safe,
      hasPrivateKey: Boolean(privateKeyPem),
      hasCsidSecret: Boolean(csidSecret),
      hasCertificate: Boolean(config.certificatePem),
      isOnboarded: this.isOnboarded(config),
    };
  }

  private isOnboarded(config: ZatcaConfig) {
    return config.isProductionCsid; // set together with the key, certificate and credentials
  }

  private async requireConfig(tenantId: string, db: Prisma.TransactionClient = this.prisma) {
    const config = await db.zatcaConfig.findUnique({ where: { tenantId } });
    if (!config) {
      throw new BadRequestException(
        'ZATCA configuration not set. Go to Settings → ZATCA to configure.',
      );
    }
    return config;
  }

  /**
   * The seller as it goes on the invoice. Missing data is an error, never a placeholder.
   * ZATCA wants invoices in Arabic, so the English name only stands in for a missing Arabic one.
   */
  private seller(config: ZatcaConfig): ZatcaParty {
    const { streetAddress, buildingNumber, city, postalCode, district } = config;
    if (!streetAddress || !buildingNumber || !city || !postalCode || !district) {
      const missing = Object.entries({ streetAddress, buildingNumber, city, postalCode, district })
        .filter(([, value]) => !value)
        .map(([name]) => name);
      throw new BadRequestException(
        `Complete the seller address in Settings → ZATCA first. Missing: ${missing.join(', ')}.`,
      );
    }
    return {
      name: config.sellerNameAr || config.sellerName,
      vatNumber: config.vatNumber,
      crNumber: config.crNumber || undefined,
      countryCode: config.countryCode,
      city,
      street: streetAddress,
      buildingNumber,
      postalCode,
      district,
    };
  }

  private async buyer(
    tenantId: string,
    invoice: SalesInvoice,
    dto: ZatcaBuyerDto | undefined,
  ): Promise<ZatcaParty> {
    const customer = invoice.customerId
      ? await this.prisma.customer.findFirst({ where: { id: invoice.customerId, tenantId } })
      : null;
    const name = invoice.customerName || customer?.name;
    const vatNumber = dto?.vatNumber || customer?.taxId;
    if (!dto || !name || !vatNumber) {
      throw new BadRequestException(
        'A standard invoice needs the name, VAT number and address of the buyer.',
      );
    }
    return { ...dto, name, vatNumber, countryCode: dto.countryCode || 'SA' };
  }

  async getConfig(tenantId: string) {
    const config = await this.prisma.zatcaConfig.findUnique({ where: { tenantId } });
    return this.sanitizeConfig(config);
  }

  async upsertConfig(tenantId: string, dto: UpsertZatcaConfigDto) {
    const saved = await this.prisma.zatcaConfig.upsert({
      where: { tenantId },
      create: { tenantId, ...dto },
      update: dto,
    });
    return this.sanitizeConfig(saved);
  }

  /**
   * Start onboarding a device. The new key waits next to the one in use, which keeps signing
   * invoices until the production credentials for the new key arrive.
   */
  async generateCsr(tenantId: string, dto: GenerateCsrDto = {}) {
    const config = await this.requireConfig(tenantId);
    const environment = dto.environment || (config.environment as ZatcaEnvString);
    if (config.isProductionCsid && config.environment === 'PRODUCTION' && environment !== 'PRODUCTION') {
      throw new BadRequestException(
        'This company issues real e-invoices. Use a separate installation for tests: onboarding for ' +
          `${environment} would replace the production key and credentials.`,
      );
    }
    const deviceSuffix = crypto.randomUUID().slice(0, 8).toUpperCase();

    const { privateKeyPem, csrPem } = await this.fatoority.generateCsrAndKey({
      commonName: dto.commonName || `PMS-${deviceSuffix}-${config.vatNumber}`,
      serialNumber: dto.serialNumber || `1-PMS|2-ERP|3-${deviceSuffix}`,
      organizationIdentifier: config.vatNumber,
      organizationUnitName: dto.organizationUnitName || 'Production',
      organizationName: config.sellerName,
      countryCode: config.countryCode,
      invoiceType: dto.invoiceType || '1100',
      locationAddress: dto.locationAddress || this.seller(config).city,
      businessCategory: dto.businessCategory || 'Manufacturing',
      environment,
    });

    await this.prisma.zatcaConfig.update({
      where: { tenantId },
      data: {
        pendingEnvironment: environment,
        pendingPrivateKeyPem: privateKeyPem,
        csrPem,
        complianceRequestId: null,
        complianceToken: null,
        complianceSecret: null,
      },
    });

    return { csrPem, environment, hasPrivateKey: true };
  }

  async onboardComplianceCsid(tenantId: string, otp: string) {
    if (!otp || !otp.trim()) {
      throw new BadRequestException('ZATCA Fatoora OTP is required for compliance onboarding.');
    }
    const config = await this.requireConfig(tenantId);
    if (!config.csrPem || !config.pendingPrivateKeyPem || !config.pendingEnvironment) {
      throw new BadRequestException('Generate a CSR first before requesting a Compliance CSID.');
    }

    const result = await this.fatoority.requestComplianceCsid(
      config.pendingEnvironment as ZatcaEnvString,
      config.csrPem,
      otp.trim(),
    );

    // Only if the CSR is still the same: these credentials belong to its key.
    const { count } = await this.prisma.zatcaConfig.updateMany({
      where: { tenantId, csrPem: config.csrPem },
      data: {
        complianceRequestId: result.requestId,
        complianceToken: result.token,
        complianceSecret: result.secret,
      },
    });
    if (count === 0) {
      throw new ConflictException('The CSR changed meanwhile. Request a Compliance CSID again.');
    }

    return {
      requestId: result.requestId,
      isProductionCsid: false,
      config: await this.getConfig(tenantId),
    };
  }

  /** Send the compliance samples, get the production credentials and switch to the new key. */
  async onboardProductionCsid(tenantId: string) {
    const config = await this.requireConfig(tenantId);
    if (
      !config.pendingEnvironment ||
      !config.pendingPrivateKeyPem ||
      !config.complianceRequestId ||
      !config.complianceToken ||
      !config.complianceSecret
    ) {
      throw new BadRequestException(
        'Complete Compliance CSID onboarding before requesting a Production CSID.',
      );
    }

    const result = await this.fatoority.requestProductionCsid(
      config.pendingEnvironment as ZatcaEnvString,
      {
        requestId: config.complianceRequestId,
        token: config.complianceToken,
        secret: config.complianceSecret,
      },
      config.pendingPrivateKeyPem,
      this.seller(config),
    );

    // Only once: a second request must not restart the chain after invoices were issued.
    const { count } = await this.prisma.zatcaConfig.updateMany({
      where: { tenantId, pendingPrivateKeyPem: config.pendingPrivateKeyPem },
      data: {
        environment: config.pendingEnvironment,
        privateKeyPem: config.pendingPrivateKeyPem,
        csidToken: result.token,
        csidSecret: result.secret,
        certificatePem: result.certificatePem,
        productionRequestId: result.requestId,
        isProductionCsid: true,
        // A new device starts its own chain of invoices.
        invoiceCounter: 0,
        previousHash: INITIAL_PIH,
        pendingEnvironment: null,
        pendingPrivateKeyPem: null,
        complianceToken: null,
        complianceSecret: null,
      },
    });
    if (count === 0) {
      throw new ConflictException('This onboarding was already completed, or another one was started.');
    }

    return {
      requestId: result.requestId,
      isProductionCsid: true,
      config: await this.getConfig(tenantId),
    };
  }

  /** The e-invoice that was issued for a sale. A rejected one is replaced by a new one. */
  private findIssued(
    db: Prisma.TransactionClient,
    tenantId: string,
    salesInvoiceId: string,
    environment: string,
  ) {
    return db.zatcaInvoice.findFirst({
      where: {
        tenantId,
        salesInvoiceId,
        environment,
        status: { not: 'REJECTED' },
      },
    });
  }

  async generateForInvoice(
    tenantId: string,
    salesInvoiceId: string,
    options: GenerateZatcaInvoiceDto = {},
  ) {
    const before = await this.requireConfig(tenantId);
    const issued = await this.findIssued(this.prisma, tenantId, salesInvoiceId, before.environment);
    if (issued) return issued;

    const invoice = await this.prisma.salesInvoice.findUnique({
      where: { id: salesInvoiceId },
      include: { items: true },
    });
    if (!invoice || invoice.tenantId !== tenantId) {
      throw new NotFoundException('Invoice not found');
    }
    if (invoice.status === 'DRAFT' || invoice.status === 'VOID') {
      throw new BadRequestException('Invoice must be posted before ZATCA generation');
    }
    // SalesInvoice.currency is never filled in: the amounts are in the currency of the settings.
    const { currency } = (await this.settings.getForTenant(tenantId)).regional;
    if (currency !== 'SAR') {
      throw new BadRequestException(
        `ZATCA e-invoices are only supported in SAR, but the currency in the settings is ${currency}.`,
      );
    }

    const invoiceSubType = (options.invoiceSubType || before.invoiceSubType) as ZatcaSubTypeString;
    const buyer =
      invoiceSubType === 'STANDARD'
        ? await this.buyer(tenantId, invoice, options.buyer)
        : invoice.customerName
          ? { name: invoice.customerName }
          : undefined;
    await this.fatoority.getSdk(); // not while the row is locked

    return this.prisma.$transaction(
      async (tx) => {
        // One invoice at a time: each one needs the counter and hash of the one before.
        await tx.$queryRaw`SELECT "id" FROM "zatca_config" WHERE "tenantId" = ${tenantId} FOR UPDATE`;
        const config = await this.requireConfig(tenantId, tx);
        const existing = await this.findIssued(tx, tenantId, salesInvoiceId, config.environment);
        if (existing) return existing;
        if (!this.isOnboarded(config)) {
          throw new BadRequestException(
            'Complete ZATCA onboarding (CSR, Compliance CSID and Production CSID) before issuing e-invoices.',
          );
        }

        const uuid = crypto.randomUUID();
        const issuedAt = new Date();
        const built = await this.fatoority.issueInvoice({
          uuid,
          invoiceNumber: invoice.invoiceNo,
          issueDatetime: issuedAt,
          supplyDate: invoice.invoiceDate, // the only date that the ERP has
          invoiceSubType,
          lastCounter: config.invoiceCounter,
          lastHash: config.previousHash,
          seller: this.seller(config),
          buyer,
          lineItems: invoice.items.map((item) => ({
            name: item.description || 'صنف',
            quantity: item.quantity,
            unitPrice: item.sellingPrice,
            discountPct: item.discountPct,
          })),
          taxPercent: invoice.taxRate,
          discountAmount: invoice.discountAmount,
          expectedTotal: invoice.totalAmount,
          certificatePem: config.certificatePem!,
          privateKeyPem: config.privateKeyPem!,
        });

        const zatcaInvoice = await tx.zatcaInvoice.create({
          data: {
            tenantId,
            salesInvoiceId,
            uuid,
            environment: config.environment,
            invoiceHash: built.invoiceHash,
            previousHash: config.previousHash,
            qrCode: built.qrCode,
            xmlContent: built.xml,
            invoiceSubType,
            validationReport: built.validationReport as unknown as Prisma.InputJsonValue,
            status: 'PENDING',
            createdAt: issuedAt,
          },
        });
        await tx.zatcaConfig.update({
          where: { tenantId },
          data: { invoiceCounter: built.invoiceCounter, previousHash: built.invoiceHash },
        });
        return zatcaInvoice;
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
  }

  async validateInvoice(tenantId: string, zatcaInvoiceId: string) {
    const zatcaInvoice = await this.findOne(tenantId, zatcaInvoiceId);
    const report = await this.fatoority.validateStoredInvoice(
      zatcaInvoice.xmlContent,
      zatcaInvoice.previousHash,
      zatcaInvoice.createdAt,
    );
    await this.prisma.zatcaInvoice.update({
      where: { id: zatcaInvoiceId },
      data: { validationReport: report as unknown as Prisma.InputJsonValue },
    });
    return report;
  }

  async submitToZatca(tenantId: string, zatcaInvoiceId: string) {
    const zatcaInvoice = await this.findOne(tenantId, zatcaInvoiceId);
    // ZATCA has already decided. Sending a cleared invoice again is the way to get it back if
    // the cleared version did not arrive.
    const refetch = zatcaInvoice.status === 'CLEARED' && !zatcaInvoice.clearedXml;
    if (zatcaInvoice.status !== 'PENDING' && !refetch) return zatcaInvoice;

    const config = await this.requireConfig(tenantId);
    if (!this.isOnboarded(config)) {
      throw new BadRequestException(
        'ZATCA CSID credentials are not configured. Complete CSR and CSID onboarding first.',
      );
    }
    if (zatcaInvoice.environment !== config.environment) {
      throw new BadRequestException(
        `This e-invoice was issued for ${zatcaInvoice.environment}, but ZATCA is now set to ${config.environment}.`,
      );
    }

    const submission = await this.fatoority.submitSignedInvoice({
      environment: config.environment as ZatcaEnvString,
      invoiceSubType: zatcaInvoice.invoiceSubType as ZatcaSubTypeString,
      signedXml: zatcaInvoice.xmlContent,
      csidToken: config.csidToken!,
      csidSecret: config.csidSecret!,
    });

    const submittedAt = new Date();
    const { clearedXml, clearedQrCode, ...response } = submission;
    if (refetch && submission.status !== 'CLEARED') {
      throw new BadGatewayException(
        `The invoice is cleared, but ZATCA did not return it this time. ${submission.error ?? ''}`.trim(),
      );
    }
    // Only if no other request stored an answer meanwhile: a late failure must not replace it.
    const { count } = await this.prisma.zatcaInvoice.updateMany({
      where: { id: zatcaInvoiceId, status: zatcaInvoice.status, clearedXml: null },
      data: {
        status: submission.status,
        ...(clearedXml && { clearedXml }),
        ...(clearedQrCode && { qrCode: clearedQrCode }),
        zatcaResponse: {
          ...response,
          submittedAt: submittedAt.toISOString(),
        } as unknown as Prisma.InputJsonValue,
        submittedAt,
      },
    });
    if (count > 0 && submission.status === 'PENDING') {
      throw new BadGatewayException(
        `${submission.error?.replace(/\.$/, '')}. ` +
          (submission.sendAgain
            ? 'ZATCA may have the invoice. Submit it again later; the same signed invoice is sent.'
            : 'Read the reason and settle it before you submit it again. Do not issue a new e-invoice.'),
      );
    }
    return this.findOne(tenantId, zatcaInvoiceId);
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
