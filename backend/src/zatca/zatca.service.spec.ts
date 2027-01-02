import { certificatePem, privateKeyPem } from './__fixtures__/sample-certificate';
import { FatooritySdkService, InvoiceBuildParams } from './fatoority-sdk.service';
import { ZatcaService } from './zatca.service';

// These tests run the real SDK. Only the network and the database are stubs.
const token = Buffer.from(certificatePem.replace(/-----[^-]+-----|\s/g, '')).toString('base64');

const INITIAL_PIH =
  'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==';

const seller = {
  name: 'Example Furniture Co',
  vatNumber: '399999999900003',
  crNumber: '7003339333',
  countryCode: 'SA',
  city: 'Riyadh',
  street: 'King Fahd Rd',
  buildingNumber: '1234',
  postalCode: '12222',
  district: 'Olaya',
};
const buyer = { ...seller, name: 'Example Buyer', vatNumber: '399999999800003', crNumber: undefined };

const config = (overrides = {}) => ({
  id: 'cfg-1',
  tenantId: 't-1',
  sellerName: seller.name,
  sellerNameAr: '',
  vatNumber: seller.vatNumber,
  crNumber: seller.crNumber,
  streetAddress: seller.street,
  buildingNumber: seller.buildingNumber,
  city: seller.city,
  postalCode: seller.postalCode,
  district: seller.district,
  countryCode: 'SA',
  invoiceCounter: 0,
  previousHash: INITIAL_PIH,
  environment: 'SIMULATION',
  invoiceSubType: 'SIMPLIFIED',
  privateKeyPem,
  certificatePem,
  csidToken: token,
  csidSecret: 'secret',
  isProductionCsid: true,
  ...overrides,
});

const sdkService = new FatooritySdkService();
const realFetch = globalThis.fetch;
let requests: string[];

/** Answer the requests to ZATCA in order; the last answer repeats. */
function zatcaAnswers(...answers: Array<[number, unknown]>) {
  requests = [];
  globalThis.fetch = (async (url: any) => {
    requests.push(String(url));
    const [status, body] = answers.length > 1 ? answers.shift()! : answers[0];
    return new Response(body === null ? '' : JSON.stringify(body), { status });
  }) as any;
}
afterEach(() => {
  globalThis.fetch = realFetch;
});

const results = (status = 'PASS', errorMessages: unknown[] = []) => ({
  status,
  infoMessages: [],
  warningMessages: [],
  errorMessages,
});
const rejection = results('ERROR', [
  { type: 'ERROR', code: 'BR-KSA-1', category: 'KSA', message: 'bad', status: 'ERROR' },
]);

const issue = (overrides: Partial<InvoiceBuildParams> = {}) =>
  sdkService.issueInvoice({
    uuid: '11111111-1111-4111-8111-111111111111',
    invoiceNumber: 'INV-1001',
    issueDatetime: new Date(),
    supplyDate: new Date('2026-11-20T22:30:00Z'), // already the 21st in Riyadh
    invoiceSubType: 'SIMPLIFIED',
    lastCounter: 0,
    lastHash: INITIAL_PIH,
    seller,
    lineItems: [{ name: 'Oak Cabinet', quantity: 2, unitPrice: 100 }],
    taxPercent: 15,
    expectedTotal: 230,
    certificatePem,
    privateKeyPem,
    ...overrides,
  });

const payable = (xml: string) => xml.match(/<cbc:PayableAmount[^>]*>([^<]*)/)![1];

