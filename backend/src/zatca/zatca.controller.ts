import { Controller, Get, Post, Put, Param, Query, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZatcaService } from './zatca.service';
import { ZatcaEnvString, ZatcaSubTypeString } from './fatoority-sdk.service';

@UseGuards(JwtAuthGuard)
@Controller('zatca')
export class ZatcaController {
  constructor(private readonly zatca: ZatcaService) {}

  // Config
  @Get('config')
  getConfig(@CurrentUser() user: any) {
    return this.zatca.getConfig(user.tenantId);
  }

  @Put('config')
  upsertConfig(@CurrentUser() user: any, @Body() dto: any) {
    return this.zatca.upsertConfig(user.tenantId, dto);
  }

  // Phase 2 Onboarding
  @Post('onboard/csr')
  generateCsr(
    @CurrentUser() user: any,
    @Body()
    dto: {
      commonName?: string;
      serialNumber?: string;
      organizationUnitName?: string;
      locationAddress?: string;
      businessCategory?: string;
      invoiceType?: string;
      environment?: ZatcaEnvString;
    },
  ) {
    return this.zatca.generateCsr(user.tenantId, dto);
  }

  @Post('onboard/compliance')
  onboardCompliance(@CurrentUser() user: any, @Body() body: { otp: string }) {
    return this.zatca.onboardComplianceCsid(user.tenantId, body?.otp);
  }

  @Post('onboard/production')
  onboardProduction(@CurrentUser() user: any) {
    return this.zatca.onboardProductionCsid(user.tenantId);
  }

  // Generate UBL 2.1 ZATCA XML (signed when CSID certificate is configured)
  @Post('generate/:salesInvoiceId')
  generate(
    @CurrentUser() user: any,
    @Param('salesInvoiceId') salesInvoiceId: string,
    @Body() body?: { invoiceSubType?: ZatcaSubTypeString },
  ) {
    return this.zatca.generateForInvoice(user.tenantId, salesInvoiceId, body);
  }

  // Validate stored XML locally against ZATCA UBL schema + 257 business rules
  @Post('validate/:id')
  validate(@CurrentUser() user: any, @Param('id') id: string) {
    return this.zatca.validateInvoice(user.tenantId, id);
  }

  // Submit signed invoice to ZATCA Fatoora API (compliance / reporting / clearance)
  @Post('submit/:id')
  submit(@CurrentUser() user: any, @Param('id') id: string) {
    return this.zatca.submitToZatca(user.tenantId, id);
  }

  // List ZATCA invoices
  @Get('invoices')
  findAll(@CurrentUser() user: any, @Query('status') status?: string) {
    return this.zatca.findAll(user.tenantId, status);
  }

  // Get single ZATCA invoice
  @Get('invoices/:id')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.zatca.findOne(user.tenantId, id);
  }
}
