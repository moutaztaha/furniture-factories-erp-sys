import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { evaluateFormula } from './formula-evaluator';

/**
 * Shared formula-inference engine.
 *
 * Used by:
 *  - Manual BOM editor ("Observed numbers" mode → suggest formula)
 *  - PolyBoard / CAD import pipeline (auto-fill parts from a concrete cabinet)
 *
 * Layer 1 — Library match (single observation vs. FormulaPreset library + reasonable defaults)
 * Layer 2 — Multi-sample linear solve over {W, H, D, T, 1} coefficients in a small integer range
 *
 * Both layers reuse `evaluateFormula` so behavior stays consistent with production BOM generation.
 */

export interface Dims {
  W: number;          // overall width (cabinet, external)
  H: number;          // overall height
  D: number;          // overall depth
  T: number;          // primary board thickness
  BACK_T?: number;    // back panel thickness
  KICK?: number;      // toe-kick height
  [k: string]: number | undefined;
}

export interface ObservedRow {
  partName: string;
  partCategory?: string;
  grainDirection?: string;
  constructionNote?: string;
  observedWidth: number;
  observedHeight: number;
  observedQty?: number;
  thickness?: number;
}

export interface Suggestion {
  formula: string;
  confidence: number; // 0..1
  origin: 'INFERRED_LIB' | 'INFERRED_SOLVED' | 'INFERRED_CONST' | 'UNKNOWN';
  evaluatedAt: number | null;
  alternatives?: Array<{ formula: string; confidence: number; origin: string }>;
}

export interface SuggestedRow {
  partName: string;
  widthFormula: Suggestion;
  heightFormula: Suggestion;
  quantityFormula: Suggestion;
  // Pass-through for UI convenience
  observedWidth: number;
  observedHeight: number;
  observedQty: number;
  partCategory?: string;
  grainDirection?: string;
}

export interface Sample {
  dims: Dims;
  observedWidth: number;
  observedHeight: number;
  observedQty?: number;
}

const MATCH_TOLERANCE_MM = 1.0;                 // library candidates must hit within ±1 mm
const SOLVED_TOLERANCE_MM = 0.5;                // linear-solve acceptance tolerance
const INT_COEF_RANGE = [-4, -2, -1, 0, 1, 2, 4]; // compact integer search space for solver

/** Category → preferred dimension when ambiguous. Drives the tie-breaker. */
const CATEGORY_HINT: Record<string, { width?: 'W' | 'H' | 'D'; height?: 'W' | 'H' | 'D' }> = {
  PANEL:        { width: 'D', height: 'H' },   // side panels
  SHELF:        { width: 'W', height: 'D' },
  DOOR:         { width: 'W', height: 'H' },
  DRAWER_FRONT: { width: 'W', height: 'H' },
  DRAWER_BOX:   { width: 'W', height: 'D' },
  BACK:         { width: 'W', height: 'H' },
  RAIL:         { width: 'W' },
  FILLER:       { width: 'W' },
  KICK:         { width: 'W' },
};

