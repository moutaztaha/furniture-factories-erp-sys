import {
  CncExportOptions,
  CncFormatMeta,
  CncPostProcessor,
  CncSheetJob,
  effectiveDims,
  fmt,
} from './types';

export class HomagMprPostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'mpr',
    label: 'Homag WoodWOP (.mpr)',
    extension: 'mpr',
    mimeType: 'text/plain; charset=utf-8',
    category: 'cnc',
    description: 'Homag WoodWOP 4.0 MPR file with workpiece block, vertical drilling, grooves, and routing contours.',
  };

  export(sheets: CncSheetJob[], options?: CncExportOptions): string {
    const toolDia = options?.toolDiameter ?? 6;
    const out: string[] = [];

    for (const sheet of sheets) {
      out.push(
        '[H',
        'VERSION="4.0"',
        'WW="6.0"',
        'OP="1"',
        'METRIC="1"',
        '',
        '[001',
        `L="${fmt(sheet.sheetWidth)}"`,
        'KM="Sheet Length"',
        `B="${fmt(sheet.sheetHeight)}"`,
        'KM="Sheet Width"',
        `T="${fmt(sheet.thickness)}"`,
        'KM="Sheet Thickness"',
        '',
        '<100 \\WerkStck\\',
        'LA="L"',
        'BR="B"',
        'DI="T"',
        'FNX="0"',
        'FNY="0"',
        '',
      );

      let contourIdx = 1;
      for (const part of sheet.parts) {
        const { w, h } = effectiveDims(part);
        out.push(`; PART: ${part.partName} (${fmt(w)}x${fmt(h)})`);

        for (const op of part.operations || []) {
          if (op.type === 'drill') {
            out.push(
              '<102 \\BohrVert\\',
              `XA="${fmt(part.x + op.x)}"`,
              `YA="${fmt(part.y + op.y)}"`,
              `BM="LS"`,
              `TI="${fmt(op.depth)}"`,
              `DU="${fmt(op.diameter)}"`,
              'AN="1"',
              '',
            );
          } else if (op.type === 'groove') {
            out.push(
              '<109 \\Nuten\\',
              `XA="${fmt(part.x + op.x1)}"`,
              `YA="${fmt(part.y + op.y1)}"`,
              `XE="${fmt(part.x + op.x2)}"`,
              `YE="${fmt(part.y + op.y2)}"`,
              `NB="${fmt(op.width)}"`,
              `TI="${fmt(op.depth)}"`,
              '',
            );
          }
        }

        // Contour definition
        const x1 = part.x;
        const y1 = part.y;
        const x2 = part.x + w;
        const y2 = part.y + h;
        out.push(
          `]$${contourIdx}`,
          'KP',
          `X=${fmt(x1)}`,
          `Y=${fmt(y1)}`,
          'Z=0',
          'KL',
          `X=${fmt(x2)}`,
          `Y=${fmt(y1)}`,
          'KL',
          `X=${fmt(x2)}`,
          `Y=${fmt(y2)}`,
          'KL',
          `X=${fmt(x1)}`,
          `Y=${fmt(y2)}`,
          'KL',
          `X=${fmt(x1)}`,
          `Y=${fmt(y1)}`,
          '',
          '<105 \\Konturfraesen\\',
          `EA="${contourIdx}:0"`,
          `EE="${contourIdx}:4"`,
          `Z="${fmt(-(sheet.thickness + 0.5))}"`,
          `T="${fmt(toolDia)}"`,
          '',
        );
        contourIdx++;
      }

      out.push('!', '');
    }

    return out.join('\n');
  }
}
