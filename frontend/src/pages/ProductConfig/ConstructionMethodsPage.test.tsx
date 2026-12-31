import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ConstructionMethodsPage from './ConstructionMethodsPage';

const mockListConstructionMethods = vi.fn();
const mockCreateConstructionMethod = vi.fn();
const mockCreateFormulaPreset = vi.fn();
const mockUpdateConstructionMethod = vi.fn();
const mockDeleteConstructionMethod = vi.fn();
const mockUpdateFormulaPreset = vi.fn();
const mockDeleteFormulaPreset = vi.fn();

vi.mock('../../api/planning', () => ({
  planningApi: {
    listConstructionMethods: () => mockListConstructionMethods(),
    createConstructionMethod: (payload: any) => mockCreateConstructionMethod(payload),
    updateConstructionMethod: (id: string, payload: any) => mockUpdateConstructionMethod(id, payload),
    deleteConstructionMethod: (id: string) => mockDeleteConstructionMethod(id),
    createFormulaPreset: (payload: any) => mockCreateFormulaPreset(payload),
    updateFormulaPreset: (id: string, payload: any) => mockUpdateFormulaPreset(id, payload),
    deleteFormulaPreset: (id: string) => mockDeleteFormulaPreset(id),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'construction.title': 'Construction Methods',
        'construction.desc': 'Manage construction methods',
        'construction.methods': 'Methods',
        'construction.all': 'All',
        'construction.methodName': 'Method name',
        'construction.methodCode': 'Code',
        'construction.addMethod': 'Add Method',
        'construction.updateMethod': 'Update Method',
        'construction.formulasFor': 'Formulas for {{name}}',
        'construction.dim': 'Dim',
        'construction.formulaName': 'Name',
        'construction.formula': 'Formula',
        'construction.partCategory': 'Category',
        'construction.addFormula': 'Add Formula',
        'construction.updateFormula': 'Update Formula',
        'construction.testFormula': 'Test Formula',
        'construction.testFormulaHint': 'Test variables',
        'construction.testResult': 'Result',
        'construction.quickResults': 'Quick results',
        'construction.noFormulas': 'No formulas',
        'construction.selectMethod': 'Select a method',
        'construction.deleteMethodConfirm': 'Delete?',
        'construction.deleteFormulaConfirm': 'Delete formula?',
        'construction.duplicateMethod': 'Duplicate method',
        'common.search': 'Search',
        'common.edit': 'Edit',
        'common.delete': 'Delete',
        'common.cancel': 'Cancel',
        'common.saved': 'Saved',
        'common.saveFailed': 'Save failed',
        'common.deleted': 'Deleted',
      };
      return map[key] || key;
    },
  }),
}));

const methods = [
  {
    id: 'cm1',
    name: 'Frameless 18mm',
    code: 'FRM-18',
    category: 'CARCASS',
    description: 'Standard frameless carcass',
    formulas: [
      { id: 'fp1', dimension: 'WIDTH', name: 'Bottom width', formula: 'W - 2 * T', partCategory: 'PANEL', displayOrder: 1 },
    ],
  },
  {
    id: 'cm2',
    name: 'Face Frame',
    code: 'FACE',
    category: 'FRONT',
    description: 'Face frame door',
    formulas: [],
  },
];

describe('ConstructionMethodsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListConstructionMethods.mockResolvedValue({ data: methods });
    mockCreateConstructionMethod.mockResolvedValue({ data: { id: 'cm3' } });
    mockCreateFormulaPreset.mockResolvedValue({ data: {} });
  });

  it('renders construction methods and formulas', async () => {
    await act(async () => render(<ConstructionMethodsPage />));

    expect(screen.getByText('Frameless 18mm')).toBeInTheDocument();
    expect(screen.getByText('Face Frame')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Frameless 18mm'));

    await waitFor(() => {
      expect(screen.getAllByText(/Bottom width/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('filters methods by search text', async () => {
    await act(async () => render(<ConstructionMethodsPage />));

    const searchInput = screen.getByPlaceholderText(/Search/i);
    fireEvent.change(searchInput, { target: { value: 'face' } });

    await waitFor(() => {
      expect(screen.queryByText('Frameless 18mm')).not.toBeInTheDocument();
      expect(screen.getByText('Face Frame')).toBeInTheDocument();
    });
  });

  it('duplicates a construction method including its formulas', async () => {
    await act(async () => render(<ConstructionMethodsPage />));

    const duplicateButtons = screen.getAllByTitle('Duplicate method');
    await act(async () => fireEvent.click(duplicateButtons[0]));

    await waitFor(() => {
      expect(mockCreateConstructionMethod).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Frameless 18mm Copy',
          code: 'FRM-18-COPY',
          category: 'CARCASS',
        }),
      );
      expect(mockCreateFormulaPreset).toHaveBeenCalledWith(
        expect.objectContaining({
          dimension: 'WIDTH',
          name: 'Bottom width',
          formula: 'W - 2 * T',
          constructionMethodId: 'cm3',
        }),
      );
    });
  });
});
