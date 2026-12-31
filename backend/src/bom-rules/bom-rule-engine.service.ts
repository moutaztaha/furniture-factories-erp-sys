import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface BomRuleResult {
  ruleId: string;
  ruleName: string;
  type: string;
  matched: boolean;
  message?: string;
  severity?: 'INFO' | 'WARN' | 'BLOCK';
  applied?: boolean;
}

export interface BomRowContext {
  id?: string;
  bomPartId?: string;
  partName: string;
  partCategory?: string;
  partType?: string;
  materialId?: string;
  materialName?: string;
  materialCode?: string;
  width: number;
  height: number;
  quantity: number;
  thickness?: number;
  edgeBandSides?: string;
  edgeBandThickness?: number;
  grainDirection?: string;
  unitCost?: number;
  totalCost?: number;
  isAccessory?: boolean;
  [key: string]: any;
}

/**
 * Generic tenant-scoped BOM rule engine.
 *
 * Applies active BomRule rows to a computed BOM. Rules are evaluated in
 * priority order (lowest first). Each rule may mutate the row (substitutions,
 * markups, multipliers) or emit warnings/constraints.
 */
@Injectable()
export class BomRuleEngineService {
  constructor(private readonly prisma: PrismaService) {}

  async evaluate(
    tenantId: string,
    rows: BomRowContext[],
    context?: Record<string, any>,
  ): Promise<{ rows: BomRowContext[]; results: BomRuleResult[] }> {
    const rules = await this.prisma.bomRule.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
    return this.evaluateWithRules(rows, context, rules);
  }

  /**
   * Evaluate a concrete list of rules against rows. Used by the rule tester to
   * preview a draft rule alongside the currently active rules.
   */
  evaluateWithRules(
    rows: BomRowContext[],
    context: Record<string, any> | undefined,
    rules: any[],
  ): { rows: BomRowContext[]; results: BomRuleResult[] } {
    const mutableRows = rows.map((r) => ({ ...r }));
    const results: BomRuleResult[] = [];

    for (const rule of rules) {
      if (rule.type === 'AUTO_INCLUDE') {
        if (this.conditionMatches(context || {}, rule)) {
          let injected: any;
          try {
            injected = JSON.parse(rule.actionValue || '{}');
          } catch {
            injected = null;
          }
          if (injected && injected.partName) {
            mutableRows.push({
              partName: String(injected.partName),
              partCategory: injected.partCategory || 'PANEL',
              materialId: injected.materialId,
              width: Number(injected.width) || 0,
              height: Number(injected.height) || 0,
              quantity: Number(injected.quantity) || 1,
              thickness: injected.thickness != null ? Number(injected.thickness) : undefined,
              grainDirection: injected.grainDirection || 'NONE',
              edgeBandSides: injected.edgeBandSides || '',
              edgeBandThickness: injected.edgeBandThickness || 0,
              partType: injected.partType || 'WOOD',
              sourcingStrategy: injected.sourcingStrategy || 'FABRICATE_ONLY',
              isAccessory: !!injected.isAccessory,
              _autoIncludedBy: rule.id,
            } as BomRowContext);
            results.push({
              ruleId: rule.id,
              ruleName: rule.name,
              type: rule.type,
              matched: true,
              applied: true,
              severity: 'INFO',
              message: `${rule.name} auto-included ${injected.partName}`,
            });
          } else {
            results.push({
              ruleId: rule.id,
              ruleName: rule.name,
              type: rule.type,
              matched: true,
              applied: false,
              severity: 'WARN',
              message: `${rule.name} matched but actionValue is not valid JSON describing a part`,
            });
          }
        }
        continue;
      }
    }

    for (const row of mutableRows) {
      for (const rule of rules) {
        if (rule.type === 'AUTO_INCLUDE') continue;

        if (rule.type === 'CONSTRAINT') {
          const matched = this.conditionMatches(row, rule);
          if (matched) {
            const severity = rule.action === 'BLOCK' ? 'BLOCK' : 'WARN';
            results.push({
              ruleId: rule.id,
              ruleName: rule.name,
              type: rule.type,
              matched: true,
              severity,
              message: rule.actionValue || `${rule.name} triggered for ${row.partName}`,
            });
          }
          continue;
        }

        if (!this.conditionMatches(row, rule)) continue;

        const applied = this.applyMutation(row, rule);
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          type: rule.type,
          matched: true,
          applied,
          severity: applied ? 'INFO' : 'WARN',
          message: applied
            ? `${rule.name} applied to ${row.partName}`
            : `${rule.name} matched ${row.partName} but could not be applied`,
        });
      }
    }

    return { rows: mutableRows, results };
  }

  private conditionMatches(row: Record<string, any>, rule: any): boolean {
    const key = rule.conditionKey;
    if (!key) return true; // no condition = always matches
    const rawValue = row[key];
    const operand = rule.conditionValue ?? '';
    const operator = rule.conditionOperator || '==';

    const lhs = String(rawValue ?? '').toLowerCase();
    const rhs = String(operand).toLowerCase();

    switch (operator) {
      case '==':
        return lhs === rhs;
      case '!=':
        return lhs !== rhs;
      case 'contains':
        return lhs.includes(rhs);
      case 'startsWith':
        return lhs.startsWith(rhs);
      case 'endsWith':
        return lhs.endsWith(rhs);
      case '>':
        return Number(rawValue ?? 0) > Number(operand);
      case '<':
        return Number(rawValue ?? 0) < Number(operand);
      case '>=':
        return Number(rawValue ?? 0) >= Number(operand);
      case '<=':
        return Number(rawValue ?? 0) <= Number(operand);
      default:
        return lhs === rhs;
    }
  }

  private applyMutation(row: BomRowContext, rule: any): boolean {
    const value = rule.actionValue;
    switch (rule.type) {
      case 'MATERIAL_SUBSTITUTE':
        if (!value) return false;
        row.materialId = value;
        // Clear cached material so downstream code fetches the substituted one.
        row.material = undefined;
        return true;
      case 'THICKNESS_SUBSTITUTE':
        if (!value || isNaN(Number(value))) return false;
        row.thickness = Number(value);
        return true;
      case 'QUANTITY_MULTIPLIER': {
        const multiplier = Number(value);
        if (isNaN(multiplier) || multiplier <= 0) return false;
        row.quantity = Math.round(row.quantity * multiplier);
        return true;
      }
      case 'WASTE_FACTOR': {
        const factor = Number(value);
        if (isNaN(factor) || factor < 0) return false;
        row.quantity = Math.ceil(row.quantity * (1 + factor / 100));
        return true;
      }
      case 'COST_MARKUP': {
        const cost = row.totalCost ?? row.unitCost ?? 0;
        if (cost <= 0) return false;
        const markup = Number(value);
        if (isNaN(markup)) return false;
        const isPercent = String(value).trim().endsWith('%');
        if (isPercent) {
          row.totalCost = cost * (1 + markup / 100);
        } else {
          row.totalCost = cost + markup;
        }
        return true;
      }
      case 'EDGE_BAND_AUTO':
        if (!value) return false;
        row.edgeBandSides = value;
        return true;
      case 'GRAIN_OVERRIDE':
        if (!value) return false;
        row.grainDirection = value;
        return true;
      case 'MIN_OFFCUT':
        // No row mutation; reserved for cutting optimizer offcut policy.
        return true;
      case 'AUTO_INCLUDE':
        // No row mutation on existing rows; used by callers to inject parts.
        return true;
      default:
        return false;
    }
  }
}