describe('FatooritySdkService.issueInvoice()', () => {
  it('signs an invoice that passes the strict check, and chains the next one', async () => {
    const first = await issue();
    expect(first.invoiceCounter).toBe(1);
    expect(first.validationReport.outcome).toBe('Passed');
    expect(Number(payable(first.xml))).toBe(230);

    const second = await issue({
      uuid: '22222222-2222-4222-8222-222222222222',
      lastCounter: first.invoiceCounter,
      lastHash: first.invoiceHash,
    });
    expect(second.invoiceCounter).toBe(2);
    expect(second.xml).toContain(first.invoiceHash);
  });

  it('applies line and invoice discounts', async () => {
    const lineItems = [{ name: 'Sofa', quantity: 1, unitPrice: 1000, discountPct: 10 }];
    expect(Number(payable((await issue({ lineItems, expectedTotal: 1035 })).xml))).toBe(1035);
    const both = await issue({ lineItems, discountAmount: 50, expectedTotal: 977.5 });
    expect(Number(payable(both.xml))).toBe(977.5);
  });

  it('keeps fractions of a quantity and of a price', async () => {
    const lineItems = [{ name: 'Veneer', quantity: 2.375, unitPrice: 10.555 }];
    expect(Number(payable((await issue({ lineItems, expectedTotal: 28.83 })).xml))).toBe(28.83);
  });

  it('refuses an invoice whose total is not the booked one', async () => {
    await expect(issue({ expectedTotal: 200 })).rejects.toMatchObject({ status: 422 });
  });

  it('refuses an invoice that fails the strict check', async () => {
    await expect(
      issue({ seller: { ...seller, vatNumber: '310122393500003' } }),
    ).rejects.toThrow('CERTIFICATE_VAT_MISMATCH');
    await expect(issue({ issueDatetime: new Date(Date.now() + 5 * 86400_000) })).rejects.toThrow(
      'BR-KSA-04',
    );
  });

  it('puts the supply date on a standard invoice', async () => {
    const { xml, validationReport } = await issue({ invoiceSubType: 'STANDARD', buyer });
    expect(xml).toContain('<cbc:ActualDeliveryDate>2026-11-21</cbc:ActualDeliveryDate>');
    const findings = validationReport.profileReport.stages.flatMap((stage) => stage.findings);
    expect(findings).toEqual([]);
  });

  it('refuses a standard invoice without the details of the buyer', async () => {
    await expect(
      issue({ invoiceSubType: 'STANDARD', buyer: { name: 'ACME' } }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('FatooritySdkService onboarding', () => {
  const accepted = { validationResults: results(), reportingStatus: 'REPORTED', clearanceStatus: 'CLEARED' };
  const compliance = { requestId: '1234567890123', token, secret: 'secret' };
  const credentials = {
    requestID: 30368,
    dispositionMessage: 'ISSUED',
    binarySecurityToken: token,
    secret: 'production-secret',
  };

  it('creates a key and a CSR', async () => {
    const result = await sdkService.generateCsrAndKey({
      commonName: 'PMS-TEST-399999999900003',
      serialNumber: '1-PMS|2-ERP|3-TEST0001',
      organizationIdentifier: seller.vatNumber,
      organizationUnitName: 'Production',
      organizationName: seller.name,
      countryCode: 'SA',
      invoiceType: '1100',
      locationAddress: 'Riyadh',
      businessCategory: 'Manufacturing',
      environment: 'NON_PRODUCTION',
    });
    expect(result.privateKeyPem).toContain('BEGIN PRIVATE KEY');
    expect(result.csrPem).toContain('BEGIN CERTIFICATE REQUEST');
  });

  it('sends all six samples before it asks for the production credentials', async () => {
    zatcaAnswers(...Array(6).fill([200, accepted]), [200, credentials]);
    const result = await sdkService.requestProductionCsid('SIMULATION', compliance, privateKeyPem, seller);
    expect(result).toMatchObject({ requestId: '30368', secret: 'production-secret' });
    expect(requests.filter((url) => url.endsWith('/compliance/invoices'))).toHaveLength(6);
    expect(requests[6]).toMatch(/\/production\/csids$/);
  });

  it('passes on the reason that ZATCA gives', async () => {
    const { csrPem } = await sdkService.generateCsrAndKey({
      commonName: 'PMS-TEST', serialNumber: '1-PMS|2-ERP|3-TEST0001',
      organizationIdentifier: seller.vatNumber, organizationUnitName: 'Production',
      organizationName: seller.name, countryCode: 'SA', invoiceType: '1100',
      locationAddress: 'Riyadh', businessCategory: 'Manufacturing', environment: 'SIMULATION',
    });
    zatcaAnswers([400, { errors: [{ code: 'Invalid-OTP', message: 'The provided OTP is invalid' }] }]);
    await expect(sdkService.requestComplianceCsid('SIMULATION', csrPem, '000000')).rejects.toThrow(
      'The provided OTP is invalid',
    );
  });

  it('stops at a sample that ZATCA refuses', async () => {
    zatcaAnswers([200, { validationResults: rejection, reportingStatus: 'NOT_REPORTED' }]);
    await expect(
      sdkService.requestProductionCsid('SIMULATION', compliance, privateKeyPem, seller),
    ).rejects.toThrow('BR-KSA-1');
    expect(requests).toHaveLength(1);
  });
});

describe('FatooritySdkService.submitSignedInvoice()', () => {
  const submit = (signedXml: string, invoiceSubType: 'SIMPLIFIED' | 'STANDARD' = 'SIMPLIFIED') =>
    sdkService.submitSignedInvoice({
      environment: 'SIMULATION',
      invoiceSubType,
      signedXml,
      csidToken: token,
      csidSecret: 'secret',
    });
  const standard = () => issue({ invoiceSubType: 'STANDARD', buyer });

  it.each([
    ['accepted', 200, { validationResults: results(), reportingStatus: 'REPORTED' }, 'REPORTED', 'Accepted'],
    ['duplicate', 409, { validationResults: results(), reportingStatus: 'NOT_REPORTED' }, 'REPORTED', 'Duplicate'],
    ['rejected with 200', 200, { validationResults: rejection, reportingStatus: 'NOT_REPORTED' }, 'REJECTED', 'Rejected'],
    ['rejected with 400', 400, { validationResults: rejection, reportingStatus: 'NOT_REPORTED' }, 'REJECTED', 'Rejected'],
  ])('reports: %s', async (_name, httpStatus, body, status, outcome) => {
    zatcaAnswers([httpStatus, body]);
    const result = await submit((await issue()).xml);
    expect(result).toMatchObject({ status, outcome, httpStatus });
    if (status === 'REJECTED') expect(JSON.stringify(result.validationResults)).toContain('BR-KSA-1');
  });

  it('keeps an invoice pending when ZATCA did not decide', async () => {
    zatcaAnswers([503, null]);
    expect(await submit((await issue()).xml)).toMatchObject({ status: 'PENDING', sendAgain: true });
    zatcaAnswers([401, null]);
    expect(await submit((await issue()).xml)).toMatchObject({ status: 'PENDING', sendAgain: false });
  });

  it('keeps a cleared invoice cleared when the returned one is missing or another one', async () => {
    const { xml } = await standard();
    zatcaAnswers([200, { validationResults: results(), clearanceStatus: 'CLEARED' }]);
    expect(await submit(xml, 'STANDARD')).toMatchObject({ status: 'CLEARED', clearedXml: null });

    const other = Buffer.from((await issue()).xml).toString('base64');
    zatcaAnswers([200, { validationResults: results(), clearanceStatus: 'CLEARED', clearedInvoice: other }]);
    const result = await submit(xml, 'STANDARD');
    expect(result).toMatchObject({ status: 'CLEARED', clearedXml: null });
    expect(result.error).toContain('not usable');
    expect(result.unusableClearedInvoice).toBe(other);
  });

  it('reports a standard invoice while clearance is disabled', async () => {
    zatcaAnswers(
      [303, { message: 'Clearance is deactiviated. Please use the /invoices/reporting/single endpoint instead.' }],
      [200, { validationResults: results(), reportingStatus: 'REPORTED' }],
    );
    expect(await submit((await standard()).xml, 'STANDARD')).toMatchObject({ status: 'REPORTED' });
    expect(requests.map((url) => url.split('/').slice(-2)[0])).toEqual(['clearance', 'reporting']);
  });
});

describe('ZatcaService', () => {
  const sale = (overrides = {}) => ({
    id: 's-1',
    tenantId: 't-1',
    invoiceNo: 'INV-1',
    invoiceDate: new Date(Date.now() - 60_000),
    status: 'POSTED',
    customerId: null,
    customerName: 'Walk-in Customer',
    taxRate: 15,
    discountAmount: 0,
    totalAmount: 230,
    items: [{ description: 'Oak Cabinet', quantity: 2, sellingPrice: 100, discountPct: 0 }],
    ...overrides,
  });

  function setup({ cfg = config() as any, salesInvoice = sale() as any, stored = null as any, currency = 'SAR' } = {}) {
    const prisma: any = {
      zatcaConfig: {
        findUnique: jest.fn().mockResolvedValue(cfg),
        upsert: jest.fn().mockResolvedValue(cfg),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      zatcaInvoice: {
        findFirst: jest.fn().mockResolvedValue(stored),
        create: jest.fn(({ data }) => Promise.resolve({ id: 'z-1', ...data })),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      salesInvoice: { findUnique: jest.fn().mockResolvedValue(salesInvoice) },
      customer: { findFirst: jest.fn().mockResolvedValue(null) },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((callback) => callback(prisma)),
    };
    const settings: any = { getForTenant: jest.fn().mockResolvedValue({ regional: { currency } }) };
    return { prisma, service: new ZatcaService(prisma, settings, sdkService) };
  }

  it('never returns a key, token or secret', async () => {
    const { service } = setup({
      cfg: config({ pendingPrivateKeyPem: 'PENDING-KEY', complianceToken: 'CT', complianceSecret: 'CS' }),
    });
    const safe = (await service.getConfig('t-1'))!;
    for (const name of [
      'privateKeyPem', 'csidToken', 'csidSecret', 'pendingPrivateKeyPem', 'complianceToken', 'complianceSecret',
    ]) {
      expect(safe).not.toHaveProperty(name);
    }
    expect(safe).toMatchObject({ isOnboarded: true, hasPrivateKey: true });
  });

  it('stores an issued invoice and moves the chain on', async () => {
    const { prisma, service } = setup();
    const issued = await service.generateForInvoice('t-1', 's-1');
    expect(issued).toMatchObject({ status: 'PENDING', environment: 'SIMULATION' });
    expect(prisma.zatcaConfig.update).toHaveBeenCalledWith({
      where: { tenantId: 't-1' },
      data: { invoiceCounter: 1, previousHash: issued.invoiceHash },
    });
  });

  it('uses the time of generation and the Arabic seller name', async () => {
    const { service } = setup({
      cfg: config({ sellerNameAr: 'شركة الأثاث المثالي' }),
      salesInvoice: sale({ invoiceDate: new Date(Date.now() - 40 * 86400_000) }),
    });
    const { xmlContent, qrCode } = await service.generateForInvoice('t-1', 's-1');
    const riyadhToday = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    expect(xmlContent).toContain(`<cbc:IssueDate>${riyadhToday}</cbc:IssueDate>`);
    expect(xmlContent).toContain('شركة الأثاث المثالي');
    expect(xmlContent).not.toContain(seller.name);
    expect(Buffer.from(qrCode, 'base64').toString('utf8')).toContain('شركة الأثاث المثالي');

    const english = await setup().service.generateForInvoice('t-1', 's-1');
    expect(english.xmlContent).toContain(seller.name);
  });

  it.each([
    ['before the onboarding', { cfg: config({ isProductionCsid: false }) }],
    ['without the seller address', { cfg: config({ buildingNumber: null }) }],
    ['in another currency', { currency: 'EGP' }],
    ['for a void sale', { salesInvoice: sale({ status: 'VOID' }) }],
    ['with 0% VAT', { salesInvoice: sale({ taxRate: 0, totalAmount: 200 }) }],
    ['when the totals differ', { salesInvoice: sale({ totalAmount: 200 }) }],
  ])('stores nothing %s', async (_name, options) => {
    const { prisma, service } = setup(options);
    await expect(service.generateForInvoice('t-1', 's-1')).rejects.toThrow();
    expect(prisma.zatcaInvoice.create).not.toHaveBeenCalled();
    expect(prisma.zatcaConfig.update).not.toHaveBeenCalled();
  });

  it('keeps the key in use while a new CSR waits for its credentials', async () => {
    const { prisma, service } = setup();
    await expect(
      setup({ cfg: config({ environment: 'PRODUCTION' }) }).service.generateCsr('t-1', { environment: 'SIMULATION' }),
    ).rejects.toThrow('real e-invoices');
    await service.generateCsr('t-1', { environment: 'PRODUCTION' });
    const { data } = prisma.zatcaConfig.update.mock.calls[0][0];
    expect(data.pendingEnvironment).toBe('PRODUCTION');
    expect(data).not.toHaveProperty('privateKeyPem');
    expect(data).not.toHaveProperty('environment');
  });

  const stored = (overrides = {}) => ({
    id: 'z-1', tenantId: 't-1', status: 'PENDING', environment: 'SIMULATION',
    invoiceSubType: 'SIMPLIFIED', ...overrides,
  });

  it('refuses to finish the same onboarding twice', async () => {
    const pending = {
      pendingEnvironment: 'SIMULATION', pendingPrivateKeyPem: privateKeyPem,
      complianceRequestId: '1', complianceToken: token, complianceSecret: 's',
    };
    const { prisma, service } = setup({ cfg: config(pending) });
    jest.spyOn(sdkService, 'requestProductionCsid').mockResolvedValueOnce({
      requestId: '2', token, secret: 's', certificatePem,
    });
    prisma.zatcaConfig.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.onboardProductionCsid('t-1')).rejects.toMatchObject({ status: 409 });
    expect(prisma.zatcaConfig.updateMany.mock.calls[0][0].where).toEqual({
      tenantId: 't-1', pendingPrivateKeyPem: privateKeyPem,
    });
  });

  it('sends a cleared invoice again only while its cleared version is missing', async () => {
    const { xml } = await issue({ invoiceSubType: 'STANDARD', buyer });
    const cleared = { invoiceSubType: 'STANDARD', status: 'CLEARED', xmlContent: xml };
    zatcaAnswers([503, null]);
    await setup({ stored: stored({ ...cleared, clearedXml: '<Invoice/>' }) }).service.submitToZatca('t-1', 'z-1');
    expect(requests).toHaveLength(0);
    const { prisma, service } = setup({ stored: stored({ ...cleared, clearedXml: null }) });
    await expect(service.submitToZatca('t-1', 'z-1')).rejects.toMatchObject({ status: 502 });
    expect(requests).toHaveLength(1);
    expect(prisma.zatcaInvoice.updateMany).not.toHaveBeenCalled();
  });

  it('stores a failed attempt and tells the user to submit again', async () => {
    const { xml } = await issue();
    const { prisma, service } = setup({ stored: stored({ xmlContent: xml }) });
    zatcaAnswers([503, null]);
    await expect(service.submitToZatca('t-1', 'z-1')).rejects.toMatchObject({ status: 502 });
    expect(prisma.zatcaInvoice.updateMany.mock.calls[0][0]).toMatchObject({
      where: { status: 'PENDING', clearedXml: null },
      data: { status: 'PENDING' },
    });
  });

  it('does not send an invoice that is decided or for another environment', async () => {
    zatcaAnswers([200, {}]);
    await expect(
      setup({ stored: stored({ environment: 'PRODUCTION' }) }).service.submitToZatca('t-1', 'z-1'),
    ).rejects.toThrow();
    const decided = stored({ status: 'REPORTED' });
    expect(await setup({ stored: decided }).service.submitToZatca('t-1', 'z-1')).toBe(decided);
    expect(requests).toHaveLength(0);
  });
});
