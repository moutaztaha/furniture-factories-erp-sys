/**
 * Shared types for the PolyBoard CSV importer.
 *
 * PolyBoard 7.09a exports one row per part per cabinet. The column order is
 * configurable in "Cutting Lists Options → Format" and locked via a saved profile.
 *
 * Our fixed `PMS-Export` profile uses these columns (separator = `;`):
 *
 *   1.  <Project>
 *   2.  <Cabinet>
 *   3.  <Cutting List Number>
 *   4.  <Reference>                              → partName
 *   5.  <Quantity>
 *   6.  <Height>                                 → PolyBoard Height = PMS length (long side)
 *   7.  <Width>
 *   8.  <Thickness>
 *   9.  <Material with Thickness>
 *   10. <Grain Direction>
 *   11. <Top Edge present>
 *   12. <Top Edge Material with Thickness>
 *   13. <Bottom Edge present>
 *   14. <Bottom Edge Material with Thickness>
 *   15. <Left Edge present>
 *   16. <Left Edge Material with Thickness>
 *   17. <Right Edge present>
 *   18. <Right Edge Material with Thickness>
 *   19. <Oversizing (Height)>
 *   20. <Oversizing (Width)>
 *   21. <Tooling File First Face>
 *   22. <Tooling File Second Face>
 */

export const POLYBOARD_PMS_EXPORT_COLUMNS = [
  'project',
  'cabinet',
  'cuttingListNumber',
  'reference',
  'quantity',
  'height',
  'width',
  'thickness',
  'materialWithThickness',
  'grainDirection',
  'topEdgePresent',
  'topEdgeMaterialWithThickness',
  'bottomEdgePresent',
  'bottomEdgeMaterialWithThickness',
  'leftEdgePresent',
  'leftEdgeMaterialWithThickness',
  'rightEdgePresent',
  'rightEdgeMaterialWithThickness',
  'oversizingHeight',
  'oversizingWidth',
  'toolingFileFirstFace',
  'toolingFileSecondFace',
] as const;

export type PolyBoardColumn = (typeof POLYBOARD_PMS_EXPORT_COLUMNS)[number];

export interface RawPolyBoardRow {
  project: string;
  cabinet: string;
  cuttingListNumber: string;
  reference: string;
  quantity: number;
  height: number;              // PolyBoard long dim (= PMS length)
  width: number;               // PolyBoard short dim
  thickness: number;
  materialWithThickness: string;
  grainDirection: string;      // raw token
  topEdgePresent: boolean;
  topEdgeMaterialWithThickness: string;
  bottomEdgePresent: boolean;
  bottomEdgeMaterialWithThickness: string;
  leftEdgePresent: boolean;
  leftEdgeMaterialWithThickness: string;
  rightEdgePresent: boolean;
  rightEdgeMaterialWithThickness: string;
  oversizingHeight: number;
  oversizingWidth: number;
  toolingFileFirstFace: string;
  toolingFileSecondFace: string;
}

export interface MatchedRow extends RawPolyBoardRow {
  matchStatus: 'EXACT' | 'ALIAS' | 'FUZZY' | 'UNMATCHED';
  matchConfidence: number; // 0..1
  materialId: string | null;
  edgeBandMaterialId: string | null;
  edgeBandThickness: number | null;
  edgeBandSides: string;  // ALL | LW | L1 | L2 | L1W1 | W1 | W2 | ... | '' when none
  // Normalized grain direction for BomPart
  normalizedGrain: 'NONE' | 'LENGTH' | 'WIDTH';
  // Optional DXF path once the dxfZip has been indexed.
  toolingDxfPath?: string;
}

export interface CabinetPreview {
  cabinet: string;
  cuttingListNumber: string;
  partCount: number;
  parts: MatchedRow[];
  /** Detected overall W/H/D of the cabinet (outer bounding box of panels). */
  detectedDims: { W: number; H: number; D: number; T: number };
  /** Structural hash, used to match prior imports of the same cabinet. */
  sourceSignature?: string;
  /** If the signature matches an existing non-archived template. */
  matchedTemplateId?: string;
  matchedTemplateName?: string;
}

export interface ImportPreview {
  importId: string;
  projectName: string | null;
  rowCount: number;
  matchedCount: number;
  unmatchedCount: number;
  cabinets: CabinetPreview[];
  /** Unique material labels in the CSV that didn't match. The UI lets the user alias them. */
  unmatchedMaterials: Array<{ label: string; rowCount: number }>;
}
