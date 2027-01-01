import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';

// The real types of the package. Do not replace them with `any`: wrong arguments and
// properties called as methods then only fail at runtime, some after ZATCA has answered.
type Sdk = typeof import('fatoority');
type ChainPosition = import('fatoority').ChainPosition;
type FinalizedInvoice = import('fatoority').FinalizedInvoice;
type FatooraError = import('fatoority').FatooraError;
type InvoiceTypeKind = import('fatoority').InvoiceTypeKind;
type IssuanceReport = import('fatoority').IssuanceReport;
type ValidationResponse = import('fatoority').ValidationResponse;

export type ZatcaEnvString = 'NON_PRODUCTION' | 'SIMULATION' | 'PRODUCTION';
export type ZatcaSubTypeString = 'SIMPLIFIED' | 'STANDARD';

export interface CsrGenerationParams {
  commonName: string;
  serialNumber: string;
  organizationIdentifier: string;
  organizationUnitName: string;
  organizationName: string;
  countryCode: string;
  invoiceType: string; // 1100 = both standard & simplified
  locationAddress: string;
  businessCategory: string;
  environment: ZatcaEnvString;
}

export interface ZatcaParty {
  name: string;
  vatNumber: string;
  crNumber?: string;
  countryCode: string;
  city: string;
  street: string;
  buildingNumber: string;
  postalCode: string;
  district: string;
}

export interface CsidCredentials {
  requestId: string;
  token: string;
  secret: string;
}

export interface InvoiceBuildParams {
  uuid: string;
  invoiceNumber: string;
  /** When the e-invoice is generated. ZATCA does not allow an earlier date here. */
  issueDatetime: Date;
  /** When the goods were supplied. Only a standard invoice states it. */
  supplyDate: Date;
  invoiceSubType: ZatcaSubTypeString;
  /** Counter and hash of the last invoice of this device. Counter 0: there is none. */
  lastCounter: number;
  lastHash: string;
  seller: ZatcaParty;
  /** A standard invoice needs the whole party, a simplified one at most a name. */
  buyer?: ZatcaParty | { name: string };
  lineItems: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    discountPct?: number;
  }>;
  taxPercent: number;
  /** Discount on the whole invoice, before VAT. */
  discountAmount?: number;
  /** The total that the ERP booked. Signing another amount is refused. */
  expectedTotal: number;
  certificatePem: string;
  privateKeyPem: string;
}

export interface IssuedInvoice {
  xml: string;
  invoiceHash: string;
  qrCode: string;
  invoiceCounter: number;
  validationReport: IssuanceReport;
}

export interface SubmitInvoiceParams {
  environment: ZatcaEnvString;
  invoiceSubType: ZatcaSubTypeString;
  signedXml: string;
  csidToken: string;
  csidSecret: string;
}

export interface SubmitInvoiceResult {
  /** PENDING: ZATCA did not clearly decide, or nothing arrived. See `error`. */
  status: 'PENDING' | 'REPORTED' | 'CLEARED' | 'REJECTED';
  outcome: string | null;
  httpStatus: number | null;
  reportingStatus: string | null;
  clearanceStatus: string | null;
  validationResults: unknown;
  /** The invoice to give the buyer, with ZATCA's stamp and its own QR code. */
  clearedXml: string | null;
  clearedQrCode: string | null;
  /** What ZATCA returned as the cleared invoice, in Base64, if it is not usable. */
  unusableClearedInvoice: string | null;
  error: string | null;
  /** Whether to send the same signed XML again later. */
  sendAgain: boolean;
}

// Keep native dynamic import() intact under TypeScript CommonJS compilation
const loadEsmModule = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<Sdk>;

/** A number of the ERP as the decimal text that the SDK takes, without float noise. */
function decimal(value: number, places = 6): string {
  if (!Number.isFinite(value)) {
    throw new BadRequestException(`Not a valid amount: ${value}`);
  }
  const text = value.toFixed(places);
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}

/** The reason of a discount. What a reader of the invoice sees must be in Arabic. */
const DISCOUNT = 'خصم';

