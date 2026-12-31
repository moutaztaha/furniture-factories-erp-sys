import { Injectable, BadRequestException } from '@nestjs/common';
import * as Papa from 'papaparse';
import { POLYBOARD_PMS_EXPORT_COLUMNS, RawPolyBoardRow } from './polyboard.types';

/**
 * CSV and PDF parser for PolyBoard exports.
 * Accepts CSV (PMS-Export 22-column profile or default 15-column profile) and PDF cutting lists.
 */
@Injectable()
export class PolyBoardParser {
  /** Parse a buffer (raw file contents) into typed rows. */
  async parse(buffer: Buffer, filename?: string): Promise<RawPolyBoardRow[]> {
    const isPdf = filename?.toLowerCase().endsWith('.pdf') || 
                  (buffer.length >= 4 && buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46);

    if (isPdf) {
      return this.parsePdf(buffer);
    }

    const text = this.decode(buffer);
    const delimiter = this.detectDelimiter(text);

    const parsed = Papa.parse<string[]>(text, {
      delimiter,
      skipEmptyLines: true,
      transform: (v: string) => (typeof v === 'string' ? v.trim() : v),
    });

    if (parsed.errors?.length) {
      const fatal = parsed.errors.find((e) => e.type === 'Delimiter' || e.type === 'Quotes');
      if (fatal) throw new BadRequestException(`CSV parse error: ${fatal.message}`);
    }

    const rows = parsed.data.filter((r) => Array.isArray(r) && r.length > 1);
    if (!rows.length) throw new BadRequestException(`No rows found in ${filename || 'CSV'}`);

    // Determine if it is 15-column format by checking the maximum columns in rows
    const maxCols = Math.max(...rows.map((row) => row.length));
    const is15Col = maxCols <= 15;

    // Skip optional header row (PolyBoard usually omits it but some users enable it)
    const startIdx = this.looksLikeHeader(rows[0]) ? 1 : 0;

    return rows.slice(startIdx).map((r, i) => this.rowToTyped(r, i + startIdx + 1, is15Col));
  }

