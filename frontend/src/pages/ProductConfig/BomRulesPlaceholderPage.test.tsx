import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BomRulesPage from './BomRulesPlaceholderPage';

const mockListRules = vi.fn();
const mockCreateRule = vi.fn();
const mockUpdateRule = vi.fn();
const mockDeleteRule = vi.fn();
const mockEvaluateRules = vi.fn();
const mockListRates = vi.fn();

vi.mock('../../api/bomRules', () => ({
  bomRulesApi: {
    listRules: () => mockListRules(),
    createRule: (payload: any) => mockCreateRule(payload),
    updateRule: (id: string, payload: any) => mockUpdateRule(id, payload),
    deleteRule: (id: string) => mockDeleteRule(id),
    evaluateRules: (rows: any, context: any, draftRule: any, draftRuleId?: string) => mockEvaluateRules(rows, context, draftRule, draftRuleId),
    getSettings: vi.fn().mockResolvedValue({ data: {} }),
    updateSettings: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

vi.mock('../../api/laborRates', () => ({
  laborRatesApi: {
    list: () => mockListRates(),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'common.saved': 'Saved',
        'common.saveFailed': 'Save failed',
        'common.deleted': 'Deleted',
        'common.loading': 'Loading',
        'common.cancel': 'Cancel',
        'bomRules.title': 'BOM Rules Engine',
        'bomRules.newRule': 'New Rule',
        'bomRules.createRule': 'Create Rule',
        'bomRules.editRule': 'Edit Rule',
        'bomRules.updateRule': 'Update Rule',
        'bomRules.ruleName': 'Rule Name',
        'bomRules.type': 'Rule Type',
        'bomRules.priority': 'Priority',
        'bomRules.conditionWhen': 'Condition (WHEN)',
        'bomRules.parameter': 'Parameter',
        'bomRules.operator': 'Operator',
        'bomRules.value': 'Value',
        'bomRules.actionThen': 'Action (THEN)',
        'bomRules.action': 'Action',
        'bomRules.status': 'Status',
        'bomRules.active': 'Active',
        'bomRules.disabled': 'Disabled',
        'bomRules.noRules': 'No Rules Defined',
        'bomRules.confirmDelete': 'Delete this rule?',
        'bomRules.showTester': 'Show tester',
        'bomRules.sampleRows': 'Sample rows (JSON)',
        'bomRules.runTest': 'Run Test',
      };
      return map[key] || key;
    },
  }),
}));

const rules = [
  {
    id: 'r1',
    tenantId: 't1',
    name: 'Premium markup',
    type: 'COST_MARKUP',
    priority: 10,
    conditionKey: 'material.category',
    conditionOperator: '==',
    conditionValue: 'PREMIUM',
    action: '',
    actionValue: '15%',
    isActive: true,
    createdAt: '',
    updatedAt: '',
  },
];

describe('BomRulesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListRules.mockResolvedValue({ data: rules });
    mockListRates.mockResolvedValue({ data: [] });
    mockCreateRule.mockResolvedValue({ data: { id: 'r2' } });
    mockUpdateRule.mockResolvedValue({ data: rules[0] });
    mockDeleteRule.mockResolvedValue({ data: {} });
  });

  it('renders the rules list', async () => {
    await act(async () => render(<MemoryRouter><BomRulesPage /></MemoryRouter>));

    await waitFor(() => {
      expect(screen.getByText('Premium markup')).toBeInTheDocument();
    });
  });

  it('opens create modal and submits a new rule', async () => {
    await act(async () => render(<MemoryRouter><BomRulesPage /></MemoryRouter>));

    fireEvent.click(screen.getByRole('button', { name: /New Rule/i }));

    await waitFor(() => {
      expect(screen.getByText(/Create Rule/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Rule Name/i), { target: { value: 'Oak substitute' } });
    fireEvent.change(screen.getByLabelText(/Parameter/i), { target: { value: 'partName' } });
    fireEvent.change(screen.getAllByLabelText(/Value/i)[0], { target: { value: 'Side' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Rule/i }));

    await waitFor(() => {
      expect(mockCreateRule).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Oak substitute',
          conditionKey: 'partName',
          conditionValue: 'Side',
        }),
      );
    });
  });

  it('duplicates an existing rule', async () => {
    await act(async () => render(<MemoryRouter><BomRulesPage /></MemoryRouter>));

    await waitFor(() => {
      expect(screen.getByText('Premium markup')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTitle(/Duplicate/i));

    await waitFor(() => {
      expect(mockCreateRule).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Premium markup (copy)', priority: 11 }),
      );
    });
  });

  it('runs the rule tester from the modal', async () => {
    mockEvaluateRules.mockResolvedValue({
      data: {
        rows: [{ partName: 'Side', quantity: 4 }],
        results: [{ ruleName: 'Draft multiplier', type: 'QUANTITY_MULTIPLIER', applied: true, message: 'applied' }],
      },
    });

    await act(async () => render(<MemoryRouter><BomRulesPage /></MemoryRouter>));

    fireEvent.click(screen.getByRole('button', { name: /New Rule/i }));
    await waitFor(() => expect(screen.getByText(/Create Rule/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Show tester/i }));
    await waitFor(() => expect(screen.getByLabelText(/Sample rows/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Run Test/i }));

    await waitFor(() => {
      expect(mockEvaluateRules).toHaveBeenCalled();
      expect(screen.getByText(/Draft multiplier/)).toBeInTheDocument();
    });
  });
});
