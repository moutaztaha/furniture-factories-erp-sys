import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BomTemplatesPage from './BomTemplatesPage';

const mockListBomTemplates = vi.fn();
const mockListMaterials = vi.fn();
const mockListCategories = vi.fn();
const mockListConstructionMethods = vi.fn();
const mockListModels = vi.fn();
const mockAddBomPart = vi.fn();
const mockUpdateBomPart = vi.fn();
const mockSetTemplateReferenceDims = vi.fn();

vi.mock('../../api/planning', () => ({
  planningApi: {
    listBomTemplates: (modelId?: string) => mockListBomTemplates(modelId),
    createBomTemplate: vi.fn(),
    updateBomTemplate: vi.fn(),
    duplicateBomTemplate: vi.fn(),
    deleteBomTemplate: vi.fn(),
    setTemplateReferenceDims: (id: string, dims: any) => mockSetTemplateReferenceDims(id, dims),
    addBomPart: (payload: any) => mockAddBomPart(payload),
    updateBomPart: (id: string, payload: any) => mockUpdateBomPart(id, payload),
    deleteBomPart: vi.fn(),
    addBomAccessory: vi.fn(),
    updateBomAccessory: vi.fn(),
    deleteBomAccessory: vi.fn(),
    previewBomTemplate: vi.fn().mockResolvedValue({ data: [] }),
    validateBomTemplate: vi.fn().mockResolvedValue({ data: { ok: true, errors: [] } }),
    listConstructionMethods: () => mockListConstructionMethods(),
    listMaterials: (params?: any) => mockListMaterials(params),
    listCategories: () => mockListCategories(),
  },
}));

vi.mock('../../api/productConfig', () => ({
  productConfigApi: {
    listModels: () => mockListModels(),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'common.loading': 'Loading',
        'common.saved': 'Saved',
        'common.saveFailed': 'Save failed',
        'common.search': 'Search',
        'pc.bomName': 'Template Name',
        'pc.createTemplate': 'Create Template',
        'pc.deleteTemplate': 'Delete Template',
        'pc.filterByModel': 'Filter by Model',
        'pc.allModels': 'All Models',
      };
      return map[key] || key;
    },
  }),
}));

const models = [{ id: 'm1', code: 'CAB-01', name: 'Cabinet', defaultConstructionMethodId: 'cm1' }];

const templates = [
  {
    id: 't1',
    modelId: 'm1',
    name: 'Default',
    referenceDims: { W: 800, H: 720, D: 560, T: 18, BACK_T: 3, KICK: 80 },
    parts: [],
    accessories: [],
    model: models[0],
  },
];

const materials = [
  { id: 'mat1', name: 'Walnut', category: 'BOARD', thickness: 18 },
  { id: 'mat2', name: 'Oak', category: 'BOARD', thickness: 18 },
];

const methods = [
  {
    id: 'cm1',
    name: 'Frameless',
    category: 'CARCASS',
    formulas: [
      { id: 'fp1', dimension: 'WIDTH', name: 'Side width', formula: 'D', partCategory: 'PANEL' },
      { id: 'fp2', dimension: 'HEIGHT', name: 'Side height', formula: 'H', partCategory: 'PANEL' },
    ],
  },
];

describe('BomTemplatesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListModels.mockResolvedValue({ data: models });
    mockListBomTemplates.mockResolvedValue({ data: templates });
    mockListMaterials.mockResolvedValue({ data: materials });
    mockListCategories.mockResolvedValue({ data: [] });
    mockListConstructionMethods.mockResolvedValue({ data: methods });
    mockAddBomPart.mockResolvedValue({ data: { id: 'p1', bomTemplateId: 't1' } });
    mockUpdateBomPart.mockResolvedValue({ data: { id: 'p1', bomTemplateId: 't1' } });
  });

  it('pre-fills construction method from model default when adding a part', async () => {
    await act(async () => render(<MemoryRouter><BomTemplatesPage /></MemoryRouter>));

    // Wait for the construction method dropdown to render.
    await waitFor(() => {
      expect(screen.getByLabelText(/Construction Method/i)).toBeInTheDocument();
    });

    const methodSelect = screen.getByLabelText(/Construction Method/i) as HTMLSelectElement;
    expect(methodSelect.value).toBe('cm1');
  });

  it('submits a new part with constructionMethodId', async () => {
    await act(async () => render(<MemoryRouter><BomTemplatesPage /></MemoryRouter>));

    await waitFor(() => {
      expect(screen.getByLabelText(/Part Name/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Part Name/i), { target: { value: 'Side panel' } });
    fireEvent.change(screen.getByLabelText(/Construction Method/i), { target: { value: 'cm1' } });

    const submitButton = screen.getByRole('button', { name: /Add Part/i });
    await act(async () => fireEvent.click(submitButton));

    await waitFor(() => {
      expect(mockAddBomPart).toHaveBeenCalledWith(
        expect.objectContaining({
          constructionMethodId: 'cm1',
          partName: 'Side panel',
        }),
      );
    });
  });

  it('duplicates an existing part from the parts table', async () => {
    const withPart = {
      ...templates[0],
      parts: [{ id: 'p1', partName: 'Side', partCategory: 'PANEL', widthFormula: 'D', heightFormula: 'H', quantityFormula: '2', thickness: 18, displayOrder: 0 }],
    };
    mockListBomTemplates.mockResolvedValue({ data: [withPart] });

    await act(async () => render(<MemoryRouter><BomTemplatesPage /></MemoryRouter>));

    await waitFor(() => {
      expect(screen.getByText('Side')).toBeInTheDocument();
    });

    await act(async () => fireEvent.click(screen.getByTitle(/Duplicate part/i)));

    await waitFor(() => {
      expect(mockAddBomPart).toHaveBeenCalledWith(
        expect.objectContaining({ partName: 'Side (copy)', displayOrder: 1 }),
      );
    });
  });
});