  private async parsePdf(buffer: Buffer): Promise<RawPolyBoardRow[]> {
    let mupdf: any;
    try {
      mupdf = await (Function('return import("mupdf")')() as Promise<any>);
    } catch (err: any) {
      throw new BadRequestException(`Failed to import mupdf: ${err?.message || 'unknown'}`);
    }

    let doc: any;
    try {
      doc = mupdf.Document.openDocument(buffer, 'application/pdf');
    } catch (err: any) {
      throw new BadRequestException(`Failed to open PDF document: ${err?.message || 'unknown'}`);
    }

    const numPages = doc.countPages();
    const rows: RawPolyBoardRow[] = [];

    // State for tracking active cabinet and active material
    let activeCabinet = 'Cabinet';
    let currentMaterialName = '';
    let currentSheetSize = '';
    let currentThickness = 18; // default fallback

    // Dynamic header alignment X coordinates (fallback defaults)
    let activeHeaderX = [65, 103, 214, 260, 304, 359, 399, 479, 560, 640];

    for (let p = 0; p < numPages; p++) {
      let page: any;
      try {
        page = doc.loadPage(p);
      } catch (err) {
        continue;
      }
      
      const st = page.toStructuredText();
      const json = JSON.parse(st.asJSON());

      // Extract all spans from blocks
      const spans: Array<{ x: number; y: number; text: string }> = [];
      if (json && json.blocks) {
        for (const block of json.blocks) {
          if (block.type === 'text' && block.lines) {
            for (const line of block.lines) {
              if (line.text && line.text.trim()) {
                spans.push({
                  x: line.x,
                  y: line.y,
                  text: line.text.trim(),
                });
              }
            }
          }
        }
      }

      if (spans.length === 0) continue;

      // Group spans into lines by Y coordinate
      // Sort spans by Y ascending, then X ascending
      spans.sort((a, b) => a.y - b.y || a.x - b.x);

      const groupedRows: Array<Array<{ x: number; y: number; text: string }>> = [];
      let currentRow: Array<{ x: number; y: number; text: string }> = [];

      for (const span of spans) {
        if (currentRow.length === 0) {
          currentRow.push(span);
        } else {
          // Calculate average Y of current row
          const avgY = currentRow.reduce((sum, s) => sum + s.y, 0) / currentRow.length;
          if (Math.abs(span.y - avgY) <= 5) {
            currentRow.push(span);
          } else {
            groupedRows.push(currentRow);
            currentRow = [span];
          }
        }
      }
      if (currentRow.length > 0) {
        groupedRows.push(currentRow);
      }

      // Process each row
      for (const rowSpans of groupedRows) {
        // Sort rowSpans by X coordinate
        rowSpans.sort((a, b) => a.x - b.x);

        const rowText = rowSpans.map(s => s.text).join(' ');

        // Check for Cabinet Name in page headers (Y < 120, starts with "CABINET")
        const firstSpan = rowSpans[0];
        if (rowSpans.length === 1 && firstSpan.y < 120 && firstSpan.text.toUpperCase().startsWith('CABINET')) {
          activeCabinet = firstSpan.text;
          continue;
        }

        // Check for material header
        if (rowText.includes('Cutting List (Overall Dimensions)')) {
          const headerClean = rowText.replace(/Cutting List\s*\(Overall Dimensions\)/i, '').trim();
          const commaIndex = headerClean.indexOf(',');
          if (commaIndex !== -1) {
            const firstPart = headerClean.substring(0, commaIndex).trim();
            const secondPart = headerClean.substring(commaIndex + 1).trim();
            currentThickness = parseFloat(secondPart) || 18;

            const sizeRegex = /-(\d+\*\d+)$/;
            const sizeMatch = firstPart.match(sizeRegex);
            if (sizeMatch) {
              currentSheetSize = sizeMatch[1];
              currentMaterialName = firstPart.substring(0, firstPart.length - sizeMatch[0].length).trim();
            } else {
              currentMaterialName = firstPart;
              currentSheetSize = '';
            }
          } else {
            currentMaterialName = headerClean;
            currentThickness = 18;
            currentSheetSize = '';
          }
          continue;
        }

        // Check for header row and extract X coordinates dynamically
        if (rowText.includes('Height') && rowText.includes('Width') && rowText.includes('Quantity')) {
          const newHeaderX = [...activeHeaderX];
          for (const span of rowSpans) {
            const t = span.text.trim().toLowerCase();
            if (t === 'num') newHeaderX[0] = span.x;
            else if (t === 'reference') newHeaderX[1] = span.x;
            else if (t === 'height') newHeaderX[2] = span.x;
            else if (t === 'width') newHeaderX[3] = span.x;
            else if (t === 'quantity') newHeaderX[4] = span.x;
            else if (t === 'grain') newHeaderX[5] = span.x;
            else if (t === 'left edge') newHeaderX[6] = span.x;
            else if (t === 'right edge') newHeaderX[7] = span.x;
            else if (t === 'bottom edge') newHeaderX[8] = span.x;
            else if (t === 'top edge') newHeaderX[9] = span.x;
          }
          activeHeaderX = newHeaderX;
          continue;
        }

        // A valid part row must have a numeric 'Num' (col 0) close to Col 0 X header position.
        const numVal = parseInt(firstSpan.text, 10);
        const diffNumX = Math.abs(firstSpan.x - activeHeaderX[0]);
        if (isNaN(numVal) || diffNumX > 35) {
          continue;
        }

        // Initialize column values for this row
        const cols: string[] = new Array(10).fill('');

        // Map each span in the row to its nearest column header by X coordinate
        for (const span of rowSpans) {
          const x = span.x;
          let minDiff = Infinity;
          let colIdx = -1;
          for (let i = 0; i < activeHeaderX.length; i++) {
            const diff = Math.abs(x - activeHeaderX[i]);
            if (diff < minDiff) {
              minDiff = diff;
              colIdx = i;
            }
          }

          if (colIdx !== -1 && minDiff < 35) {
            if (cols[colIdx] !== '') {
              cols[colIdx] += ' ' + span.text;
            } else {
              cols[colIdx] = span.text;
            }
          }
        }

        const [
          numStr, reference, height, width, quantity, grain,
          leftEdge, rightEdge, bottomEdge, topEdge
        ] = cols;

        const num = (v: string) => {
          if (v == null || v === '') return 0;
          const n = Number(String(v).replace(',', '.').replace(/[^\d.\-]/g, ''));
          return Number.isFinite(n) ? n : 0;
        };
        const isEdgePresent = (mat: string) => {
          if (!mat) return false;
          const m = mat.trim().toLowerCase();
          return m !== '' && m !== '0' && m !== 'none' && m !== 'no' && m !== 'false';
        };

        const materialWithThickness = currentMaterialName 
          ? (currentSheetSize ? `${currentMaterialName}-${currentSheetSize}, ${currentThickness}` : `${currentMaterialName}, ${currentThickness}`)
          : 'Unknown';

        rows.push({
          project: '',
          cabinet: activeCabinet,
          cuttingListNumber: numStr || '',
          reference: reference || '',
          quantity: Math.max(1, Math.round(num(quantity) || 1)),
          height: num(height),
          width: num(width),
          thickness: currentThickness,
          materialWithThickness: materialWithThickness,
          grainDirection: grain || '',
          leftEdgePresent: isEdgePresent(leftEdge),
          leftEdgeMaterialWithThickness: leftEdge || '',
          rightEdgePresent: isEdgePresent(rightEdge),
          rightEdgeMaterialWithThickness: rightEdge || '',
          bottomEdgePresent: isEdgePresent(bottomEdge),
          bottomEdgeMaterialWithThickness: bottomEdge || '',
          topEdgePresent: isEdgePresent(topEdge),
          topEdgeMaterialWithThickness: topEdge || '',
          oversizingHeight: 0,
          oversizingWidth: 0,
          toolingFileFirstFace: '',
          toolingFileSecondFace: '',
        });
      }
    }

    if (!rows.length) {
      throw new BadRequestException('No parts parsed from PDF file.');
    }

    return rows;
  }

