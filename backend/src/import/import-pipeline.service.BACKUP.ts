import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ImportFileType, MaterialType, Role } from '@prisma/client';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { SuggestionsService } from '../suggestions/suggestions.service';
import {
  ConfirmImportDto,
  ImportOrderMetaDto,
  ParseImportResponseDto,
  ReviewImportItemDto,
} from './import.dto';
import { ImportAiService } from './import-ai.service';
import {
  NormalizedDraftItem,
  createRawDedupKey,
  createComparisonKey,
  createVariantKey,
  itemsMatch,
  sanitizeFinalItem,
  normalizeWhitespace,
  normalizeArabicText,
} from './import-normalization';

const COL = {
  ITEM_NUMBER: 16,
  DEPARTMENT: 14,
  QUANTITY: 11,
  DESCRIPTION: 7,
  LENGTH: 6,
  WIDTH: 5,
  HEIGHT: 4,
  THICKNESS: 3,
  COLOR: 2,
  NOTES: 0,
};

const DEPT_MAP: Record<string, string> = {
  الاخشاب: 'WOOD',
  الأخشاب: 'WOOD',
  خشب: 'WOOD',
  الدهانات: 'PAINTING',
  دهانات: 'PAINTING',
  المستودع: 'WAREHOUSE',
  مستودع: 'WAREHOUSE',
  الحدادة: 'METAL',
  حدادة: 'METAL',
  التنجيد: 'UPHOLSTERY',
  تنجيد: 'UPHOLSTERY',
  الجودة: 'QC',
  التعبئة: 'PACKAGING',
  التغليف: 'PACKAGING',
};

type ExtractedOrderMeta = ImportOrderMetaDto;

interface LegacyParsedItem {
  rowIndex: number;
  itemNumber: number;
  description: string;
  department: string;
  departmentAr: string;
  quantity: number;
  length?: number;
  width?: number;
  height?: number;
  thickness?: number;
  color: string;
  notes: string;
}

interface ExtractedSource {
  fileType: ImportFileType;
  rawText: string;
  rawTextPreview: string;
  meta: ExtractedOrderMeta;
  legacyItems: LegacyParsedItem[];
  warnings: string[];
}

type ExcelTemplateHint = 'AUTO' | 'STANDARD' | 'UNIFIED_B4';

interface AiUnderstandingOutput {
  order_meta?: ImportOrderMetaDto;
  item_lines?: Array<{
    raw_text?: string;
    quantity?: number;
    length?: number;
    width?: number;
    height?: number;
    thickness?: number;
    color?: string;
    category?: string;
    product_type?: string;
    source?: string;
  }>;
  note_lines?: Array<{
    raw_text?: string;
    quantity?: number;
    length?: number;
    width?: number;
    height?: number;
    thickness?: number;
    color?: string;
    category?: string;
    product_type?: string;
    source?: string;
  }>;
}

interface AiStructuredOutput {
  final_items?: Partial<NormalizedDraftItem>[];
}

interface AiTranslationOutput {
  english_text?: string;
}

interface AiExcelEnrichmentOutput {
  final_items?: Partial<NormalizedDraftItem>[];
}

@Injectable()
export class ImportPipelineService {
  private readonly logger = new Logger(ImportPipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: ImportAiService,
    private readonly suggestionsService: SuggestionsService,
  ) {}