/** The date in Riyadh, which is three hours ahead of UTC all year. */
function riyadhDate(time: Date): string {
  return new Date(time.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
}

@Injectable()
export class FatooritySdkService {
  private sdkPromise: Promise<Sdk> | null = null;

  async getSdk(): Promise<Sdk> {
    if (!this.sdkPromise) {
      this.sdkPromise = loadEsmModule('fatoority');
    }
    return this.sdkPromise;
  }

  private resolveEnvironment(sdk: Sdk, environment: ZatcaEnvString) {
    switch (environment) {
      case 'PRODUCTION':
        return sdk.Environment.Production;
      case 'SIMULATION':
        return sdk.Environment.Simulation;
      case 'NON_PRODUCTION':
        return sdk.Environment.NonProduction;
      default:
        throw new BadRequestException(`Unknown ZATCA environment: ${environment}`);
    }
  }

  private createClient(sdk: Sdk, environment: ZatcaEnvString) {
    return new sdk.ZatcaClient(sdk.Config.create(this.resolveEnvironment(sdk, environment)));
  }

  /** The message of an error, with the reason that ZATCA gave, such as an invalid OTP. */
  private describe(error: FatooraError): string {
    const { body } = error.details;
    let answer: any;
    try {
      answer = typeof body === 'string' ? JSON.parse(body) : null;
    } catch {
      answer = null; // for example a page of a gateway
    }
    const errors = answer?.errors ?? answer?.validationResults?.errorMessages;
    const reasons = (Array.isArray(errors) ? errors : [answer])
      .map((item: any) => item?.message)
      .filter((message: unknown) => typeof message === 'string');
    return [error.message, ...reasons].join(': ');
  }

  /** Turn an error of the SDK into an HTTP error with a message for the user. */
  private toHttpException(sdk: Sdk, error: unknown): unknown {
    if (error instanceof sdk.IssuanceValidationError) {
      const errors = error.findings.filter((finding) => finding.severity === 'Error');
      return new UnprocessableEntityException(
        `ZATCA validation failed: ${errors.map((f) => `${f.code}: ${f.message}`).join('; ')}`,
      );
    }
    if (!(error instanceof sdk.FatooraError)) return error;
    const fromRequest =
      error.httpStatus !== null ||
      error instanceof sdk.NetworkError ||
      error instanceof sdk.ApiError ||
      error instanceof sdk.UnauthorizedError;
    return fromRequest
      ? new BadGatewayException(`ZATCA request failed: ${this.describe(error)}`)
      : new UnprocessableEntityException(error.message);
  }

  async generateCsrAndKey(params: CsrGenerationParams): Promise<{
    privateKeyPem: string;
    csrPem: string;
  }> {
    const sdk = await this.getSdk();
    try {
      const key = sdk.SigningKey.generate();
      const csr = sdk.CsrProperties.create(
        params.commonName,
        params.serialNumber,
        params.organizationIdentifier,
        params.organizationUnitName,
        params.organizationName,
        params.countryCode,
        params.invoiceType,
        params.locationAddress,
        params.businessCategory,
      ).build(key, this.resolveEnvironment(sdk, params.environment));
      return { privateKeyPem: key.toPem(), csrPem: csr.toPem() };
    } catch (error) {
      throw this.toHttpException(sdk, error);
    }
  }

  async requestComplianceCsid(
    environment: ZatcaEnvString,
    csrPem: string,
    otp: string,
  ): Promise<CsidCredentials> {
    const sdk = await this.getSdk();
    try {
      const csid = await this.createClient(sdk, environment).requestComplianceCsid(
        sdk.Csr.fromPem(csrPem),
        otp,
      );
      if (csid.requestId === null) {
        throw new BadGatewayException('ZATCA returned no compliance request ID.');
      }
      return {
        requestId: csid.requestId,
        token: csid.binarySecurityToken,
        secret: csid.secret,
      };
    } catch (error) {
      throw this.toHttpException(sdk, error);
    }
  }

  /**
   * Exchange compliance credentials for production credentials. ZATCA first wants one sample
   * of every document that the certificate allows: an invoice, a credit note and a debit note,
   * each standard, simplified or both. The samples are not real invoices.
   */
  async requestProductionCsid(
    environment: ZatcaEnvString,
    compliance: CsidCredentials,
    privateKeyPem: string,
    seller: ZatcaParty,
  ): Promise<CsidCredentials & { certificatePem: string }> {
    const sdk = await this.getSdk();
    try {
      const credentials = sdk.ComplianceCsid.create(
        this.resolveEnvironment(sdk, environment),
        compliance.requestId,
        compliance.token,
        compliance.secret,
      );
      const client = this.createClient(sdk, environment);
      const key = sdk.SigningKey.fromPem(privateKeyPem);
      const certificate = credentials.certificate();
      const subTypes: ZatcaSubTypeString[] = [];
      if (certificate.permitsStandardInvoices) subTypes.push('STANDARD');
      if (certificate.permitsSimplifiedInvoices) subTypes.push('SIMPLIFIED');
      const kinds = [
        sdk.InvoiceTypeKind.Tax,
        sdk.InvoiceTypeKind.CreditNote,
        sdk.InvoiceTypeKind.DebitNote,
      ];

      const signer = sdk.InvoiceSigner.create(certificate, key);
      let position = sdk.ChainPosition.first();
      for (const subType of subTypes) {
        for (const kind of kinds) {
          const signed = signer.sign(this.buildSample(sdk, kind, subType, seller, position));
          signed.validateForIssuance(position);
          const response = await client.checkInvoiceCompliance(signed, credentials);
          if (response.outcome !== sdk.InvoiceOutcome.Accepted) {
            const errors = response.validationResults().errors();
            throw new BadGatewayException(
              `ZATCA refused the ${subType.toLowerCase()} ${kind.value} compliance sample: ` +
                errors.map((m) => `${m.code}: ${m.message}`).join('; '),
            );
          }
          position = sdk.ChainPosition.afterInvoice(signed);
        }
      }

      const csid = await client.requestProductionCsid(credentials);
      const certificatePem = csid.certificate().toPem();
      try {
        sdk.InvoiceSigner.fromPem(certificatePem, privateKeyPem);
      } catch (error) {
        if (environment !== 'NON_PRODUCTION') throw error;
        throw new BadRequestException(
          'Onboarding works, but the ZATCA sandbox gives everyone the same sample certificate, ' +
            'which does not fit your key. Generate a CSR for SIMULATION to issue test invoices.',
        );
      }
      return {
        requestId: csid.requestId ?? '',
        token: csid.binarySecurityToken,
        secret: csid.secret,
        certificatePem,
      };
    } catch (error) {
      throw this.toHttpException(sdk, error);
    }
  }

  private address(sdk: Sdk, party: ZatcaParty) {
    return sdk.Address.create(
      party.countryCode,
      party.city,
      party.street,
      party.buildingNumber,
      party.postalCode,
      null,
      null,
      party.district,
    );
  }

  private buildSample(
    sdk: Sdk,
    kind: InvoiceTypeKind,
    subType: ZatcaSubTypeString,
    seller: ZatcaParty,
    position: ChainPosition,
  ): FinalizedInvoice {
    const type =
      subType === 'STANDARD' ? sdk.InvoiceSubType.Standard : sdk.InvoiceSubType.Simplified;
    const builder =
      kind === sdk.InvoiceTypeKind.Tax
        ? sdk.InvoiceBuilder.create(kind, type)
        : sdk.InvoiceBuilder.newWithReference(
            kind,
            type,
            sdk.OriginalInvoiceRef.create('SAMPLE-1'),
            'Compliance sample',
          );
    const now = new Date();
    builder.setId(`SAMPLE-${position.invoiceCounter}`);
    builder.setUuid(randomUUID());
    builder.setIssueDatetime(now);
    builder.setCurrency('SAR');
    builder.setChainPosition(position);
    builder.setSeller(
      seller.name,
      this.address(sdk, seller),
      seller.vatNumber,
      seller.crNumber ?? null,
      seller.crNumber ? 'CRN' : null,
    );
    if (subType === 'STANDARD') {
      builder.setDelivery(riyadhDate(now), null);
      builder.setBuyer('Sample Buyer', this.address(sdk, seller), '399999999800003');
    }
    builder.addPaymentMeans(sdk.PaymentMeans.create('10'));
    builder.addLineItem('Sample item', '1', 'PCE', '100', '15', sdk.VatCategory.Standard);
    return builder.build();
  }

  /**
   * Build, sign and strictly check an invoice. It only returns an invoice that passed, so a
   * failure leaves nothing to store and the next invoice takes the same place in the chain.
   */
  async issueInvoice(params: InvoiceBuildParams): Promise<IssuedInvoice> {
    const sdk = await this.getSdk();
    try {
      if (!(params.taxPercent > 0)) {
        throw new BadRequestException(
          'The sales invoice has 0% VAT. ZATCA wants a reason for that, which cannot be recorded yet.',
        );
      }
      const standard = params.invoiceSubType === 'STANDARD';
      const position =
        params.lastCounter === 0
          ? sdk.ChainPosition.first()
          : sdk.ChainPosition.after(BigInt(params.lastCounter), params.lastHash);

      const builder = sdk.InvoiceBuilder.create(
        sdk.InvoiceTypeKind.Tax,
        standard ? sdk.InvoiceSubType.Standard : sdk.InvoiceSubType.Simplified,
      );
      builder.setId(params.invoiceNumber);
      builder.setUuid(params.uuid);
      builder.setIssueDatetime(params.issueDatetime);
      builder.setCurrency('SAR');
      builder.setChainPosition(position);
      if (standard) builder.setDelivery(riyadhDate(params.supplyDate), null);
      builder.setSeller(
        params.seller.name,
        this.address(sdk, params.seller),
        params.seller.vatNumber,
        params.seller.crNumber ?? null,
        params.seller.crNumber ? 'CRN' : null,
      );
      if (params.buyer && 'vatNumber' in params.buyer) {
        builder.setBuyer(
          params.buyer.name,
          this.address(sdk, params.buyer),
          params.buyer.vatNumber,
          params.buyer.crNumber ?? null,
          params.buyer.crNumber ? 'CRN' : null,
        );
      } else if (standard) {
        throw new BadRequestException('A standard invoice needs the VAT number and address of the buyer.');
      } else if (params.buyer) {
        builder.setBuyerWithoutAddress(params.buyer.name);
      }
      builder.addPaymentMeans(sdk.PaymentMeans.create('10'));

      const rate = decimal(params.taxPercent);
      for (const item of params.lineItems) {
        const line = sdk.LineItemBuilder.create();
        line.setItemName(item.name);
        line.setInvoicedQuantity(decimal(item.quantity));
        line.setInvoicedQuantityUnitCode('PCE');
        line.setItemNetPrice(decimal(item.unitPrice));
        line.setVatCategory(sdk.VatCategory.Standard);
        line.setVatRate(rate);
        const discount = item.quantity * item.unitPrice * ((item.discountPct ?? 0) / 100);
        if (Number(decimal(discount, 2)) !== 0) {
          line.addAllowance(sdk.Adjustment.amount(decimal(discount, 2)).withReason(DISCOUNT));
        }
        builder.addItem(line.build());
      }
      if (params.discountAmount) {
        builder.addAllowance(
          sdk.Adjustment.amount(decimal(params.discountAmount, 2)).withReason(DISCOUNT),
          sdk.VatCategory.Standard,
          rate,
          sdk.TaxExemption.create(),
        );
      }

      const invoice = builder.build();
      const payable = Number(invoice.totals().payableAmount);
      // The ERP does not round its lines, so allow a halala for each line and one for the VAT.
      if (Math.abs(payable - params.expectedTotal) > 0.01 * (params.lineItems.length + 1)) {
        throw new UnprocessableEntityException(
          `The e-invoice total would be ${payable.toFixed(2)}, but the sales invoice says ` +
            `${params.expectedTotal.toFixed(2)}. ` +
            (params.discountAmount
              ? 'ZATCA takes VAT on the amount after the invoice discount; the sales invoice took it before.'
              : 'Correct the sales invoice first.'),
        );
      }

      const signed = sdk.InvoiceSigner.fromPem(params.certificatePem, params.privateKeyPem).sign(
        invoice,
      );
      const validated = signed.validateForIssuance(position);
      return {
        xml: signed.xml,
        invoiceHash: signed.invoiceHash,
        qrCode: signed.qrCode,
        invoiceCounter: Number(position.invoiceCounter),
        validationReport: validated.report(),
      };
    } catch (error) {
      throw this.toHttpException(sdk, error);
    }
  }

  /** Check a stored invoice again, as of the time when it was issued. */
  async validateStoredInvoice(
    xml: string,
    previousHash: string,
    issuedAt: Date,
  ): Promise<IssuanceReport> {
    const sdk = await this.getSdk();
    try {
      const invoice = sdk.SignedInvoice.fromXml(xml);
      const counter = invoice.data().invoiceCounter;
      const position =
        counter <= 1n
          ? sdk.ChainPosition.first()
          : sdk.ChainPosition.after(counter - 1n, previousHash);
      return invoice.validateForIssuance(position, { evaluatedAt: issuedAt }).report();
    } catch (error) {
      if (error instanceof sdk.IssuanceValidationError) return error.report;
      throw this.toHttpException(sdk, error);
    }
  }

  /**
   * Send a stored invoice. An answer of ZATCA and a failed request both give a result, so that
   * the caller can store it. Only an invoice or credentials that cannot be read throw.
   */
  async submitSignedInvoice(params: SubmitInvoiceParams): Promise<SubmitInvoiceResult> {
    const sdk = await this.getSdk();
    let client, invoice, credentials;
    try {
      client = this.createClient(sdk, params.environment);
      invoice = sdk.SignedInvoice.fromXml(params.signedXml);
      credentials = sdk.ProductionCsid.create(
        this.resolveEnvironment(sdk, params.environment),
        null,
        params.csidToken,
        params.csidSecret,
      );
    } catch (error) {
      throw this.toHttpException(sdk, error);
    }

    let response: ValidationResponse;
    let cleared = params.invoiceSubType === 'STANDARD';
    try {
      if (cleared) {
        try {
          response = await client.clearStandardInvoice(invoice, credentials);
        } catch (error) {
          if (!(error instanceof sdk.ClearanceDisabledError)) throw error;
          cleared = false;
          response = await client.reportStandardInvoice(invoice, credentials);
        }
      } else {
        response = await client.reportSimplifiedInvoice(invoice, credentials);
      }
    } catch (error) {
      if (!(error instanceof sdk.FatooraError)) throw error;
      return this.failedSubmission(sdk, error);
    }

    const results = response.validationResults();
    const messages = (items: ReturnType<typeof results.errors>) =>
      items.map(({ code, category, message }) => ({ code, category, message }));
    const result: SubmitInvoiceResult = {
      status: 'PENDING',
      outcome: response.outcome.value,
      httpStatus: response.httpStatus,
      reportingStatus: response.reportingStatusRaw,
      clearanceStatus: response.clearanceStatusRaw,
      validationResults: {
        status: results.statusRaw,
        infoMessages: messages(results.infos()),
        warningMessages: messages(results.warnings()),
        errorMessages: messages(results.errors()),
      },
      clearedXml: null,
      clearedQrCode: null,
      unusableClearedInvoice: null,
      error: null,
      sendAgain: response.shouldResendToConfirm,
    };

    switch (response.outcome) {
      case sdk.InvoiceOutcome.Accepted:
      case sdk.InvoiceOutcome.Duplicate: // ZATCA already has it
        result.status = cleared ? 'CLEARED' : 'REPORTED';
        break;
      case sdk.InvoiceOutcome.Rejected:
        result.status = 'REJECTED';
        break;
      default:
        result.error = 'ZATCA answered, but did not clearly say what it decided.';
    }
    if (result.status === 'CLEARED') {
      try {
        // Also checks that ZATCA returned this invoice and not another one.
        const match = response.matchClearedInvoice(invoice);
        result.clearedXml = match?.xml ?? null;
        result.clearedQrCode = match?.qrCode ?? null;
        if (!match) result.error = 'ZATCA cleared the invoice, but did not return it.';
      } catch (error) {
        // ZATCA has cleared the invoice: keep the status.
        if (!(error instanceof sdk.FatooraError)) throw error;
        result.unusableClearedInvoice = response.clearedInvoiceBase64;
        result.error = `ZATCA cleared the invoice, but the returned one is not usable: ${error.message}`;
      }
    }
    return result;
  }

  private failedSubmission(sdk: Sdk, error: FatooraError): SubmitInvoiceResult {
    const body = error.details.response as Record<string, any> | null | undefined;
    return {
      // A rejection with HTTP 400 arrives as an error. Anything else is not a decision.
      status: error.outcome === sdk.InvoiceOutcome.Rejected ? 'REJECTED' : 'PENDING',
      outcome: error.outcome?.value ?? null,
      httpStatus: error.httpStatus,
      reportingStatus: body?.reportingStatus ?? null,
      clearanceStatus: body?.clearanceStatus ?? null,
      validationResults: body?.validationResults ?? null,
      clearedXml: null,
      clearedQrCode: null,
      unusableClearedInvoice: null,
      error: this.describe(error),
      sendAgain: error.shouldResendToConfirm || error.isTransient,
    };
  }
}
