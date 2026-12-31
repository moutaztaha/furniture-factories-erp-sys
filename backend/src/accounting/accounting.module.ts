import { Module } from '@nestjs/common';
import { AccountingController } from './accounting.controller';
import { AccountingService } from './accounting.service';
import { GlSettingsService } from './gl-settings.service';
import { ProductionAccountingService } from './production-accounting.service';
import { CoaSeedService } from './coa-seed.service';
import { AccountingReportsService } from './accounting-reports.service';
import { AccountingPeriodsService } from './accounting-periods.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [AccountingController],
  providers: [
    AccountingService,
    GlSettingsService,
    ProductionAccountingService,
    CoaSeedService,
    AccountingReportsService,
    AccountingPeriodsService,
  ],
  exports: [
    AccountingService,
    GlSettingsService,
    ProductionAccountingService,
    CoaSeedService,
    AccountingReportsService,
    AccountingPeriodsService,
  ],
})
export class AccountingModule {}
