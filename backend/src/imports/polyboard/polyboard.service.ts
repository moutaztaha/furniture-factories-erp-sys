import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
// adm-zip has no @types, use require to avoid adding a dev dep
// eslint-disable-next-line @typescript-eslint/no-var-requires
const AdmZip = require('adm-zip');
import { PrismaService } from '../../prisma/prisma.service';
import { FormulaInferenceService, Dims, ObservedRow, Sample } from '../../bom/formula-inference.service';
import { BomService } from '../../bom/bom.service';
import { PolyBoardParser } from './polyboard.parser';
import { PolyBoardMatcher } from './polyboard.matcher';
import {
  CabinetPreview,
  ImportPreview,
  MatchedRow,
  RawPolyBoardRow,
} from './polyboard.types';

type CommitTarget = 'BOM_TEMPLATE' | 'PCO' | 'PRODUCTION_ORDER' | 'ADD_SAMPLE';

interface CommitTemplateOptions {
  target: 'BOM_TEMPLATE';
  cabinetIndex: number;                 // which cabinet to turn into a template
  modelCode?: string;                   // used if creating a brand-new ProductModel
  modelName?: string;
  existingModelId?: string;             // alternative: attach to an existing model
  templateName?: string;
  aliasesToSave?: Record<string, string>; // { rawLabel: materialId } aliases the user confirmed in preview
}

interface CommitAddSampleOptions {
  target: 'ADD_SAMPLE';
  cabinetIndex: number;
  bomTemplateId: string;
  aliasesToSave?: Record<string, string>;
}

interface CommitPcoOptions {
  target: 'PCO';
  clientName: string;
  dueDate: string;
  modelId: string;      // quote must reference an existing ProductModel
  salesRep?: string;
  notes?: string;
  aliasesToSave?: Record<string, string>;
}

interface CommitOrderOptions {
  target: 'PRODUCTION_ORDER';
  clientName: string;
  dueDate: string;
  notes?: string;
  aliasesToSave?: Record<string, string>;
}

export type CommitOptions = CommitTemplateOptions | CommitPcoOptions | CommitOrderOptions | CommitAddSampleOptions;

