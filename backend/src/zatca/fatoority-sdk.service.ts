import { Injectable, BadRequestException } from '@nestjs/common';

export type ZatcaEnvString = 'NON_PRODUCTION' | 'SIMULATION' | 'PRODUCTION';
export type ZatcaSubTypeString = 'SIMPLIFIED' | 'STANDARD';

export interface CsrGenerationParams {
  commonName: string;
  serialNumber: string;
  organizationIdentifier: string;
  organizationUnitName: string;
  organizationName: string;
  countryCode?: string;
  invoiceType?: string; // 1100 = both standard & simplified
  locationAddress: string;
  businessCategory: string;
  environment?: ZatcaEnvString;
}

export interface InvoiceBuildParams {
  uuid: string;
  invoiceNumber: string;
  issueDatetime: Date;
  currency?: string;
  invoiceSubType: ZatcaSubTypeString;
  invoiceCounter: number;
  previousHash: string;
  seller: {
    name: string;
    vatNumber: string;
    crNumber: string;
    countryCode: string;
    city: string;
    street: string;
    buildingNumber: string;
    postalCode: string;
    district: string;
    plotIdentification?: string;
  };
  buyer?: {
    name: string;
    vatNumber?: string;
    crNumber?: string;
    countryCode?: string;
    city?: string;
    street?: string;
    buildingNumber?: string;
    postalCode?: string;
    district?: string;
  };
  lineItems: Array<{
    name: string;
    quantity: number;
    unitCode?: string;
    unitPrice: number;
    taxPercent: number;
  }>;
  paymentMeansCode?: string;
  certificatePem?: string | null;
  privateKeyPem?: string | null;
  evaluatedAt?: Date;
}

export interface BuiltInvoiceResult {
  xml: string;
  invoiceHash: string;
  qrCode: string;
  isSigned: boolean;
  validationReport: any;
  totals: {
    lineExtensionAmount: string;
    taxExclusiveAmount: string;
    taxInclusiveAmount: string;
    taxAmount: string;
    payableAmount: string;
  };
}

export interface SubmitInvoiceParams {
  environment: ZatcaEnvString;
  invoiceSubType: ZatcaSubTypeString;
  signedXml: string;
  csidToken: string;
  csidSecret: string;
  isProductionCsid: boolean;
  acceptLanguage?: 'en' | 'ar';
}

export interface SubmitInvoiceResult {
  status: 'REPORTED' | 'CLEARED' | 'REJECTED';
  reportingStatus: string | null;
  clearanceStatus: string | null;
  clearedXml: string | null;
  validationResults: {
    status: string | null;
    infoMessages: Array<{ code: string | null; category: string | null; message: string | null }>;
    warningMessages: Array<{ code: string | null; category: string | null; message: string | null }>;
    errorMessages: Array<{ code: string | null; category: string | null; message: string | null }>;
  };
  httpStatus: number;
  rawOutcome: string;
}

// Keep native dynamic import() intact under TypeScript CommonJS compilation
const loadEsmModule = new Function('specifier', 'return import(specifier)') as (
  specifier: string,
) => Promise<any>;

@Injectable()
export class FatooritySdkService {
  private sdkPromise: Promise<any> | null = null;

  async getSdk(): Promise<any> {
    if (!this.sdkPromise) {
      this.sdkPromise = loadEsmModule('fatoority');
    }
    return this.sdkPromise;
  }

  private resolveEnvironment(sdk: any, envStr?: ZatcaEnvString) {
    switch (envStr) {
      case 'PRODUCTION':
        return sdk.Environment.Production;
      case 'SIMULATION':
        return sdk.Environment.Simulation;
      case 'NON_PRODUCTION':
      default:
        return sdk.Environment.NonProduction;
    }
  }

  private resolveVatCategory(sdk: any, taxPercent: number) {
    if (taxPercent > 0) return sdk.VatCategory.Standard;
    return sdk.VatCategory.Zero;
  }

  private buildChainPosition(sdk: any, invoiceCounter: number, previousHash: string) {
    if (invoiceCounter <= 1) {
      return sdk.ChainPosition.first();
    }
    return sdk.ChainPosition.after(BigInt(invoiceCounter - 1), previousHash);
  }

  private serializeValidationResults(res: any) {
    const mapMsg = (m: any) => ({
      code: m?.code ?? null,
      category: m?.category ?? null,
      message: m?.message ?? null,
    });
    const vr = res?.validationResults?.();
    if (!vr) {
      return {
        status: null,
        infoMessages: [],
        warningMessages: [],
        errorMessages: [],
      };
    }
    return {
      status: vr.statusRaw ?? null,
      infoMessages: (vr.infos?.() || []).map(mapMsg),
      warningMessages: (vr.warnings?.() || []).map(mapMsg),
      errorMessages: (vr.errors?.() || []).map(mapMsg),
    };
  }