  async batchImport(tenantId: string, userId: string, files: Express.Multer.File[], excelTemplate?: string) {
    const results: Array<{
      fileName: string;
      status: 'imported' | 'failed';
      orderId?: string;
      orderNumber?: string;
      clientName?: string;
      itemsCreated?: number;
      error?: string;
    }> = [];

    for (const file of files) {
      let originalName = file.originalname;
      try { originalName = decodeURIComponent(file.originalname); } catch {}

      try {
        const parsed = await this.parseFile(file.buffer, originalName, tenantId, userId, excelTemplate);
        const imported = await this.confirmImport(tenantId, userId, {
          sessionId: parsed.sessionId,
          meta: parsed.meta,
          final_items: parsed.final_items,
        });

        results.push({
          fileName: originalName,
          status: 'imported',
          orderId: imported.orderId,
          orderNumber: imported.orderNumber,
          clientName: imported.clientName,
          itemsCreated: imported.itemsCreated,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({
          fileName: originalName,
          status: 'failed',
          error: message,
        });
      }
    }

    return {
      totalFiles: files.length,
      importedCount: results.filter((r) => r.status === 'imported').length,
      failedCount: results.filter((r) => r.status === 'failed').length,
      results,
    };
  }

  async parseFile(
    buffer: Buffer,
    filename: string,
    tenantId: string,
    userId: string,
    excelTemplate?: string,
  ): Promise<ParseImportResponseDto> {
    const fileType = this.detectFileType(buffer, filename);
    const session = await this.prisma.importSession.create({
      data: {
        tenantId,
        createdById: userId,
        fileName: filename,
        fileType,
        status: 'PARSING',
      },
    });

    try {
      const extracted = await this.extractFile(buffer, fileType, excelTemplate);
      const ai = await this.aiService.getConfiguration().catch(() => ({
        reachable: false,
        endpoint: this.aiService.getBaseUrl(),
        understandingModel: 'unavailable',
        structuringModel: 'unavailable',
      }));

      const warnings = [...extracted.warnings];
      let finalItems: NormalizedDraftItem[];

      if (extracted.fileType === 'EXCEL' && extracted.legacyItems.length > 0) {
        const spreadsheetItems = this.buildSpreadsheetItems(extracted);
        if (ai.reachable) {
          try {
            warnings.push('Excel rows were preserved from the spreadsheet and enriched with AI normalization.');
            finalItems = await this.runExcelEnrichment(spreadsheetItems, tenantId, session.id);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            warnings.push(`Excel AI enrichment failed. Using deterministic spreadsheet parsing. ${message}`);
            finalItems = spreadsheetItems;
          }
        } else {
          warnings.push('Excel rows were parsed directly to preserve item-level accuracy.');
          finalItems = spreadsheetItems;
        }
      } else if (ai.reachable) {
        try {
          const understanding = await this.runUnderstandingStep(extracted, tenantId, session.id);
          finalItems = await this.runStructuringStep(extracted, understanding, tenantId, session.id);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          warnings.push(`AI processing failed. Falling back to deterministic normalization. ${message}`);
          finalItems = this.buildFallbackItems(extracted);
        }
      } else {
        warnings.push('LM Studio is not reachable. Using deterministic fallback normalization.');
        finalItems = this.buildFallbackItems(extracted);
      }

      const correctedItems = await this.applyTranslationOverrides(tenantId, finalItems);

      // Eagerly translate any notes that the LLM dropped so the frontend never has to fetch on demand
      if (ai.reachable) {
        for (const item of correctedItems) {
          if (item.notes && !item.notes_normalized) {
            try {
              const { englishText } = await this.translatePreview(tenantId, item.notes, item.raw_text || '');
              item.notes_normalized = englishText || item.notes;
            } catch {
              // Fail gracefully without breaking the batch
            }
          }
        }
      }

      const dedupedItems = this.removeDuplicateNotes(correctedItems);
      const libraryResolution = await this.attachLibraryCodes(tenantId, dedupedItems);

      const response: ParseImportResponseDto = {
        sessionId: session.id,
        fileType,
        status: 'REVIEW',
        meta: {
          ...extracted.meta,
        },
        final_items: libraryResolution.items,
        warnings,
        ai,
        summary: {
          extractedItems: libraryResolution.items.length,
          ignoredNotes: finalItems.length - dedupedItems.length,
          reusedLibraryItems: libraryResolution.reused,
          createdLibraryItems: libraryResolution.created,
        },
        rawTextPreview: extracted.rawTextPreview,
      };

      await this.prisma.importSession.update({
        where: { id: session.id },
        data: {
          status: 'REVIEW',
          rawData: extracted.rawText,
          parsedData: response as unknown as object,
        },
      });

      return response;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(message);
      await this.prisma.importSession.update({
        where: { id: session.id },
        data: {
          status: 'FAILED',
          errors: { message },
        },
      });
      throw error;
    }
  }

  async confirmImport(tenantId: string, userId: string, dto: ConfirmImportDto) {
    const session = await this.prisma.importSession.findFirst({
      where: { id: dto.sessionId, tenantId },
    });
    if (!session) throw new NotFoundException('Import session not found');
    if (!dto.final_items?.length) throw new BadRequestException('No items selected for import');

    const sessionData = (session.parsedData || {}) as Partial<ParseImportResponseDto>;
    const meta = { ...(sessionData.meta || {}), ...(dto.meta || {}) };
    const originalItems = Array.isArray(sessionData.final_items) ? sessionData.final_items : [];
    const originalBySourceKey = new Map<string, ReviewImportItemDto>();
    for (const item of originalItems) {
      const sourceText = normalizeWhitespace(item?.raw_text || '');
      if (!sourceText) continue;
      originalBySourceKey.set(this.buildTranslationSourceKey(sourceText), item);
    }
    const orderNumber = await this.makeUniqueOrderNumber(tenantId, meta.orderNumber || `IMP-${Date.now()}`);

    const order = await this.prisma.productionOrder.create({
      data: {
        tenantId,
        orderNumber,
        clientName: meta.clientName || 'Imported Client',
        salesRep: meta.salesRep || null,
        quoteNumber: meta.quoteNumber || null,
        orderDate: this.validDateOrDefault(meta.workOrderDate, new Date()),
        dueDate: this.validDateOrDefault(meta.deliveryDate, new Date(Date.now() + 14 * 86400000)),
        priority: 'MEDIUM',
        status: 'CONFIRMED',
        notes: null,
        createdById: userId,
      },
    });

    for (const reviewItem of dto.final_items) {
      const sanitizedBase = sanitizeFinalItem(reviewItem);
      const manualNormalizedName = normalizeWhitespace(reviewItem.normalized_name || '');
      // Bug fix: preserve the reviewer's manually-entered color VERBATIM.
      // sanitizeFinalItem() runs normalizeColor() which is a lossy transform —
      // e.g. "Origin Walnut" becomes "Walnut" because "walnut" is a known alias.
      // We skip that re-normalization here so reviewer changes are respected.
      const manualColor = normalizeWhitespace(reviewItem.color || '');
      const sanitized: NormalizedDraftItem = {
        ...sanitizedBase,
        // Preserve reviewer edits exactly as entered during Approve step.
        normalized_name: manualNormalizedName || sanitizedBase.normalized_name,
        color: manualColor || sanitizedBase.color,
      };
      await this.persistManualTranslationOverride(tenantId, userId, sanitized, originalBySourceKey);
      const library = await this.resolveLibraryByCodeOrShape(tenantId, reviewItem.item_code, sanitized);
      await this.touchVariant(library.id, sanitized.color);

      await this.prisma.item.create({
        data: {
          tenantId,
          orderId: order.id,
          importSessionId: session.id,
          itemLibraryId: library.id,
          productName: sanitized.raw_text,
          normalizedName: sanitized.normalized_name,
          rawImportText: sanitized.raw_text,
          quantity: sanitized.quantity,
          length: sanitized.length ?? null,
          width: sanitized.width ?? null,
          height: sanitized.height ?? null,
          thickness: sanitized.thickness ?? null,
          color: sanitized.color || null,
          material: this.inferMaterial(sanitized.source),
          type: 'STANDARD',
          notes: [
            sanitized.notes ? `Notes: ${sanitized.notes}` : '',
            sanitized.notes_normalized ? `Notes (EN): ${sanitized.notes_normalized}` : '',
            `Source: ${sanitized.source}`,
          ].filter(Boolean).join(' | '),
        },
      });
    }

    await this.prisma.importSession.update({
      where: { id: session.id },
      data: { status: 'COMPLETED' },
    });

    await this.suggestionsService.upsert(tenantId, 'CLIENT_NAME', order.clientName);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      clientName: order.clientName,
      itemsCreated: dto.final_items.length,
    };
  }

  async getSessions(tenantId: string) {
    return this.prisma.importSession.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        createdBy: { select: { name: true } },
        aiLogs: {
          select: { model: true, purpose: true, status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 6,
        },
      },
    });
  }

  async getLibraryOverview(tenantId: string) {
    return this.prisma.itemLibrary.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        variants: { orderBy: { usageCount: 'desc' }, take: 5 },
        _count: { select: { items: true, variants: true } },
      },
    });
  }

  async translatePreview(tenantId: string, text: string, context?: string) {
    const sourceText = normalizeWhitespace(text || '');
    if (!sourceText) {
      throw new BadRequestException('Text is required');
    }

    const override = await this.findTranslationOverride(tenantId, sourceText);
    if (override) {
      return {
        sourceText,
        englishText: override,
      };
    }

    try {
      const translated = await this.aiService.sendPrompt<AiTranslationOutput>({
        tenantId,
        purpose: 'translation_preview',
        modelPreference: 'understanding',
        timeoutMs: 60_000,
        maxRetries: 0,
        messages: [{
          role: 'user',
          content: [
            'Return strict JSON only.',
            'Schema: {"english_text":""}',
            'Translate ONLY the "Text to translate" into clear natural English for shop-floor supervisors.',
            'Do not make a literal word-for-word translation. Keep the production meaning.',
            'If the text is already English, return a cleaned improved English version.',
            context ? `Context (DO NOT TRANSLATE THIS): ${context}` : '',
            `Text to translate MUST BE TRANSLATED: ${sourceText}`,
          ].filter(Boolean).join('\n\n'),
        }],
      });

      return {
        sourceText,
        englishText: normalizeWhitespace(translated.english_text || sourceText),
      };
    } catch {
      return {
        sourceText,
        englishText: sourceText,
      };
    }
  }

  async saveTranslationCorrection(
    tenantId: string,
    userId: string,
    role: string,
    sourceTextInput: string,
    englishTextInput: string,
  ) {
    if (role !== Role.ADMIN && role !== Role.PRODUCTION_MANAGER) {
      throw new ForbiddenException('Only Admin or Production Manager can save translation corrections.');
    }

    const sourceText = normalizeWhitespace(sourceTextInput || '');
    const englishText = normalizeWhitespace(englishTextInput || '');

    if (!sourceText) {
      throw new BadRequestException('Arabic source text is required');
    }
    if (!englishText) {
      throw new BadRequestException('Corrected English text is required');
    }

    const sourceKey = this.buildTranslationSourceKey(sourceText);
    const saved = await this.prisma.translationOverride.upsert({
      where: {
        tenantId_sourceKey: {
          tenantId,
          sourceKey,
        },
      },
      create: {
        tenantId,
        sourceText,
        sourceKey,
        englishText,
        createdById: userId,
        updatedById: userId,
      },
      update: {
        sourceText,
        englishText,
        updatedById: userId,
      },
      select: {
        sourceText: true,
        englishText: true,
      },
    });

    return saved;
  }

  private async runUnderstandingStep(extracted: ExtractedSource, tenantId: string, sessionId: string) {
    const aiInput = this.prepareAiInput(extracted.rawText, 12000);
    return this.aiService.sendPrompt<AiUnderstandingOutput>({
      tenantId,
      importSessionId: sessionId,
      purpose: 'import_understanding',
      modelPreference: 'understanding',
      messages: [{
        role: 'user',
        content: [
          'Extract order metadata, item_lines, and note_lines from this furniture production order.',
          'The text can mix Arabic and English.',
          'Return JSON only with keys: order_meta, item_lines, note_lines.',
          'Each line object must include raw_text and should include quantity, length, width, height, thickness, color, category, product_type, and source when inferable.',
          aiInput,
        ].join('\n\n'),
      }],
    });
  }

  private async runStructuringStep(extracted: ExtractedSource, understanding: AiUnderstandingOutput, tenantId: string, sessionId: string) {
    const fallbackCandidates = this.buildFallbackItems(extracted).slice(0, 24);
    const structured = await this.aiService.sendPrompt<AiStructuredOutput>({
      tenantId,
      importSessionId: sessionId,
      purpose: 'import_structuring',
      modelPreference: 'structuring',
      messages: [{
        role: 'user',
        content: [
            'Return strict JSON only.',
            'Schema: {"final_items":[{"raw_text":"","normalized_name":"","product_type":"","category":"","color":"","quantity":1,"length":0,"width":0,"height":0,"thickness":0,"source":"","source_type":"item_list | notes"}]}',
            'Normalize names using furniture standards.',
            'Mappings: مكتب or طاولة مكتب -> Desk, كنبة -> Sofa, ارجل -> Metal Legs, وحدة تلفزيون -> TV Unit.',
            'Normalize colors carefully and preserve shade distinctions.',
            'Examples: OFF-white / Off White / اوف وايت must stay "Off White" and must NOT become "White".',
            'Do not collapse different shades into one base color unless the source text is truly the same color.',
            'If multiple finishes are mentioned (e.g. "full black + decor milano"), keep both in one color value, e.g. "Black + Milano Decor".',
            'Normalize colors such as ميلانو -> Milano, ابيض -> White, اوف وايت -> Off White, اسود -> Black.',
            'Do not lose raw_text. Do not merge items unless all attributes are identical.',
            `Understanding output: ${JSON.stringify(understanding)}`,
            `Deterministic fallback candidates: ${JSON.stringify(fallbackCandidates)}`,
          ].join('\n\n'),
        }],
    });

    const items = (structured.final_items || []).map((item) => sanitizeFinalItem(item));
    return items.length > 0 ? items : fallbackCandidates;
  }

  private async runExcelEnrichment(items: NormalizedDraftItem[], tenantId: string, sessionId: string) {
    const enriched: NormalizedDraftItem[] = [];
    const chunkSize = 15;

    for (let index = 0; index < items.length; index += chunkSize) {
      const chunk = items.slice(index, index + chunkSize);
      let chunkEnriched = false;

      try {
        const response = await this.aiService.sendPrompt<AiExcelEnrichmentOutput>({
          tenantId,
          importSessionId: sessionId,
          purpose: 'import_excel_enrichment',
          modelPreference: 'understanding',
          timeoutMs: 120_000,
          maxTokens: 4000,
          maxRetries: 0,
          messages: [{
          role: 'user',
          content: [
            'Return strict JSON only. Do not add any explanation or markdown.',
            'Schema: {"final_items":[{"raw_text":"","normalized_name":"","product_type":"","category":"","color":"","notes":"","notes_normalized":"","quantity":1,"length":0,"width":0,"height":0,"thickness":0,"source":"","source_type":"item_list | notes"}]}',
            '',
            '=== YOUR ROLE ===',
            'You are a bilingual Arabic-English furniture manufacturing specialist.',
            'Your job is to translate and enrich rows from an Arabic furniture factory order spreadsheet.',
            'These rows are read by English-speaking supervisors who must understand EVERY detail.',
            '',
            '=== STRICT RULES ===',
            '- Do NOT merge rows. Do NOT split rows. Output EXACTLY the same count in the same order.',
            '- raw_text: keep exactly as provided (do not touch).',
            '- notes: keep exactly as provided (do not touch).',
            '- quantity and dimensions: keep unless clearly wrong.',
            '',
            '=== normalized_name — FULL CONTEXTUAL TRANSLATION ===',
            'Translate the ENTIRE item cell to natural English — not just the product type.',
            'The item cell often contains the product name PLUS inline comments from the order creator',
            '(e.g. special instructions, side notes, dimensions references, finish details).',
            'Translate ALL of it so supervisors have the full picture.',
            '',
            'Examples:',
            '  مكتب → Desk',
            '  مكتب L شكل مع وحدة ادراج 3 درج من اليسار → L-Shape Desk with 3-Drawer Pedestal on the Left',
            '  سطح خشب مستقيم مع فتحة كابلات → Straight Wood Top with Cable Grommet',
            '  ستارة خشب بكيرف بدون دهان → Curved Modesty Panel Without Paint',
            '  خزانة ملفات 4 درج قفل مركزي → 4-Drawer Filing Cabinet with Central Lock',
            '  كاونتر استقبال ارتفاع مرتفع مع زجاج → High Reception Desk with Glass Front Panel',
            '  وحدة ادراج 3 درج حسب الرسم → 3-Drawer Pedestal as Per Drawing',
            '  ارجل جيتا لون الدهان نفس الطاولة → Gita Legs — Paint Color to Match the Desk',
            '  طقم مكتب جريد / يشمل الملحق وطاولة الشاي والجردينزا → Grid Desk Set / Includes Side Extension, Tea Table, and Credenza',
            '  رف كتب مفتوح بدون ابواب → Open Bookshelf Without Doors',
            '  دهان جميع الارجل نفس لون المكتب → Paint All Legs to Match the Desk Color',
            '',
            '=== PRESERVING MODELS & BRANDS ===',
            'If a word looks like a model name, transliteration, or brand (e.g. جريد -> Grid, نول -> Knoll, جيتا -> Gita), KEEP IT. Do NOT drop it or mistranslate it. Example: طقم مكتب جريد must be "Grid Desk Set", not just "Desk Set".',
            '',
            'Standard product terms (use inside the full translation as needed):',
            '  مكتب=Desk, مكتب ركني/L=L-Shape Desk, طقم مكتب=Desk Set, سطح خشب مستقيم=Straight Wood Top,',
            '  سطح مكيرف=Curved Wood Top, ملحق=Side Extension, ستارة=Modesty Panel, فاصل=Divider,',
            '  وحدة ادراج=Pedestal (follow with drawer count), خزانة=Cabinet, جردينزا=Credenza,',
            '  خزانة ملفات=Filing Cabinet, خزانة علوية=Overhead Cabinet,',
            '  مكتبة/رف كتب=Bookshelf, رف حائط=Wall Shelf,',
            '  طاولة اجتماعات=Meeting Table, ريسبشن/كاونتر استقبال=Reception Desk,',
            '  طاولة وسط=Coffee Table, طاولة جانبية=Side Table, وحدة تلفزيون=TV Unit,',
            '  كنبة/اريكة=Sofa, كرسي مكتب=Office Chair, كرسي زوار=Visitor Chair,',
            '  ارجل=Metal Legs, ارجل جيتا=Gita Legs, ارجل سمبل=Simple Leg Set,',
            '  دهان=Paint Finish.',
            '',
            '=== color — FULL TRANSLATION WITH QUALIFIERS ===',
            'Translate the color cell to English preserving ALL qualifiers and descriptive details.',
            'The color cell may include finish type (gloss/matte), surface treatment, brand, or special instruction.',
            '',
            'Examples:',
            '  اوف وايت → Off White',
            '  اوف وايت مط → Matte Off White',
            '  جوز اصل → Origin Walnut',
            '  جوز اصل مع لمعة → Origin Walnut with Gloss Finish',
            '  بلوط رمادي مع تشطيب مات → Gray Oak with Matte Finish',
            '  اسود + ميلانو → Black + Milano',
            '  نفس لون المكتب → Same Color as Desk',
            '  حسب العينة → As per Sample',
            '',
            'CRITICAL: always use the most specific match:',
            '  جوز اصل/جوز طبيعي/جوز اوريجن → Origin Walnut (NOT just Walnut)',
            '  اوف وايت → Off White (NOT White)',
            '  اسود مط → Matte Black (NOT Black)',
            '  رمادي غامق → Dark Gray (NOT Gray)',
            '',
            'Color reference:',
            '  اوف وايت=Off White, ابيض=White, اسود=Black, اسود مط=Matte Black,',
            '  رمادي=Gray, رمادي غامق=Dark Gray, رمادي فاتح=Light Gray, شاركول=Charcoal, فضي=Silver,',
            '  بيج=Beige, كريمي=Cream, عاجي=Ivory, شمبانيا=Champagne, تاوب=Taupe, رملي=Sand,',
            '  جوز=Walnut, جوز غامق=Dark Walnut, جوز فاتح=Light Walnut, جوز اصل=Origin Walnut,',
            '  بلوط=Oak, بلوط ابيض=White Oak, بلوط رمادي=Gray Oak, بلوط طبيعي=Natural Oak,',
            '  ساج=Teak, ماهوجني=Mahogany, صنوبر=Pine, وينجي=Wenge, خشب طبيعي=Natural Wood,',
            '  ميلانو=Milano, ليفرانو=Leverano, ارماني=Armani,',
            '  بني=Brown, موكا=Mocha, كاراميل=Caramel, شوكولاتة=Chocolate,',
            '  كحلي=Navy Blue, ازرق=Blue, سماوي=Sky Blue, تيل=Teal, فيروزي=Turquoise,',
            '  اخضر=Green, زيتي=Olive Green, احمر=Red, عنابي=Burgundy, وردي=Pink,',
            '  ذهبي=Gold, خردلي=Mustard, اصفر=Yellow, نحاسي=Copper, بنفسجي=Purple,',
            '  برتقالي=Orange, خوخي=Peach, بودري=Powder Pink, رصاصي=Slate, لؤلؤي=Pearl.',
            '',
            '=== notes_normalized — COMPLETE TRANSLATION ===',
            'Translate Arabic notes into complete, clear English.',
            'Do NOT summarize — translate the full meaning so the production team understands every instruction.',
            '',
            'Examples:',
            '  قياس بعد الاعتماد → Measure after client approval',
            '  تشغيل خارجي → Send to external subcontractor for processing',
            '  يراجع المهندس قبل التنفيذ → Consult engineer before manufacturing',
            '  حسب الرسم المعتمد → As per the approved drawing',
            '  يقاس في الموقع → Measure on site before production',
            '  مع زجاج مشجر → With frosted/patterned glass',
            '  بدون زجاج → Without glass',
            '  صنع خاص حسب الطلب → Custom made as per client request',
            '  تنجيد كامل بالقماش → Fully upholstered in fabric',
            '  اللون حسب اختيار العميل → Color to be confirmed by client',
            '  يرفع للاعتماد → Submit for client approval before production',
            '',
            `Rows: ${JSON.stringify(chunk)}`,
          ].join('\n'),
        }],
      });

      let aiItems = response.final_items || [];
      if (
        aiItems.length === 1
        && aiItems[0]
        && typeof aiItems[0] === 'object'
        && Array.isArray((aiItems[0] as any).final_items)
      ) {
        // Some models return [{"final_items":[...]}] instead of {"final_items":[...]}
        aiItems = (aiItems[0] as any).final_items;
      }
      for (let chunkIndex = 0; chunkIndex < chunk.length; chunkIndex += 1) {
        const base = chunk[chunkIndex];
        const candidate = aiItems[chunkIndex];
        if (!candidate) {
          enriched.push(base);
          continue;
        }

        enriched.push(sanitizeFinalItem({
          ...base,
          ...candidate,
          raw_text: base.raw_text,
          notes: base.notes,
          notes_normalized: candidate.notes_normalized ?? base.notes_normalized,
          quantity: candidate.quantity ?? base.quantity,
          length: candidate.length ?? base.length,
          width: candidate.width ?? base.width,
          height: candidate.height ?? base.height,
          thickness: candidate.thickness ?? base.thickness,
          source_type: base.source_type,
        }));
      }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Excel enrichment chunk ${Math.floor(index / chunkSize) + 1} failed: ${message}`);
        // Fallback: push raw deterministic items for this chunk only
        enriched.push(...chunk);
      }
    }

    return enriched;
  }

  private buildFallbackItems(extracted: ExtractedSource): NormalizedDraftItem[] {
    const candidates = extracted.legacyItems.flatMap((item) => {
      const result: NormalizedDraftItem[] = [
        sanitizeFinalItem({
          raw_text: item.description,
          normalized_name: item.description,
          product_type: item.description,
          category: item.department || item.departmentAr || 'WOOD',
          color: item.color,
          quantity: item.quantity || 1,
          length: item.length,
          width: item.width,
          height: item.height,
          thickness: item.thickness,
          source: item.department,
          source_type: 'item_list',
        }),
      ];

      if (item.notes) {
        result.push(sanitizeFinalItem({
          raw_text: item.notes,
          normalized_name: item.notes,
          product_type: item.notes,
          category: item.department || item.departmentAr || 'WOOD',
          color: item.color,
          quantity: item.quantity || 1,
          length: item.length,
          width: item.width,
          height: item.height,
          thickness: item.thickness,
          source: item.department,
          source_type: 'notes',
        }));
      }

      return result;
    });

    if (candidates.length > 0) return candidates;

    return extracted.rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 4)
      .slice(0, 80)
      .map((line) => sanitizeFinalItem({
        raw_text: line,
        normalized_name: line,
        product_type: line,
        category: 'Wood Panel',
        source: 'wood',
        quantity: 1,
        source_type: line.includes('ملاحظة') || line.toLowerCase().includes('note') ? 'notes' : 'item_list',
      }));
  }

  private buildSpreadsheetItems(extracted: ExtractedSource): NormalizedDraftItem[] {
    const items: NormalizedDraftItem[] = [];

    for (const row of extracted.legacyItems) {
      const noteLines = this.extractSpreadsheetNoteLines(row.notes);
      items.push(sanitizeFinalItem({
        raw_text: row.description,
        normalized_name: this.cleanSpreadsheetText(row.description),
        product_type: this.cleanSpreadsheetText(row.description),
        category: this.normalizeDepartmentCategory(row.department),
        color: row.color,
        notes: noteLines.join(' | '),
        quantity: row.quantity || 1,
        length: row.length,
        width: row.width,
        height: row.height,
        thickness: row.thickness,
        source: this.normalizeSpreadsheetSource(row.department),
        source_type: 'item_list',
      }));
    }

    return items;
  }

  private removeDuplicateNotes(items: NormalizedDraftItem[]) {
    const mainItems = items.filter((item) => item.source_type === 'item_list');
    const finalItems = [...mainItems];
    const mainRawKeys = new Set(mainItems.map((item) => createRawDedupKey(item)));

    for (const note of items.filter((item) => item.source_type === 'notes')) {
      const sameRaw = mainRawKeys.has(createRawDedupKey(note));
      const sameNormalized = mainItems.some((item) => (
        normalizeWhitespace(item.normalized_name).toLowerCase() === normalizeWhitespace(note.normalized_name).toLowerCase()
        && normalizeWhitespace(item.color || '').toLowerCase() === normalizeWhitespace(note.color || '').toLowerCase()
      ));

      if (!sameRaw && !sameNormalized && !mainItems.some((item) => itemsMatch(item, note))) {
        finalItems.push(note);
      }
    }

    return finalItems;
  }

  private async applyTranslationOverrides(tenantId: string, items: NormalizedDraftItem[]) {
    if (items.length === 0) return items;

    const sourceTexts = Array.from(new Set(
      items
        .map((item) => normalizeWhitespace(item.raw_text || ''))
        .filter(Boolean),
    ));
    if (sourceTexts.length === 0) return items;

    const overrides = await this.fetchTranslationOverrideMap(tenantId, sourceTexts);
    if (overrides.size === 0) return items;

    return items.map((item) => {
      const sourceText = normalizeWhitespace(item.raw_text || '');
      const sourceKey = this.buildTranslationSourceKey(sourceText);
      const correctedEnglish = overrides.get(sourceKey);
      if (!correctedEnglish) return item;

      const normalizedName = normalizeWhitespace(item.normalized_name || '');
      const shouldMirrorProductType = normalizeWhitespace(item.product_type || '').toLowerCase()
        === normalizedName.toLowerCase();

      return {
        ...item,
        normalized_name: correctedEnglish,
        product_type: shouldMirrorProductType ? correctedEnglish : item.product_type,
      };
    });
  }

  private async findTranslationOverride(tenantId: string, sourceText: string) {
    const sourceKey = this.buildTranslationSourceKey(sourceText);
    const match = await this.prisma.translationOverride.findUnique({
      where: {
        tenantId_sourceKey: {
          tenantId,
          sourceKey,
        },
      },
      select: {
        englishText: true,
      },
    });

    return normalizeWhitespace(match?.englishText || '');
  }

  private async fetchTranslationOverrideMap(tenantId: string, sourceTexts: string[]) {
    const keys = Array.from(new Set(sourceTexts.map((text) => this.buildTranslationSourceKey(text)).filter(Boolean)));
    if (keys.length === 0) return new Map<string, string>();

    const rows = await this.prisma.translationOverride.findMany({
      where: {
        tenantId,
        sourceKey: { in: keys },
      },
      select: {
        sourceKey: true,
        englishText: true,
      },
    });

    const map = new Map<string, string>();
    for (const row of rows) {
      const englishText = normalizeWhitespace(row.englishText || '');
      if (englishText) map.set(row.sourceKey, englishText);
    }
    return map;
  }

  private buildTranslationSourceKey(sourceText: string) {
    return normalizeWhitespace(sourceText || '').toLowerCase();
  }

  private async persistManualTranslationOverride(
    tenantId: string,
    userId: string,
    sanitized: NormalizedDraftItem,
    originalBySourceKey: Map<string, ReviewImportItemDto>,
  ) {
    const sourceText = normalizeWhitespace(sanitized.raw_text || '');
    const englishText = normalizeWhitespace(sanitized.normalized_name || '');
    if (!sourceText || !englishText) return;

    const sourceKey = this.buildTranslationSourceKey(sourceText);
    const original = originalBySourceKey.get(sourceKey);
    const originalEnglish = normalizeWhitespace(original?.normalized_name || '');

    // Only learn when the user changed the normalization from the parsed result.
    if (!originalEnglish || originalEnglish.toLowerCase() === englishText.toLowerCase()) return;

    await this.prisma.translationOverride.upsert({
      where: {
        tenantId_sourceKey: {
          tenantId,
          sourceKey,
        },
      },
      create: {
        tenantId,
        sourceText,
        sourceKey,
        englishText,
        createdById: userId,
        updatedById: userId,
      },
      update: {
        sourceText,
        englishText,
        updatedById: userId,
      },
    });
  }

  private async attachLibraryCodes(tenantId: string, items: NormalizedDraftItem[]) {
    const result: ReviewImportItemDto[] = [];
    let reused = 0;
    let created = 0;

    for (const item of items) {
      const library = await this.ensureLibraryEntry(tenantId, item);
      if (library.created) created += 1;
      else reused += 1;

      result.push({
        ...item,
        item_code: library.itemCode,
        library_status: library.created ? 'created' : 'reused',
      });
    }

    return { items: result, reused, created };
  }

  private async ensureLibraryEntry(tenantId: string, item: NormalizedDraftItem) {
    const comparisonKey = createComparisonKey(item);

    // ── Step 1: Fastest path – exact comparisonKey (name+type+category+dims). ──
    const existing = await this.prisma.itemLibrary.findUnique({
      where: { tenantId_comparisonKey: { tenantId, comparisonKey } },
    });
    if (existing) {
      await this.touchVariant(existing.id, item.color);
      return { ...existing, created: false };
    }

    // ── Step 2: Arabic name identity match. ──────────────────────────────────
    // Business rule: if the Arabic item name matches an existing library entry
    // exactly (after normalization of alef variants / diacritics), we treat it
    // as the SAME product and reuse its code. Color and size are just attributes.
    const arabicText = this.extractArabicLibraryName(item.raw_text);
    if (arabicText) {
      const incomingArKey = normalizeArabicText(arabicText);

      // Load all library entries that have an Arabic name stored.
      // (Tenant libraries are typically small; in-memory comparison is safe.)
      const arCandidates = await this.prisma.itemLibrary.findMany({
        where: { tenantId, normalizedNameAr: { not: null } },
        select: {
          id: true,
          itemCode: true,
          normalizedName: true,
          normalizedNameAr: true,
          productType: true,
          category: true,
          comparisonKey: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      });

      const arMatch = arCandidates.find(
        (entry) => normalizeArabicText(entry.normalizedNameAr ?? '') === incomingArKey,
      );

      if (arMatch) {
        this.logger.log(
          `Library reuse (Arabic name match): "${arabicText}" → ${arMatch.itemCode}`,
        );
        await this.touchVariant(arMatch.id, item.color);
        return { ...arMatch, created: false };
      }
    }

    // ── Step 3: English normalized-name match (case-insensitive). ────────────
    // Catches items where the AI produces slightly different casing or phrasing
    // but the product type and category are identical.
    const nameMatch = await this.prisma.itemLibrary.findFirst({
      where: {
        tenantId,
        normalizedName: { equals: item.normalized_name, mode: 'insensitive' },
        productType:    { equals: item.product_type,    mode: 'insensitive' },
        category:       { equals: item.category,        mode: 'insensitive' },
      },
      orderBy: { createdAt: 'asc' },
    });

    if (nameMatch) {
      this.logger.log(
        `Library reuse (English name match): "${item.normalized_name}" → ${nameMatch.itemCode}`,
      );
      await this.touchVariant(nameMatch.id, item.color);
      return { ...nameMatch, created: false };
    }

    // ── Step 4: Nothing matched – create a brand-new library entry. ──────────
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const sequence = await tx.itemLibrarySequence.upsert({
          where: { tenantId },
          create: { tenantId, nextValue: 2 },
          update: { nextValue: { increment: 1 } },
        });
        return tx.itemLibrary.create({
          data: {
            tenantId,
            itemCode: `ITM-${String(sequence.nextValue - 1).padStart(6, '0')}`,
            normalizedName: item.normalized_name,
            normalizedNameAr: this.extractArabicLibraryName(item.raw_text),
            productType: item.product_type,
            category: item.category,
            comparisonKey,
            baseAttributes: {
              source: item.source,
              source_type: item.source_type,
            },
          },
        });
      });

      await this.touchVariant(created.id, item.color);
      return { ...created, created: true };
    } catch {
      // Race-condition fallback: another request created the same key first.
      const fallback = await this.prisma.itemLibrary.findUnique({
        where: { tenantId_comparisonKey: { tenantId, comparisonKey } },
      });
      if (!fallback) throw new Error('Failed to create item library entry');
      await this.touchVariant(fallback.id, item.color);
      return { ...fallback, created: false };
    }
  }

  private async resolveLibraryByCodeOrShape(tenantId: string, itemCode: string | undefined, item: NormalizedDraftItem) {
    if (itemCode) {
      const byCode = await this.prisma.itemLibrary.findUnique({
        where: { tenantId_itemCode: { tenantId, itemCode } },
      });
      if (byCode) return byCode;
    }

    return this.ensureLibraryEntry(tenantId, item);
  }

  private extractArabicLibraryName(value?: string) {
    const text = normalizeWhitespace(value || '');
    return /[\u0600-\u06FF]/.test(text) ? text : null;
  }

  private async touchVariant(libraryItemId: string, color?: string) {
    const normalizedColor = normalizeWhitespace(color || '');
    if (!normalizedColor) return;

    await this.prisma.itemLibraryVariant.upsert({
      where: {
        libraryItemId_variantKey: {
          libraryItemId,
          variantKey: createVariantKey(normalizedColor),
        },
      },
      create: {
        libraryItemId,
        color: normalizedColor,
        variantKey: createVariantKey(normalizedColor),
        usageCount: 1,
        lastSeenAt: new Date(),
      },
      update: {
        color: normalizedColor,
        usageCount: { increment: 1 },
        lastSeenAt: new Date(),
      },
    });
  }

  private async extractFile(buffer: Buffer, fileType: ImportFileType, excelTemplate?: string): Promise<ExtractedSource> {
    if (fileType === 'EXCEL') return this.extractExcel(buffer, excelTemplate);
    return this.extractPdf(buffer);
  }

  private async extractPdf(buffer: Buffer): Promise<ExtractedSource> {
    const mupdfModule = 'mupdf';
    const mupdf: any = await new Function('moduleName', 'return import(moduleName)')(mupdfModule);
    const document = mupdf.Document.openDocument(buffer, 'application/pdf');
    const pages: string[] = [];

    for (let pageIndex = 0; pageIndex < document.countPages(); pageIndex += 1) {
      const page = document.loadPage(pageIndex);
      pages.push(this.cleanPdfPageText(page.toStructuredText().asText(), pageIndex + 1));
    }

    const rawText = pages.filter(Boolean).join('\n\n').trim();
    return {
      fileType: 'PDF',
      rawText,
      rawTextPreview: rawText.slice(0, 1200),
      meta: {},
      legacyItems: [],
      warnings: rawText ? [] : ['No machine-readable text was extracted from the PDF.'],
    };
  }

  private normalizeExcelTemplateHint(hint?: string): ExcelTemplateHint {
    const normalized = (hint || '').trim().toUpperCase();
    if (normalized === 'STANDARD') return 'STANDARD';
    if (normalized === 'UNIFIED_B4') return 'UNIFIED_B4';
    return 'AUTO';
  }

  private extractExcel(buffer: Buffer, excelTemplate?: string): ExtractedSource {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!worksheet) throw new BadRequestException('Excel file is empty');

    const data: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
    const templateHint = this.normalizeExcelTemplateHint(excelTemplate);
    const autoDetectedUnified = workbook.SheetNames[0]?.includes('نموذج طلب التصنيع الموحد');
    const useUnified = templateHint === 'UNIFIED_B4' || (templateHint === 'AUTO' && autoDetectedUnified);

    if (useUnified) {
      return this.extractExcelUnifiedTemplate(data);
    }

    const standard = this.extractExcelStandardTemplate(data);
    if (templateHint === 'STANDARD') return standard;

    // AUTO fallback: if standard confidence is low, try unified template parser.
    const hasWeakMeta = !standard.meta.orderNumber && !standard.meta.clientName;
    if (hasWeakMeta || standard.legacyItems.length <= 2) {
      const unified = this.extractExcelUnifiedTemplate(data);
      if (unified.legacyItems.length > standard.legacyItems.length) {
        return unified;
      }
    }

    return standard;
  }

  private extractExcelStandardTemplate(data: any[][]): ExtractedSource {
    const warnings: string[] = [];
    const meta = this.extractMeta(data, warnings);
    const headerRow = this.findHeaderRow(data);
    const legacyItems = this.extractItems(data, headerRow + 1, warnings);
    const rawText = data
      .map((row) => row.map((cell) => String(cell ?? '').trim()).filter(Boolean).join(' | '))
      .filter(Boolean)
      .join('\n');

    return {
      fileType: 'EXCEL',
      rawText,
      rawTextPreview: rawText.slice(0, 1200),
      meta,
      legacyItems,
      warnings,
    };
  }

  private extractExcelUnifiedTemplate(data: any[][]): ExtractedSource {
    const warnings: string[] = [];
    const meta = this.extractMetaUnifiedTemplate(data, warnings);
    const legacyItems = this.extractItemsUnifiedTemplate(data, warnings);
    const rawText = data
      .map((row) => row.map((cell) => String(cell ?? '').trim()).filter(Boolean).join(' | '))
      .filter(Boolean)
      .join('\n');

    warnings.push('Parsed using Unified B4 Excel template mapping.');

    return {
      fileType: 'EXCEL',
      rawText,
      rawTextPreview: rawText.slice(0, 1200),
      meta,
      legacyItems,
      warnings,
    };
  }

  private detectFileType(buffer: Buffer, filename: string): ImportFileType {
    const ext = filename.split('.').pop()?.toLowerCase();
    const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    const isPdf = buffer.length >= 4 && buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46;

    if (isPdf || ext === 'pdf') return 'PDF';
    if (isZip || ext === 'xlsx' || ext === 'xls') return 'EXCEL';
    throw new BadRequestException('Unsupported file type');
  }

  private extractMeta(data: any[][], warnings: string[]): ExtractedOrderMeta {
    const str = (row: number, col: number) => data[row]?.[col] != null ? String(data[row][col]).trim() : '';
    const orderNumber = str(4, 14) || str(4, 16) || '';
    const clientName = str(4, 6) || '';
    const salesRep = str(4, 10) || '';
    const quoteNumber = str(6, 5) || '';
    const workOrderDate = this.parseExcelDate(data[6]?.[14]);
    const deliveryDate = this.parseExcelDate([data[6]?.[2], data[6]?.[3], data[6]?.[4]].find((cell) => typeof cell === 'number'));

    if (!orderNumber) warnings.push('Order number could not be confidently detected from the spreadsheet.');
    if (!clientName) warnings.push('Client name could not be confidently detected from the spreadsheet.');

    return {
      orderNumber,
      clientName,
      salesRep,
      quoteNumber,
      workOrderDate,
      deliveryDate,
      companyName: str(0, 0),
    };
  }

  private extractMetaUnifiedTemplate(data: any[][], warnings: string[]): ExtractedOrderMeta {
    // Dynamically scan for known Arabic labels instead of hardcoded row/col positions.
    // This makes the parser resilient across different column layouts.
    const META_LABELS: Record<string, { key: keyof ExtractedOrderMeta; isDate?: boolean }> = {
      'رقم امر العمل': { key: 'orderNumber' },
      'رقم أمر العمل': { key: 'orderNumber' },
      'سريال المصنع': { key: 'orderNumber' },
      'رقم الطلب': { key: 'orderNumber' },
      'اسم العميل': { key: 'clientName' },
      'إسم العميل': { key: 'clientName' },
      'العميل': { key: 'clientName' },
      'المندوب': { key: 'salesRep' },
      'رقم عرض الاسعار': { key: 'quoteNumber' },
      'رقم عرض الأسعار': { key: 'quoteNumber' },
      'التاريخ': { key: 'workOrderDate', isDate: true },
      'تاريخ الطلب': { key: 'workOrderDate', isDate: true },
      'تاريخ التسليم': { key: 'deliveryDate', isDate: true },
      'موعد التسليم': { key: 'deliveryDate', isDate: true },
    };

    const result: ExtractedOrderMeta = {
      orderNumber: '',
      clientName: '',
      salesRep: '',
      quoteNumber: '',
      workOrderDate: '',
      deliveryDate: '',
      companyName: '',
    };

    const scanRows = Math.min(data.length, 15);
    for (let r = 0; r < scanRows; r++) {
      const row = data[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const cellText = normalizeArabicText(String(row[c] ?? '').trim());
        if (!cellText) continue;

        for (const [label, config] of Object.entries(META_LABELS)) {
          if (cellText.includes(normalizeArabicText(label))) {
            // Values in Excel with merged cells are often separated by many `null` columns.
            // Scan the entire row to find the first non-empty cell that isn't another label.
            let found = false;
            for (let i = 0; i < row.length; i++) {
              if (i === c) continue;
              const value = String(row[i] ?? '').trim();
              if (value) {
                const isAnotherLabel = Object.keys(META_LABELS).some(k => normalizeArabicText(value).includes(normalizeArabicText(k)));
                if (!isAnotherLabel) {
                  if (!result[config.key]) {
                    result[config.key] = config.isDate ? this.parseExcelDate(row[i]) || value : value;
                  }
                  found = true;
                  break;
                }
              }
            }

            // Fallback: The label and value might be in the exact same cell (e.g., "رقم الطلب 12345")
            if (!found) {
              const rawStr = String(row[c] ?? '').trim();
              let stripped = rawStr;
              // Remove the words of the label from the cell text
              const labelParts = label.split(' ');
              for (const part of labelParts) {
                stripped = stripped.replace(new RegExp(part, 'ig'), '');
              }
              stripped = stripped.replace(/[:/-]/g, '').trim();
              
              if (stripped && !result[config.key]) {
                result[config.key] = config.isDate ? this.parseExcelDate(stripped) || stripped : stripped;
              }
            }
          }
        }
      }
    }

    if (!result.orderNumber) warnings.push('Unified template: order number was not found.');
    if (!result.clientName) warnings.push('Unified template: client name was not found.');

    return result;
  }

  private findHeaderRow(data: any[][]) {
    for (let i = 0; i < Math.min(data.length, 15); i += 1) {
      const row = data[i].map((cell) => String(cell).trim()).join(' ');
      if ((row.includes('الوصف') && row.includes('م')) || (row.includes('الكمية') && row.includes('الطول'))) return i;
    }
    return 7;
  }

  private extractItems(data: any[][], startRow: number, warnings: string[]): LegacyParsedItem[] {
    const items: LegacyParsedItem[] = [];
    let currentDept = '';
    let currentDeptAr = '';

    for (let i = startRow; i < data.length; i += 1) {
      const row = data[i];
      if (!row || row.every((cell: unknown) => cell === '' || cell == null)) continue;

      const description = String(row[COL.DESCRIPTION] ?? '').trim();
      const deptAr = String(row[COL.DEPARTMENT] ?? '').trim();
      if (deptAr) {
        currentDeptAr = deptAr;
        currentDept = DEPT_MAP[deptAr] || currentDept;
      }

      if (!description || description === 'الوصف' || description === 'م') continue;

      items.push({
        rowIndex: i,
        itemNumber: this.toNumber(row[COL.ITEM_NUMBER]) || items.length + 1,
        description,
        department: currentDept,
        departmentAr: currentDeptAr,
        quantity: this.toNumber(row[COL.QUANTITY]) || 1,
        length: this.toNumber(row[COL.LENGTH]) || undefined,
        width: this.toNumber(row[COL.WIDTH]) || undefined,
        height: this.toNumber(row[COL.HEIGHT]) || undefined,
        thickness: this.toNumber(row[COL.THICKNESS]) || undefined,
        color: String(row[COL.COLOR] ?? '').trim(),
        notes: String(row[COL.NOTES] ?? '').trim(),
      });
    }

    if (items.length === 0) warnings.push('No item rows were found in the spreadsheet.');
    return items;
  }

  private extractItemsUnifiedTemplate(data: any[][], warnings: string[]): LegacyParsedItem[] {
    const items: LegacyParsedItem[] = [];
    
    // Find header row and dynamically map column indices
    let headerRowIndex = -1;
    const colMap: Record<string, number> = {};
    
    for (let i = 0; i < Math.min(data.length, 15); i++) {
      const row = data[i];
      if (!row) continue;
      
      const rowText = row.map(c => this.normalizeArabicText(String(c ?? ''))).join(' ');
      if (rowText.includes('صنف') || (rowText.includes('كميه') && rowText.includes('طول'))) {
        headerRowIndex = i;
        for (let c = 0; c < row.length; c++) {
          const cell = this.normalizeArabicText(String(row[c] ?? ''));
          if (cell.includes('صنف') || cell.includes('وصف')) colMap.DESCRIPTION = c;
          else if (cell === '#' || cell === 'م') colMap.ITEM_NUMBER = c;
          else if (cell.includes('كميه')) colMap.QUANTITY = c;
          else if (cell.includes('طول')) colMap.LENGTH = c;
          else if (cell.includes('عرض') || cell.includes('عمق')) colMap.WIDTH = c;
          else if (cell.includes('ارتفاع')) colMap.HEIGHT = c;
          else if (cell.includes('سمك')) colMap.THICKNESS = c;
          else if (cell.includes('لون')) colMap.COLOR = c;
          else if (cell.includes('ملاحظات') || cell.includes('صوره')) colMap.NOTES = c;
        }
        break;
      }
    }

    if (headerRowIndex === -1 || colMap.DESCRIPTION === undefined) {
      warnings.push('Unified template: Could not find item header row (الصنف / الكمية).');
      return items;
    }

    const startRow = headerRowIndex + 1;

    for (let i = startRow; i < data.length; i += 1) {
      const row = data[i];
      if (!row || row.every((cell: unknown) => cell === '' || cell == null)) continue;

      const description = String(row[colMap.DESCRIPTION] ?? '').trim();
      if (!description || description === 'الصنف' || description === '#') continue;

      items.push({
        rowIndex: i,
        itemNumber: colMap.ITEM_NUMBER !== undefined ? this.toNumber(row[colMap.ITEM_NUMBER]) || items.length + 1 : items.length + 1,
        description,
        department: '',
        departmentAr: '',
        quantity: colMap.QUANTITY !== undefined ? this.toNumber(row[colMap.QUANTITY]) || 1 : 1,
        length: colMap.LENGTH !== undefined ? this.toNumber(row[colMap.LENGTH]) || undefined : undefined,
        width: colMap.WIDTH !== undefined ? this.toNumber(row[colMap.WIDTH]) || undefined : undefined,
        height: colMap.HEIGHT !== undefined ? this.toNumber(row[colMap.HEIGHT]) || undefined : undefined,
        thickness: colMap.THICKNESS !== undefined ? this.toNumber(row[colMap.THICKNESS]) || undefined : undefined,
        color: colMap.COLOR !== undefined ? String(row[colMap.COLOR] ?? '').trim() : '',
        notes: colMap.NOTES !== undefined ? String(row[colMap.NOTES] ?? '').trim() : '',
      });
    }

    if (items.length === 0) warnings.push('Unified template: no item rows found under column "الصنف".');
    return items;
  }

  private async makeUniqueOrderNumber(tenantId: string, baseOrderNumber: string) {
    let candidate = baseOrderNumber;
    let suffix = 1;
    while (await this.prisma.productionOrder.findFirst({ where: { tenantId, orderNumber: candidate } })) {
      suffix += 1;
      candidate = `${baseOrderNumber}-${suffix}`;
    }
    return candidate;
  }

  private validDateOrDefault(dateValue: string | undefined, fallback: Date) {
    if (!dateValue) return fallback;
    const parsed = new Date(dateValue);
    return Number.isNaN(parsed.getTime()) ? fallback : parsed;
  }

  private parseExcelDate(value: unknown) {
    if (!value) return '';
    if (typeof value === 'number') {
      return new Date((value - 25569) * 86400000).toISOString().split('T')[0];
    }
    if (typeof value === 'string') {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? '' : value;
    }
    return '';
  }

  private toNumber(value: unknown) {
    const parsed = Number(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  private inferMaterial(source: string): MaterialType {
    const lowered = source.toLowerCase();
    if (lowered.includes('metal')) return 'METAL';
    if (lowered.includes('upholstery')) return 'UPHOLSTERY';
    if (lowered.includes('warehouse')) return 'WAREHOUSE';
    if (lowered.includes('accessories')) return 'ACCESSORIES';
    return 'WOOD';
  }

  private cleanPdfPageText(text: string, pageNumber: number) {
    const cleaned = text
      .replace(/\u0000/g, ' ')
      .replace(/[�]+/g, ' ')
      .split(/\r?\n/)
      .map((line) => normalizeWhitespace(line))
      .filter((line) => line.length > 1)
      .filter((line) => !/^page\s+\d+$/i.test(line))
      .filter((line) => !/^majestic office for furniture$/i.test(line));

    return cleaned.length > 0 ? `Page ${pageNumber}\n${cleaned.join('\n')}` : '';
  }

  private prepareAiInput(rawText: string, maxChars: number) {
    const cleaned = rawText
      .split(/\r?\n/)
      .map((line) => normalizeWhitespace(line))
      .filter((line) => line.length > 1)
      .filter((line, index, list) => index === 0 || line !== list[index - 1])
      .join('\n');

    return cleaned.length <= maxChars
      ? cleaned
      : `${cleaned.slice(0, maxChars)}\n[TRUNCATED_FOR_AI]`;
  }

  private extractSpreadsheetNoteLines(notes: string) {
    return normalizeWhitespace(notes)
      .split(/\s+\+\s+|[؛;\n]+/)
      .map((line) => this.cleanSpreadsheetText(line))
      .filter((line) => line.length >= 4)
      .filter((line) => !/^(اعتماد|تشغيل خارجي|التغليف|القسم)$/i.test(line));
  }

  private normalizeArabicText(text: string): string {
    return text.replace(/أ|إ|آ/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي') // Convert Alef Maksura to Yaa (standardizes endpoints)
      .replace(/[\u064B-\u0652]/g, '') // Remove diacritics
      .toLowerCase()
      .trim();
  }

  private cleanSpreadsheetText(value: string) {
    return normalizeWhitespace(value)
      .replace(/^\d+\s*[|:-]\s*/, '')
      .replace(/^[A-Za-z]\s*[|:-]\s*/, '')
      .replace(/\s*\|\s*/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  private normalizeDepartmentCategory(department: string) {
    const normalized = (department || '').toUpperCase();
    if (normalized === 'METAL') return 'Metal';
    if (normalized === 'UPHOLSTERY') return 'Upholstery';
    if (normalized === 'WAREHOUSE') return 'Warehouse';
    if (normalized === 'PAINTING') return 'Painting';
    return 'Wood Panel';
  }

  private normalizeSpreadsheetSource(department: string) {
    const normalized = (department || '').toUpperCase();
    if (normalized === 'METAL') return 'metal';
    if (normalized === 'UPHOLSTERY') return 'upholstery';
    if (normalized === 'WAREHOUSE') return 'warehouse';
    if (normalized === 'PAINTING') return 'painting';
    return 'wood';
  }
}
