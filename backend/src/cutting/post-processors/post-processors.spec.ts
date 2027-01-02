import { BadRequestException } from '@nestjs/common';
import { CncPostProcessorRegistry } from './post-processor.registry';
import { CncSheetJob } from './types';

const SAMPLE_SHEETS: CncSheetJob[] = [
  {
    sheetId: 'sheet-001',
    sheetIndex: 1,
    materialCode: 'MDF-WHT-18',
    materialName: 'White Melamine MDF 18mm',
    thickness: 18,
    sheetWidth: 2100,
    sheetHeight: 2800,
    kerfWidth: 4.4,
    trimSize: 10,
    parts: [
      {
        partId: 'part-12345678',
        partName: 'Left Side Panel',
        orderNumber: 'ORD-2027-01',
        materialCode: 'MDF-WHT-18',
        x: 10,
        y: 10,
        width: 580,
        height: 720,
        thickness: 18,
        rotated: false,
        grainDirection: 'LENGTH',
        edgeBandSides: 'L1W1',
        edgeBandThickness: 1,
        operations: [
          { type: 'drill', x: 37, y: 50, diameter: 5, depth: 12 },
          { type: 'groove', x1: 20, y1: 0, x2: 20, y2: 720, width: 4, depth: 8 },
        ],
      },
      {
        partId: 'part-87654321',
        partName: 'Bottom Shelf',
        orderNumber: 'ORD-2027-01',
        materialCode: 'MDF-WHT-18',
        x: 610,
        y: 10,
        width: 800,
        height: 580,
        thickness: 18,
        rotated: true,
        grainDirection: 'NONE',
      },
    ],
  },
];

describe('CncPostProcessorRegistry', () => {
  const registry = new CncPostProcessorRegistry();

  it('lists all 8 supported CNC / CAD / beam-saw formats', () => {
    const formats = registry.listFormats().map((f) => f.format);
    expect(formats).toEqual(
      expect.arrayContaining(['dxf', 'gcode', 'cix', 'mpr', 'xxl', 'xcs', 'ptx', 'saw']),
    );
    expect(formats).toHaveLength(8);
  });

  it('throws BadRequestException for unsupported format', () => {
    expect(() => registry.exportSheets('unknown', SAMPLE_SHEETS, 'job')).toThrow(
      BadRequestException,
    );
  });

  it('exports valid layered DXF with sheet outline, panel cuts, drilling, and groove', () => {
    const res = registry.exportSheets('dxf', SAMPLE_SHEETS, 'job-1');
    expect(res.filename).toBe('job-1.dxf');
    expect(res.content).toContain('SECTION');
    expect(res.content).toContain('SHEET_OUTLINE');
    expect(res.content).toContain('PANEL_CUT');
    expect(res.content).toContain('DRILLING');
    expect(res.content).toContain('GROOVING');
    expect(res.content).toContain('CIRCLE');
    expect(res.content).toContain('EOF');
  });

  it('exports metric CNC G-code (.nc) with drilling, groove, and rotated part dims', () => {
    const res = registry.exportSheets('gcode', SAMPLE_SHEETS, 'job-1', {
      feedRate: 3500,
      spindleRpm: 16000,
    });
    expect(res.filename).toBe('job-1.nc');
    expect(res.content).toContain('G21');
    expect(res.content).toContain('M3 S16000');
    expect(res.content).toContain('DRILL D=5.00 DEPTH=12.00');
    expect(res.content).toContain('GROOVE W=4.00 DEPTH=8.00');
    // Rotated part (800x580 -> 580x800) at X=610 ends at 1190, Y=10 ends at 810
    expect(res.content).toContain('G1 X1190.00 Y10.00');
    expect(res.content).toContain('G1 X1190.00 Y810.00');
    expect(res.content).toContain('M30');
  });

  it('exports Biesse CIX (.cix) macro program', () => {
    const res = registry.exportSheets('cix', SAMPLE_SHEETS, 'job-1');
    expect(res.filename).toBe('job-1.cix');
    expect(res.content).toContain('BEGIN ID CID3');
    expect(res.content).toContain('LPX=2100.00');
    expect(res.content).toContain('NAME=BG');
    expect(res.content).toContain('NAME=CUT_G');
    expect(res.content).toContain('NAME=ROUTG');
  });

  it('exports Homag WoodWOP (.mpr) file', () => {
    const res = registry.exportSheets('mpr', SAMPLE_SHEETS, 'job-1');
    expect(res.filename).toBe('job-1.mpr');
    expect(res.content).toContain('VERSION="4.0"');
    expect(res.content).toContain('<100 \\WerkStck\\');
    expect(res.content).toContain('<102 \\BohrVert\\');
    expect(res.content).toContain('<109 \\Nuten\\');
    expect(res.content).toContain('<105 \\Konturfraesen\\');
  });

  it('exports SCM Xilog (.xxl) and Maestro (.xcs) programs', () => {
    const xxl = registry.exportSheets('xxl', SAMPLE_SHEETS, 'job-1');
    expect(xxl.filename).toBe('job-1.xxl');
    expect(xxl.content).toContain('H DX=2100.00 DY=2800.00 DZ=18.00');
    expect(xxl.content).toContain('XBO X=47.00 Y=60.00 Z=12.00 D=5.00');
    expect(xxl.content).toContain('XL2P');

    const xcs = registry.exportSheets('xcs', SAMPLE_SHEETS, 'job-1');
    expect(xcs.filename).toBe('job-1.xcs');
    expect(xcs.content).toContain('CreateFinishedWorkpieceBox');
    expect(xcs.content).toContain('CreateDrill');
    expect(xcs.content).toContain('CreateRectangle');
  });

  it('exports Beam Saw PTX (.ptx) and SAW (.saw) optimization files', () => {
    const ptx = registry.exportSheets('ptx', SAMPLE_SHEETS, 'job-1');
    expect(ptx.filename).toBe('job-1.ptx');
    expect(ptx.content).toContain('HEADER,1.09');
    expect(ptx.content).toContain('BOARDS,1,MDF-WHT-18');
    expect(ptx.content).toContain('PARTS,1,1,part-123,Left Side Panel,720.00,580.00,18.00,1,1,L1W1');

    const saw = registry.exportSheets('saw', SAMPLE_SHEETS, 'job-1');
    expect(saw.filename).toBe('job-1.saw');
    expect(saw.content).toContain('SIZE=2100.00x2800.00x18.00');
    expect(saw.content).toContain('part-123;Left Side Panel;10.00;10.00;580.00;720.00;0;FIXED;L1W1;ORD-2027-01');
  });
});
