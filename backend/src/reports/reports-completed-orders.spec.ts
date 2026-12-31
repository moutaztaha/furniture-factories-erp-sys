import { ReportsService } from './reports.service';

describe('ReportsService - Completed Orders Delivery & Delay Analysis', () => {
  let service: ReportsService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      productionOrder: {
        findMany: jest.fn(),
      },
    };

    service = new ReportsService(mockPrisma as any);
  });

  it('should calculate delay days, delivery status, and KPIs accurately with isOriginalDueDate', async () => {
    // 3 orders:
    // Order 1: Due 2026-05-10, isOriginalDueDate: false (real due: 2026-05-12), Completed 2026-05-08 (4 days early -> delayDays: -4, EARLY)
    // Order 2: Due 2026-05-10, isOriginalDueDate: false (real due: 2026-05-12), Completed 2026-05-12 (same day -> delayDays: 0, ON_TIME)
    // Order 3: Due 2026-05-10, isOriginalDueDate: true (real due: 2026-05-10), Completed 2026-05-15 (5 days late -> delayDays: 5, DELAYED)
    const mockOrders = [
      {
        id: 'ord-1',
        orderNumber: 'WO-1001',
        clientName: 'Client A',
        priority: 'HIGH',
        orderDate: new Date('2026-05-01'),
        dueDate: new Date('2026-05-10'),
        isOriginalDueDate: false,
        completedAt: new Date('2026-05-08'),
        updatedAt: new Date('2026-05-08'),
        delayReason: null,
        delayDepartment: null,
        notes: null,
        _count: { items: 2 },
        items: [{ id: 'i1', quantity: 5 }, { id: 'i2', quantity: 3 }],
      },
      {
        id: 'ord-2',
        orderNumber: 'WO-1002',
        clientName: 'Client B',
        priority: 'MEDIUM',
        orderDate: new Date('2026-05-01'),
        dueDate: new Date('2026-05-10'),
        isOriginalDueDate: false, // real due date is 2026-05-12!
        completedAt: new Date('2026-05-12'), // completed on 2026-05-12 -> On Time!
        updatedAt: new Date('2026-05-12'),
        delayReason: null,
        delayDepartment: null,
        notes: null,
        _count: { items: 1 },
        items: [{ id: 'i3', quantity: 10 }],
      },
      {
        id: 'ord-3',
        orderNumber: 'WO-1003',
        clientName: 'Client C',
        priority: 'URGENT',
        orderDate: new Date('2026-05-01'),
        dueDate: new Date('2026-05-10'),
        isOriginalDueDate: true, // checked -> exact date 2026-05-10
        completedAt: new Date('2026-05-15'),
        updatedAt: new Date('2026-05-15'),
        delayReason: 'نقص مواد الخام',
        delayDepartment: 'المشتريات',
        notes: null,
        _count: { items: 3 },
        items: [{ id: 'i4', quantity: 2 }, { id: 'i5', quantity: 4 }, { id: 'i6', quantity: 1 }],
      },
    ];

    mockPrisma.productionOrder.findMany.mockResolvedValue(mockOrders);

    const result = await service.getCompletedOrdersReport('tenant-1');

    expect(result.kpis.totalCompleted).toBe(3);
    expect(result.kpis.onTimeCount).toBe(2);
    expect(result.kpis.earlyCount).toBe(1);
    expect(result.kpis.delayedCount).toBe(1);
    expect(result.kpis.onTimeRate).toBe(66.7);
    expect(result.kpis.delayRate).toBe(33.3);
    expect(result.kpis.avgDelayDays).toBe(5);
    expect(result.kpis.maxDelayDays).toBe(5);

    expect(result.delayBrackets.onTimeOrEarly).toBe(2);
    expect(result.delayBrackets.moderate_4_7).toBe(1);

    expect(result.departmentBreakdown['المشتريات']).toBe(1);

    expect(result.orders.length).toBe(3);
    expect(result.orders[0].deliveryStatus).toBe('EARLY');
    expect(result.orders[0].delayDays).toBe(-4);
    expect(result.orders[0].totalQuantity).toBe(8);

    expect(result.orders[1].deliveryStatus).toBe('ON_TIME');
    expect(result.orders[1].delayDays).toBe(0);

    expect(result.orders[2].deliveryStatus).toBe('DELAYED');
    expect(result.orders[2].delayDays).toBe(5);
    expect(result.orders[2].delayDepartment).toBe('المشتريات');
  });

  it('should filter orders by statusFilter if requested', async () => {
    const mockOrders = [
      {
        id: 'ord-1',
        orderNumber: 'WO-1001',
        clientName: 'Client A',
        dueDate: new Date('2026-05-10'),
        completedAt: new Date('2026-05-08'),
        _count: { items: 1 },
        items: [{ id: 'i1', quantity: 1 }],
      },
      {
        id: 'ord-2',
        orderNumber: 'WO-1002',
        clientName: 'Client B',
        dueDate: new Date('2026-05-10'),
        completedAt: new Date('2026-05-15'),
        _count: { items: 1 },
        items: [{ id: 'i2', quantity: 1 }],
      },
    ];

    mockPrisma.productionOrder.findMany.mockResolvedValue(mockOrders);

    const delayedOnly = await service.getCompletedOrdersReport('tenant-1', { statusFilter: 'delayed' });
    expect(delayedOnly.orders.length).toBe(1);
    expect(delayedOnly.orders[0].orderNumber).toBe('WO-1002');
    expect(delayedOnly.kpis.totalCompleted).toBe(2);
  });

  it('should support dateBasis due_date filtering', async () => {
    const mockOrders = [
      {
        id: 'ord-1',
        orderNumber: 'WO-1001',
        clientName: 'Client A',
        dueDate: new Date('2026-05-10'),
        isOriginalDueDate: true,
        completedAt: new Date('2026-05-08'),
        _count: { items: 1 },
        items: [{ id: 'i1', quantity: 1 }],
      },
    ];

    mockPrisma.productionOrder.findMany.mockResolvedValue(mockOrders);

    const res = await service.getCompletedOrdersReport('tenant-1', {
      from: '2026-05-01',
      to: '2026-05-31',
      dateBasis: 'due_date',
    });

    expect(res.period.dateBasis).toBe('due_date');
    expect(res.orders.length).toBe(1);
  });
});
