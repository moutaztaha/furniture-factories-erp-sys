import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MatchedRow, RawPolyBoardRow } from './polyboard.types';

/**
 * Fuzzy material matcher + edge-sides translator for PolyBoard import rows.
 *
 * Matching order:
 *   1. MaterialAlias (remembered from previous imports)
 *   2. Exact code/name match (case-insensitive)
 *   3. Name + thickness substring match ("Egger MDF 18mm" → any MDF material with thickness 18)
 *   4. Token overlap / Jaccard similarity ≥ 0.5
 */
@Injectable()
export class PolyBoardMatcher {
  constructor(private readonly prisma: PrismaService) {}

  async matchRows(tenantId: string, rows: RawPolyBoardRow[]): Promise<MatchedRow[]> {
    const materials = await this.prisma.material.findMany({ where: { tenantId } });
    const aliases = await this.prisma.materialAlias.findMany({
      where: { tenantId, source: 'POLYBOARD' },
    });
    const aliasMap = new Map(aliases.map((a) => [a.alias.toLowerCase().trim(), a.materialId]));

    return rows.map((row) => this.matchRow(row, materials, aliasMap));
  }

  private matchRow(
    row: RawPolyBoardRow,
    materials: any[],
    aliasMap: Map<string, string>,
  ): MatchedRow {
    const matFind = this.resolveMaterial(row.materialWithThickness, row.thickness, materials, aliasMap);
    const edgeSides = this.computeEdgeSides(row);
    const edgeMaterialLabel = this.firstPresentEdgeMaterial(row);
    const edgeMatch = edgeMaterialLabel
      ? this.resolveMaterial(edgeMaterialLabel, this.extractThicknessFromLabel(edgeMaterialLabel) ?? 1, materials, aliasMap)
      : { id: null, confidence: 1, status: 'UNMATCHED' as const };

    return {
      ...row,
      matchStatus: matFind.status,
      matchConfidence: matFind.confidence,
      materialId: matFind.id,
      edgeBandMaterialId: edgeMatch.id,
      edgeBandThickness: edgeMaterialLabel ? this.extractThicknessFromLabel(edgeMaterialLabel) : null,
      edgeBandSides: edgeSides,
      normalizedGrain: this.normalizeGrain(row.grainDirection),
    };
  }

  /** Convert the 4 edge-present booleans into the PMS edge-sides token used by BomPart/CuttingPart. */
  computeEdgeSides(row: RawPolyBoardRow): string {
    // Convention: long side (parallel to grain) = L, short side = W.
    // PolyBoard reports edges as top/bottom (along the Width axis) and left/right (along the Height axis).
    // Height is the long dim → left/right are on the long side → L (1 or 2).
    // Width is the short dim → top/bottom are on the short side → W (1 or 2).
    const l = (row.leftEdgePresent ? 1 : 0) + (row.rightEdgePresent ? 1 : 0);
    const w = (row.topEdgePresent ? 1 : 0) + (row.bottomEdgePresent ? 1 : 0);
    if (l === 2 && w === 2) return 'ALL';
    if (l === 2 && w === 1) return 'L2W1';
    if (l === 1 && w === 2) return 'L1W2';
    if (l === 2 && w === 0) return 'L2';
    if (l === 0 && w === 2) return 'W2';
    if (l === 1 && w === 1) return 'L1W1';
    if (l === 1 && w === 0) return 'L1';
    if (l === 0 && w === 1) return 'W1';
    return '';
  }

  private normalizeGrain(raw: string): 'NONE' | 'LENGTH' | 'WIDTH' {
    const v = (raw || '').toLowerCase().trim();
    if (!v || v === 'none' || v === 'no' || v === '0' || v === 'false') return 'NONE';
    if (v.includes('reverse') || v.includes('width') || v === 'w') return 'WIDTH';
    if (v.includes('length') || v.includes('long') || v === 'l' || v === 'h' || v === 'yes' || v === 'y' || v === 'true' || v === '1' || v === 'نعم') return 'LENGTH';
    return 'NONE';
  }

