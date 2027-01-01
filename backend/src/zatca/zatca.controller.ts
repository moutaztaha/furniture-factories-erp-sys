import { Controller, Get, Post, Put, Param, Query, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZatcaService } from './zatca.service';
import {
  GenerateCsrDto,
  GenerateZatcaInvoiceDto,
  OnboardComplianceDto,
  UpsertZatcaConfigDto,
} from './zatca.dto';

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
  upsertConfig(@CurrentUser() user: any, @Body() dto: UpsertZatcaConfigDto) {
    return this.zatca.upsertConfig(user.tenantId, dto);
  }

  // Phase 2 Onboarding
  @Post('onboard/csr')
  generateCsr(@CurrentUser() user: any, @Body() dto: GenerateCsrDto) {
    return this.zatca.generateCsr(user.tenantId, dto);
  }

  @Post('onboard/compliance')
  onboardCompliance(@CurrentUser() user: any, @Body() dto: OnboardComplianceDto) {
    return this.zatca.onboardComplianceCsid(user.tenantId, dto.otp);
  }

  @Post('onboard/production')
  onboardProduction(@CurrentUser() user: any) {
    return this.zatca.onboardProductionCsid(user.tenantId);
  }

  // Issue a signed ZATCA e-invoice. Needs a Production CSID.
  @Post('generate/:salesInvoiceId')
  generate(
    @CurrentUser() user: any,
    @Param('salesInvoiceId') salesInvoiceId: string,
    @Body() dto: GenerateZatcaInvoiceDto,
  ) {
    return this.zatca.generateForInvoice(user.tenantId, salesInvoiceId, dto);
  }

  // Validate stored XML locally against ZATCA UBL schema + 257 business rules
  @Post('validate/:id')
  validate(@CurrentUser() user: any, @Param('id') id: string) {
    return this.zatca.validateInvoice(user.tenantId, id);
  }

  // Submit signed invoice to ZATCA Fatoora API (reporting / clearance)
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
