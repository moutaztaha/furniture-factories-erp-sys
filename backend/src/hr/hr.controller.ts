import {
  Controller, Get, Post, Put, Body, Param, Query, Res,
  UseGuards, UseInterceptors, UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { HrService } from './hr.service';
import { PayrollEngineService } from './payroll-engine.service';
import { AttendanceImportService } from './attendance-import.service';
import { WpsService } from './wps.service';
import { LoanService } from './loan.service';
import { PayslipService } from './payslip.service';
import {
  CreateEmployeeDto, UpdateEmployeeDto, CreateAttendanceDto,
  CreatePayrollRunDto, GeneratePayrollDto, PayRunDto,
  UpsertSalaryStructureDto, CreateLoanDto,
} from './hr.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Controller('hr')
export class HrController {
  constructor(
    private readonly hrService: HrService,
    private readonly payrollEngine: PayrollEngineService,
    private readonly attendanceImport: AttendanceImportService,
    private readonly wpsService: WpsService,
    private readonly loanService: LoanService,
    private readonly payslipService: PayslipService,
  ) {}

  // --------------------------------------------------------------------------
  // Employees
  // --------------------------------------------------------------------------

  @Get('employees')
  findAllEmployees(@CurrentUser() user: any) {
    return this.hrService.findAllEmployees(user.tenantId);
  }

  @Post('employees')
  createEmployee(@CurrentUser() user: any, @Body() dto: CreateEmployeeDto) {
    return this.hrService.createEmployee(user.tenantId, dto);
  }

  @Put('employees/:id')
  updateEmployee(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
    return this.hrService.updateEmployee(user.tenantId, id, dto);
  }

  // --------------------------------------------------------------------------
  // Salary Structure
  // --------------------------------------------------------------------------

  @Get('salary-structures/:employeeId')
  getSalaryStructure(@CurrentUser() user: any, @Param('employeeId') employeeId: string) {
    return this.hrService.getSalaryStructure(user.tenantId, employeeId);
  }

  @Put('salary-structures/:employeeId')
  upsertSalaryStructure(
    @CurrentUser() user: any,
    @Param('employeeId') employeeId: string,
    @Body() dto: UpsertSalaryStructureDto,
  ) {
    return this.hrService.upsertSalaryStructure(user.tenantId, employeeId, dto);
  }

  // --------------------------------------------------------------------------
  // Attendance
  // --------------------------------------------------------------------------

  @Get('attendance')
  getAttendance(@Query('employeeId') employeeId: string, @Query('month') month: string) {
    return this.hrService.getAttendance(employeeId, month);
  }

  @Post('attendance')
  logAttendance(@CurrentUser() user: any, @Body() dto: CreateAttendanceDto) {
    return this.hrService.logAttendance(user.tenantId, dto);
  }

  @Post('attendance/import')
  @UseInterceptors(FileInterceptor('file'))
  async importAttendance(
    @CurrentUser() user: any,
    @UploadedFile() file: Express.Multer.File,
    @Query('format') format?: string,
  ) {
    if (!file) {
      return { error: 'No file uploaded' };
    }
    const content = file.buffer.toString('utf-8');
    return this.attendanceImport.importFromCsv(user.tenantId, content, format || 'zkteco-biotime');
  }

  // --------------------------------------------------------------------------
  // Payroll (legacy — kept for backward compat)
  // --------------------------------------------------------------------------

  @Get('payroll')
  getPayrollRuns(@CurrentUser() user: any) {
    return this.hrService.getPayrollRuns(user.tenantId);
  }

  /** @deprecated Use POST /hr/payroll/generate instead */
  @Post('payroll')
  generatePayrollRunLegacy(@CurrentUser() user: any, @Body() dto: CreatePayrollRunDto) {
    return this.hrService.generatePayrollRun(user.tenantId, dto);
  }

  // --------------------------------------------------------------------------
  // Payroll V2 (new engine)
  // --------------------------------------------------------------------------

  @Post('payroll/generate')
  generatePayrollRun(@CurrentUser() user: any, @Body() dto: GeneratePayrollDto) {
    return this.payrollEngine.generateRun(user.tenantId, dto);
  }

  @Post('payroll/:id/post')
  postPayrollRun(@CurrentUser() user: any, @Param('id') id: string) {
    return this.payrollEngine.postRun(user.tenantId, id);
  }

  @Post('payroll/:id/pay')
  payPayrollRun(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: PayRunDto) {
    return this.payrollEngine.payRun(user.tenantId, id, dto.cashAccountId);
  }

  @Get('payroll/:id/wps')
  async downloadWps(@CurrentUser() user: any, @Param('id') id: string, @Res() res: Response) {
    const result = await this.wpsService.generateWpsFile(user.tenantId, id);

    if (result.errors.length > 0) {
      return res.status(400).json({ errors: result.errors });
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.csv);
  }

  @Get('payroll/:id/lines')
  async getPayrollLines(@CurrentUser() user: any, @Param('id') id: string) {
    return this.hrService.getPayrollLines(user.tenantId, id);
  }

  // --------------------------------------------------------------------------
  // Payslips
  // --------------------------------------------------------------------------

  @Get('payroll/:id/payslips/:employeeId')
  async getPayslip(
    @CurrentUser() user: any,
    @Param('id') runId: string,
    @Param('employeeId') employeeId: string,
    @Res() res: Response,
  ) {
    const pdf = await this.payslipService.generatePayslip(user.tenantId, runId, employeeId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="payslip_${employeeId}.pdf"`);
    res.send(pdf);
  }

  @Get('payroll/:id/payslips')
  async getBulkPayslips(
    @CurrentUser() user: any,
    @Param('id') runId: string,
    @Res() res: Response,
  ) {
    const zip = await this.payslipService.generateBulkPayslips(user.tenantId, runId);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="payslips_${runId.substring(0, 8)}.zip"`);
    res.send(zip);
  }

  // --------------------------------------------------------------------------
  // Loans
  // --------------------------------------------------------------------------

  @Get('loans')
  getLoans(@CurrentUser() user: any, @Query('employeeId') employeeId?: string) {
    return this.loanService.findAll(user.tenantId, employeeId);
  }

  @Post('loans')
  createLoan(@CurrentUser() user: any, @Body() dto: CreateLoanDto) {
    return this.loanService.create(user.tenantId, dto);
  }

  @Put('loans/:id')
  updateLoan(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: any) {
    return this.loanService.update(user.tenantId, id, dto);
  }
}