@Injectable()
export class FormulaInferenceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Public entry — suggest formulas for a batch of observed rows against a single reference size. */
  async suggestForRows(
    tenantId: string,
    rows: ObservedRow[],
    refDims: Dims,
  ): Promise<SuggestedRow[]> {
    const presets = await this.prisma.formulaPreset.findMany({
      where: { tenantId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => this.suggestForRow(row, refDims, presets));
  }

  /** Single-row suggestion (exposed for `POST /bom/parts/:id/from-observed`). */
  suggestForRow(row: ObservedRow, refDims: Dims, presets: any[]): SuggestedRow {
    const widthFormula = this.matchDimension(
      row.observedWidth,
      refDims,
      presets,
      'WIDTH',
      row.partCategory,
      'width',
    );
    const heightFormula = this.matchDimension(
      row.observedHeight,
      refDims,
      presets,
      'HEIGHT',
      row.partCategory,
      'height',
    );
    const quantityFormula = this.matchQuantity(row.observedQty ?? 1, presets);
    return {
      partName: row.partName,
      widthFormula,
      heightFormula,
      quantityFormula,
      observedWidth: row.observedWidth,
      observedHeight: row.observedHeight,
      observedQty: row.observedQty ?? 1,
      partCategory: row.partCategory,
      grainDirection: row.grainDirection,
    };
  }

  /**
   * Layer 2 — Multi-sample linear solve.
   * Given N samples with known {W, H, D, T} and observed dims, find integer coefficients (a,b,c,d,e)
   * such that obs ≈ a·W + b·H + c·D + d·T + e for all samples within SOLVED_TOLERANCE_MM.
   * Returns the most likely formula string or null if no fit.
   */
  solveFromSamples(
    samples: Sample[],
    dim: 'width' | 'height',
  ): { formula: string; confidence: number } | null {
    if (samples.length < 2) return null;
    const target = dim === 'width' ? 'observedWidth' : 'observedHeight';

    const combos: Array<{ formula: string; coef: number[]; score: number }> = [];
    for (const a of INT_COEF_RANGE)
      for (const b of INT_COEF_RANGE)
        for (const c of INT_COEF_RANGE)
          for (const d of INT_COEF_RANGE)
            for (const e of [-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10, 16, 18, 32]) {
              let ok = true;
              let totalErr = 0;
              for (const s of samples) {
                const predicted =
                  a * s.dims.W + b * s.dims.H + c * s.dims.D + d * s.dims.T + e;
                const observed = (s as any)[target] as number;
                const err = Math.abs(predicted - observed);
                if (err > SOLVED_TOLERANCE_MM) {
                  ok = false;
                  break;
                }
                totalErr += err;
              }
              if (ok) {
                const formula = this.formatLinearFormula(a, b, c, d, e);
                // Prefer the simplest formula (fewest non-zero coefficients, smallest constant)
                const nonZero =
                  (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0) + (d ? 1 : 0) + (e ? 1 : 0);
                const score = nonZero * 10 + Math.abs(e) * 0.1 + totalErr;
                combos.push({ formula, coef: [a, b, c, d, e], score });
              }
            }

    if (!combos.length) return null;
    combos.sort((x, y) => x.score - y.score);
    return {
      formula: combos[0].formula,
      confidence: Math.max(0.6, 1 - combos[0].score / 100),
    };
  }

  // ─── Private helpers ─────────────────────────────────────

  private matchDimension(
    observedMm: number,
    refDims: Dims,
    presets: any[],
    dimTag: 'WIDTH' | 'HEIGHT',
    partCategory: string | undefined,
    suggestKey: 'width' | 'height',
  ): Suggestion {
    const candidates: Array<{ formula: string; evaluated: number; score: number }> = [];

    // 1. Reference axes (W, H, D) + thickness
    const atoms: Array<[string, number]> = [
      ['W', refDims.W],
      ['H', refDims.H],
      ['D', refDims.D],
      ['T', refDims.T],
    ];
    for (const [name, value] of atoms) {
      if (Number.isFinite(value) && Math.abs(value - observedMm) <= MATCH_TOLERANCE_MM) {
        candidates.push({ formula: name, evaluated: value, score: 5 });
      }
    }

    // 2. Common deductions (W - 2T, W - 2T - BACK_T, H - T, H - T - KICK, etc.)
    const commonShapes = [
      // Dynamic part thickness formulas (highest priority)
      'W - 2 * SIDE_T',
      'W - 2 * SIDE_T - 2 * T',
      'H - KICK - BOTTOM_T - TOP_T',
      'H - KICK - T - TOP_T',
      '(H - KICK - BOTTOM_T - TOP_T) / 2',
      '(H - KICK - T - TOP_T) / 2',

      // Standard primary thickness formulas
      'W - 2 * T',
      'W - T',
      'W - 4 * T',
      'W - 2 * T - 4',
      'W - 4',
      'H - T',
      'H - 2 * T',
      'H - T - KICK',
      'H - KICK',
      'H - KICK - 2 * T',
      'H - KICK - T',
      'H - 4',
      'D - T',
      'D - 2 * T',
      'D - BACK_T',
      'D - 4',
      'KICK',
      '(H - KICK) / 2',
      '(H - KICK - T) / 2',
      '(H - KICK - 2 * T) / 2',
      'W / 2',
      'W / 3',
      '(W - 2 * T) / 2',
      '(W - 2 * T) / 3',
      '(W - 4 * T) / 2',
      '(W - 4 * T) / 3',

      // Static thickness fallbacks (lowest priority)
      'W - 36',
      'W - 50',
      'W - 60',
      'W - 200',
      'W - 2 * KICK',
      'H - KICK - T - 18',
      'H - KICK - T - 30',
      '(H - KICK - T - 18) / 2',
      '(H - KICK - T - 30) / 2',
    ];
    for (const formula of commonShapes) {
      const evaluated = this.safeEval(formula, refDims);
      if (evaluated !== null && Math.abs(evaluated - observedMm) <= MATCH_TOLERANCE_MM) {
        candidates.push({ formula, evaluated, score: 10 });
      }
    }

    // 3. Construction-method library
    for (const preset of presets) {
      if (preset.dimension !== dimTag) continue;
      if (preset.partCategory && partCategory && preset.partCategory !== partCategory) continue;
      const evaluated = this.safeEval(preset.formula, refDims);
      if (evaluated !== null && Math.abs(evaluated - observedMm) <= MATCH_TOLERANCE_MM) {
        // Prefer library presets (lower score = better fit), extra nudge if category matches
        const categoryBonus = preset.partCategory === partCategory ? 3 : 0;
        candidates.push({ formula: preset.formula, evaluated, score: 8 - categoryBonus });
      }
    }

    // Tie-break with category hint (e.g. PANEL height → H, PANEL width → D).
    const hint = partCategory ? CATEGORY_HINT[partCategory] : undefined;
    const hintAxis = hint?.[suggestKey];
    if (hintAxis) {
      for (const c of candidates) {
        if (c.formula === hintAxis) c.score -= 4;
      }
    }

    if (!candidates.length) {
      // Fall back to constant — the observed value simply doesn't depend on any reference axis
      return {
        formula: String(Math.round(observedMm)),
        confidence: 0.4,
        origin: 'INFERRED_CONST',
        evaluatedAt: observedMm,
        alternatives: [],
      };
    }

    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0];
    const alternatives = candidates.slice(1, 4).map((c) => ({
      formula: c.formula,
      confidence: Math.max(0.3, 1 - c.score / 20),
      origin: 'INFERRED_LIB',
    }));

    return {
      formula: best.formula,
      confidence: Math.max(0.5, 1 - best.score / 20),
      origin: 'INFERRED_LIB',
      evaluatedAt: best.evaluated,
      alternatives,
    };
  }

  private matchQuantity(observedQty: number, _presets: any[]): Suggestion {
    // PolyBoard and most CAD exports already multiply — so qty is typically a constant.
    const n = Math.max(1, Math.round(observedQty));
    return {
      formula: String(n),
      confidence: 0.95,
      origin: 'INFERRED_CONST',
      evaluatedAt: n,
      alternatives: [],
    };
  }

  private safeEval(formula: string, dims: Dims): number | null {
    try {
      const ctx: Record<string, number> = {
        W: dims.W || 0,
        H: dims.H || 0,
        D: dims.D || 0,
        T: dims.T || 0,
        BACK_T: dims.BACK_T ?? 3,
        KICK: dims.KICK ?? 80,
        SIDE_T: dims.SIDE_T ?? dims.T ?? 18,
        TOP_T: dims.TOP_T ?? dims.T ?? 18,
        BOTTOM_T: dims.BOTTOM_T ?? dims.T ?? 18,
      };
      for (const [k, v] of Object.entries(dims)) {
        if (typeof v === 'number') ctx[k] = v;
      }
      const result = evaluateFormula(formula, ctx);
      return typeof result === 'number' && Number.isFinite(result) ? result : null;
    } catch {
      return null;
    }
  }

  private formatLinearFormula(a: number, b: number, c: number, d: number, e: number): string {
    const parts: string[] = [];
    const pushTerm = (coef: number, name: string) => {
      if (coef === 0) return;
      const sign = coef > 0 ? (parts.length ? ' + ' : '') : parts.length ? ' - ' : '-';
      const mag = Math.abs(coef);
      parts.push(`${sign}${mag === 1 ? name : `${mag} * ${name}`}`);
    };
    pushTerm(a, 'W');
    pushTerm(b, 'H');
    pushTerm(c, 'D');
    pushTerm(d, 'T');
    if (e !== 0) {
      const sign = e > 0 ? (parts.length ? ' + ' : '') : parts.length ? ' - ' : '-';
      parts.push(`${sign}${Math.abs(e)}`);
    }
    return parts.join('').trim() || '0';
  }
}
