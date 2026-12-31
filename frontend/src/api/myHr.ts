import api from './client';

export interface MyPayslip {
  id: string;
  employeeId: string;
  run?: { id: string; status: string; periodFrom: string; periodTo: string };
  basicSalary?: number;
  grossPay?: number;
  netPay?: number;
  totalDeductions?: number;
  createdAt: string;
}

export interface MyAttendance {
  id: string;
  employeeId: string;
  attendanceDate: string;
  checkIn?: string;
  checkOut?: string;
  hours: number;
  source: string;
}

export interface MyLeave {
  id: string;
  employeeId: string;
  type: string;
  startDate: string;
  endDate: string;
  status: string;
  reason?: string;
  createdAt: string;
}

export interface MyExpense {
  id: string;
  expenseNumber: string;
  description: string;
  totalAmount: number;
  status: string;
  expenseDate: string;
}

export const myHrApi = {
  getPayslips: async () => {
    const res = await api.get('/hr/my/payslips');
    return res.data as { payrollItems: any[]; payrollLines: MyPayslip[] };
  },
  getAttendance: async (month?: string) => {
    const params = month ? { month } : {};
    const res = await api.get('/hr/my/attendance', { params });
    return res.data as MyAttendance[];
  },
  getLeaves: async () => {
    const res = await api.get('/hr/my/leaves');
    return res.data as MyLeave[];
  },
  submitLeave: async (data: { leaveType: string; startDate: string; endDate: string; reason?: string }) => {
    const res = await api.post('/hr/my/leaves', data);
    return res.data as MyLeave;
  },
  getExpenses: async () => {
    const res = await api.get('/hr/my/expenses');
    return res.data as MyExpense[];
  },
  submitExpense: async (data: { description: string; amount: number; categoryId: string; expenseDate: string; paymentMethod?: string }) => {
    const res = await api.post('/hr/my/expenses', data);
    return res.data as MyExpense;
  },
};
