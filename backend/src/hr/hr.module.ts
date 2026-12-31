import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { HrController } from './hr.controller';
import { MyHrController } from './my-hr.controller';
import { HrService } from './hr.service';
import { PayrollEngineService } from './payroll-engine.service';
import { AttendanceImportService } from './attendance-import.service';
import { WpsService } from './wps.service';
import { LoanService } from './loan.service';
import { PayslipService } from './payslip.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AccountingModule } from '../accounting/accounting.module';

@Module({
  imports: [
    PrismaModule,
    AccountingModule,
    MulterModule.register({ limits: { fileSize: 10 * 1024 * 1024 } }), // 10MB max
  ],
  controllers: [HrController, MyHrController],
  providers: [
    HrService,
    PayrollEngineService,
    AttendanceImportService,
    WpsService,
    LoanService,
    PayslipService,
  ],
  exports: [HrService, PayrollEngineService],
})
export class HrModule {}