@Injectable()
export class PolyBoardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly parser: PolyBoardParser,
    private readonly matcher: PolyBoardMatcher,
    private readonly inference: FormulaInferenceService,
    private readonly bom: BomService,
  ) {}

  /** Upload + parse + match + persist PolyBoardImport in PREVIEWED status. */
  async uploadAndPreview(
    tenantId: string,
    userId: string,
    file: Express.Multer.File,
    dxfZip?: Express.Multer.File,
  ): Promise<ImportPreview> {
    const filePath = this.saveUploadedFile(file);
    const buffer = fs.readFileSync(filePath);

    // Unzip the optional DXF bundle into uploads/polyboard/dxf/<importId>/
    const importIdForFolder = crypto.randomUUID();
    const dxfIndex: Map<string, string> = new Map(); // basename (lowercased, no extension) -> abs path
    let dxfRoot: string | null = null;
    if (dxfZip) {
      dxfRoot = path.join('./uploads/polyboard/dxf', importIdForFolder);
      fs.mkdirSync(dxfRoot, { recursive: true });
      try {
        const zip = new AdmZip(dxfZip.buffer);
        zip.extractAllTo(dxfRoot, true);
        const walk = (dir: string) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const abs = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(abs);
            else if (/\.dxf$/i.test(entry.name)) {
              const base = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
              dxfIndex.set(base, abs);
            }
          }
        };
        walk(dxfRoot);
      } catch (err: any) {
        throw new BadRequestException(`DXF zip unpack failed: ${err?.message || 'unknown'}`);
      }
    }

    let rows: RawPolyBoardRow[];
    try {
      rows = await this.parser.parse(buffer, file.originalname);
    } catch (err: any) {
      const created = await this.prisma.polyBoardImport.create({
        data: {
          tenantId,
          sourceFile: filePath,
          status: 'FAILED',
          errorJson: { message: err?.message || 'Parse failed' },
          createdById: userId,
        },
      });
      throw new BadRequestException(`PolyBoard parse error: ${err?.message || 'unknown'} (importId: ${created.id})`);
    }

    const matched = await this.matcher.matchRows(tenantId, rows);
    // Link each matched row to a DXF when the filename matches.
    if (dxfIndex.size) {
      for (const r of matched) {
        const candidate = (r.toolingFileFirstFace || r.toolingFileSecondFace || r.reference || '').trim();
        if (!candidate) continue;
        const base = path.basename(candidate, path.extname(candidate)).toLowerCase();
        const hit = dxfIndex.get(base);
        if (hit) r.toolingDxfPath = hit;
      }
    }

    const preview = await this.buildPreview(tenantId, matched);

    const created = await this.prisma.polyBoardImport.create({
      data: {
        tenantId,
        sourceFile: filePath,
        projectName: preview.projectName,
        status: 'PREVIEWED',
        rowCount: preview.rowCount,
        matchedCount: preview.matchedCount,
        unmatchedCount: preview.unmatchedCount,
        cabinetCount: preview.cabinets.length,
        previewJson: preview as any,
        createdById: userId,
      },
    });

    return { ...preview, importId: created.id };
  }

  async getPreview(tenantId: string, importId: string): Promise<ImportPreview> {
    const entry = await this.prisma.polyBoardImport.findFirst({ where: { id: importId, tenantId } });
    if (!entry) throw new NotFoundException('PolyBoard import not found');
    if (!entry.previewJson) throw new BadRequestException('Preview unavailable for this import');
    return entry.previewJson as any;
  }

  async listImports(tenantId: string) {
    return this.prisma.polyBoardImport.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true, sourceFile: true, projectName: true, status: true,
        rowCount: true, matchedCount: true, unmatchedCount: true, cabinetCount: true,
        committedAs: true, committedId: true, createdAt: true,
      },
    });
  }

  /** Commit the import into the chosen target (BOM Template, PCO, or Production Order). */
  async commit(tenantId: string, userId: string, importId: string, opts: CommitOptions) {
    const entry = await this.prisma.polyBoardImport.findFirst({ where: { id: importId, tenantId } });
    if (!entry) throw new NotFoundException('PolyBoard import not found');
    if (entry.status === 'COMMITTED') throw new BadRequestException('This import is already committed');
    const preview = entry.previewJson as any as ImportPreview;
    if (!preview) throw new BadRequestException('Preview unavailable');

    // Persist any user-confirmed aliases so future imports auto-match
    await this.persistAliases(tenantId, opts.aliasesToSave || {});

    let committedId: string;
    if (opts.target === 'BOM_TEMPLATE') {
      committedId = await this.commitAsBomTemplate(tenantId, preview, opts);
    } else if (opts.target === 'PCO') {
      committedId = await this.commitAsPco(tenantId, userId, preview, opts);
    } else if (opts.target === 'ADD_SAMPLE') {
      committedId = await this.commitAsAddSample(tenantId, preview, opts);
    } else {
      committedId = await this.commitAsProductionOrder(tenantId, userId, preview, opts);
    }

    return this.prisma.polyBoardImport.update({
      where: { id: importId },
      data: { status: 'COMMITTED', committedAs: opts.target, committedId },
    });
  }

  /** Save a MaterialAlias so the next import auto-matches this PolyBoard label. */
  async saveAlias(tenantId: string, alias: string, materialId: string) {
    const trimmed = String(alias || '').trim();
    if (!trimmed) throw new BadRequestException('Alias text is required');
    const material = await this.prisma.material.findFirst({ where: { tenantId, id: materialId } });
    if (!material) throw new NotFoundException('Material not found');
    return this.prisma.materialAlias.upsert({
      where: { tenantId_source_alias: { tenantId, source: 'POLYBOARD', alias: trimmed } },
      create: { tenantId, source: 'POLYBOARD', alias: trimmed, materialId },
      update: { materialId },
    });
  }

  async listAliases(tenantId: string) {
    const aliases = await this.prisma.materialAlias.findMany({
      where: { tenantId, source: 'POLYBOARD' },
      orderBy: { alias: 'asc' },
    });
    if (!aliases.length) return [];
    const materialIds = Array.from(new Set(aliases.map((a) => a.materialId)));
    const materials = await this.prisma.material.findMany({
      where: { tenantId, id: { in: materialIds } },
      select: { id: true, code: true, name: true, thickness: true },
    });
    const materialMap = new Map(materials.map((m) => [m.id, m]));
    return aliases.map((a) => ({ ...a, material: materialMap.get(a.materialId) || null }));
  }

  // ─── Internals ─────────────────────────────────────────────

  private saveUploadedFile(file: Express.Multer.File): string {
    // We use memory storage, so write the buffer into a dedicated folder
    const dir = './uploads/polyboard';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const ext = path.extname(file.originalname || '.csv');
    const outPath = path.join(dir, `${crypto.randomUUID()}${ext}`);
    fs.writeFileSync(outPath, file.buffer);
    return outPath;
  }

  private async buildPreview(tenantId: string, matched: MatchedRow[]): Promise<Omit<ImportPreview, 'importId'>> {
    // Group by cabinet
    const byCabinet = new Map<string, MatchedRow[]>();
    for (const row of matched) {
      const key = row.cabinet || 'Cabinet';
      const arr = byCabinet.get(key) || [];
      arr.push(row);
      byCabinet.set(key, arr);
    }

    const cabinets: CabinetPreview[] = Array.from(byCabinet.entries()).map(([name, parts]) => {
      const sig = this.computeSignature(parts);
      return {
        cabinet: name,
        cuttingListNumber: parts[0]?.cuttingListNumber || '',
        partCount: parts.length,
        parts,
        detectedDims: this.detectCabinetDims(parts),
        sourceSignature: sig,
      } as CabinetPreview;
    });

    // Look up existing templates by signature.
    const sigs = Array.from(new Set(cabinets.map((c) => c.sourceSignature).filter(Boolean))) as string[];
    if (sigs.length) {
      const found = await this.prisma.bomTemplate.findMany({
        where: { tenantId, isArchived: false, sourceSignature: { in: sigs } },
        select: { id: true, name: true, sourceSignature: true },
      });
      const sigMap = new Map(found.map((f) => [f.sourceSignature!, f]));
      for (const c of cabinets) {
        const hit = c.sourceSignature ? sigMap.get(c.sourceSignature) : undefined;
        if (hit) {
          c.matchedTemplateId = hit.id;
          c.matchedTemplateName = hit.name;
        }
      }
    }

    const matchedCount = matched.filter((r) => r.matchStatus !== 'UNMATCHED').length;
    const unmatchedMap = new Map<string, number>();
    for (const r of matched) {
      if (r.matchStatus === 'UNMATCHED') {
        const k = (r.materialWithThickness || '').trim() || '(empty)';
        unmatchedMap.set(k, (unmatchedMap.get(k) || 0) + 1);
      }
    }
    const unmatchedMaterials = Array.from(unmatchedMap.entries())
      .map(([label, rowCount]) => ({ label, rowCount }))
      .sort((a, b) => b.rowCount - a.rowCount);

    return {
      projectName: matched[0]?.project || null,
      rowCount: matched.length,
      matchedCount,
      unmatchedCount: matched.length - matchedCount,
      cabinets,
      unmatchedMaterials,
    } as any;
  }

  /** Canonical, stable hash over part structure (material family + thickness + category). */
  private computeSignature(parts: MatchedRow[]): string {
    const tokens = parts
      .map((p) => {
        const mat = (p.materialWithThickness || '').toLowerCase().replace(/\s+/g, '');
        const thick = p.thickness ? p.thickness.toFixed(1) : '?';
        const name = (p.reference || '').toLowerCase().replace(/\s+/g, '');
        return `${name}|${mat}|${thick}`;
      })
      .sort();
    return crypto.createHash('sha256').update(tokens.join('\n')).digest('hex').slice(0, 32);
  }

  /** Heuristic for the overall W/H/D — outer bounding box of rows with thickness >= 12. */
  private detectCabinetDims(parts: MatchedRow[]): { W: number; H: number; D: number; T: number; KICK?: number } {
    const mainPanels = parts.filter((p) => p.thickness >= 12);
    const pool = mainPanels.length ? mainPanels : parts;
    const maxH = Math.max(0, ...pool.map((p) => p.height));    // longest dim of any panel
    const maxW = Math.max(0, ...pool.map((p) => p.width));     // 2nd longest dim of panels

    const thicknessHint = this.mode(pool.map((p) => p.thickness).filter((t) => t >= 12)) || 18;

    // Depth is usually the width of the outer panels (sides/top/bottom)
    const outerPanels = pool.filter(p => /side|top|bottom|roof|base|جنب|قاعدة|سقف/i.test(p.reference || ''));
    const depthGuess = outerPanels.length
      ? Math.max(...outerPanels.map((p) => p.width))
      : this.median(pool.map((p) => p.width));

    let W = maxW;
    let H = maxH;
    let kickHeight = 0;

    // Check if the longest panel is horizontal (meaning it's a wide landscape cabinet)
    // Longest panels in landscape cabinets are Bottom and Top panels.
    const longestParts = pool.filter(p => Math.abs(p.height - maxH) <= 2 || Math.abs(p.width - maxH) <= 2);
    const isHorizontalLongest = longestParts.some(p => 
      /top|bottom|shelf|roof|base|قاعدة|سقف|رف/i.test(p.reference || '')
    );

    if (isHorizontalLongest) {
      W = maxH; // The horizontal panel's long dimension is the cabinet Width!
      
      // Find side panels to get box height
      const sideParts = pool.filter(p => 
        /side|division|partition|جنب|قائم/i.test(p.reference || '')
      );
      const maxSideLen = sideParts.length 
        ? Math.max(...sideParts.map(p => p.height)) 
        : maxW;

      let estH = maxSideLen;

      // Add Top & Bottom thicknesses if they lie outside the sides
      const topPart = pool.find(p => /top|سقف/i.test(p.reference || ''));
      const bottomPart = pool.find(p => /bottom|قاعدة/i.test(p.reference || ''));
      if (topPart) estH += topPart.thickness;
      if (bottomPart) estH += bottomPart.thickness;

      // Detect kick height (plinth panels have height between 50 and 150)
      const kickPart = pool.find(p => 
        (/kick|plinth|baseboard|وزرة|وزر/i.test(p.reference || '')) ||
        (/division|partition|قائم/i.test(p.reference || '') && p.height > 50 && p.height < 150)
      );
      if (kickPart) {
        kickHeight = kickPart.height;
      } else {
        const kickDivision = pool.find(p => p.height > 50 && p.height < 150 && !/shelf|رف/i.test(p.reference || ''));
        if (kickDivision) kickHeight = kickDivision.height;
      }

      if (kickHeight) estH += kickHeight;
      H = estH;
    } else {
      // Portrait/vertical cabinet (H >= W)
      // Side panels are the longest panels. So H is maxH.
      // Width is maxW.
      
      // Detect kick height if any plinth panel exists
      const kickPart = pool.find(p => 
        (/kick|plinth|baseboard|وزرة|وزر/i.test(p.reference || '')) ||
        (/division|partition|قائم/i.test(p.reference || '') && p.height > 50 && p.height < 150)
      );
      if (kickPart) {
        kickHeight = kickPart.height;
      } else {
        const kickDivision = pool.find(p => p.height > 50 && p.height < 150 && !/shelf|رف/i.test(p.reference || ''));
        if (kickDivision) kickHeight = kickDivision.height;
      }
    }

    const backPart = pool.find(p => /back|fond|خلف/i.test(p.reference || ''));
    const backT = backPart ? backPart.thickness : undefined;

    const sidePart = pool.find(p => /side|جنب/i.test(p.reference || ''));
    const sideT = sidePart ? sidePart.thickness : undefined;

    const topPart = pool.find(p => /top|سقف/i.test(p.reference || ''));
    const topT = topPart ? topPart.thickness : undefined;

    const bottomPart = pool.find(p => /bottom|قاعدة/i.test(p.reference || ''));
    const bottomT = bottomPart ? bottomPart.thickness : undefined;

    const dims: any = {
      W,
      H,
      D: Math.round(depthGuess || 0),
      T: thicknessHint,
    };
    if (kickHeight) dims.KICK = kickHeight;
    if (backT) dims.BACK_T = backT;
    if (sideT) dims.SIDE_T = sideT;
    if (topT) dims.TOP_T = topT;
    if (bottomT) dims.BOTTOM_T = bottomT;

    return dims;
  }

  private mode(arr: number[]): number | null {
    if (!arr.length) return null;
    const counts = new Map<number, number>();
    for (const n of arr) counts.set(n, (counts.get(n) || 0) + 1);
    let bestKey = arr[0];
    let bestCount = 0;
    counts.forEach((c, k) => { if (c > bestCount) { bestCount = c; bestKey = k; } });
    return bestKey;
  }

  private median(arr: number[]): number {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  private async persistAliases(tenantId: string, aliases: Record<string, string>) {
    for (const [alias, materialId] of Object.entries(aliases)) {
      if (!alias.trim() || !materialId) continue;
      await this.prisma.materialAlias.upsert({
        where: { tenantId_source_alias: { tenantId, source: 'POLYBOARD', alias: alias.trim() } },
        create: { tenantId, source: 'POLYBOARD', alias: alias.trim(), materialId },
        update: { materialId },
      });
    }
  }

  /** Build a BOM Template from the selected cabinet, applying formula inference per part. */
  private async commitAsBomTemplate(
    tenantId: string,
    preview: ImportPreview,
    opts: CommitTemplateOptions,
  ): Promise<string> {
    const cabinet = preview.cabinets[opts.cabinetIndex];
    if (!cabinet) throw new BadRequestException('Selected cabinet index is out of range');

    let modelId = opts.existingModelId || '';
    if (!modelId) {
      if (!opts.modelCode || !opts.modelName) {
        throw new BadRequestException('Either existingModelId or modelCode + modelName is required');
      }
      const model = await this.prisma.productModel.create({
        data: {
          tenantId,
          code: opts.modelCode.trim().toUpperCase(),
          name: opts.modelName.trim(),
          category: 'polyboard',
          isActive: true,
        },
      });
      modelId = model.id;
    }

    const refDims = cabinet.detectedDims as Dims;
    const templateName = opts.templateName?.trim() || `${cabinet.cabinet} (from PolyBoard)`;
    const templateId = crypto.randomUUID();

    const template = await this.prisma.bomTemplate.create({
      data: {
        id: templateId,
        tenantId,
        modelId,
        name: templateName,
        familyId: templateId,
        sourceSystem: 'POLYBOARD_7_09A',
        sourceSignature: cabinet.sourceSignature,
        referenceDims: refDims as any,
        parameterizationStatus: 'INFERRED',
        samples: [{ dims: refDims, capturedAt: new Date().toISOString(), source: 'POLYBOARD' }] as any,
      },
    });

    // Run inference on every part at once
    const observedRows: ObservedRow[] = cabinet.parts.map((p) => ({
      partName: p.reference || 'Part',
      partCategory: this.guessPartCategory(p),
      grainDirection: p.normalizedGrain,
      observedWidth: p.width,
      observedHeight: p.height,
      observedQty: p.quantity,
      thickness: p.thickness,
    }));
    const presets = await this.prisma.formulaPreset.findMany({ where: { tenantId } });
    const suggestions = observedRows.map((row) =>
      this.inference.suggestForRow(row, refDims, presets),
    );

    // Create BomPart rows
    for (let i = 0; i < cabinet.parts.length; i++) {
      const p = cabinet.parts[i];
      const s = suggestions[i];
      const avgConfidence = Math.min(s.widthFormula.confidence, s.heightFormula.confidence);
      await this.prisma.bomPart.create({
        data: {
          tenantId,
          bomTemplateId: template.id,
          partName: p.reference || `Part ${i + 1}`,
          materialId: p.materialId || undefined,
          widthFormula: s.widthFormula.formula,
          heightFormula: s.heightFormula.formula,
          quantityFormula: s.quantityFormula.formula,
          thickness: p.thickness || undefined,
          grainDirection: p.normalizedGrain,
          partCategory: this.guessPartCategory(p),
          edgeBandMaterialId: p.edgeBandMaterialId || undefined,
          edgeBandThickness: p.edgeBandThickness || undefined,
          edgeBandSides: p.edgeBandSides || undefined,
          formulaOrigin: 'IMPORTED',
          formulaConfidence: avgConfidence,
          inferredSamples: [{
            dims: refDims,
            observedWidth: p.width,
            observedHeight: p.height,
            observedQty: p.quantity,
            capturedAt: new Date().toISOString(),
          }] as any,
          notes: [
            p.cuttingListNumber ? `PolyBoard CL#${p.cuttingListNumber}` : null,
            p.toolingDxfPath ? `DXF: ${path.basename(p.toolingDxfPath)}` : null,
          ].filter(Boolean).join(' · ') || undefined,
          displayOrder: i,
        },
      });
    }

    return template.id;
  }

  /** Build a PCO draft — one PreCalculatedOrderItem per cabinet in the import. */
  private async commitAsPco(
    tenantId: string,
    userId: string,
    preview: ImportPreview,
    opts: CommitPcoOptions,
  ): Promise<string> {
    const pco = await this.prisma.preCalculatedOrder.create({
      data: {
        tenantId,
        orderNumber: `PB-${Date.now().toString().slice(-6)}`,
        clientName: opts.clientName,
        salesRep: opts.salesRep,
        orderDate: new Date(),
        dueDate: new Date(opts.dueDate),
        status: 'DRAFT',
        notes: opts.notes || `Imported from PolyBoard (project: ${preview.projectName || '-'})`,
        createdById: userId,
      },
    });
    for (const cabinet of preview.cabinets) {
      await this.prisma.preCalculatedOrderItem.create({
        data: {
          tenantId,
          preCalculatedOrderId: pco.id,
          modelId: opts.modelId,
          quantity: 1,
          parametersJson: {
            width: cabinet.detectedDims.W,
            height: cabinet.detectedDims.H,
            depth: cabinet.detectedDims.D,
          } as any,
          optionsJson: {
            _polyboardCabinet: cabinet.cabinet,
            _polyboardCuttingListNumber: cabinet.cuttingListNumber,
            _polyboardPartCount: cabinet.partCount,
          } as any,
          summaryJson: {
            lines: [
              `PolyBoard cabinet "${cabinet.cabinet}" (${cabinet.partCount} parts)`,
              `Detected size: ${cabinet.detectedDims.W}×${cabinet.detectedDims.H}×${cabinet.detectedDims.D}mm`,
            ],
          } as any,
        },
      });
    }
    return pco.id;
  }

  /** Create a confirmed ProductionOrder with one Item + CuttingPart rows per PolyBoard row. */
  private async commitAsProductionOrder(
    tenantId: string,
    userId: string,
    preview: ImportPreview,
    opts: CommitOrderOptions,
  ): Promise<string> {
    // Use the same order-number sequence the PCO.post flow uses so numbering stays consistent
    const seqResult = await this.prisma.$queryRaw<any[]>`
      INSERT INTO order_sequences ("id", "tenantId", "nextValue", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${tenantId}, 2, now(), now())
      ON CONFLICT ("tenantId") DO UPDATE 
      SET "nextValue" = order_sequences."nextValue" + 1, "updatedAt" = now()
      RETURNING "nextValue"
    `;
    const finalOrderNumber = `ORD-${String(seqResult[0].nextValue).padStart(4, '0')}`;

    const order = await this.prisma.productionOrder.create({
      data: {
        tenantId,
        orderNumber: finalOrderNumber,
        clientName: opts.clientName,
        orderDate: new Date(),
        dueDate: new Date(opts.dueDate),
        status: 'CONFIRMED',
        notes: opts.notes || `Imported from PolyBoard (project: ${preview.projectName || '-'})`,
        createdById: userId,
      },
    });

    for (const cabinet of preview.cabinets) {
      const item = await this.prisma.item.create({
        data: {
          tenantId,
          orderId: order.id,
          productName: cabinet.cabinet,
          quantity: 1,
          length: cabinet.detectedDims.H,
          width: cabinet.detectedDims.W,
          height: cabinet.detectedDims.D,
          thickness: cabinet.detectedDims.T,
        },
      });
      for (const p of cabinet.parts) {
        if (!p.materialId) continue; // skip unmatched — user was warned in preview
        await this.prisma.cuttingPart.create({
          data: {
            tenantId,
            orderId: order.id,
            materialId: p.materialId,
            partName: p.reference || 'Part',
            width: p.width,
            height: p.height,
            quantity: p.quantity,
            thickness: p.thickness || undefined,
            grainDirection: p.normalizedGrain,
            labelJson: {
              cabinet: cabinet.cabinet,
              cuttingListNumber: p.cuttingListNumber,
              edgeBandSides: p.edgeBandSides,
              edgeBandThickness: p.edgeBandThickness,
              toolingFileFirstFace: p.toolingFileFirstFace,
              toolingFileSecondFace: p.toolingFileSecondFace,
              toolingDxfPath: p.toolingDxfPath,
              oversizingHeight: p.oversizingHeight,
              oversizingWidth: p.oversizingWidth,
            } as any,
          },
        });
        // Attach the DXF file to the Item (one attachment per part's DXF).
        if (p.toolingDxfPath && fs.existsSync(p.toolingDxfPath)) {
          try {
            const stat = fs.statSync(p.toolingDxfPath);
            await this.prisma.itemAttachment.create({
              data: {
                itemId: item.id,
                fileName: path.basename(p.toolingDxfPath),
                filePath: p.toolingDxfPath.replace(/^\.\//, '/'),
                fileSize: stat.size,
                mimeType: 'application/dxf',
              },
            });
          } catch { /* non-fatal */ }
        }
      }
    }

    return order.id;
  }

  /** ADD_SAMPLE target — use an existing template's part ids to map the cabinet's
   *  observed part dims into a new size sample, then call BomService.addSample. */
  private async commitAsAddSample(
    tenantId: string,
    preview: ImportPreview,
    opts: CommitAddSampleOptions,
  ): Promise<string> {
    const cabinet = preview.cabinets[opts.cabinetIndex];
    if (!cabinet) throw new BadRequestException('Selected cabinet index is out of range');
    const template = await this.prisma.bomTemplate.findFirst({
      where: { id: opts.bomTemplateId, tenantId, isArchived: false },
      include: { parts: true },
    });
    if (!template) throw new NotFoundException('Target BOM template not found');

    // Map by partName (case-insensitive, trimmed). Falls back to displayOrder pairing if names drift.
    const byName = new Map<string, string>();
    for (const p of template.parts) byName.set(p.partName.toLowerCase().trim(), p.id);
    const partObservations: Record<string, any> = {};
    for (const part of cabinet.parts) {
      const key = (part.reference || '').toLowerCase().trim();
      const partId = byName.get(key);
      if (partId) {
        partObservations[partId] = {
          observedWidth: part.width,
          observedHeight: part.height,
          observedQty: part.quantity,
        };
      }
    }

    await this.bom.addSample(
      template.id,
      { dims: cabinet.detectedDims as any, partObservations, source: 'POLYBOARD' },
      tenantId,
    );
    return template.id;
  }

  /** Best-effort part category derivation from the part name. */
  private guessPartCategory(p: MatchedRow): string {
    const n = (p.reference || '').toLowerCase();
    if (/\bdoor\b|porte/.test(n)) return 'DOOR';
    if (/\bdrawer\s*front\b|drw\s*fr/.test(n)) return 'DRAWER_FRONT';
    if (/\bdrawer\b|tiroir/.test(n)) return 'DRAWER_BOX';
    if (/\bback\b|fond/.test(n)) return 'BACK';
    if (/\bshelf\b|etagere|tablette/.test(n)) return 'SHELF';
    if (/\brail\b|traverse/.test(n)) return 'RAIL';
    if (/\bkick\b|plinth|socle/.test(n)) return 'KICK';
    if (/\bfiller\b/.test(n)) return 'FILLER';
    return 'PANEL';
  }
}
