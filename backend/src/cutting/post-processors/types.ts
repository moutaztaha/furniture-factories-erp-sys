export type CncExportFormat = 'dxf' | 'gcode' | 'cix' | 'mpr' | 'xxl' | 'xcs' | 'ptx' | 'saw';

export type CncMachiningOp =
  | {
      type: 'drill';
      x: number;
      y: number;
      diameter: number;
      depth: number;
      side?: 'top' | 'bottom' | 'left' | 'right' | 'front' | 'back';
    }
  | {
      type: 'groove';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width: number;
      depth: number;
    };

export interface CncPart {
  partId: string;
  partName: string;
  orderNumber?: string;
  configuredItemCode?: string;
  materialCode?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  thickness: number;
  rotated?: boolean;
  grainDirection?: string;
  edgeBandSides?: string;
  edgeBandThickness?: number;
  operations?: CncMachiningOp[];
}

export interface CncSheetJob {
  sheetId: string;
  sheetIndex: number;
  materialCode: string;
  materialName: string;
  thickness: number;
  sheetWidth: number;
  sheetHeight: number;
  kerfWidth?: number;
  trimSize?: number;
  parts: CncPart[];
}

export interface CncExportOptions {
  safeZ?: number;
  spindleRpm?: number;
  feedRate?: number;
  plungeRate?: number;
  toolDiameter?: number;
}

export interface CncFormatMeta {
  format: CncExportFormat;
  label: string;
  extension: string;
  mimeType: string;
  category: 'cad' | 'cnc' | 'beam-saw';
  description: string;
}

export interface CncExportResult {
  format: CncExportFormat;
  filename: string;
  mimeType: string;
  content: string;
}

export interface CncPostProcessor {
  readonly meta: CncFormatMeta;
  export(sheets: CncSheetJob[], options?: CncExportOptions): string;
}

export function effectiveDims(part: CncPart): { w: number; h: number } {
  return part.rotated
    ? { w: part.height, h: part.width }
    : { w: part.width, h: part.height };
}

export function sanitizeId(input: string, fallback = 'PART'): string {
  const cleaned = (input || fallback).replace(/[^A-Za-z0-9_-]/g, '_').replace(/_+/g, '_');
  return cleaned || fallback;
}

export function fmt(num: number, digits = 2): string {
  return Number.isFinite(num) ? num.toFixed(digits) : '0.00';
}
