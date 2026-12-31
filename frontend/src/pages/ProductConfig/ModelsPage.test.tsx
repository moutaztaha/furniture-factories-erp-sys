import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ModelsPage from './ModelsPage';

const mockListModels = vi.fn();
const mockCreateModel = vi.fn();
const mockUpdateModel = vi.fn();
const mockDuplicateModel = vi.fn();
const mockListConstructionMethods = vi.fn();

vi.mock('../../api/productConfig', () => ({
  productConfigApi: {
    listModels: () => mockListModels(),
    createModel: (payload: any) => mockCreateModel(payload),
    updateModel: (id: string, payload: any) => mockUpdateModel(id, payload),
    deleteModel: vi.fn(),
    duplicateModel: (id: string, payload: any) => mockDuplicateModel(id, payload),
    uploadModelImage: vi.fn(),
    deleteModelImage: vi.fn(),
  },
}));

vi.mock('../../api/planning', () => ({
  planningApi: {
    listConstructionMethods: () => mockListConstructionMethods(),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'common.search': 'Search',
        'common.loadError': 'Load error',
        'common.saved': 'Saved',
        'common.saveFailed': 'Save failed',
        'pc.modelsDesc': 'Models description',
        'pc.allCategories': 'All categories',
        'pc.active': 'Active',
        'pc.inactive': 'Inactive',
        'pc.editModel': 'Edit Model',
        'pc.createModel': 'Create Model',
        'pc.createNewModel': 'Create New Model',
        'pc.modelCode': 'Model Code',
        'pc.modelName': 'Model Name',
        'pc.category': 'Category',
        'pc.defaultConstructionMethod': 'Default Construction Method',
        'pc.none': 'None',
        'pc.duplicateModel': 'Duplicate Model',
        'pc.selectModel': 'Select Model',
        'pc.deleteModel': 'Delete Model',
        'pc.confirmDeleteModel': 'Delete?',
        'pc.allStatuses': 'All statuses',
        'pc.statusFilter': 'Filter by status',
        'common.clear': 'Clear',
      };
      return map[key] || key;
    },
  }),
}));

const models = [
  { id: 'm1', code: 'CAB-01', name: 'Cabinet One', category: 'cabinets', isActive: true },
  { id: 'm2', code: 'DSK-01', name: 'Desk One', category: 'desks', isActive: false, defaultConstructionMethodId: 'cm1' },
];

const methods = [
  { id: 'cm1', name: 'Frameless 18mm' },
  { id: 'cm2', name: 'Face Frame' },
];

describe('ModelsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListModels.mockResolvedValue({ data: models });
    mockListConstructionMethods.mockResolvedValue({ data: methods });
    mockDuplicateModel.mockResolvedValue({ data: { id: 'm3' } });
  });

  it('renders model list and construction method dropdown', async () => {
    await act(async () => render(<ModelsPage />));

    expect(screen.getByText('Cabinet One')).toBeInTheDocument();
    expect(screen.getByText('Desk One')).toBeInTheDocument();
    expect(screen.getByLabelText(/Default Construction Method/i)).toBeInTheDocument();
  });

  it('filters models by search text', async () => {
    await act(async () => render(<ModelsPage />));

    const searchInput = screen.getByPlaceholderText(/Search/i);
    fireEvent.change(searchInput, { target: { value: 'Desk' } });

    await waitFor(() => {
      expect(screen.queryByText('Cabinet One')).not.toBeInTheDocument();
      expect(screen.getByText('Desk One')).toBeInTheDocument();
    });
  });

  it('populates form with selected model including default construction method', async () => {
    await act(async () => render(<ModelsPage />));

    fireEvent.click(screen.getByText('Desk One'));

    await waitFor(() => {
      const select = screen.getByLabelText(/Default Construction Method/i) as HTMLSelectElement;
      expect(select.value).toBe('cm1');
    });
  });

  it('submits create model with default construction method', async () => {
    mockCreateModel.mockResolvedValue({ data: { id: 'm3' } });
    await act(async () => render(<ModelsPage />));

    fireEvent.change(screen.getByLabelText(/Model Code/i), { target: { value: 'NEW-01' } });
    fireEvent.change(screen.getByLabelText(/Model Name/i), { target: { value: 'New Model' } });
    fireEvent.change(screen.getByLabelText(/Category/i), { target: { value: 'cabinets' } });
    fireEvent.change(screen.getByLabelText(/Default Construction Method/i), { target: { value: 'cm2' } });

    const submitButton = screen.getAllByRole('button', { name: /Create Model/i }).find((b) => (b as HTMLButtonElement).type === 'submit')!;
    const form = submitButton.closest('form')!;
    await act(async () => fireEvent.submit(form));

    await waitFor(() => {
      expect(mockCreateModel).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'NEW-01',
          name: 'New Model',
          category: 'cabinets',
          defaultConstructionMethodId: 'cm2',
          isActive: true,
        }),
      );
    });
  });

  it('filters models by status', async () => {
    await act(async () => render(<ModelsPage />));

    const statusSelect = screen.getByLabelText(/Filter by status/i) as HTMLSelectElement;
    fireEvent.change(statusSelect, { target: { value: 'active' } });

    await waitFor(() => {
      expect(screen.queryByText('Desk One')).not.toBeInTheDocument();
      expect(screen.getByText('Cabinet One')).toBeInTheDocument();
    });
  });

  it('duplicates a model from the list row', async () => {
    await act(async () => render(<ModelsPage />));

    fireEvent.click(screen.getAllByTitle('Duplicate Model')[0]);

    await waitFor(() => {
      expect(mockDuplicateModel).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ code: expect.stringContaining('-COPY'), name: expect.stringContaining('Copy') }),
      );
    });
  });
});
