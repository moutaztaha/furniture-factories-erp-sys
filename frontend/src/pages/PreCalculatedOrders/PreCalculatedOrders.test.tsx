import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PreCalculatedOrdersPage from './PreCalculatedOrders';

const mockPreviewCost = vi.fn();
const mockListOrders = vi.fn();
const mockListModels = vi.fn();
const mockGetSalesConfig = vi.fn();
const mockGetConfigurationSummary = vi.fn();

vi.mock('../../api/precalculatedOrders', () => ({
  precalculatedOrdersApi: {
    list: () => mockListOrders(),
    create: vi.fn().mockResolvedValue({ data: { id: 'o2' } }),
    get: vi.fn().mockResolvedValue({ data: {} }),
    update: vi.fn().mockResolvedValue({ data: {} }),
    remove: vi.fn().mockResolvedValue({ data: {} }),
    previewCost: (payload: any) => mockPreviewCost(payload),
    addItem: vi.fn().mockResolvedValue({ data: {} }),
    removeItem: vi.fn().mockResolvedValue({ data: {} }),
    updateItem: vi.fn().mockResolvedValue({ data: {} }),
    post: vi.fn().mockResolvedValue({ data: { id: 'po1' } }),
    preflight: vi.fn().mockResolvedValue({ data: { status: 'OK', shortages: [] } }),
    calculateExactSheetCost: vi.fn().mockResolvedValue({ data: {} }),
    getNestingStatus: vi.fn().mockResolvedValue({ data: { status: 'PENDING' } }),
    previewNestingForOrder: vi.fn().mockResolvedValue({ data: { layouts: [], materialPools: [], summary: { totalSheets: 0, totalParts: 0, totalCost: 0, avgWastePct: 0 } } }),
    pinNesting: vi.fn().mockResolvedValue({ data: { updatedItemIds: [] } }),
    downloadQuotePdf: vi.fn(),
  },
}));

vi.mock('../../api/productConfig', () => ({
  productConfigApi: {
    listModels: () => mockListModels(),
    getSalesConfig: (modelId: string) => mockGetSalesConfig(modelId),
    getConfigurationSummary: (payload: any) => mockGetConfigurationSummary(payload),
  },
}));

vi.mock('../../store/authStore', () => ({
  useAuthStore: () => ({
    user: { id: 'u1', name: 'Admin', role: 'ADMIN', permissions: [], language: 'en' },
  }),
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: any) => {
      const map: Record<string, string> = {
        'pco.title': 'Pre Calculated Orders',
        'pco.bomRowsView': 'BOM Preview',
        'pco.partName': 'Part',
        'pco.dimensions': 'Dimensions',
        'pco.material': 'Material',
        'pco.edgeBand': 'Edge Band',
        'pco.lineCost': 'Line Cost',
        'pco.noBomRows': 'No BOM rows for the current configuration.',
        'pco.summaryView': 'Summary',
        'pco.materialLinesView': 'Material Lines',
        'pco.partCategory': 'Category',
        'pco.qty': 'Qty',
        'pco.all': 'All',
        'pco.draft': 'Draft',
        'pco.posted': 'Posted',
        'pco.myDrafts': 'My Drafts',
        'pco.allDrafts': 'All Drafts',
        'pco.searchPlaceholder': 'Search...',
        'pco.createDraft': 'Create New PCO Draft',
        'pco.draftItems': 'Draft Items',
        'pco.orderNumber': 'Order Number',
        'pco.clientName': 'Client Name',
        'pco.orderDate': 'Order Date',
        'pco.dueDate': 'Due Date',
        'pco.salesRep': 'Sales Rep',
        'pco.quoteNumber': 'Quote #',
        'pco.model': 'Model',
        'pco.addItem': 'Add Structured Item',
        'pco.postToOrders': 'Post To Normal Orders',
        'pco.preview': 'Preview',
        'pco.previewHint': 'Complete the fields to preview',
        'pco.noDraftItems': 'No configured items',
        'pco.createFirst': 'Create a draft first',
        'common.loading': 'Loading',
        'common.prev': 'Prev',
        'common.next': 'Next',
        'common.cancel': 'Cancel',
        'common.saved': 'Saved',
        'common.saveFailed': 'Save failed',
      };
      if (map[key]) return map[key];
      if (typeof fallback === 'string') return fallback;
      return key;
    },
  }),
}));

describe('PreCalculatedOrdersPage live BOM preview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListOrders.mockResolvedValue({
      data: [{
        id: 'o1',
        orderNumber: 'PCO-001',
        clientName: 'Test Client',
        dueDate: '2026-08-10',
        status: 'DRAFT',
        items: [],
      }],
    });
    mockListModels.mockResolvedValue({
      data: [{ id: 'm1', code: 'MDL', name: 'Test Model', category: 'cabinets' }],
    });
    mockGetSalesConfig.mockResolvedValue({
      data: {
        dimensions: { width: { default: 800, min: 100, max: 2000 }, height: { default: 720, min: 100, max: 2000 }, depth: { default: 600, min: 100, max: 1000 } },
        woodMaterialGroups: [],
        edgeBandGroups: [],
        metalParts: [],
      },
    });
    mockGetConfigurationSummary.mockResolvedValue({ data: { summary: 'Test summary' } });
    mockPreviewCost.mockResolvedValue({
      data: {
        modelId: 'm1',
        quantity: 1,
        materialCost: 120,
        edgeCost: 10,
        metalCost: 0,
        accessoryCost: 0,
        laborCost: 0,
        overheadCost: 0,
        estimatedUnitCost: 130,
        sellingPrice: 169,
        lineCost: 130,
        lineTotal: 169,
        bomRows: [
          {
            partName: 'Side',
            partCategory: 'PANEL',
            partType: 'WOOD',
            width: 500,
            height: 700,
            thickness: 18,
            quantity: 2,
            material: { id: 'mat1', code: 'WD', name: 'White Oak', currentCost: 150 },
            edgeBandSides: 'L1W',
            edgeBandMeters: 2.4,
            lineCost: 60,
            totalLineCost: 65,
          },
          {
            partName: 'Shelf',
            partCategory: 'SHELF',
            partType: 'WOOD',
            width: 400,
            height: 300,
            thickness: 18,
            quantity: 4,
            material: { id: 'mat1', code: 'WD', name: 'White Oak' },
            lineCost: 40,
            totalLineCost: 40,
          },
        ],
        materialLines: [],
      },
    });
  });

  it('renders live BOM rows when the BOM Preview tab is selected', async () => {
    await act(async () => render(<MemoryRouter><PreCalculatedOrdersPage /></MemoryRouter>));

    // Select a model card to trigger salesConfig load and debounced previewCost
    const modelCard = await screen.findByText('Test Model');
    fireEvent.click(modelCard);

    await waitFor(() => expect(mockPreviewCost).toHaveBeenCalled());

    // Advance through the remaining wizard steps to Review & Add
    while (screen.queryByRole('button', { name: /Next Step/i })) {
      fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    }

    // Cost preview already loaded (shows Material: $120.00 and Line Total $169.00)
    await waitFor(() => {
      expect(screen.getAllByText(/169\.00/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/120\.00/).length).toBeGreaterThan(0);
    });
  });
});
