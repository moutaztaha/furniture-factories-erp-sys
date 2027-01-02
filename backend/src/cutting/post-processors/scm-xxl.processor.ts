import {
  CncExportOptions,
  CncFormatMeta,
  CncPostProcessor,
  CncSheetJob,
  effectiveDims,
  fmt,
  sanitizeId,
} from './types';

export class ScmXxlPostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'xxl',
    label: 'SCM Xilog (.xxl)',
    extension: 'xxl',
    mimeType: 'text/plain; charset=utf-8',
    category: 'cnc',
    description: 'SCM Xilog XXL program with panel header, vertical boring (XBO), grooves, and routing (XG0/XL2P).',
  };

  export(sheets: CncSheetJob[], options?: CncExportOptions): string {
    const toolDia = options?.toolDiameter ?? 6;
    const out: string[] = [];

    for (const sheet of sheets) {
      out.push(
        `H DX=${fmt(sheet.sheetWidth)} DY=${fmt(sheet.sheetHeight)} DZ=${fmt(sheet.thickness)} -A C=0 T=0 R=1 *MM /"${sanitizeId(sheet.materialCode)}"`,
        'C=1',
      );

      for (const part of sheet.parts) {
        const { w, h } = effectiveDims(part);
        out.push(`; PART ${part.partName}`);

        for (const op of part.operations || []) {
          if (op.type === 'drill') {
            out.push(
              `XBO X=${fmt(part.x + op.x)} Y=${fmt(part.y + op.y)} Z=${fmt(op.depth)} D=${fmt(op.diameter)} V=2000`,
            );
          } else if (op.type === 'groove') {
            out.push(
              `XG0 X=${fmt(part.x + op.x1)} Y=${fmt(part.y + op.y1)} Z=${fmt(op.depth)} D=${fmt(op.width)}`,
              `XL2P X=${fmt(part.x + op.x2)} Y=${fmt(part.y + op.y2)}`,
            );
          }
        }

        const cutZ = fmt(sheet.thickness + 0.5);
        out.push(
          `XG0 X=${fmt(part.x)} Y=${fmt(part.y)} Z=${cutZ} D=${fmt(toolDia)} T=101`,
          `XL2P X=${fmt(part.x + w)} Y=${fmt(part.y)}`,
          `XL2P X=${fmt(part.x + w)} Y=${fmt(part.y + h)}`,
          `XL2P X=${fmt(part.x)} Y=${fmt(part.y + h)}`,
          `XL2P X=${fmt(part.x)} Y=${fmt(part.y)}`,
        );
      }

      out.push('N X=0 Y=0', '');
    }

    return out.join('\n');
  }
}

export class ScmXcsPostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'xcs',
    label: 'SCM Maestro (.xcs)',
    extension: 'xcs',
    mimeType: 'text/plain; charset=utf-8',
    category: 'cnc',
    description: 'SCM Maestro XCS script creating finished workpiece, drilling, grooves, and panel rectangles.',
  };

  export(sheets: CncSheetJob[], options?: CncExportOptions): string {
    const toolDia = options?.toolDiameter ?? 6;
    const out: string[] = [];

    for (const sheet of sheets) {
      out.push(
        `// Furniture Factories ERP System — SCM Maestro Script (Sheet ${sheet.sheetIndex})`,
        `CreateFinishedWorkpieceBox("${sanitizeId(sheet.materialCode)}", ${fmt(sheet.sheetWidth)}, ${fmt(sheet.sheetHeight)}, ${fmt(sheet.thickness)});`,
        '',
      );

      let opIdx = 1;
      for (const part of sheet.parts) {
        const { w, h } = effectiveDims(part);
        const name = sanitizeId(part.partName);

        for (const op of part.operations || []) {
          if (op.type === 'drill') {
            out.push(
              `CreateDrill("DRILL_${opIdx}", ${fmt(part.x + op.x)}, ${fmt(part.y + op.y)}, ${fmt(op.depth)}, ${fmt(op.diameter)}, "");`,
            );
            opIdx++;
          } else if (op.type === 'groove') {
            out.push(
              `CreateSegment("GRV_${opIdx}", ${fmt(part.x + op.x1)}, ${fmt(part.y + op.y1)}, ${fmt(part.x + op.x2)}, ${fmt(part.y + op.y2)});`,
              `CreateRoughFinish("GRV_OP_${opIdx}", ${fmt(op.depth)}, "", ${fmt(op.width)});`,
            );
            opIdx++;
          }
        }

        out.push(
          `CreateRectangle("PART_${opIdx}_${name}", ${fmt(part.x)}, ${fmt(part.y)}, ${fmt(w)}, ${fmt(h)});`,
          `CreateRoughFinish("CUT_${opIdx}", ${fmt(sheet.thickness + 0.5)}, "", ${fmt(toolDia)});`,
          '',
        );
        opIdx++;
      }
    }

    return out.join('\n');
  }
}
