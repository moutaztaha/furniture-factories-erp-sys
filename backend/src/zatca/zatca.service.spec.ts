import { BadRequestException } from '@nestjs/common';
import { ZatcaService } from './zatca.service';
import { ZatcaQrService } from './zatca-qr.service';
import { FatooritySdkService } from './fatoority-sdk.service';

const INITIAL_PIH =
  'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

function createPrismaStub(overrides: Partial<any> = {}) {
  return {
    zatcaConfig: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    zatcaInvoice: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'z-1', ...data })),
      update: jest.fn().mockImplementation(({ where, data }) => Promise.resolve({ id: where.id, ...data })),
    },
    salesInvoice: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    ...overrides,
  };
}

describe('ZATCA Phase 2 (Fatoority SDK Integration)', () => {
  const sdkService = new FatooritySdkService();
  const qrService = new ZatcaQrService();

  it('generates a real ECDSA private key and CSR for NonProduction', async () => {
    const result = await sdkService.generateCsrAndKey({
      commonName: 'PMS-TEST-399999999900003',
      serialNumber: '1-PMS|2-ERP|3-TEST0001',
      organizationIdentifier: '399999999900003',
      organizationUnitName: 'Production',
      organizationName: 'Example Furniture Co',
      countryCode: 'SA',
      invoiceType: '1100',
      locationAddress: 'Riyadh',
      businessCategory: 'Manufacturing',
      environment: 'NON_PRODUCTION',
    });

    expect(result.privateKeyPem).toContain('BEGIN PRIVATE KEY');
    expect(result.csrPem).toContain('BEGIN CERTIFICATE REQUEST');
  });

  it('builds valid UBL 2.1 XML with exact decimal totals and chains hashes (ICV 1 -> 2)', async () => {
    const inv1 = await sdkService.buildAndSignInvoice({
      uuid: '11111111-1111-4111-8111-111111111111',
      invoiceNumber: 'INV-1001',
      issueDatetime: new Date('2026-06-01T10:00:00Z'),
      invoiceSubType: 'SIMPLIFIED',
      invoiceCounter: 1,
      previousHash: INITIAL_PIH,
      seller: {
        name: 'Example Furniture Co',
        vatNumber: '399999999900003',
        crNumber: '7003339333',
        countryCode: 'SA',
        city: 'Riyadh',
        street: 'King Fahd Rd',
        buildingNumber: '1234',
        postalCode: '12222',
        district: 'Olaya',
      },
      buyer: { name: 'Walk-in Customer' },
      lineItems: [{ name: 'Oak Cabinet', quantity: 2, unitPrice: 100, taxPercent: 15 }],
      evaluatedAt: new Date('2026-06-01T10:00:00Z'),
    });

    expect(inv1.xml).toContain('<Invoice');
    expect(inv1.xml).toContain('INV-1001');
    expect(inv1.totals.lineExtensionAmount).toBe('200');
    expect(inv1.totals.taxAmount).toBe('30');
    expect(inv1.totals.payableAmount).toBe('230');
    expect(inv1.invoiceHash.length).toBeGreaterThan(20);
    expect(inv1.isSigned).toBe(false);
    expect(inv1.validationReport).toBeDefined();

    const inv2 = await sdkService.buildAndSignInvoice({
      uuid: '22222222-2222-4222-8222-222222222222',
      invoiceNumber: 'INV-1002',
      issueDatetime: new Date('2026-06-01T11:00:00Z'),
      invoiceSubType: 'SIMPLIFIED',
      invoiceCounter: 2,
      previousHash: inv1.invoiceHash,
      seller: {
        name: 'Example Furniture Co',
        vatNumber: '399999999900003',
        crNumber: '7003339333',
        countryCode: 'SA',
        city: 'Riyadh',
        street: 'King Fahd Rd',
        buildingNumber: '1234',
        postalCode: '12222',
        district: 'Olaya',
      },
      lineItems: [{ name: 'Side Table', quantity: 1, unitPrice: 50, taxPercent: 15 }],
      evaluatedAt: new Date('2026-06-01T11:00:00Z'),
    });

    expect(inv2.xml).toContain(inv1.invoiceHash);
    expect(inv2.invoiceHash).not.toBe(inv1.invoiceHash);
  });

  it('masks privateKeyPem and csidSecret in getConfig()', async () => {
    const prisma = createPrismaStub();
    prisma.zatcaConfig.findUnique.mockResolvedValue({
      id: 'cfg-1',
      tenantId: 't-1',
      sellerName: 'Example Furniture Co',
      vatNumber: '399999999900003',
      privateKeyPem: 'SECRET-KEY-PEM',
      csidSecret: 'SUPER-SECRET',
      csidToken: 'token-123',
      certificatePem: 'CERT-PEM',
    });

    const service = new ZatcaService(prisma as any, qrService, sdkService);
    const config = await service.getConfig('t-1');

    expect(config).not.toHaveProperty('privateKeyPem');
    expect(config).not.toHaveProperty('csidSecret');
    expect(config.hasPrivateKey).toBe(true);
    expect(config.hasCsidSecret).toBe(true);
    expect(config.hasCertificate).toBe(true);
    expect(config.isOnboarded).toBe(true);
  });

  it('rejects submitToZatca() when CSID credentials or signature are missing', async () => {
    const prisma = createPrismaStub();
    prisma.zatcaInvoice.findUnique.mockResolvedValue({
      id: 'z-1',
      tenantId: 't-1',
      isSigned: false,
      xmlContent: '<Invoice/>',
      invoiceSubType: 'SIMPLIFIED',
    });
    prisma.zatcaConfig.findUnique.mockResolvedValue({
      id: 'cfg-1',
      tenantId: 't-1',
      csidToken: null,
      csidSecret: null,
    });

    const service = new ZatcaService(prisma as any, qrService, sdkService);
    await expect(service.submitToZatca('t-1', 'z-1')).rejects.toThrow(BadRequestException);

    prisma.zatcaConfig.findUnique.mockResolvedValue({
      id: 'cfg-1',
      tenantId: 't-1',
      csidToken: 'tok',
      csidSecret: 'sec',
    });
    await expect(service.submitToZatca('t-1', 'z-1')).rejects.toThrow(BadRequestException);
  });

  it('persists CLEARED status and clearedXml returned from Fatoority submitSignedInvoice()', async () => {
    const prisma = createPrismaStub();
    prisma.zatcaInvoice.findUnique.mockResolvedValue({
      id: 'z-2',
      tenantId: 't-1',
      isSigned: true,
      xmlContent: '<Invoice/>',
      invoiceSubType: 'STANDARD',
    });
    prisma.zatcaConfig.findUnique.mockResolvedValue({
      id: 'cfg-1',
      tenantId: 't-1',
      environment: 'NON_PRODUCTION',
      csidToken: 'tok',
      csidSecret: 'sec',
      isProductionCsid: true,
    });

    const mockSdk = {
      submitSignedInvoice: jest.fn().mockResolvedValue({
        status: 'CLEARED',
        reportingStatus: null,
        clearanceStatus: 'CLEARED',
        clearedXml: '<Invoice>cleared</Invoice>',
        validationResults: {
          status: 'PASS',
          infoMessages: [],
          warningMessages: [],
          errorMessages: [],
        },
        httpStatus: 200,
        rawOutcome: 'Accepted',
      }),
    };

    const service = new ZatcaService(prisma as any, qrService, mockSdk as any);
    const updated = await service.submitToZatca('t-1', 'z-2');

    expect(mockSdk.submitSignedInvoice).toHaveBeenCalledTimes(1);
    expect(updated.status).toBe('CLEARED');
    expect(updated.clearedXml).toBe('<Invoice>cleared</Invoice>');
    expect((updated.zatcaResponse as any).httpStatus).toBe(200);
  });
});
