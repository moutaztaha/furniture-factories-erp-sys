import {
  CncExportOptions,
  CncFormatMeta,
  CncPostProcessor,
  CncSheetJob,
  effectiveDims,
  fmt,
} from './types';

export class PtxBeamSawPostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'ptx',
    label: 'Beam Saw PTX (.ptx)',
    extension: 'ptx',
    mimeType: 'text/plain; charset=utf-8',
    category: 'beam-saw',
    description: 'Holzma/Homag-compatible PTX v1.09 transfer file with jobs, boards, parts, and pattern metadata.',
  };

  export(sheets: CncSheetJob[], _options?: CncExportOptions): string {
    const out: string[] = [
      'HEADER,1.09,FURNITURE_FACTORIES_ERP,MM',
      'JOBS,1,BATCH_EXPORT,1',
    ];

    sheets.forEach((sheet, idx) => {
      const matCode = (sheet.materialCode || sheet.materialName || 'MAT').replace(/,/g, '_');
      out.push(
        `BOARDS,${idx + 1},${matCode},${fmt(sheet.sheetHeight)},${fmt(sheet.sheetWidth)},${fmt(sheet.thickness)},1,${fmt(sheet.kerfWidth ?? 4.4)},${fmt(sheet.trimSize ?? 10)}`,
      );
      out.push(
        `PATTERNS,${idx + 1},1,1,${fmt(sheet.sheetHeight)},${fmt(sheet.sheetWidth)},${sheet.parts.length}`,
      );

      sheet.parts.forEach((part, pIdx) => {
        const { w, h } = effectiveDims(part);
        const long = Math.max(w, h);
        const short = Math.min(w, h);
        const grain = part.grainDirection && part.grainDirection !== 'NONE' ? 1 : 0;
        const label = (part.partName || 'PART').replace(/,/g, ' ');
        const edge = (part.edgeBandSides || '').replace(/,/g, ' ');
        out.push(
          `PARTS,${idx + 1},${pIdx + 1},${part.partId.slice(0, 8)},${label},${fmt(long)},${fmt(short)},${fmt(part.thickness)},1,${grain},${edge}`,
        );
      });
    });

    out.push('END', '');
    return out.join('\n');
  }
}

export class SawListPostProcessor implements CncPostProcessor {
  readonly meta: CncFormatMeta = {
    format: 'saw',
    label: 'Generic Beam Saw (.saw)',
    extension: 'saw',
    mimeType: 'text/plain; charset=utf-8',
    category: 'beam-saw',
    description: 'Structured saw optimization list with sheet size, kerf, trim, grain, edge banding, and part coordinates.',
  };

  export(sheets: CncSheetJob[], _options?: CncExportOptions): string {
    const out: string[] = [
      '# FURNITURE_FACTORIES_ERP SAW OPTIMIZATION FILE',
      '# FORMAT=SAW_V1 | UNITS=MM',
      '',
    ];

    for (const sheet of sheets) {
      out.push(
        `[SHEET ${sheet.sheetIndex}]`,
        `MATERIAL=${sheet.materialCode || sheet.materialName}`,
        `SIZE=${fmt(sheet.sheetWidth)}x${fmt(sheet.sheetHeight)}x${fmt(sheet.thickness)}`,
        `KERF=${fmt(sheet.kerfWidth ?? 4.4)}`,
        `TRIM=${fmt(sheet.trimSize ?? 10)}`,
        'ID;NAME;X;Y;WIDTH;HEIGHT;ROTATED;GRAIN;EDGE_BAND;ORDER',
      );

      for (const part of sheet.parts) {
        const { w, h } = effectiveDims(part);
        const grain = part.grainDirection && part.grainDirection !== 'NONE' ? 'FIXED' : 'FREE';
        const edge = part.edgeBandSides || '';
        const name = (part.partName || '').replace(/;/g, ',');
        out.push(
          [
            part.partId.slice(0, 8),
            name,
            fmt(part.x),
            fmt(part.y),
            fmt(w),
            fmt(h),
            part.rotated ? '1' : '0',
            grain,
            edge,
            part.orderNumber || '',
          ].join(';'),
        );
      }

      out.push('');
    }

    return out.join('\n');
  }
}