  async generateCsrAndKey(params: CsrGenerationParams): Promise<{
    privateKeyPem: string;
    csrPem: string;
  }> {
    const sdk = await this.getSdk();
    const key = sdk.SigningKey.generate();
    const env = this.resolveEnvironment(sdk, params.environment);

    const propertiesText = [
      `csr.common.name=${params.commonName}`,
      `csr.serial.number=${params.serialNumber}`,
      `csr.organization.identifier=${params.organizationIdentifier}`,
      `csr.organization.unit.name=${params.organizationUnitName}`,
      `csr.organization.name=${params.organizationName}`,
      `csr.country.name=${params.countryCode || 'SA'}`,
      `csr.invoice.type=${params.invoiceType || '1100'}`,
      `csr.location.address=${params.locationAddress}`,
      `csr.industry.business.category=${params.businessCategory}`,
    ].join('\n');

    const props = sdk.CsrProperties.fromStr(propertiesText);
    const csr = props.build(key, env);

    return {
      privateKeyPem: key.toPem(),
      csrPem: csr.toPem(),
    };
  }

  async requestComplianceCsid(
    environment: ZatcaEnvString,
    csrPem: string,
    otp: string,
  ): Promise<{
    token: string;
    secret: string;
    requestId: string;
    certificatePem: string;
  }> {
    const sdk = await this.getSdk();
    const env = this.resolveEnvironment(sdk, environment);
    const csr = sdk.Csr.fromPem(csrPem);
    const client = new sdk.ZatcaClient(sdk.Config.create(env));
    const csid = await client.requestComplianceCsid(csr, otp);
    return {
      token: csid.binarySecurityToken,
      secret: csid.secret,
      requestId: String(csid.requestId),
      certificatePem: csid.certificate().toPem(),
    };
  }

  async requestProductionCsid(
    environment: ZatcaEnvString,
    compliance: {
      requestId: string;
      token: string;
      secret: string;
    },
  ): Promise<{
    token: string;
    secret: string;
    requestId: string;
    certificatePem: string;
  }> {
    const sdk = await this.getSdk();
    const env = this.resolveEnvironment(sdk, environment);
    const complianceCsid = sdk.ComplianceCsid.create(
      env,
      BigInt(compliance.requestId),
      compliance.token,
      compliance.secret,
    );
    const client = new sdk.ZatcaClient(sdk.Config.create(env));
    const prodCsid = await client.requestProductionCsid(complianceCsid);
    return {
      token: prodCsid.binarySecurityToken,
      secret: prodCsid.secret,
      requestId: String(prodCsid.requestId),
      certificatePem: prodCsid.certificate().toPem(),
    };
  }

  async buildAndSignInvoice(params: InvoiceBuildParams): Promise<BuiltInvoiceResult> {
    const sdk = await this.getSdk();
    const subType =
      params.invoiceSubType === 'STANDARD'
        ? sdk.InvoiceSubType.Standard
        : sdk.InvoiceSubType.Simplified;
    const position = this.buildChainPosition(sdk, params.invoiceCounter, params.previousHash);

    const builder = sdk.InvoiceBuilder.create(sdk.InvoiceTypeKind.Tax, subType);
    builder.setId(params.invoiceNumber);
    builder.setUuid(params.uuid);
    builder.setIssueDatetime(params.issueDatetime);
    builder.setCurrency(params.currency || 'SAR');
    builder.setChainPosition(position);

    const sellerAddress = sdk.Address.create(
      params.seller.countryCode || 'SA',
      params.seller.city || 'Riyadh',
      params.seller.street || 'N/A',
      params.seller.buildingNumber || '0000',
      params.seller.postalCode || '00000',
      null,
      params.seller.plotIdentification || null,
      params.seller.district || 'N/A',
    );
    builder.setSeller(
      params.seller.name,
      sellerAddress,
      params.seller.vatNumber,
      params.seller.crNumber,
      'CRN',
    );

    if (params.buyer?.name) {
      if (params.invoiceSubType === 'STANDARD') {
        const buyerAddress = sdk.Address.create(
          params.buyer.countryCode || 'SA',
          params.buyer.city || 'Riyadh',
          params.buyer.street || 'N/A',
          params.buyer.buildingNumber || '0000',
          params.buyer.postalCode || '00000',
          null,
          null,
          params.buyer.district || 'N/A',
        );
        builder.setBuyer(
          params.buyer.name,
          buyerAddress,
          params.buyer.vatNumber || null,
          params.buyer.crNumber || null,
          params.buyer.crNumber ? 'CRN' : null,
        );
      } else {
        builder.setBuyerWithoutAddress(params.buyer.name);
      }
    }

    builder.addPaymentMeans(sdk.PaymentMeans.create(params.paymentMeansCode || '10'));

    for (const item of params.lineItems) {
      const rate = Number.isFinite(item.taxPercent) ? item.taxPercent : 15;
      builder.addLineItem(
        item.name || 'Item',
        item.quantity.toFixed(2),
        item.unitCode || 'PCE',
        item.unitPrice.toFixed(2),
        String(rate),
        this.resolveVatCategory(sdk, rate),
      );
    }

    const invoice = builder.build();
    const t = invoice.totals();
    const totals = {
      lineExtensionAmount: String(t.lineExtension),
      taxExclusiveAmount: String(t.taxableAmount),
      taxInclusiveAmount: String(t.taxInclusive),
      taxAmount: String(t.taxAmount),
      payableAmount: String(t.payableAmount),
    };

    const hasKeys = Boolean(params.certificatePem && params.privateKeyPem);
    if (hasKeys) {
      const signer = sdk.InvoiceSigner.fromPem(
        params.certificatePem as string,
        params.privateKeyPem as string,
      );
      const signed = signer.sign(invoice);
      let validationReport: any;
      try {
        const validated = signed.validateForIssuance(
          position,
          params.evaluatedAt ? { evaluatedAt: params.evaluatedAt } : undefined,
        );
        validationReport = validated.report();
        return {
          xml: validated.invoice().xml,
          invoiceHash: signed.invoiceHash,
          qrCode: signed.qrCode,
          isSigned: true,
          validationReport,
          totals,
        };
      } catch (err: any) {
        // Still return signed artifacts plus the structured validation report when issuance checks flag issues
        const fallbackReport = sdk.Xml.validateZatca(signed.xml, {
          previousInvoiceHash: params.previousHash,
          evaluatedAt: params.evaluatedAt || params.issueDatetime,
        });
        return {
          xml: signed.xml,
          invoiceHash: signed.invoiceHash,
          qrCode: signed.qrCode,
          isSigned: true,
          validationReport: {
            ...fallbackReport,
            issuanceError: err?.message || 'Issuance validation failed',
          },
          totals,
        };
      }
    }

    const xml = invoice.xml;
    const invoiceHash = sdk.Xml.computeInvoiceHash(xml);
    const validationReport = sdk.Xml.validateZatca(xml, {
      previousInvoiceHash: params.previousHash,
      evaluatedAt: params.evaluatedAt || params.issueDatetime,
    });

    return {
      xml,
      invoiceHash,
      qrCode: '',
      isSigned: false,
      validationReport,
      totals,
    };
  }

