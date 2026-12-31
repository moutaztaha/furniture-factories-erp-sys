import { BomRuleEngineService } from './bom-rule-engine.service';

describe('BomRuleEngineService', () => {
  function buildService(rules: any[]) {
    const prisma = {
      bomRule: {
        findMany: jest.fn().mockResolvedValue(rules),
      },
    } as any;
    return new BomRuleEngineService(prisma);
  }

  it('applies material substitution when condition matches', async () => {
    const svc = buildService([
      { id: 'r1', name: 'Swap material', type: 'MATERIAL_SUBSTITUTE', priority: 10, conditionKey: 'partCategory', conditionOperator: '==', conditionValue: 'SHELF', actionValue: 'mat-premium' },
    ]);
    const { rows } = await svc.evaluate('tenant', [
      { partName: 'Shelf', partCategory: 'SHELF', materialId: 'mat-standard', width: 300, height: 200, quantity: 1 },
      { partName: 'Side', partCategory: 'PANEL', materialId: 'mat-standard', width: 500, height: 700, quantity: 2 },
    ]);
    expect(rows[0].materialId).toBe('mat-premium');
    expect(rows[1].materialId).toBe('mat-standard');
  });

  it('applies quantity multiplier', async () => {
    const svc = buildService([
      { id: 'r1', name: 'Breakage allowance', type: 'QUANTITY_MULTIPLIER', priority: 5, conditionKey: 'partName', conditionOperator: 'contains', conditionValue: 'shelf', actionValue: '1.2' },
    ]);
    const { rows } = await svc.evaluate('tenant', [
      { partName: 'Top shelf', width: 400, height: 300, quantity: 10 },
    ]);
    expect(rows[0].quantity).toBe(12);
  });

  it('emits constraint warnings', async () => {
    const svc = buildService([
      { id: 'r1', name: 'Max height', type: 'CONSTRAINT', priority: 1, conditionKey: 'height', conditionOperator: '>', conditionValue: '600', action: 'WARN', actionValue: 'Part exceeds 600 mm height' },
    ]);
    const { results } = await svc.evaluate('tenant', [
      { partName: 'Tall panel', width: 400, height: 800, quantity: 1 },
      { partName: 'Short panel', width: 400, height: 500, quantity: 1 },
    ]);
    const warnings = results.filter((r) => r.type === 'CONSTRAINT' && r.severity === 'WARN');
    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toContain('exceeds');
  });

  it('applies rules in priority order', async () => {
    const svc = buildService([
      { id: 'r1', name: 'First', type: 'THICKNESS_SUBSTITUTE', priority: 1, conditionKey: 'partName', conditionOperator: 'contains', conditionValue: 'panel', actionValue: '25' },
      { id: 'r2', name: 'Second', type: 'THICKNESS_SUBSTITUTE', priority: 2, conditionKey: 'partName', conditionOperator: 'contains', conditionValue: 'panel', actionValue: '36' },
    ]);
    const { rows } = await svc.evaluate('tenant', [
      { partName: 'Back panel', width: 400, height: 600, quantity: 1, thickness: 18 },
    ]);
    expect(rows[0].thickness).toBe(36);
  });

  it('auto-includes a part when the context condition matches', async () => {
    const svc = buildService([
      {
        id: 'r1',
        name: 'Add back panel',
        type: 'AUTO_INCLUDE',
        priority: 1,
        conditionKey: 'D',
        conditionOperator: '>',
        conditionValue: '500',
        actionValue: JSON.stringify({ partName: 'Back panel', materialId: 'mat-back', width: 600, height: 700, quantity: 1, thickness: 3 }),
      },
    ]);
    const { rows, results } = await svc.evaluate('tenant', [], { W: 800, H: 720, D: 600, T: 18, qty: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0].partName).toBe('Back panel');
    expect(rows[0].materialId).toBe('mat-back');
    expect(results[0].applied).toBe(true);
  });

  it('warns when an AUTO_INCLUDE rule has invalid actionValue JSON', async () => {
    const svc = buildService([
      {
        id: 'r1',
        name: 'Bad include',
        type: 'AUTO_INCLUDE',
        priority: 1,
        conditionKey: '',
        actionValue: 'not-json',
      },
    ]);
    const { results } = await svc.evaluate('tenant', []);
    expect(results[0].severity).toBe('WARN');
    expect(results[0].message).toContain('not valid JSON');
  });

  it('allows evaluateWithRules to preview a draft rule', () => {
    const svc = buildService([]);
    const { rows } = svc.evaluateWithRules(
      [{ partName: 'Side', materialId: 'mat-wood', width: 500, height: 700, quantity: 2 }],
      undefined,
      [
        { id: 'draft', name: 'Draft multiplier', type: 'QUANTITY_MULTIPLIER', priority: 1, conditionKey: 'partName', conditionOperator: 'contains', conditionValue: 'side', actionValue: '2' },
      ],
    );
    expect(rows[0].quantity).toBe(4);
  });
});
