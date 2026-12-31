import api from './client';

export interface Employee {
  id: string;
  fullName: string;
  employeeCode?: string;
  department?: string;
  role?: string;
  baseSalary: number;
  taxRate: number;
  deductionsRate: number;
  isActive: boolean;
  // KSA fields
  nationalId?: string;
  nationality?: string;
  isSaudi?: boolean;
  joinDate?: string;
  exitDate?: string;
  payCycle?: string;
  bankName?: string;
  iban?: string;
  eosbBalance?: number;
  salaryStructure?: SalaryStructure;
}

export interface SalaryStructure {
  id: string;
  employeeId: string;
  basic: number;
  housing: number;
  transport: number;
  food: number;
  otherAllowances?: any;
  effectiveFrom?: string;
  effectiveTo?: string;
}

export interface Attendance {
  id: string;
  employeeId: string;
  attendanceDate: string;
  checkIn?: string;
  checkOut?: string;
  hours: number;
  source?: string;
}

export interface PayrollItem {
  id: string;
  employeeId: string;
  grossAmount: number;
  taxAmount: number;
  deductionsAmount: number;
  netAmount: number;
  earnings: number;
  deductions: number;
  employerCost: number;
  workedDays: number;
  absentDays: number;
  overtimeHours: number;
  employee?: Employee;
}

export interface PayrollLine {
  id: string;
  runId: string;
  employeeId: string;
  component: string;
  type: string;
  label: string;
  labelAr?: string;
  amount: number;
  notes?: string;
  employee?: { id: string; fullName: string; employeeCode?: string };
}

export interface PayrollRun {
  id: string;
  runDate: string;
  description?: string;
  status: string;
  periodFrom?: string;
  periodTo?: string;
  items: PayrollItem[];
  lines?: PayrollLine[];
}

export interface EmployeeLoan {
  id: string;
  employeeId: string;
  loanNumber: string;
  type: string;
  totalAmount: number;
  monthlyDeduction: number;
  outstandingBalance: number;
  startDate: string;
  endDate?: string;
  status: string;
  notes?: string;
  employee?: { id: string; fullName: string; employeeCode?: string };
}

export interface ImportResult {
  imported: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; reason: string }>;
}

export const hrApi = {
  // Employees
  getEmployees: async () => {
    const res = await api.get('/hr/employees');
    return res.data as Employee[];
  },
  createEmployee: async (data: Partial<Employee>) => {
    const res = await api.post('/hr/employees', data);
    return res.data as Employee;
  },
  updateEmployee: async (id: string, data: Partial<Employee>) => {
    const res = await api.put(`/hr/employees/${id}`, data);
    return res.data as Employee;
  },

  // Salary Structure
  getSalaryStructure: async (employeeId: string) => {
    const res = await api.get(`/hr/salary-structures/${employeeId}`);
    return res.data as SalaryStructure | null;
  },
  upsertSalaryStructure: async (employeeId: string, data: Partial<SalaryStructure>) => {
    const res = await api.put(`/hr/salary-structures/${employeeId}`, data);
    return res.data as SalaryStructure;
  },

  // Attendance
  getAttendance: async (employeeId: string, month: string) => {
    const res = await api.get('/hr/attendance', { params: { employeeId, month } });
    return res.data as Attendance[];
  },
  logAttendance: async (data: Partial<Attendance>) => {
    const res = await api.post('/hr/attendance', data);
    return res.data as Attendance;
  },
  importAttendance: async (file: File, format: string = 'zkteco-biotime') => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post(`/hr/attendance/import?format=${format}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data as ImportResult;
  },

  // Payroll
  getPayrollRuns: async () => {
    const res = await api.get('/hr/payroll');
    return res.data as PayrollRun[];
  },
  generatePayrollRun: async (data: { runDate: string; description?: string }) => {
    const res = await api.post('/hr/payroll', data);
    return res.data as PayrollRun;
  },
  generatePayrollRunV2: async (data: { from: string; to: string; description?: string; employeeIds?: string[] }) => {
    const res = await api.post('/hr/payroll/generate', data);
    return res.data as PayrollRun;
  },
  postPayrollRun: async (id: string) => {
    const res = await api.post(`/hr/payroll/${id}/post`);
    return res.data as PayrollRun;
  },
  payPayrollRun: async (id: string, cashAccountId: string) => {
    const res = await api.post(`/hr/payroll/${id}/pay`, { cashAccountId });
    return res.data as PayrollRun;
  },
  getPayrollLines: async (runId: string) => {
    const res = await api.get(`/hr/payroll/${runId}/lines`);
    return res.data as PayrollLine[];
  },
  downloadWps: async (runId: string) => {
    const res = await api.get(`/hr/payroll/${runId}/wps`, { responseType: 'blob' });
    return res;
  },
  downloadPayslip: async (runId: string, employeeId: string) => {
    const res = await api.get(`/hr/payroll/${runId}/payslips/${employeeId}`, { responseType: 'blob' });
    return res;
  },
  downloadAllPayslips: async (runId: string) => {
    const res = await api.get(`/hr/payroll/${runId}/payslips`, { responseType: 'blob' });
    return res;
  },

  // Loans
  getLoans: async (employeeId?: string) => {
    const params = employeeId ? { employeeId } : {};
    const res = await api.get('/hr/loans', { params });
    return res.data as EmployeeLoan[];
  },
  createLoan: async (data: { employeeId: string; type?: string; totalAmount: number; monthlyDeduction: number; startDate: string; endDate?: string; notes?: string }) => {
    const res = await api.post('/hr/loans', data);
    return res.data as EmployeeLoan;
  },
  updateLoan: async (id: string, data: Partial<EmployeeLoan>) => {
    const res = await api.put(`/hr/loans/${id}`, data);
    return res.data as EmployeeLoan;
  },
};
