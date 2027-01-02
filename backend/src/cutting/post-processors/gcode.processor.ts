import {
  CncExportOptions,
  CncFormatMeta,
  CncPostProcessor,
  CncSheetJob,
  effectiveDims,
  fmt,
} from './types';

export class GcodePostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'gcode',
    label: 'Generic CNC G-Code',
    extension: 'nc',
    mimeType: 'text/plain; charset=utf-8',
    category: 'cnc',
    description: 'Standard metric 3-axis CNC router G-code (.nc) for nested panel cutting, drilling, and grooving.',
  };

  export(sheets: CncSheetJob[], options?: CncExportOptions): string {
    const safeZ = options?.safeZ ?? 20;
    const rpm = options?.spindleRpm ?? 18000;
    const feed = options?.feedRate ?? 4000;
    const plunge = options?.plungeRate ?? 1500;
    const toolDia = options?.toolDiameter ?? 6;

    const out: string[] = [
      '(Furniture Factories ERP System - Generic CNC G-Code)',
      `(Tool diameter: ${fmt(toolDia)} mm | Feed: ${feed} mm/min | RPM: ${rpm})`,
      'G21 (Metric mm)',
      'G90 (Absolute positioning)',
      'G17 (XY plane)',
      `G0 Z${fmt(safeZ)}`,
      `M3 S${rpm}`,
      '',
    ];

    for (const sheet of sheets) {
      const cutZ = -(sheet.thickness > 0 ? sheet.thickness + 0.5 : 18.5);
      out.push(
        `(=== SHEET ${sheet.sheetIndex}: ${sheet.materialCode || sheet.materialName} ${sheet.sheetWidth}x${sheet.sheetHeight}x${sheet.thickness}mm ===)`,
      );

      for (const part of sheet.parts) {
        const { w, h } = effectiveDims(part);
        out.push(`(PART: ${part.partName} [${part.partId.slice(0, 8)}] ${fmt(w)}x${fmt(h)})`);

        // Drilling and grooving before perimeter cut to maintain vacuum hold-down
        for (const op of part.operations || []) {
          if (op.type === 'drill') {
            const dx = part.x + op.x;
            const dy = part.y + op.y;
            out.push(`(DRILL D=${fmt(op.diameter)} DEPTH=${fmt(op.depth)})`);
            out.push(`G0 X${fmt(dx)} Y${fmt(dy)}`);
            out.push(`G1 Z-${fmt(op.depth)} F${plunge}`);
            out.push(`G0 Z${fmt(safeZ)}`);
          } else if (op.type === 'groove') {
            out.push(`(GROOVE W=${fmt(op.width)} DEPTH=${fmt(op.depth)})`);
            out.push(`G0 X${fmt(part.x + op.x1)} Y${fmt(part.y + op.y1)}`);
            out.push(`G1 Z-${fmt(op.depth)} F${plunge}`);
            out.push(`G1 X${fmt(part.x + op.x2)} Y${fmt(part.y + op.y2)} F${feed}`);
            out.push(`G0 Z${fmt(safeZ)}`);
          }
        }

        // Perimeter cut
        const x1 = part.x;
        const y1 = part.y;
        const x2 = part.x + w;
        const y2 = part.y + h;
        out.push(`G0 X${fmt(x1)} Y${fmt(y1)}`);
        out.push(`G1 Z${fmt(cutZ)} F${plunge}`);
        out.push(`G1 X${fmt(x2)} Y${fmt(y1)} F${feed}`);
        out.push(`G1 X${fmt(x2)} Y${fmt(y2)}`);
        out.push(`G1 X${fmt(x1)} Y${fmt(y2)}`);
        out.push(`G1 X${fmt(x1)} Y${fmt(y1)}`);
        out.push(`G0 Z${fmt(safeZ)}`);
        out.push('');
      }
    }

    out.push('M5 (Spindle stop)', 'G0 X0.00 Y0.00', 'M30 (Program end)', '');
    return out.join('\n');
  }
}
