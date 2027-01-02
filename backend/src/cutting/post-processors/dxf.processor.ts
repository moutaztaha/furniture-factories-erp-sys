import {
  CncExportOptions,
  CncFormatMeta,
  CncPostProcessor,
  CncSheetJob,
  effectiveDims,
  fmt,
} from './types';

function dxfRect(layer: string, x: number, y: number, w: number, h: number): string[] {
  const pts: Array<[number, number, number, number]> = [
    [x, y, x + w, y],
    [x + w, y, x + w, y + h],
    [x + w, y + h, x, y + h],
    [x, y + h, x, y],
  ];
  const lines: string[] = [];
  for (const [x1, y1, x2, y2] of pts) {
    lines.push(
      '0', 'LINE',
      '8', layer,
      '10', fmt(x1), '20', fmt(y1), '30', '0.00',
      '11', fmt(x2), '21', fmt(y2), '31', '0.00',
    );
  }
  return lines;
}

function dxfCircle(layer: string, cx: number, cy: number, radius: number): string[] {
  return [
    '0', 'CIRCLE',
    '8', layer,
    '10', fmt(cx), '20', fmt(cy), '30', '0.00',
    '40', fmt(radius),
  ];
}

function dxfText(layer: string, x: number, y: number, height: number, text: string): string[] {
  return [
    '0', 'TEXT',
    '8', layer,
    '10', fmt(x), '20', fmt(y), '30', '0.00',
    '40', fmt(height),
    '1', text.replace(/[\r\n]+/g, ' ').slice(0, 80),
  ];
}

export class DxfPostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'dxf',
    label: 'AutoCAD DXF',
    extension: 'dxf',
    mimeType: 'application/dxf; charset=utf-8',
    category: 'cad',
    description: 'Layered 2D DXF with sheet outline, panel cuts, drilling holes, grooves, and labels.',
  };

  export(sheets: CncSheetJob[], _options?: CncExportOptions): string {
    const out: string[] = [
      '0', 'SECTION',
      '2', 'HEADER',
      '9', '$ACADVER', '1', 'AC1009',
      '9', '$INSUNITS', '70', '4', // millimeters
      '0', 'ENDSEC',
      '0', 'SECTION',
      '2', 'TABLES',
      '0', 'TABLE', '2', 'LAYER', '70', '5',
    ];

    const layers: Array<[string, string]> = [
      ['SHEET_OUTLINE', '8'],
      ['PANEL_CUT', '1'],
      ['DRILLING', '3'],
      ['GROOVING', '5'],
      ['LABELS', '7'],
    ];
    for (const [name, color] of layers) {
      out.push('0', 'LAYER', '2', name, '70', '0', '62', color, '6', 'CONTINUOUS');
    }
    out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

    let offsetX = 0;
    const sheetGap = 250;

    for (const sheet of sheets) {
      out.push(...dxfRect('SHEET_OUTLINE', offsetX, 0, sheet.sheetWidth, sheet.sheetHeight));
      out.push(
        ...dxfText(
          'LABELS',
          offsetX + 10,
          sheet.sheetHeight + 25,
          28,
          `SHEET ${sheet.sheetIndex} - ${sheet.materialCode || sheet.materialName} (${sheet.thickness}mm)`,
        ),
      );

      for (const part of sheet.parts) {
        const { w, h } = effectiveDims(part);
        const px = offsetX + part.x;
        const py = part.y;
        out.push(...dxfRect('PANEL_CUT', px, py, w, h));
        out.push(
          ...dxfText(
            'LABELS',
            px + 10,
            py + h / 2,
            Math.max(12, Math.min(24, Math.min(w, h) * 0.12)),
            `${part.partName} (${Math.round(w)}x${Math.round(h)})`,
          ),
        );

        for (const op of part.operations || []) {
          if (op.type === 'drill') {
            out.push(...dxfCircle('DRILLING', px + op.x, py + op.y, op.diameter / 2));
          } else if (op.type === 'groove') {
            out.push(
              '0', 'LINE', '8', 'GROOVING',
              '10', fmt(px + op.x1), '20', fmt(py + op.y1), '30', '0.00',
              '11', fmt(px + op.x2), '21', fmt(py + op.y2), '31', '0.00',
            );
          }
        }
      }

      offsetX += sheet.sheetWidth + sheetGap;
    }

    out.push('0', 'ENDSEC', '0', 'EOF', '');
    return out.join('\n');
  }
}
