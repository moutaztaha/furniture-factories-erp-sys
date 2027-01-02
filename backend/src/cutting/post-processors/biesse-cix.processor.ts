import {
  CncExportOptions,
  CncFormatMeta,
  CncPostProcessor,
  CncSheetJob,
  effectiveDims,
  fmt,
  sanitizeId,
} from './types';

export class BiesseCixPostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'cix',
    label: 'Biesse bSolid / BiesseWorks (.cix)',
    extension: 'cix',
    mimeType: 'text/plain; charset=utf-8',
    category: 'cnc',
    description: 'Biesse CIX macro program containing workpiece dimensions, routing contours, drilling, and grooves.',
  };

  export(sheets: CncSheetJob[], options?: CncExportOptions): string {
    const toolDia = options?.toolDiameter ?? 6;
    const out: string[] = [];

    for (const sheet of sheets) {
      const sheetTag = sanitizeId(`SHEET_${sheet.sheetIndex}_${sheet.materialCode}`);
      out.push(
        'BEGIN ID CID3',
        '  REL=5.0',
        'END ID',
        '',
        'BEGIN MAINDATA',
        `  LPX=${fmt(sheet.sheetWidth)}`,
        `  LPY=${fmt(sheet.sheetHeight)}`,
        `  LPZ=${fmt(sheet.thickness)}`,
        '  ORLST="1"',
        '  SIMMETRY=0',
        '  TLCHK=0',
        '  TOOLING=""',
        `  CUSTSTR="${sheetTag}"`,
        'END MAINDATA',
        '',
      );

      let macroIdx = 1;
      for (const part of sheet.parts) {
        const { w, h } = effectiveDims(part);
        const geoId = sanitizeId(`P${macroIdx}_${part.partName}`);

        for (const op of part.operations || []) {
          if (op.type === 'drill') {
            out.push(
              'BEGIN MACRO',
              '  NAME=BG',
              `  PARAM,NAME=LAY,VALUE="${geoId}"`,
              '  PARAM,NAME=ID,VALUE="P' + macroIdx + '"',
              '  PARAM,NAME=SIDE,VALUE=0',
              `  PARAM,NAME=X,VALUE=${fmt(part.x + op.x)}`,
              `  PARAM,NAME=Y,VALUE=${fmt(part.y + op.y)}`,
              `  PARAM,NAME=DP,VALUE=${fmt(op.depth)}`,
              `  PARAM,NAME=DIA,VALUE=${fmt(op.diameter)}`,
              'END MACRO',
              '',
            );
            macroIdx++;
          } else if (op.type === 'groove') {
            out.push(
              'BEGIN MACRO',
              '  NAME=CUT_G',
              `  PARAM,NAME=LAY,VALUE="${geoId}"`,
              '  PARAM,NAME=SIDE,VALUE=0',
              `  PARAM,NAME=X,VALUE=${fmt(part.x + op.x1)}`,
              `  PARAM,NAME=Y,VALUE=${fmt(part.y + op.y1)}`,
              `  PARAM,NAME=XE,VALUE=${fmt(part.x + op.x2)}`,
              `  PARAM,NAME=YE,VALUE=${fmt(part.y + op.y2)}`,
              `  PARAM,NAME=DP,VALUE=${fmt(op.depth)}`,
              `  PARAM,NAME=W,VALUE=${fmt(op.width)}`,
              'END MACRO',
              '',
            );
            macroIdx++;
          }
        }

        // Panel perimeter routing geometry
        out.push(
          'BEGIN MACRO',
          '  NAME=GEO',
          `  PARAM,NAME=ID,VALUE="${geoId}"`,
          '  PARAM,NAME=SIDE,VALUE=0',
          '  PARAM,NAME=LAY,VALUE="NEST"',
          'END MACRO',
          'BEGIN MACRO',
          '  NAME=START_POINT',
          `  PARAM,NAME=X,VALUE=${fmt(part.x)}`,
          `  PARAM,NAME=Y,VALUE=${fmt(part.y)}`,
          '  PARAM,NAME=Z,VALUE=0',
          'END MACRO',
          `BEGIN MACRO\n  NAME=LINE_EP\n  PARAM,NAME=XE,VALUE=${fmt(part.x + w)}\n  PARAM,NAME=YE,VALUE=${fmt(part.y)}\nEND MACRO`,
          `BEGIN MACRO\n  NAME=LINE_EP\n  PARAM,NAME=XE,VALUE=${fmt(part.x + w)}\n  PARAM,NAME=YE,VALUE=${fmt(part.y + h)}\nEND MACRO`,
          `BEGIN MACRO\n  NAME=LINE_EP\n  PARAM,NAME=XE,VALUE=${fmt(part.x)}\n  PARAM,NAME=YE,VALUE=${fmt(part.y + h)}\nEND MACRO`,
          `BEGIN MACRO\n  NAME=LINE_EP\n  PARAM,NAME=XE,VALUE=${fmt(part.x)}\n  PARAM,NAME=YE,VALUE=${fmt(part.y)}\nEND MACRO`,
          'BEGIN MACRO',
          '  NAME=ENDPATH',
          'END MACRO',
          'BEGIN MACRO',
          '  NAME=ROUTG',
          `  PARAM,NAME=GID,VALUE="${geoId}"`,
          `  PARAM,NAME=DP,VALUE=${fmt(sheet.thickness + 0.5)}`,
          `  PARAM,NAME=DIA,VALUE=${fmt(toolDia)}`,
          'END MACRO',
          '',
        );
        macroIdx++;
      }
    }

    return out.join('\n');
  }
}