  private firstPresentEdgeMaterial(row: RawPolyBoardRow): string {
    if (row.topEdgePresent && row.topEdgeMaterialWithThickness) return row.topEdgeMaterialWithThickness;
    if (row.bottomEdgePresent && row.bottomEdgeMaterialWithThickness) return row.bottomEdgeMaterialWithThickness;
    if (row.leftEdgePresent && row.leftEdgeMaterialWithThickness) return row.leftEdgeMaterialWithThickness;
    if (row.rightEdgePresent && row.rightEdgeMaterialWithThickness) return row.rightEdgeMaterialWithThickness;
    return '';
  }

  private extractThicknessFromLabel(label: string): number | null {
    // Extract patterns like "18mm", "18 mm", "1mm", "0.4mm"
    const m = String(label).match(/(\d+(?:[.,]\d+)?)\s*mm/i);
    if (m) return Number(m[1].replace(',', '.'));
    return null;
  }

  /** Main material resolution routine. */
  private resolveMaterial(
    label: string,
    thicknessHint: number,
    materials: any[],
    aliasMap: Map<string, string>,
  ): { id: string | null; confidence: number; status: 'EXACT' | 'ALIAS' | 'FUZZY' | 'UNMATCHED' } {
    const trimmed = (label || '').trim();
    if (!trimmed) return { id: null, confidence: 0, status: 'UNMATCHED' };

    const key = trimmed.toLowerCase();

    // 1. Alias table
    const aliasHit = aliasMap.get(key);
    if (aliasHit) return { id: aliasHit, confidence: 0.99, status: 'ALIAS' };

    // 2. Exact code or name match
    for (const m of materials) {
      const code = String(m.code || '').toLowerCase();
      const name = String(m.name || '').toLowerCase();
      if (code === key || name === key) return { id: m.id, confidence: 1, status: 'EXACT' };
    }

    // Build extracted hints from label
    const labelThickness = this.extractThicknessFromLabel(trimmed) ?? thicknessHint ?? null;
    const labelTokens = this.tokenize(trimmed);

    // 3. Substring match constrained by thickness
    const substringCandidates: Array<{ id: string; score: number }> = [];
    for (const m of materials) {
      const haystack = `${m.code} ${m.name} ${m.brand || ''}`.toLowerCase();
      const substringHits = labelTokens.filter((t) => t.length > 2 && haystack.includes(t)).length;
      if (substringHits === 0) continue;
      let score = substringHits / Math.max(1, labelTokens.length);

      // Thickness constraint — if both the label and material specify, they must match
      if (labelThickness != null && m.thickness != null) {
        if (Math.abs(m.thickness - labelThickness) > 0.1) continue;
        score += 0.25;
      }
      substringCandidates.push({ id: m.id, score });
    }

    // 4. Jaccard similarity of token sets
    const jaccardCandidates: Array<{ id: string; score: number }> = [];
    for (const m of materials) {
      const matTokens = this.tokenize(`${m.code} ${m.name} ${m.brand || ''}`);
      const score = this.jaccard(new Set(labelTokens), new Set(matTokens));
      if (score >= 0.5) jaccardCandidates.push({ id: m.id, score });
    }

    const candidates = [...substringCandidates, ...jaccardCandidates].sort((a, b) => b.score - a.score);
    if (candidates.length && candidates[0].score >= 0.5) {
      return { id: candidates[0].id, confidence: Math.min(candidates[0].score, 0.95), status: 'FUZZY' };
    }
    return { id: null, confidence: 0, status: 'UNMATCHED' };
  }

  private tokenize(s: string): string[] {
    return String(s)
      .toLowerCase()
      .replace(/[.,;:()\[\]{}]/g, ' ')
      .split(/\s+/)
      .filter((t) => t && t.length > 1 && !['mm', 'the', 'and', 'with'].includes(t));
  }

  private jaccard(a: Set<string>, b: Set<string>): number {
    if (!a.size || !b.size) return 0;
    let inter = 0;
    a.forEach((t) => { if (b.has(t)) inter++; });
    const union = a.size + b.size - inter;
    return union > 0 ? inter / union : 0;
  }
}
