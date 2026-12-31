import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ImportFileType, MaterialType, Role } from '@prisma/client';
import * as XLSX from 'xlsx';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const AdmZip = require('adm-zip');
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { SuggestionsService } from '../suggestions/suggestions.service';
import { FileDedupService } from '../common/file-dedup.service';
import { sanitizeUploadedFileName } from '../common/filename-utils';
import {
  ConfirmImportDto,
  ImportOrderMetaDto,
  ParseImportResponseDto,
  ReviewImportItemDto,
} from './import.dto';
import { ImportAiService } from './import-ai.service';
import { TranslationService } from './translation.service';
import {
  NormalizedDraftItem,
  createRawDedupKey,
  createComparisonKey,
  createVariantKey,
  itemsMatch,
  sanitizeFinalItem,
  normalizeWhitespace,
  normalizeArabicText,
  areColorsEquivalent,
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
  مشتريات: 'PURCHASING',
  المشتريات: 'PURCHASING',
  شراء: 'PURCHASING',
  خارجي: 'PURCHASING',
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

interface PdfStructuredLine {
  pageNumber: number;
  x: number;
  y: number;
  text: string;
}

type ExcelTemplateHint = 'AUTO' | 'STANDARD' | 'UNIFIED_B4' | 'TAHAKOM';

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
  private excelMappingCache?: any;

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: ImportAiService,
    private readonly suggestionsService: SuggestionsService,
    private readonly translationService: TranslationService,
    private readonly fileDedup: FileDedupService,
  ) {}

  private async getExcelMapping(tenantId: string) {
    // Always fetch fresh — settings can change at any time and we don't want stale data
    try {
      const settings = await this.prisma.appSetting.findFirst({ where: { tenantId } });
      const ops = (settings?.operations as any) || {};
      return ops.excelMapping || null;
    } catch {
      return null;
    }
  }

  async listAiModels() {
    return this.aiService.listAllModels();
  }

  async getAiLogs(tenantId: string) {
    return this.prisma.aiRequestLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        model: true,
        baseUrl: true,
        purpose: true,
        status: true,
        durationMs: true,
        errorMessage: true,
        prompt: true,
        response: true,
        createdAt: true,
      },
    });
  }

  async batchImport(tenantId: string, userId: string, files: Express.Multer.File[], excelTemplate?: string, skipTranslation?: boolean) {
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
        const parsed = await this.parseFile(file.buffer, originalName, tenantId, userId, excelTemplate, skipTranslation);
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
    skipTranslation?: boolean,
    aiProvider?: string,
    aiModel?: string,
  ): Promise<ParseImportResponseDto> {
    // Apply runtime provider/model override if specified from the UI
    if (aiProvider === 'ollama' || aiProvider === 'lm_studio') {
      this.aiService.setRuntimeOverrides(aiProvider, aiModel);
    }

    // Load Excel cell mapping from tenant settings
    const excelMapping = await this.getExcelMapping(tenantId);

    const fileType = this.detectFileType(buffer, filename);
    let uploadedFilePath = '';
    let uploadedFileSize = buffer.length;
    try {
      const relativePath = this.fileDedup.storeFile(buffer, filename);
      uploadedFilePath = `/uploads/${relativePath}`;
    } catch (err) {
      this.logger.warn(`Could not store import file: ${err}`);
    }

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
      const extracted = await this.extractFile(buffer, fileType, excelTemplate, excelMapping);
      const ai = await this.aiService.getConfiguration().catch(() => ({
        reachable: false,
        endpoint: this.aiService.getBaseUrl(),
        understandingModel: 'unavailable',
        structuringModel: 'unavailable',
      }));

      const warnings = [...extracted.warnings];
      let finalItems: NormalizedDraftItem[];
      let extractedImages: Array<{ filename: string; url: string }> = [];

      if (extracted.fileType === 'EXCEL' && extracted.legacyItems.length > 0) {
        // ── EXCEL PATH: deterministic parsing + dictionary translation ──────
        const spreadsheetItems = this.buildSpreadsheetItems(extracted);

        // Restore raw Arabic colors (sanitizeFinalItem's normalizeColor mangles multi-color)
        for (let i = 0; i < spreadsheetItems.length; i++) {
          if (i < extracted.legacyItems.length) {
            spreadsheetItems[i].color = extracted.legacyItems[i].color || '';
          }
        }

        // Smart section-aware serial numbering:
        // Detect multi-section orders where item # resets (e.g., 1-17 then 1-18)
        const sections = this.detectSections(extracted.legacyItems);
        if (sections.length > 1) {
          // Multi-part order: use "part-item" format (1-1, 1-2, ... 2-1, 2-2)
          for (let i = 0; i < spreadsheetItems.length; i++) {
            const sec = sections.find(s => i >= s.startIdx && i < s.startIdx + s.count);
            if (sec) {
              const itemInSection = i - sec.startIdx + 1;
              spreadsheetItems[i].sort_order = parseFloat(`${sec.partNum}.${String(itemInSection).padStart(3, '0')}`);
              spreadsheetItems[i].sort_label = `${sec.partNum}-${itemInSection}`;
            }
          }
          warnings.push(`Detected ${sections.length} sections in Excel file.`);
        } else {
          // Single-part: simple sequential 1, 2, 3...
          for (let i = 0; i < spreadsheetItems.length; i++) {
            spreadsheetItems[i].sort_order = i + 1;
            spreadsheetItems[i].sort_label = `${i + 1}`;
          }
        }

        // Hybrid translation: dictionary (instant) + ONE AI call for unknowns only
        if (skipTranslation) {
          // Pre-translated mode: scan for _EN columns appended by PowerShell script
          const preTranslated = this.applyPreTranslatedColumns(buffer, spreadsheetItems, extracted.legacyItems);
          finalItems = preTranslated;
          warnings.push('Pre-translated mode: skipped AI/dictionary translation. Using Excel TRANSLATE() values.');
        } else {
          try {
            const translated = await this.translationService.translateBatch(
              spreadsheetItems as any[],
              tenantId,
              session.id,
            );
            finalItems = translated as unknown as NormalizedDraftItem[];
            warnings.push('Excel rows translated using dictionary + AI for unknown terms.');
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            warnings.push(`Translation failed, using raw spreadsheet data. ${message}`);
            finalItems = spreadsheetItems;
          }
        }

        // Extract embedded images
        try {
          extractedImages = this.extractAllExcelImages(buffer, session.id);
          if (extractedImages.length > 0) {
            warnings.push(`Extracted ${extractedImages.length} images from Excel. Please assign them to the correct items.`);
          }
        } catch (imgErr) {
          this.logger.warn(`Image extraction failed: ${imgErr instanceof Error ? imgErr.message : String(imgErr)}`);
        }
      } else if (extracted.fileType === 'PDF') {
        // ── PDF PATH: always use AI for full structuring ────────────────────
        // PDF text extraction is unreliable (garbled Arabic, wrong coordinates),
        // so we ALWAYS send the full text to AI for proper structuring.
        if (ai.reachable) {
          try {
            warnings.push('PDF detected — using AI for full text understanding and structuring.');
            const understanding = await this.runUnderstandingStep(extracted, tenantId, session.id);
            finalItems = await this.runStructuringStep(extracted, understanding, tenantId, session.id);

            // Apply dictionary + AI translation to the AI-structured items
            if (finalItems.length > 0) {
              try {
                const translated = await this.translationService.translateBatch(
                  finalItems as any[],
                  tenantId,
                  session.id,
                );
                finalItems = translated as unknown as NormalizedDraftItem[];
                warnings.push('PDF items translated using dictionary + AI.');
              } catch {
                warnings.push('Translation pass on PDF items failed — using AI output directly.');
              }
            }

            // Assign sort labels
            for (let i = 0; i < finalItems.length; i++) {
              finalItems[i].sort_order = i + 1;
              finalItems[i].sort_label = `${i + 1}`;
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            warnings.push(`AI PDF processing failed: ${message}. Using deterministic fallback.`);
            finalItems = this.buildFallbackItems(extracted);
          }
        } else {
          warnings.push('LM Studio not reachable — using deterministic PDF fallback (lower quality).');
          finalItems = this.buildFallbackItems(extracted);
        }
      } else if (ai.reachable) {
        // Fallback for other file types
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
        extracted_images: extractedImages || undefined,
        uploadedFilePath,
        uploadedFileSize,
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
    const rawOrderNum = meta.orderNumber?.trim();
    let order: any;
    let targetVersion = 1;

    const existingOrder = rawOrderNum ? await this.prisma.productionOrder.findFirst({
      where: { tenantId, orderNumber: rawOrderNum },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        amendments: true,
      },
    }) : null;

    const changesList: any[] = [];
    const activeExistingItems = existingOrder
      ? (existingOrder.items || []).filter(
          (item: any) =>
            !item.notes?.includes('[AMENDED → replaced') &&
            !item.notes?.includes('[AMENDED → deleted')
        )
      : [];
    activeExistingItems.sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const usedExistingItemIds = new Set<string>();

    if (existingOrder) {
      // Order already exists — bump version to v2.0, v3.0, etc.
      const appliedCount = (existingOrder.amendments || []).filter((a: any) => ['APPLIED', 'APPROVED'].includes(a.status)).length;
      targetVersion = 1 + appliedCount + 1;
      order = existingOrder;

      // Update client name / due date if specified
      await this.prisma.productionOrder.update({
        where: { id: existingOrder.id },
        data: {
          clientName: meta.clientName || existingOrder.clientName,
          dueDate: meta.deliveryDate ? this.validDateOrDefault(meta.deliveryDate, existingOrder.dueDate) : existingOrder.dueDate,
        },
      });
    } else {
      const orderNumber = await this.makeUniqueOrderNumber(tenantId, rawOrderNum || `IMP-${Date.now()}`);
      order = await this.prisma.productionOrder.create({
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
    }

    for (let itemIdx = 0; itemIdx < dto.final_items.length; itemIdx++) {
      const reviewItem = dto.final_items[itemIdx];
      const currentSortOrder = reviewItem.sort_order ?? (itemIdx + 1);
      const currentSortLabel = reviewItem.sort_label ?? `${itemIdx + 1}`;

      const sanitizedBase = sanitizeFinalItem(reviewItem);
      const manualNormalizedName = normalizeWhitespace(reviewItem.normalized_name || '');
      const manualColor = normalizeWhitespace(reviewItem.color || '');
      const sanitized: NormalizedDraftItem = {
        ...sanitizedBase,
        normalized_name: manualNormalizedName || sanitizedBase.normalized_name,
        color: manualColor || sanitizedBase.color,
        source: reviewItem.source || sanitizedBase.source,
      };
      await this.persistManualTranslationOverride(tenantId, userId, sanitized, originalBySourceKey);

      if (existingOrder) {
        const newNormArabic = normalizeArabicText(sanitized.raw_text);

        const namesMatch = (oldItem: any): boolean => {
          const oldNormArabic = normalizeArabicText(oldItem.rawImportText || oldItem.productName);
          if (oldNormArabic && newNormArabic && oldNormArabic === newNormArabic) return true;

          const oldNormName = (oldItem.normalizedName || '').trim().toLowerCase();
          const newNormName = (sanitized.normalized_name || '').trim().toLowerCase();
          if (oldNormName && newNormName && oldNormName === newNormName) return true;

          return false;
        };

        // Find candidate items with matching product name that haven't been matched yet
        const candidates = activeExistingItems.filter(
          (oldItem: any) => !usedExistingItemIds.has(oldItem.id) && namesMatch(oldItem)
        );

        let match: any = null;

        if (candidates.length === 1) {
          // Exactly one candidate with this name — unambiguous match!
          match = candidates[0];
        } else if (candidates.length > 1) {
          // Multiple items with the same name exist (e.g. across floors or sections).
          // 1. Exact row sequence match (same sortOrder or sortLabel)
          const exactRowMatch = candidates.find(
            (c: any) => c.sortOrder === currentSortOrder || (c.sortLabel && c.sortLabel === currentSortLabel)
          );

          if (exactRowMatch) {
            match = exactRowMatch;
          } else {
            // 2. Proximity and specification matching
            candidates.sort((a: any, b: any) => {
              const distA = Math.abs((a.sortOrder ?? 0) - currentSortOrder);
              const distB = Math.abs((b.sortOrder ?? 0) - currentSortOrder);

              // If distance difference is significant (> 5 rows apart, like different floors), row proximity dominates
              if (Math.abs(distA - distB) > 5) {
                return distA - distB;
              }

              const dimsA = a.length === (sanitized.length ?? null) && a.width === (sanitized.width ?? null);
              const dimsB = b.length === (sanitized.length ?? null) && b.width === (sanitized.width ?? null);
              const qtyA = a.quantity === sanitized.quantity;
              const qtyB = b.quantity === sanitized.quantity;
              const colorA = areColorsEquivalent(a.color, sanitized.color);
              const colorB = areColorsEquivalent(b.color, sanitized.color);

              const scoreA = (dimsA ? 4 : 0) + (qtyA ? 2 : 0) + (colorA ? 1 : 0);
              const scoreB = (dimsB ? 4 : 0) + (qtyB ? 2 : 0) + (colorB ? 1 : 0);

              if (scoreA !== scoreB) return scoreB - scoreA;
              return distA - distB;
            });

            match = candidates[0];
          }
        }

        if (match) {
          usedExistingItemIds.add(match.id);

          // Check if specs changed (quantity, color, dimensions)
          const qtyChanged = match.quantity !== sanitized.quantity;
          const colorChanged = !areColorsEquivalent(match.color, sanitized.color);
          const lengthChanged = match.length !== (sanitized.length ?? null);
          const widthChanged = match.width !== (sanitized.width ?? null);
          const thicknessChanged = match.thickness !== (sanitized.thickness ?? null);
          const isModified = qtyChanged || colorChanged || lengthChanged || widthChanged || thicknessChanged;

          if (!isModified) {
            // Case A: UNCHANGED ITEM — Keep existing item intact, update row sequence
            await this.prisma.item.update({
              where: { id: match.id },
              data: {
                importSessionId: session.id,
                sortOrder: currentSortOrder,
                sortLabel: currentSortLabel,
              },
            });
            continue;
          }

          // Case B: MODIFIED ITEM — Update existing item in-place so NO DUPLICATE CARD is created!
          const itemChanges: Record<string, { old: any; new: any }> = {};
          if (qtyChanged) itemChanges.quantity = { old: match.quantity, new: sanitized.quantity };
          if (colorChanged) itemChanges.color = { old: match.color, new: sanitized.color };
          if (lengthChanged) itemChanges.length = { old: match.length, new: sanitized.length };
          if (widthChanged) itemChanges.width = { old: match.width, new: sanitized.width };
          if (thicknessChanged) itemChanges.thickness = { old: match.thickness, new: sanitized.thickness };

          const updatedNotes = [
            (match.notes || '').replace(/\[v\d+\.\d+ AMENDED\]/g, '').trim(),
            `[v${targetVersion}.0 AMENDED]`,
          ].filter(Boolean).join(' | ');

          await this.prisma.item.update({
            where: { id: match.id },
            data: {
              importSessionId: session.id,
              quantity: sanitized.quantity,
              length: sanitized.length ?? null,
              width: sanitized.width ?? null,
              height: sanitized.height ?? null,
              thickness: sanitized.thickness ?? null,
              color: sanitized.color || null,
              material: this.inferMaterial(sanitized.source),
              productName: sanitized.raw_text,
              normalizedName: sanitized.normalized_name,
              notes: updatedNotes,
              sortOrder: currentSortOrder,
              sortLabel: currentSortLabel,
            },
          });

          changesList.push({
            itemId: match.id,
            itemName: match.productName,
            changes: itemChanges,
            productionStatus: `Updated specs in v${targetVersion}.0 import`,
          });
          continue;
        }
      }

      // Case C: BRAND NEW ITEM (or original initial order import)
      const library = await this.resolveLibraryByCodeOrShape(tenantId, reviewItem.item_code, sanitized);
      await this.touchVariant(library.id, sanitized.color);

      const createdItem = await this.prisma.item.create({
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
          sortOrder: currentSortOrder,
          sortLabel: currentSortLabel,
          notes: [
            sanitized.notes ? `Notes: ${sanitized.notes}` : '',
            sanitized.notes_normalized ? `Notes (EN): ${sanitized.notes_normalized}` : '',
            `Source: ${sanitized.source}`,
            existingOrder ? `[v${targetVersion}.0 NEW ITEM]` : '',
          ].filter(Boolean).join(' | '),
        },
      });

      if (existingOrder) {
        changesList.push({
          newItemId: createdItem.id,
          itemName: createdItem.productName,
          field: 'newItem',
          oldValue: '—',
          newValue: `Added in v${targetVersion}.0`,
          productionStatus: `New item added in v${targetVersion}.0`,
        });
      }

      // Save assigned images as ItemAttachment records
      if (reviewItem.images && reviewItem.images.length > 0) {
        for (const img of reviewItem.images) {
          try {
            const imgPath = path.join(process.cwd(), img.url.replace(/^\//, ''));
            if (fs.existsSync(imgPath)) {
              const stats = fs.statSync(imgPath);
              const ext = path.extname(img.filename).toLowerCase();
              const mimeMap: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };
              await this.prisma.itemAttachment.create({
                data: {
                  itemId: createdItem.id,
                  fileName: img.filename,
                  filePath: img.url,
                  fileSize: stats.size,
                  mimeType: mimeMap[ext] || 'image/jpeg',
                },
              });
            }
          } catch (imgErr) {
            this.logger.warn(`Failed to attach image ${img.filename} to item: ${imgErr instanceof Error ? imgErr.message : String(imgErr)}`);
          }
        }
      }
    }

    // Case D: REMOVED ITEMS — Old active items missing from newly imported file
    if (existingOrder) {
      for (const oldItem of activeExistingItems) {
        if (!usedExistingItemIds.has(oldItem.id)) {
          await this.prisma.item.update({
            where: { id: oldItem.id },
            data: {
              notes: [oldItem.notes, `[AMENDED → deleted in v${targetVersion}.0 import]`].filter(Boolean).join(' | '),
            },
          });
          changesList.push({
            itemId: oldItem.id,
            itemName: oldItem.productName,
            field: 'deletedItem',
            oldValue: oldItem.productName,
            newValue: 'Removed in v2.0 import',
            productionStatus: `Removed in v${targetVersion}.0 import`,
          });
        }
      }

      // Record Order Amendment entry
      const amdNumber = `${existingOrder.orderNumber}-AMD-V${targetVersion}`;
      await this.prisma.orderAmendment.create({
        data: {
          tenantId,
          orderId: existingOrder.id,
          amendmentNumber: amdNumber,
          requestedById: userId,
          approvedById: userId,
          status: 'APPROVED',
          reason: `Re-imported updated order document (Version v${targetVersion}.0 — ${changesList.length} changes logged)`,
          impactLevel: 'HIGH',
          changesJson: changesList,
        },
      });
    }

    // Auto-attach the imported Excel/PDF document under version targetVersion
    const uploadedPath = (sessionData as any).uploadedFilePath;
    const uploadedSize = (sessionData as any).uploadedFileSize || 0;
    if (uploadedPath) {
      try {
        const cleanFileName = sanitizeUploadedFileName(session.fileName || 'imported_order_file');

        await this.prisma.orderAttachment.create({
          data: {
            orderId: order.id,
            fileName: cleanFileName,
            filePath: uploadedPath,
            fileSize: uploadedSize,
            mimeType: session.fileType === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            uploadedBy: userId,
            version: targetVersion,
          },
        });
      } catch (attErr) {
        this.logger.warn(`Failed to auto-attach import file: ${attErr}`);
      }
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
            'If a word looks like a model name, transliteration, or brand (e.g. جريد -> Grid, نول -> Knoll, جيتا -> Gita, سمينا -> Semina, كراتوس -> Kratos), KEEP IT. Do NOT drop it or mistranslate it.',
            'CRITICAL: If the Arabic is "سمينا", it must be translated as "Semina". If the Arabic is "كراتوس", it must be "Kratos". Do not swap them.',
            'Example: طقم مكتب جريد must be "Grid Desk Set", not just "Desk Set".',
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
          // Always trust the Excel-extracted quantity over AI guess
          quantity: base.quantity || candidate.quantity || 1,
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
        sort_order: row.itemNumber,
      }));
    }

    return items;
  }

  /**
   * Detect sections/parts in an order by finding where item numbers reset.
   * Returns array of { partNum, startIdx, count } for each section.
   */
  private detectSections(legacyItems: LegacyParsedItem[]): Array<{ partNum: number; startIdx: number; count: number }> {
    if (legacyItems.length === 0) return [];

    const sections: Array<{ partNum: number; startIdx: number; count: number }> = [];
    let currentPartNum = 1;
    let sectionStartIdx = 0;
    let prevItemNum = 0;

    for (let i = 0; i < legacyItems.length; i++) {
      const itemNum = legacyItems[i].itemNumber;

      // Detect reset: item number drops back to 1 or 2 while previous was ≥3
      if (i > 0 && itemNum > 0 && itemNum <= 2 && prevItemNum > itemNum && prevItemNum >= 3) {
        sections.push({
          partNum: currentPartNum,
          startIdx: sectionStartIdx,
          count: i - sectionStartIdx,
        });
        currentPartNum++;
        sectionStartIdx = i;
      }

      if (itemNum > 0) prevItemNum = itemNum;
    }

    // Close last section
    sections.push({
      partNum: currentPartNum,
      startIdx: sectionStartIdx,
      count: legacyItems.length - sectionStartIdx,
    });

    return sections;
  }

  /**
   * Extract ALL embedded images from an Excel (.xlsx) file.
   * Returns a flat array of unique images saved to the session's temp folder.
   * Does NOT attempt to map images to rows (anchor positions are unreliable).
   */
  private extractAllExcelImages(
    buffer: Buffer,
    sessionId: string,
  ): Array<{ filename: string; url: string }> {
    const images: Array<{ filename: string; url: string }> = [];

    try {
      const zip = new AdmZip(buffer);
      const entries: any[] = zip.getEntries();

      // Find all media files (images)
      const mediaEntries = entries.filter((e: any) => e.entryName.startsWith('xl/media/'));
      if (mediaEntries.length === 0) return images;

      // Save each unique media file using deduplication
      for (const entry of mediaEntries) {
        const ext = path.extname(entry.entryName) || '.jpg';
        const baseName = path.basename(entry.entryName, ext);
        const originalName = `${baseName}${ext}`;
        const data = entry.getData();
        const relativePath = this.fileDedup.storeFile(data, originalName);

        images.push({
          filename: path.basename(relativePath),
          url: `/uploads/${relativePath}`,
        });
      }

      this.logger.log(`Extracted ${images.length} images from Excel file.`);
    } catch (error) {
      this.logger.warn(`Image extraction failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    return images;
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

  private async extractFile(buffer: Buffer, fileType: ImportFileType, excelTemplate?: string, excelMapping?: any): Promise<ExtractedSource> {
    if (fileType === 'EXCEL') return this.extractExcel(buffer, excelTemplate, excelMapping);
    return this.extractPdf(buffer);
  }

  private async extractPdf(buffer: Buffer): Promise<ExtractedSource> {
    const mupdfModule = 'mupdf';
    const mupdf: any = await new Function('moduleName', 'return import(moduleName)')(mupdfModule);
    const document = mupdf.Document.openDocument(buffer, 'application/pdf');
    const pageTexts: string[] = [];
    const structuredLines: PdfStructuredLine[] = [];

    // Initialize Tesseract OCR for perfect Arabic extraction from broken-font PDFs
    const tesseract = require('tesseract.js');
    const worker = await tesseract.createWorker('ara+eng');

    try {
      for (let pageIndex = 0; pageIndex < document.countPages(); pageIndex += 1) {
        const page = document.loadPage(pageIndex);
        const pageNumber = pageIndex + 1;
        
        // 1. Structural extraction for deterministic fallbacks and metadata
        structuredLines.push(...this.extractPdfStructuredLines(page.toStructuredText().asJSON(), pageNumber));
        
        // 2. OCR extraction for AI (bypasses RTL font encoding corruption)
        const pixmap = page.toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceRGB, false, true);
        const pngBuffer = Buffer.from(pixmap.asPNG());
        
        const { data: { text } } = await worker.recognize(pngBuffer);
        pageTexts.push(`Page ${pageNumber}\n${text}`);
      }
    } finally {
      await worker.terminate();
    }

    const rawText = pageTexts.filter(Boolean).join('\n\n').trim();
    const warnings: string[] = [];
    const meta = this.extractPdfMeta(structuredLines, warnings);
    const legacyItems = this.extractPdfLegacyItems(structuredLines, warnings);

    return {
      fileType: 'PDF',
      rawText,
      rawTextPreview: rawText.slice(0, 1200),
      meta,
      legacyItems,
      warnings: rawText ? warnings : ['No machine-readable text was extracted from the PDF.'],
    };
  }

  private extractPdfStructuredLines(structuredJson: string, pageNumber: number): PdfStructuredLine[] {
    const parsed = JSON.parse(structuredJson || '{}');
    const lines: PdfStructuredLine[] = [];

    for (const block of parsed.blocks || []) {
      if (block?.type !== 'text') continue;
      for (const line of block.lines || []) {
        const text = this.cleanPdfStructuredLine(line?.text || '');
        if (!text) continue;
        lines.push({
          pageNumber,
          x: Number(line?.x || 0),
          y: Number(line?.y || 0),
          text,
        });
      }
    }

    return lines.sort((a, b) => a.pageNumber - b.pageNumber || a.y - b.y || a.x - b.x);
  }

  private extractPdfMeta(lines: PdfStructuredLine[], warnings: string[]): ExtractedOrderMeta {
    const headerLines = lines.filter((line) => line.pageNumber === 1 && line.y <= 120);
    const headerText = headerLines.map((line) => line.text).join('\n');

    const clientName = this.extractMatch(headerText, /(معرض\s+\S+(?:\s+\S+)?)/);
    const orderNumber = this.extractHeaderNumber(headerLines, 560, 760, /(\d{3,8})/);
    const quoteNumber = this.extractHeaderNumber(
      headerLines.filter((line) => line.y >= 100 && line.y <= 113),
      260,
      520,
      /(\d{3,8})/,
    );
    const workOrderDate = this.extractMatch(headerText, /(\d{2}\/\d{2}\/\d{2,4})/);

    if (!orderNumber) warnings.push('PDF: order number was not confidently detected.');
    if (!clientName) warnings.push('PDF: client name was not confidently detected.');

    return {
      orderNumber,
      clientName,
      salesRep: '',
      quoteNumber,
      workOrderDate: this.normalizePdfDate(workOrderDate),
      deliveryDate: '',
      companyName: this.extractMatch(headerText, /(Majestic Office For Furniture)/i),
    };
  }

  private extractPdfLegacyItems(lines: PdfStructuredLine[], warnings: string[]): LegacyParsedItem[] {
    const rowMarkers = lines
      .map((line) => {
        const match = line.x >= 680 ? line.text.match(/^(\d{1,3})(.*)$/) : null;
        if (!match) return null;
        const itemNumber = Number(match[1]);
        if (!Number.isFinite(itemNumber) || itemNumber <= 0 || itemNumber > 300) return null;
        return { line, itemNumber, trailingText: normalizeWhitespace(match[2] || '') };
      })
      .filter((value): value is { line: PdfStructuredLine; itemNumber: number; trailingText: string } => Boolean(value))
      .sort((a, b) => a.line.pageNumber - b.line.pageNumber || a.line.y - b.line.y);

    const items: LegacyParsedItem[] = [];

    for (let index = 0; index < rowMarkers.length; index += 1) {
      const marker = rowMarkers[index];
      const nextMarker = rowMarkers[index + 1];
      const groupLines = lines.filter((line) => {
        if (line.pageNumber !== marker.line.pageNumber) return false;
        if (line.y < marker.line.y) return false;
        if (!nextMarker || nextMarker.line.pageNumber !== marker.line.pageNumber) {
          return line.y < marker.line.y + 80;
        }
        return line.y < nextMarker.line.y;
      });

      const item = this.buildPdfLegacyItem(marker.itemNumber, groupLines, marker.trailingText);
      if (item) items.push(item);
    }

    if (items.length === 0) {
      warnings.push('PDF: no item rows were confidently detected from the table layout.');
    }

    return items;
  }

  private buildPdfLegacyItem(itemNumber: number, groupLines: PdfStructuredLine[], trailingText: string): LegacyParsedItem | null {
    const textualSegments = groupLines
      .filter((line) => !/^\d+(?:[.,]\d+)?$/.test(line.text))
      .map((line) => line.text)
      .filter((text) => !/^م$/.test(text))
      .filter((text) => !/^(?:\(\)|[()])+/.test(text))
      .filter((text) => !/غرفة نوم/.test(text))
      .filter((text) => !/^Page \d+$/i.test(text));

    if (trailingText) textualSegments.unshift(trailingText);

    const notes = textualSegments
      .filter((text) => /الرسم|المرسل|Push open|اضاءة|جروف|داير/i.test(text))
      .join(' | ');

    const contentSegments = textualSegments
      .filter((text) => !/الرسم المرسل/.test(text))
      .filter((text) => !/^ما.?$/.test(text));

    if (contentSegments.length === 0) {
      return null;
    }

    const numericSegments = groupLines
      .map((line) => ({
        x: line.x,
        value: this.parsePdfNumber(line.text),
      }))
      .filter((entry): entry is { x: number; value: number } => entry.value !== null)
      .filter((entry) => entry.value > 0);

    const quantity = numericSegments
      .filter((entry) => entry.x >= 560 && entry.x < 680)
      .map((entry) => entry.value)[0] || 1;

    const dimensions = numericSegments
      .filter((entry) => entry.x >= 320 && entry.x < 500)
      .sort((a, b) => a.x - b.x)
      .map((entry) => entry.value);

    const colorSegments = contentSegments.filter((text) => /[A-Za-z]|CARMEN|EGGER|F\d+|W\d+|ST\s*\d+|ساج|لون|قماش|خشب/.test(text));
    const color = colorSegments.slice(0, 2).join(' | ');
    const description = contentSegments.join(' | ');

    return {
      rowIndex: itemNumber,
      itemNumber,
      description,
      department: '',
      departmentAr: '',
      quantity,
      length: dimensions.length > 0 ? dimensions[dimensions.length - 1] : undefined,
      width: dimensions.length > 1 ? dimensions[dimensions.length - 2] : undefined,
      height: dimensions.length > 2 ? dimensions[dimensions.length - 3] : undefined,
      thickness: dimensions.length > 3 ? dimensions[dimensions.length - 4] : undefined,
      color,
      notes,
    };
  }

  private extractMatch(text: string, pattern: RegExp) {
    const match = text.match(pattern);
    return normalizeWhitespace(match?.[1] || '');
  }

  private extractHeaderNumber(lines: PdfStructuredLine[], minX: number, maxX: number, pattern: RegExp) {
    for (const line of lines) {
      if (line.x < minX || line.x > maxX) continue;
      const match = line.text.match(pattern);
      if (match?.[1]) return match[1];
    }
    return '';
  }

  private normalizePdfDate(value: string) {
    if (!value) return '';
    const [day, month, year] = value.split('/');
    if (!day || !month || !year) return value;
    const normalizedYear = year.length === 2 ? `20${year}` : year;
    return `${normalizedYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  private parsePdfNumber(text: string): number | null {
    const normalized = text
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/,/g, '.')
      .trim();

    if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
    const value = Number(normalized);
    return Number.isFinite(value) ? value : null;
  }

  private normalizeExcelTemplateHint(hint?: string): ExcelTemplateHint {
    const normalized = (hint || '').trim().toUpperCase();
    if (normalized === 'STANDARD') return 'STANDARD';
    if (normalized === 'UNIFIED_B4') return 'UNIFIED_B4';
    if (normalized === 'TAHAKOM') return 'TAHAKOM';
    return 'AUTO';
  }

  /**
   * Pre-Translated mode: scan the Excel file for appended _EN columns
   * (produced by the Translate-OrderExcel.ps1 PowerShell script) and
   * apply the English values to spreadsheet items.
   */
  private applyPreTranslatedColumns(
    buffer: Buffer,
    items: NormalizedDraftItem[],
    legacyItems: LegacyParsedItem[],
  ): NormalizedDraftItem[] {
    try {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!worksheet) return items;

      const data: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
      if (data.length === 0) return items;

      // Scan the first few rows for _EN header columns
      const enColMap: Record<string, number> = {};
      for (let r = 0; r < Math.min(data.length, 10); r++) {
        const row = data[r];
        for (let c = 0; c < row.length; c++) {
          const cell = String(row[c] || '').trim();
          if (cell.endsWith('_EN') || cell === 'Description_EN' || cell === 'Color_EN' || cell === 'Notes_EN') {
            enColMap[cell] = c;
          }
        }
      }

      if (Object.keys(enColMap).length === 0) {
        this.logger.log('[PreTranslated] No _EN headers found in first 10 rows.');
        return items;
      }

      this.logger.log(`[PreTranslated] Found EN columns: ${JSON.stringify(enColMap)}`);

      // Map _EN column values to items using precise rowIndex from legacy items
      let mappedCount = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const legacy = legacyItems[i];
        if (!legacy) continue;

        const row = data[legacy.rowIndex];
        if (!row) continue;

        // Apply Description_EN
        const descCol = enColMap['Description_EN'] ?? enColMap['Col8_EN'] ?? enColMap['Col2_EN'];
        if (descCol !== undefined) {
          const val = String(row[descCol] || '').trim();
          if (val && val !== 'Description_EN' && val !== 'Col8_EN' && val !== 'Col2_EN') {
            item.normalized_name = val;
          }
        }

        // Apply Color_EN
        const colorCol = enColMap['Color_EN'] ?? enColMap['Col3_EN'];
        if (colorCol !== undefined) {
          const val = String(row[colorCol] || '').trim();
          if (val && val !== 'Color_EN' && val !== 'Col3_EN') {
            item.color = val;
          }
        }

        // Apply Notes_EN
        const notesCol = enColMap['Notes_EN'] ?? enColMap['Col1_EN'];
        if (notesCol !== undefined) {
          const val = String(row[notesCol] || '').trim();
          if (val && val !== 'Notes_EN' && val !== 'Col1_EN') {
            item.notes_normalized = val;
          }
        }

        // For Unified B4: also check generic Col{N}_EN columns
        for (const colName of Object.keys(enColMap)) {
          const c = enColMap[colName];
          if (c === descCol || c === colorCol || c === notesCol) continue;

          const val = String(row[c] || '').trim();
          if (!val || val === colName) continue;

          if (colName.startsWith('Col') && colName.endsWith('_EN')) {
            // Overwrite initial Arabic text with English if this is the first translated generic column
            if (!item.notes_normalized || item.notes_normalized === this.normalizeArabicText(item.notes || '')) {
              item.notes_normalized = val;
            } else if (!item.notes_normalized.includes(val)) {
              item.notes_normalized += ` | ${val}`;
            }
          }
        }
        
        mappedCount++;
      }

      this.logger.log(`[PreTranslated] Applied English translations to ${mappedCount} items using exact row indices.`);
      return items;
    } catch (err) {
      this.logger.warn(`[PreTranslated] Failed to apply pre-translated columns: ${err}`);
      return items;
    }
  }

  private extractExcel(buffer: Buffer, excelTemplate?: string, excelMapping?: any): ExtractedSource {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!worksheet) throw new BadRequestException('Excel file is empty');

    const data: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
    const templateHint = this.normalizeExcelTemplateHint(excelTemplate);
    const autoDetectedUnified = workbook.SheetNames[0]?.includes('نموذج طلب التصنيع الموحد');
    
    // Auto-detect unified if max columns in first 15 rows is less than 13
    const maxCols = Math.max(...data.slice(0, 15).map(r => r.length), 0);
    const isShortLayout = maxCols > 0 && maxCols < 13;
    const useUnified = templateHint === 'UNIFIED_B4' || (templateHint === 'AUTO' && (autoDetectedUnified || isShortLayout));

    const autoDetectedTahakom = String(data[0]?.[0] || '').includes('Tahakom') || String(data[0]?.[0] || '').includes('Client: The Saudi Technology');
    const useTahakom = templateHint === 'TAHAKOM' || (templateHint === 'AUTO' && autoDetectedTahakom);

    this.logger.log(`[ExcelDetect] templateHint=${templateHint}, maxCols=${maxCols}, isShortLayout=${isShortLayout}, autoDetectedUnified=${autoDetectedUnified}, useUnified=${useUnified}, autoDetectedTahakom=${autoDetectedTahakom}, useTahakom=${useTahakom}`);

    if (useTahakom) {
      this.logger.log('[ExcelDetect] → Using Tahakom parser directly');
      return this.extractExcelTahakomTemplate(data);
    }

    if (useUnified) {
      this.logger.log('[ExcelDetect] → Using unified parser directly (early detection)');
      return this.extractExcelUnifiedTemplate(data);
    }

    const standard = this.extractExcelStandardTemplate(data, excelMapping);
    if (templateHint === 'STANDARD') return standard;

    // AUTO fallback: if standard confidence is low, try unified template parser.
    const hasWeakMeta = !standard.meta.orderNumber && !standard.meta.clientName;
    const allDeptEmpty = standard.legacyItems.length > 0
      && standard.legacyItems.every(item => !item.department);

    this.logger.log(`[ExcelDetect] Standard result: items=${standard.legacyItems.length}, hasWeakMeta=${hasWeakMeta}, allDeptEmpty=${allDeptEmpty}`);
    standard.legacyItems.forEach((item, i) => this.logger.log(`[ExcelDetect]   std item ${i}: dept="${item.department}" desc="${item.description?.substring(0, 40)}"`));

    if (hasWeakMeta || standard.legacyItems.length <= 2 || allDeptEmpty) {
      const unified = this.extractExcelUnifiedTemplate(data);
      this.logger.log(`[ExcelDetect] Unified result: items=${unified.legacyItems.length}`);
      unified.legacyItems.forEach((item, i) => this.logger.log(`[ExcelDetect]   uni item ${i}: dept="${item.department}" desc="${item.description?.substring(0, 40)}"`));

      if (unified.legacyItems.length > standard.legacyItems.length) {
        // Unified found more items — prefer it, but merge standard's better metadata
        if (hasWeakMeta || (!unified.meta.orderNumber && standard.meta.orderNumber)) {
          unified.meta = { ...unified.meta, ...standard.meta };
        }
        this.logger.log('[ExcelDetect] → Using unified (more items)');
        return unified;
      }
      // If standard found items but with NO departments, and unified found departments, prefer unified
      if (allDeptEmpty && unified.legacyItems.length > 0
          && unified.legacyItems.some(item => !!item.department)) {
        // Merge standard's richer metadata into unified result
        unified.meta = {
          ...unified.meta,
          orderNumber: standard.meta.orderNumber || unified.meta.orderNumber,
          clientName: standard.meta.clientName || unified.meta.clientName,
          salesRep: standard.meta.salesRep || unified.meta.salesRep,
          quoteNumber: standard.meta.quoteNumber || unified.meta.quoteNumber,
          workOrderDate: standard.meta.workOrderDate || unified.meta.workOrderDate,
          deliveryDate: standard.meta.deliveryDate || unified.meta.deliveryDate,
          companyName: standard.meta.companyName || unified.meta.companyName,
        };
        unified.warnings.push('Standard parser found no departments — switched to Unified template with dynamic column mapping.');
        this.logger.log('[ExcelDetect] → Using unified (standard had no depts but unified found depts)');
        return unified;
      }
      this.logger.log('[ExcelDetect] → Sticking with standard (unified did not win)');
    } else {
      this.logger.log('[ExcelDetect] → Using standard directly (strong meta + enough items + has depts)');
    }

    return standard;
  }

  private extractExcelStandardTemplate(data: any[][], excelMapping?: any): ExtractedSource {
    const warnings: string[] = [];
    const meta = this.extractMeta(data, warnings, excelMapping);
    const headerRow = this.findHeaderRow(data);

    // Convert qtyColumn letter (e.g. "J") to 0-based column index
    let qtyColOverride: number | undefined;
    if (excelMapping?.qtyColumn) {
      const letters = excelMapping.qtyColumn.toUpperCase().replace(/[^A-Z]/g, '');
      if (letters) {
        let col = 0;
        for (let i = 0; i < letters.length; i++) {
          col = col * 26 + (letters.charCodeAt(i) - 64);
        }
        qtyColOverride = col - 1; // 1-based to 0-based
      }
    }

    // Dynamic column mapping based on standard header row
    const colIndices = { ...COL };
    if (headerRow !== -1 && data[headerRow]) {
      const row = data[headerRow];
      for (let c = 0; c < row.length; c++) {
        const cell = this.normalizeArabicText(String(row[c] ?? ''));
        if (!cell) continue;
        if (cell.includes('صنف') || cell.includes('وصف')) {
          colIndices.DESCRIPTION = c;
        } else if (cell === '#' || cell === 'م') {
          colIndices.ITEM_NUMBER = c;
        } else if (cell.includes('كميه')) {
          colIndices.QUANTITY = c;
        } else if (cell.includes('طول')) {
          colIndices.LENGTH = c;
        } else if (cell.includes('عرض') || cell.includes('عمق')) {
          colIndices.WIDTH = c;
        } else if (cell.includes('ارتفاع')) {
          colIndices.HEIGHT = c;
        } else if (cell.includes('سمك')) {
          colIndices.THICKNESS = c;
        } else if (cell.includes('لون')) {
          colIndices.COLOR = c;
        } else if (cell.includes('ملاحظات') || cell.includes('صوره')) {
          colIndices.NOTES = c;
        } else if (cell.includes('قسم') || cell.includes('مصدر') || cell.includes('اداره') || cell.includes('dept') || cell.includes('department')) {
          colIndices.DEPARTMENT = c;
        }
      }
    }

    this.logger.log(
      `[ExcelDetect] Dynamic column map: ` +
      `DESCR=${colIndices.DESCRIPTION}, ` +
      `DEPT=${colIndices.DEPARTMENT}, ` +
      `QTY=${colIndices.QUANTITY}, ` +
      `COLOR=${colIndices.COLOR}, ` +
      `NUM=${colIndices.ITEM_NUMBER}, ` +
      `LEN=${colIndices.LENGTH}, ` +
      `WID=${colIndices.WIDTH}`
    );

    const legacyItems = this.extractItems(data, headerRow + 1, warnings, colIndices, qtyColOverride);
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

  private extractExcelTahakomTemplate(data: any[][]): ExtractedSource {
    const warnings: string[] = [];
    const meta = this.extractMetaTahakomTemplate(data, warnings);
    const legacyItems = this.extractItemsTahakomTemplate(data, warnings);
    const rawText = data
      .map((row) => row.map((cell) => String(cell ?? '').trim()).filter(Boolean).join(' | '))
      .filter(Boolean)
      .join('\n');

    warnings.push('Parsed using Tahakom Excel template mapping.');

    return {
      fileType: 'EXCEL',
      rawText,
      rawTextPreview: rawText.slice(0, 1200),
      meta,
      legacyItems,
      warnings,
    };
  }

  private extractMetaTahakomTemplate(data: any[][], warnings: string[]): ExtractedOrderMeta {
    const clientCell = String(data[0]?.[0] || '');
    const quoteCell = String(data[0]?.[3] || '');
    const serialCell = String(data[0]?.[7] || '');
    const projectCell = String(data[1]?.[0] || '');

    const clientName = clientCell.replace(/^Client:\s*/i, '').trim();
    const quoteNumber = quoteCell.replace(/^Quotation:\s*/i, '').trim();
    const orderNumber = serialCell.replace(/^سريال المصنع\s*:\s*/i, '').trim() || `IMP-${Date.now()}`;

    return {
      orderNumber,
      clientName,
      salesRep: '',
      quoteNumber,
      workOrderDate: '',
      deliveryDate: '',
      companyName: projectCell,
    };
  }

  private extractItemsTahakomTemplate(data: any[][], warnings: string[]): LegacyParsedItem[] {
    const items: LegacyParsedItem[] = [];
    let headerRowIndex = -1;

    for (let i = 0; i < Math.min(data.length, 15); i++) {
      const row = data[i];
      if (!row) continue;
      const rowText = row.map(c => String(c ?? '').toLowerCase()).join(' ');
      if (rowText.includes('item description') || rowText.includes('total')) {
        headerRowIndex = i;
        break;
      }
    }

    if (headerRowIndex === -1) {
      warnings.push('Tahakom template: Could not find item header row. Using Row 2 default.');
      headerRowIndex = 2;
    }

    let currentZone = '';
    const startRow = headerRowIndex + 1;

    for (let i = startRow; i < data.length; i++) {
      const row = data[i];
      if (!row || row.every(c => c === '' || c == null)) continue;

      const hasCol01Val = String(row[0] || '').trim() || String(row[1] || '').trim();
      const cols2To7Empty = row.slice(2, 8).every(c => c === '' || c == null);
      if (hasCol01Val && cols2To7Empty) {
        currentZone = String(row[0] || row[1] || '').trim();
        continue;
      }

      const description = String(row[1] || '').trim();
      if (!description || description.toLowerCase().includes('item description') || description === 'SN') continue;

      const totalQty = this.toNumber(row[7]) || 1;

      const floorNotes: string[] = [];
      const floor1st = this.toNumber(row[4]);
      const floor9th = this.toNumber(row[5]);
      const floorRF = this.toNumber(row[6]);
      if (floor1st > 0) floorNotes.push(`1st: ${floor1st}`);
      if (floor9th > 0) floorNotes.push(`9th: ${floor9th}`);
      if (floorRF > 0) floorNotes.push(`RF: ${floorRF}`);

      const notesArr: string[] = [];
      if (currentZone) {
        notesArr.push(`Zone: ${currentZone}`);
      }
      if (floorNotes.length > 0) {
        notesArr.push(`Floor Qty: ${floorNotes.join(', ')}`);
      }
      const notes = notesArr.join(' | ');

      const dims = this.parseDimensionsFromText(description);
      const color = String(row[2] || '').trim();

      items.push({
        rowIndex: i,
        itemNumber: this.toNumber(row[0]) || items.length + 1,
        description,
        department: 'WOOD',
        departmentAr: 'الأخشاب',
        quantity: totalQty,
        length: dims.length,
        width: dims.width,
        height: dims.height,
        color,
        notes,
      });
    }

    if (items.length === 0) {
      warnings.push('Tahakom template: no item rows found.');
    }

    return items;
  }

  private parseDimensionsFromText(text: string): { length?: number; width?: number; height?: number } {
    const result: { length?: number; width?: number; height?: number } = {};
    const lower = text.toLowerCase().replace(/[\r\n]+/g, ' ');

    const arLengthMatch = lower.match(/(?:طول|عرض)\s*(\d+)/);
    const arWidthMatch = lower.match(/عمق\s*(\d+)/);
    const arHeightMatch = lower.match(/ارتفاع\s*(\d+)/);
    
    if (arLengthMatch) result.length = parseInt(arLengthMatch[1], 10);
    if (arWidthMatch) result.width = parseInt(arWidthMatch[1], 10);
    if (arHeightMatch) result.height = parseInt(arHeightMatch[1], 10);

    if (result.length || result.width || result.height) {
      if (result.length && result.length < 250) result.length *= 10;
      if (result.width && result.width < 250) result.width *= 10;
      if (result.height && result.height < 250) result.height *= 10;
      return result;
    }

    const labeled3D = lower.match(/(?:w|l)\s*(\d+)\s*(?:x\s*d|xd|x|d|\s)\s*(?:d|w)\s*(\d+)(?:\s*mm|\s*cm)?\s*(?:x\s*h|xh|x|h|\s)\s*h\s*(\d+)/);
    if (labeled3D) {
      result.length = parseInt(labeled3D[1], 10);
      result.width = parseInt(labeled3D[2], 10);
      result.height = parseInt(labeled3D[3], 10);
    } else {
      const l3d2 = lower.match(/l\s*(\d+)\s*(?:x|\*)\s*(\d+)\s*(?:x|\*)\s*h\s*(\d+)/);
      if (l3d2) {
        result.length = parseInt(l3d2[1], 10);
        result.width = parseInt(l3d2[2], 10);
        result.height = parseInt(l3d2[3], 10);
      }
    }

    if (result.length || result.width || result.height) {
      if (result.length && result.length < 250) result.length *= 10;
      if (result.width && result.width < 250) result.width *= 10;
      if (result.height && result.height < 250) result.height *= 10;
      return result;
    }

    const general3D = lower.match(/(\d+)\s*(?:x|\*)\s*(\d+)\s*(?:x|\*)\s*(?:h\s*)?(\d+)/);
    if (general3D) {
      result.length = parseInt(general3D[1], 10);
      result.width = parseInt(general3D[2], 10);
      result.height = parseInt(general3D[3], 10);
      
      if (result.length && result.length < 250) result.length *= 10;
      if (result.width && result.width < 250) result.width *= 10;
      if (result.height && result.height < 250) result.height *= 10;
      return result;
    }

    const general2D = lower.match(/(\d+)\s*(?:x|\*)\s*(\d+)/);
    if (general2D) {
      result.length = parseInt(general2D[1], 10);
      result.width = parseInt(general2D[2], 10);
      
      if (result.length && result.length < 250) result.length *= 10;
      if (result.width && result.width < 250) result.width *= 10;
      return result;
    }

    return result;
  }

  private detectFileType(buffer: Buffer, filename: string): ImportFileType {
    const ext = filename.split('.').pop()?.toLowerCase();
    const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    const isPdf = buffer.length >= 4 && buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46;

    if (isPdf || ext === 'pdf') return 'PDF';
    if (isZip || ext === 'xlsx' || ext === 'xls') return 'EXCEL';
    throw new BadRequestException('Unsupported file type');
  }

  private extractMeta(data: any[][], warnings: string[], excelMapping?: any): ExtractedOrderMeta {
    const str = (row: number, col: number) => data[row]?.[col] != null ? String(data[row][col]).trim() : '';

    // ── Helper: parse cell reference like "O5" → { row: 4, col: 14 } ────────
    const parseCell = (ref: string): { row: number; col: number } | null => {
      if (!ref) return null;
      const match = ref.toUpperCase().match(/^([A-Z]{1,2})(\d+)$/);
      if (!match) return null;
      const letters = match[1];
      const row = parseInt(match[2], 10) - 1; // 1-based to 0-based
      let col = 0;
      for (let i = 0; i < letters.length; i++) {
        col = col * 26 + (letters.charCodeAt(i) - 64);
      }
      col -= 1; // 1-based to 0-based
      return { row, col };
    };

    const result: ExtractedOrderMeta = {
      orderNumber: '',
      clientName: '',
      salesRep: '',
      quoteNumber: '',
      workOrderDate: '',
      deliveryDate: '',
      companyName: str(0, 0),
    };

    // ── Strategy 1: Use configured cell mapping (if available) ───────────────
    if (excelMapping) {
      if (excelMapping.orderNumber) {
        const cell = parseCell(excelMapping.orderNumber);
        if (cell) result.orderNumber = str(cell.row, cell.col);
      }
      if (excelMapping.clientName) {
        const cell = parseCell(excelMapping.clientName);
        if (cell) result.clientName = str(cell.row, cell.col);
      }
      if (excelMapping.salesRep) {
        const cell = parseCell(excelMapping.salesRep);
        if (cell) result.salesRep = str(cell.row, cell.col);
      }
      if (excelMapping.quoteNumber) {
        const cell = parseCell(excelMapping.quoteNumber);
        if (cell) result.quoteNumber = str(cell.row, cell.col);
      }
      if (excelMapping.workOrderDate) {
        const cell = parseCell(excelMapping.workOrderDate);
        if (cell) result.workOrderDate = this.parseExcelDate(data[cell.row]?.[cell.col]) || str(cell.row, cell.col);
      }
      if (excelMapping.deliveryDate) {
        const cell = parseCell(excelMapping.deliveryDate);
        if (cell) result.deliveryDate = this.parseExcelDate(data[cell.row]?.[cell.col]) || str(cell.row, cell.col);
      }

      // If mapping found values, return early
      if (result.orderNumber || result.clientName) {
        if (!result.orderNumber) warnings.push('Order number cell is empty in the configured position.');
        return result;
      }
      warnings.push('Configured cell mapping returned empty values — falling back to label scan.');
    }

    // ── Strategy 2: Label-based scanning (resilient to column shifts) ────────
    const META_LABELS: Record<string, { key: keyof ExtractedOrderMeta; isDate?: boolean }> = {
      'رقم امر العمل': { key: 'orderNumber' },
      'رقم أمر العمل': { key: 'orderNumber' },
      'سريال المصنع': { key: 'orderNumber' },
      'رقم الطلب': { key: 'orderNumber' },
      'امر العمل': { key: 'orderNumber' },
      'أمر العمل': { key: 'orderNumber' },
      'order no': { key: 'orderNumber' },
      'order number': { key: 'orderNumber' },
      'اسم العميل': { key: 'clientName' },
      'إسم العميل': { key: 'clientName' },
      'العميل': { key: 'clientName' },
      'المعرض': { key: 'clientName' },
      'client': { key: 'clientName' },
      'customer': { key: 'clientName' },
      'المندوب': { key: 'salesRep' },
      'مندوب المبيعات': { key: 'salesRep' },
      'sales rep': { key: 'salesRep' },
      'رقم عرض الاسعار': { key: 'quoteNumber' },
      'رقم عرض الأسعار': { key: 'quoteNumber' },
      'عرض السعر': { key: 'quoteNumber' },
      'quote': { key: 'quoteNumber' },
      'التاريخ': { key: 'workOrderDate', isDate: true },
      'تاريخ الطلب': { key: 'workOrderDate', isDate: true },
      'تاريخ امر العمل': { key: 'workOrderDate', isDate: true },
      'order date': { key: 'workOrderDate', isDate: true },
      'تاريخ التسليم': { key: 'deliveryDate', isDate: true },
      'موعد التسليم': { key: 'deliveryDate', isDate: true },
      'delivery date': { key: 'deliveryDate', isDate: true },
      'due date': { key: 'deliveryDate', isDate: true },
    };

    const scanRows = Math.min(12, data.length);
    for (let row = 0; row < scanRows; row++) {
      if (!data[row]) continue;
      for (let col = 0; col < (data[row]?.length || 0); col++) {
        const cellValue = data[row][col];
        if (cellValue == null) continue;
        const cellText = String(cellValue).trim().toLowerCase()
          .replace(/[:\s]+$/, '').replace(/^[:\s]+/, '');
        if (!cellText || cellText.length > 40) continue;

        for (const [label, config] of Object.entries(META_LABELS)) {
          if (cellText === label || cellText.includes(label)) {
            const candidates = [
              data[row]?.[col - 1],
              data[row]?.[col + 1],
              data[row]?.[col - 2],
              data[row]?.[col + 2],
              data[row]?.[col - 3],
            ];
            for (const candidate of candidates) {
              if (candidate == null) continue;
              const val = String(candidate).trim();
              if (!val || val.length > 100) continue;
              const isLabel = Object.keys(META_LABELS).some(l => val.toLowerCase().includes(l));
              if (isLabel) continue;

              if (config.isDate) {
                const parsed = this.parseExcelDate(candidate);
                if (parsed && !result[config.key]) {
                  (result as any)[config.key] = parsed;
                }
              } else {
                if (!result[config.key]) {
                  (result as any)[config.key] = val;
                }
              }
              break;
            }
            break;
          }
        }
      }
    }

    // ── Strategy 3: Fallback to hardcoded positions ──────────────────────────
    if (!result.orderNumber) result.orderNumber = str(4, 14) || str(4, 16) || str(4, 15) || '';
    if (!result.clientName) result.clientName = str(4, 6) || str(4, 7) || str(4, 5) || '';
    if (!result.salesRep) result.salesRep = str(4, 10) || str(4, 11) || str(4, 9) || '';
    if (!result.quoteNumber) result.quoteNumber = str(6, 5) || str(6, 6) || '';
    if (!result.workOrderDate) result.workOrderDate = this.parseExcelDate(data[6]?.[14]) || '';
    if (!result.deliveryDate) result.deliveryDate = this.parseExcelDate([data[6]?.[2], data[6]?.[3], data[6]?.[4]].find((cell) => typeof cell === 'number')) || '';

    if (!result.orderNumber) warnings.push('Order number could not be confidently detected from the spreadsheet.');
    if (!result.clientName) warnings.push('Client name could not be confidently detected from the spreadsheet.');

    return result;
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

  private extractItems(
    data: any[][],
    startRow: number,
    warnings: string[],
    colIndices: typeof COL,
    qtyColOverride?: number,
  ): LegacyParsedItem[] {
    const items: LegacyParsedItem[] = [];
    let currentDept = '';
    let currentDeptAr = '';
    const qtyCol = qtyColOverride ?? colIndices.QUANTITY;

    for (let i = startRow; i < data.length; i += 1) {
      const row = data[i];
      if (!row || row.every((cell: unknown) => cell === '' || cell == null)) continue;

      const description = String(row[colIndices.DESCRIPTION] ?? '').trim();
      const deptAr = String(row[colIndices.DEPARTMENT] ?? '').trim();
      if (deptAr) {
        currentDeptAr = deptAr;
        currentDept = DEPT_MAP[deptAr] || this.fuzzyDeptMatch(deptAr) || currentDept;
      }

      if (!description || description === 'الوصف' || description === 'م') continue;

      items.push({
        rowIndex: i,
        itemNumber: this.toNumber(row[colIndices.ITEM_NUMBER]) || items.length + 1,
        description,
        department: currentDept,
        departmentAr: currentDeptAr,
        quantity: this.toNumber(row[qtyCol]) || 1,
        length: this.toNumber(row[colIndices.LENGTH]) || undefined,
        width: this.toNumber(row[colIndices.WIDTH]) || undefined,
        height: this.toNumber(row[colIndices.HEIGHT]) || undefined,
        thickness: this.toNumber(row[colIndices.THICKNESS]) || undefined,
        color: String(row[colIndices.COLOR] ?? '').trim(),
        notes: String(row[colIndices.NOTES] ?? '').trim(),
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
      if (rowText.includes('صنف') || rowText.includes('وصف') || (rowText.includes('كميه') && rowText.includes('طول'))) {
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
          else if (cell.includes('قسم') || cell.includes('مصدر') || cell.includes('اداره') || cell.includes('dept') || cell.includes('department')) colMap.DEPARTMENT = c;
        }
        break;
      }
    }

    if (headerRowIndex === -1 || colMap.DESCRIPTION === undefined) {
      warnings.push('Unified template: Could not find item header row (الصنف / الكمية).');
      return items;
    }

    const startRow = headerRowIndex + 1;
    let currentDept = '';
    let currentDeptAr = '';

    for (let i = startRow; i < data.length; i += 1) {
      const row = data[i];
      if (!row || row.every((cell: unknown) => cell === '' || cell == null)) continue;

      const description = String(row[colMap.DESCRIPTION] ?? '').trim();
      if (!description || description === 'الصنف' || description === '#') continue;

      if (colMap.DEPARTMENT !== undefined) {
        const deptVal = String(row[colMap.DEPARTMENT] ?? '').trim();
        if (deptVal) {
          currentDeptAr = deptVal;
          currentDept = DEPT_MAP[deptVal] || this.fuzzyDeptMatch(deptVal) || currentDept;
        }
      }

      items.push({
        rowIndex: i,
        itemNumber: colMap.ITEM_NUMBER !== undefined ? this.toNumber(row[colMap.ITEM_NUMBER]) || items.length + 1 : items.length + 1,
        description,
        department: currentDept,
        departmentAr: currentDeptAr,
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
    if (lowered.includes('painting') || lowered.includes('paint')) return 'PAINTING';
    if (lowered.includes('upholstery')) return 'UPHOLSTERY';
    if (lowered.includes('warehouse')) return 'WAREHOUSE';
    if (lowered.includes('accessories')) return 'ACCESSORIES';
    if (lowered.includes('mixed')) return 'MIXED';
    if (lowered.includes('purchasing') || lowered.includes('purch') || lowered.includes('purchase')) return 'PURCHASING';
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

  private cleanPdfStructuredLine(text: string) {
    return normalizeWhitespace(
      String(text || '')
        .replace(/\u0000/g, ' ')
        .replace(/[ï¿½]+/g, ' ')
        .replace(/\s{2,}/g, ' '),
    );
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
    if (normalized === 'PURCHASING') return 'Purchasing';
    return 'Wood Panel';
  }

  private normalizeSpreadsheetSource(department: string) {
    const normalized = (department || '').toUpperCase();
    if (normalized === 'METAL') return 'metal';
    if (normalized === 'UPHOLSTERY') return 'upholstery';
    if (normalized === 'WAREHOUSE') return 'warehouse';
    if (normalized === 'PAINTING') return 'painting';
    if (normalized === 'PURCHASING') return 'purchasing';
    return 'wood';
  }

  private fuzzyDeptMatch(deptAr: string): string {
    if (!deptAr) return '';
    const normInput = this.normalizeArabicText(deptAr);
    if (!normInput) return '';

    // English keywords direct match
    const upperInput = deptAr.toUpperCase().trim();
    if (upperInput === 'WOOD' || upperInput === 'WOOD PANEL') return 'WOOD';
    if (upperInput === 'PAINTING') return 'PAINTING';
    if (upperInput === 'WAREHOUSE') return 'WAREHOUSE';
    if (upperInput === 'METAL' || upperInput === 'FABRICATION') return 'METAL';
    if (upperInput === 'UPHOLSTERY') return 'UPHOLSTERY';
    if (upperInput === 'QC' || upperInput === 'QUALITY') return 'QC';
    if (upperInput === 'PACKAGING') return 'PACKAGING';
    if (upperInput === 'PURCHASING') return 'PURCHASING';

    // First try exact normalized match
    for (const [key, val] of Object.entries(DEPT_MAP)) {
      const normKey = this.normalizeArabicText(key);
      if (normKey === normInput) {
        return val;
      }
    }

    // Then try substring match
    for (const [key, val] of Object.entries(DEPT_MAP)) {
      const normKey = this.normalizeArabicText(key);
      if (normKey && (normInput.includes(normKey) || normKey.includes(normInput))) {
        return val;
      }
    }

    return '';
  }
}
