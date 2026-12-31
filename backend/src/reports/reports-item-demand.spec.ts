import { ReportsService } from './reports.service';

describe('ReportsService - Item Demand Multi-Mode & Client Breakdown', () => {
  let service: ReportsService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      appSetting: {
        findUnique: jest.fn().mockResolvedValue({
          operations: {
            itemDemandAliases: {
              'طاولة مخصصة يدوياً': 'طاولة موحدة مخصصة',
            },
          },
        }),
        upsert: jest.fn().mockResolvedValue({}),
      },
      item: {
        findMany: jest.fn(),
      },
    };

    service = new ReportsService(mockPrisma as any);
  });

  describe('getItemDemandReport in RULES mode', () => {
    it('should correctly cluster variations and calculate clientBreakdown', async () => {
      const mockDbItems = [
        {
          id: 'item-1',
          productName: 'مكتب خشب موديل سمبل مع ملحق جانبي (يمين-يسار) كما بالرسم',
          quantity: 5,
          order: {
            id: 'ord-101',
            orderNumber: 'WO-101',
            clientName: 'شركة النور',
            orderDate: new Date('2026-01-10'),
            dueDate: new Date('2026-01-20'),
            status: 'COMPLETED',
          },
          workflowSteps: [
            { status: 'COMPLETED', workflowStep: { department: { id: 'd1', name: 'النجارة' } } },
          ],
        },
        {
          id: 'item-2',
          productName: 'مكتب خشب موديل سمبل مع ملحق جانبي يسار',
          quantity: 3,
          order: {
            id: 'ord-102',
            orderNumber: 'WO-102',
            clientName: 'شركة النور',
            orderDate: new Date('2026-01-12'),
            dueDate: new Date('2026-01-22'),
            status: 'IN_PROGRESS',
          },
          workflowSteps: [
            { status: 'IN_PROGRESS', workflowStep: { department: { id: 'd1', name: 'النجارة' } } },
          ],
        },
        {
          id: 'item-3',
          productName: 'مكتب خشب موديل سيمبل مع ملحق جانبي يمين',
          quantity: 10,
          order: {
            id: 'ord-103',
            orderNumber: 'WO-103',
            clientName: 'مؤسسة الأمل',
            orderDate: new Date('2026-01-15'),
            dueDate: new Date('2026-01-25'),
            status: 'COMPLETED',
          },
          workflowSteps: [
            { status: 'COMPLETED', workflowStep: { department: { id: 'd1', name: 'النجارة' } } },
          ],
        },
        {
          id: 'item-4',
          productName: 'كراتوس',
          quantity: 2,
          order: {
            id: 'ord-104',
            orderNumber: 'WO-104',
            clientName: 'شركة الفارس',
            orderDate: new Date('2026-01-16'),
            dueDate: new Date('2026-01-26'),
            status: 'COMPLETED',
          },
          workflowSteps: [
            { status: 'COMPLETED', workflowStep: { department: { id: 'd1', name: 'النجارة' } } },
          ],
        },
        {
          id: 'item-5',
          productName: 'كراتوس S',
          quantity: 4,
          order: {
            id: 'ord-105',
            orderNumber: 'WO-105',
            clientName: 'شركة الفارس',
            orderDate: new Date('2026-01-17'),
            dueDate: new Date('2026-01-27'),
            status: 'COMPLETED',
          },
          workflowSteps: [
            { status: 'COMPLETED', workflowStep: { department: { id: 'd1', name: 'النجارة' } } },
          ],
        },
      ];

      mockPrisma.item.findMany.mockResolvedValue(mockDbItems);

      const res = await service.getItemDemandReport('tenant-1', undefined, undefined, undefined, undefined, undefined, 'RULES');

      // 1. Check unique items: Simple desk (all 3 variants merged), Kratos (separate), Kratos S (separate) => 3 groups!
      expect(res.byItem.length).toBe(3);

      const simpleGroup = res.byItem.find((g) => g.productName.includes('سمبل'));
      expect(simpleGroup).toBeDefined();
      expect(simpleGroup!.totalOrdered).toBe(18); // 5 + 3 + 10
      expect(simpleGroup!.rawVariations.length).toBe(3); // Captured all 3 raw variations

      // 2. Check client breakdown for Simple desk:
      // شركة النور: 5 + 3 = 8
      // مؤسسة الأمل: 10
      expect(simpleGroup!.clientBreakdown.length).toBe(2);
      const amalClient = simpleGroup!.clientBreakdown.find((c) => c.clientName === 'مؤسسة الأمل');
      expect(amalClient).toBeDefined();
      expect(amalClient!.totalOrdered).toBe(10);
      expect(amalClient!.orderNumbers).toContain('WO-103');

      const noorClient = simpleGroup!.clientBreakdown.find((c) => c.clientName === 'شركة النور');
      expect(noorClient).toBeDefined();
      expect(noorClient!.totalOrdered).toBe(8);
      expect(noorClient!.orderNumbers).toEqual(expect.arrayContaining(['WO-101', 'WO-102']));

      // 3. Check protected model separation
      const kratosGroup = res.byItem.find((g) => g.productName === 'كراتوس');
      const kratosSGroup = res.byItem.find((g) => g.productName.includes('كراتوس S') || g.productName === 'كراتوس S');
      expect(kratosGroup).toBeDefined();
      expect(kratosSGroup).toBeDefined();
      expect(kratosGroup!.totalOrdered).toBe(2);
      expect(kratosSGroup!.totalOrdered).toBe(4);
    });
  });

  describe('getItemDemandReport in EXACT mode', () => {
    it('should NOT merge variations in EXACT mode', async () => {
      const mockDbItems = [
        {
          id: 'item-1',
          productName: 'مكتب خشب موديل سمبل مع ملحق جانبي (يمين-يسار) كما بالرسم',
          quantity: 5,
          order: {
            id: 'ord-101',
            orderNumber: 'WO-101',
            clientName: 'شركة النور',
            orderDate: new Date('2026-01-10'),
            dueDate: new Date('2026-01-20'),
            status: 'COMPLETED',
          },
          workflowSteps: [],
        },
        {
          id: 'item-2',
          productName: 'مكتب خشب موديل سمبل مع ملحق جانبي يسار',
          quantity: 3,
          order: {
            id: 'ord-102',
            orderNumber: 'WO-102',
            clientName: 'شركة النور',
            orderDate: new Date('2026-01-12'),
            dueDate: new Date('2026-01-22'),
            status: 'COMPLETED',
          },
          workflowSteps: [],
        },
      ];

      mockPrisma.item.findMany.mockResolvedValue(mockDbItems);

      const res = await service.getItemDemandReport('tenant-1', undefined, undefined, undefined, undefined, undefined, 'EXACT');
      expect(res.byItem.length).toBe(2);
    });
  });

  describe('HYBRID mode with custom aliases', () => {
    it('should apply custom aliases stored in appSettings', async () => {
      const mockDbItems = [
        {
          id: 'item-1',
          productName: 'طاولة مخصصة يدوياً',
          quantity: 7,
          order: {
            id: 'ord-201',
            orderNumber: 'WO-201',
            clientName: 'عميل أ',
            orderDate: new Date('2026-01-10'),
            dueDate: new Date('2026-01-20'),
            status: 'COMPLETED',
          },
          workflowSteps: [],
        },
      ];

      mockPrisma.item.findMany.mockResolvedValue(mockDbItems);

      const res = await service.getItemDemandReport('tenant-1', undefined, undefined, undefined, undefined, undefined, 'HYBRID');
      expect(res.byItem[0].productName).toBe('طاولة موحدة مخصصة');
      expect(res.byItem[0].totalOrdered).toBe(7);
    });
  });
});
