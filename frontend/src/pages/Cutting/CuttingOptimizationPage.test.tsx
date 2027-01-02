import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CuttingOptimizationPage from './CuttingOptimizationPage';

const mockGetOrders = vi.fn();
const mockListConfiguredItems = vi.fn();
const mockGenerateCutting = vi.fn();
const mockBatchOptimize = vi.fn();
const mockDryRunCutting = vi.fn();
const mockGenerateBom = vi.fn();

vi.mock('../../api/client', () => ({
  default: {
    defaults: { baseURL: '/api/v1' },
    get: (path: string) => mockGetOrders(path),
  },
}));

vi.mock('../../api/planning', () => ({
  planningApi: {
    generateCutting: (orderId: string, machineId?: string) => mockGenerateCutting(orderId, machineId),
    batchOptimize: (selections: any[], machineId?: string) => mockBatchOptimize(selections, machineId),
    dryRunCutting: (bomRows: any[]) => mockDryRunCutting(bomRows),
    generateBom: (configuredItemId: string) => mockGenerateBom(configuredItemId),
    listCuttingBatches: vi.fn().mockResolvedValue({ data: [] }),
    listMachines: vi.fn().mockResolvedValue({ data: [] }),
  },
}));

vi.mock('../../api/productConfig', () => ({
  productConfigApi: {
    listConfiguredItems: (orderId?: string) => mockListConfiguredItems(orderId),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'cutting.title': 'Cutting Optimization',
        'cutting.singleOrder': 'Single Order',
        'cutting.batchNest': 'Batch Nest',
        'cutting.runOptimization': 'Run Optimization',
        'cutting.runBatchNest': 'Run Batch Nest',
        'cutting.previewSheets': 'Preview Sheets',
        'cutting.selectedOrders': 'Selected Orders',
        'cutting.addOrderToBatch': 'Add Order to Batch',
        'cutting.addOrder': 'Add Order',
        'cutting.history': 'History',
        'cutting.selectOrder': 'Select Order',
        'cutting.chooseOrder': 'Choose Order',
        'cutting.totalCost': 'Total Cost',
        'cutting.cost': 'Cost',
        'cutting.unplacedWarning': '1 part(s) could not be placed — check sheet sizes or quantities.',
        'common.loading': 'Loading',
      };
      return map[key] || key;
    },
  }),
}));

const orders = [
  { id: 'o1', orderNumber: 'ORD-0001', clientName: 'Client A', status: 'CONFIRMED' },
];

const configuredItems = [
  { id: 'ci1', generatedCode: 'CI-001', model: { name: 'Cabinet' }, quantity: 2 },
];

describe('CuttingOptimizationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrders.mockResolvedValue({ data: { data: orders } });
    mockListConfiguredItems.mockResolvedValue({ data: configuredItems });
    mockGenerateCutting.mockResolvedValue({ data: [{ sheetId: 's1', parts: [{ partId: 'p1' }] }] });
    mockBatchOptimize.mockResolvedValue({ data: [{ sheetId: 's1', parts: [{ partId: 'p1' }] }] });
    mockDryRunCutting.mockResolvedValue({
      data: [
        {
          materialId: 'mat1',
          materialName: 'Walnut',
          thickness: 18,
          sheetWidth: 2800,
          sheetHeight: 2100,
          sheetCount: 1,
          totalPartsNested: 2,
          wastePct: 10,
          costPerSheet: 100,
          totalSheetCost: 100,
        },
      ],
    });
    mockGenerateBom.mockResolvedValue({
      data: [
        { partName: 'Side', materialId: 'mat1', width: 500, height: 700, quantity: 4, thickness: 18 },
      ],
    });
  });

  const renderPage = (initialEntries?: string[]) =>
    render(
      <MemoryRouter initialEntries={initialEntries}>
        <CuttingOptimizationPage />
      </MemoryRouter>,
    );

  it('renders single order and batch mode tabs', async () => {
    await act(async () => renderPage());

    expect(screen.getByRole('button', { name: /Single Order/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Batch Nest/i })).toBeInTheDocument();
  });

  it('pre-selects the order from the query parameter', async () => {
    await act(async () => renderPage(['/cutting/optimization?orderId=o1']));

    await waitFor(() => {
      const orderSelect = screen.getByLabelText(/Select Order/i) as HTMLSelectElement;
      expect(orderSelect.value).toBe('o1');
    });
  });

  it('displays sheet cost totals and an unplaced warning', async () => {
    mockGenerateCutting.mockResolvedValue({
      data: [
        {
          sheetId: 's1',
          materialName: 'Walnut',
          materialCode: 'WAL-18',
          thickness: 18,
          sheetWidth: 2800,
          sheetHeight: 2100,
          usedArea: 1000000,
          wasteArea: 4880000,
          wastePct: 20,
          costPerSheet: 150,
          totalCost: 150,
          unplacedCount: 1,
          parts: [{ partId: 'p1', partName: 'Side', width: 500, height: 700, x: 0, y: 0, rotated: false }],
        },
      ],
    });

    await act(async () => renderPage(['/cutting/optimization?orderId=o1']));

    await waitFor(() => {
      const orderSelect = screen.getByLabelText(/Select Order/i) as HTMLSelectElement;
      expect(orderSelect.value).toBe('o1');
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Run Optimization/i }));
    });

    await waitFor(() => {
      expect(screen.getByText(/Total Cost/i)).toBeInTheDocument();
      expect(screen.getByText('150.00')).toBeInTheDocument();
      expect(screen.getByText(/1 part\(s\) could not be placed/i)).toBeInTheDocument();
    });
  });

  it('switches to batch mode and calls dry-run preview', async () => {
    await act(async () => renderPage());

    fireEvent.click(screen.getByRole('button', { name: /Batch Nest/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Add Order/i })).toBeInTheDocument();
    });

    // Add order to batch
    const orderSelect = screen.getByLabelText(/Add Order to Batch/i) as HTMLSelectElement;
    fireEvent.change(orderSelect, { target: { value: 'o1' } });
    fireEvent.click(screen.getByRole('button', { name: /Add Order/i }));

    await waitFor(() => {
      expect(screen.getByText(/Selected Orders/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Preview Sheets/i }));

    await waitFor(() => {
      expect(mockGenerateBom).toHaveBeenCalledWith('ci1');
      expect(mockDryRunCutting).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ partName: 'Side', materialId: 'mat1' }),
        ]),
      );
    });
  });
});