  async validateInvoiceXml(
    xml: string,
    previousInvoiceHash?: string | null,
    evaluatedAt?: Date | string | null,
  ): Promise<any> {
    const sdk = await this.getSdk();
    return sdk.Xml.validateZatca(xml, {
      previousInvoiceHash: previousInvoiceHash ?? null,
      evaluatedAt: evaluatedAt ?? undefined,
    });
  }

  async submitSignedInvoice(params: SubmitInvoiceParams): Promise<SubmitInvoiceResult> {
    if (!params.csidToken || !params.csidSecret) {
      throw new BadRequestException(
        'ZATCA CSID credentials are not configured. Complete onboarding first.',
      );
    }

    const sdk = await this.getSdk();
    const env = this.resolveEnvironment(sdk, params.environment);
    const client = new sdk.ZatcaClient(sdk.Config.create(env));
    const invoice = sdk.SignedInvoice.fromXml(params.signedXml);
    const lang = params.acceptLanguage || 'en';

    let response: any;
    if (!params.isProductionCsid) {
      const compliance = sdk.ComplianceCsid.create(
        env,
        null,
        params.csidToken,
        params.csidSecret,
      );
      response = await client.checkInvoiceCompliance(invoice, compliance);
    } else {
      const production = sdk.ProductionCsid.create(
        env,
        null,
        params.csidToken,
        params.csidSecret,
      );
      if (params.invoiceSubType === 'STANDARD') {
        try {
          response = await client.clearStandardInvoice(invoice, production, 'en');
        } catch (err: any) {
          if (err?.name === 'ClearanceDisabledError') {
            response = await client.reportStandardInvoice(invoice, production, lang);
          } else {
            throw err;
          }
        }
      } else {
        response = await client.reportSimplifiedInvoice(invoice, production, lang);
      }
    }

    const reportingStatus = response.reportingStatusRaw ?? null;
    const clearanceStatus = response.clearanceStatusRaw ?? null;
    const clearedXml = response.clearedInvoiceXml?.() ?? null;
    const validationResults = this.serializeValidationResults(response);

    let status: 'REPORTED' | 'CLEARED' | 'REJECTED' = 'REJECTED';
    if (clearanceStatus === 'CLEARED') {
      status = 'CLEARED';
    } else if (reportingStatus === 'REPORTED') {
      status = 'REPORTED';
    } else if (response.outcome === sdk.InvoiceOutcome.Accepted) {
      status = params.invoiceSubType === 'STANDARD' && clearedXml ? 'CLEARED' : 'REPORTED';
    }

    return {
      status,
      reportingStatus,
      clearanceStatus,
      clearedXml,
      validationResults,
      httpStatus: response.httpStatus ?? 0,
      rawOutcome: String(response.outcome?.constructor?.name || 'Unknown'),
    };
  }
}