  private decode(buffer: Buffer): string {
    // Detect BOM (UTF-8) or fall back to Windows-1256 for Arabic exports
    if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
      return buffer.slice(3).toString('utf-8');
    }
    // Heuristic: if high-bit characters look mostly like valid UTF-8, use it; otherwise cp1256
    const asUtf8 = buffer.toString('utf-8');
    const replacementChars = (asUtf8.match(/\uFFFD/g) || []).length;
    if (replacementChars > asUtf8.length * 0.02) {
      try {
        // Node has no built-in cp1256; use Buffer's 'latin1' as a graceful fallback.
        return buffer.toString('latin1');
      } catch {
        /* ignore */
      }
    }
    return asUtf8;
  }

  private detectDelimiter(sample: string): string {
    const firstLine = (sample.split(/\r?\n/)[0] || '').slice(0, 400);
    const semi = (firstLine.match(/;/g) || []).length;
    const comma = (firstLine.match(/,/g) || []).length;
    const tab = (firstLine.match(/\t/g) || []).length;
    if (semi >= comma && semi >= tab) return ';';
    if (tab > comma) return '\t';
    return ',';
  }

  private looksLikeHeader(row: string[]): boolean {
    const joined = row.join('|').toLowerCase();
    return /project|cabinet|reference|quantity|height|width|material/.test(joined);
  }

  private rowToTyped(r: string[], lineNumber: number, is15Col: boolean): RawPolyBoardRow {
    const num = (v: string) => {
      if (v == null || v === '') return 0;
      const n = Number(String(v).replace(',', '.').replace(/[^\d.\-]/g, ''));
      return Number.isFinite(n) ? n : 0;
    };
    const bool = (v: string) => {
      if (!v) return false;
      const t = String(v).trim().toLowerCase();
      return t === 'yes' || t === 'y' || t === 'true' || t === '1' || t === 'oui' || t === 'si' || t === 'نعم';
    };
    const isEdgePresent = (mat: string) => {
      if (!mat) return false;
      const m = mat.trim().toLowerCase();
      return m !== '' && m !== '0' && m !== 'none' && m !== 'no' && m !== 'false';
    };

    if (is15Col) {
      const cols = [...r];
      while (cols.length < 15) cols.push('');

      const [
        height, width, quantity, material, thickness, reference, grain,
        leftEdgeMat, leftEdgeThick, rightEdgeMat, rightEdgeThick,
        bottomEdgeMat, bottomEdgeThick, topEdgeMat, topEdgeThick
      ] = cols;

      const currentThickness = num(thickness);

      const row: RawPolyBoardRow = {
        project: '',
        cabinet: `Row ${lineNumber}`,
        cuttingListNumber: String(lineNumber),
        reference: reference || '',
        quantity: Math.max(1, Math.round(num(quantity) || 1)),
        height: num(height),
        width: num(width),
        thickness: currentThickness,
        materialWithThickness: material || '',
        grainDirection: grain || '',
        leftEdgePresent: isEdgePresent(leftEdgeMat),
        leftEdgeMaterialWithThickness: leftEdgeMat && leftEdgeThick ? `${leftEdgeMat} ${leftEdgeThick}mm` : (leftEdgeMat || ''),
        rightEdgePresent: isEdgePresent(rightEdgeMat),
        rightEdgeMaterialWithThickness: rightEdgeMat && rightEdgeThick ? `${rightEdgeMat} ${rightEdgeThick}mm` : (rightEdgeMat || ''),
        bottomEdgePresent: isEdgePresent(bottomEdgeMat),
        bottomEdgeMaterialWithThickness: bottomEdgeMat && bottomEdgeThick ? `${bottomEdgeMat} ${bottomEdgeThick}mm` : (bottomEdgeMat || ''),
        topEdgePresent: isEdgePresent(topEdgeMat),
        topEdgeMaterialWithThickness: topEdgeMat && topEdgeThick ? `${topEdgeMat} ${topEdgeThick}mm` : (topEdgeMat || ''),
        oversizingHeight: 0,
        oversizingWidth: 0,
        toolingFileFirstFace: '',
        toolingFileSecondFace: '',
      };
      return row;
    }

    const cols = [...r];
    while (cols.length < POLYBOARD_PMS_EXPORT_COLUMNS.length) cols.push('');

    const [
      project, cabinet, cuttingListNumber, reference, quantity,
      height, width, thickness, materialWithThickness, grainDirection,
      topEdgePresent, topEdgeMaterialWithThickness,
      bottomEdgePresent, bottomEdgeMaterialWithThickness,
      leftEdgePresent, leftEdgeMaterialWithThickness,
      rightEdgePresent, rightEdgeMaterialWithThickness,
      oversizingHeight, oversizingWidth,
      toolingFileFirstFace, toolingFileSecondFace,
    ] = cols;

    const row: RawPolyBoardRow = {
      project: project || '',
      cabinet: cabinet || `Row ${lineNumber}`,
      cuttingListNumber: cuttingListNumber || '',
      reference: reference || '',
      quantity: Math.max(1, Math.round(num(quantity) || 1)),
      height: num(height),
      width: num(width),
      thickness: num(thickness),
      materialWithThickness: materialWithThickness || '',
      grainDirection: grainDirection || '',
      topEdgePresent: bool(topEdgePresent),
      topEdgeMaterialWithThickness: topEdgeMaterialWithThickness || '',
      bottomEdgePresent: bool(bottomEdgePresent),
      bottomEdgeMaterialWithThickness: bottomEdgeMaterialWithThickness || '',
      leftEdgePresent: bool(leftEdgePresent),
      leftEdgeMaterialWithThickness: leftEdgeMaterialWithThickness || '',
      rightEdgePresent: bool(rightEdgePresent),
      rightEdgeMaterialWithThickness: rightEdgeMaterialWithThickness || '',
      oversizingHeight: num(oversizingHeight),
      oversizingWidth: num(oversizingWidth),
      toolingFileFirstFace: toolingFileFirstFace || '',
      toolingFileSecondFace: toolingFileSecondFace || '',
    };

    return row;
  }
}
