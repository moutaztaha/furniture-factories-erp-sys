import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImportAiService } from './import-ai.service';
import { buildMasterDictionary, COLOR_PHRASES } from './translation-dictionary';

interface TranslationResult {
  english: string;
  unknownSegments: string[];
  source: 'dictionary' | 'memory' | 'ai' | 'mixed';
}

interface BatchTranslationInput {
  raw_text: string;
  color: string;
  notes: string;
  [key: string]: any;
}

@Injectable()
export class TranslationService {
  private readonly logger = new Logger(TranslationService.name);
  private readonly dictionary = buildMasterDictionary();
  private memoryCache = new Map<string, string>(); // in-memory cache of DB translations

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: ImportAiService,
  ) {}

  /**
   * Warm the in-memory cache from the TranslationOverride table on first use.
   */
  private memoryCacheLoaded = false;
  private async ensureMemoryCache(tenantId: string) {
    if (this.memoryCacheLoaded) return;
    try {
      const overrides = await this.prisma.translationOverride.findMany({
        where: { tenantId },
        select: { sourceText: true, englishText: true },
      });
      for (const o of overrides) {
        this.memoryCache.set(this.normalizeKey(o.sourceText), o.englishText);
      }
      this.memoryCacheLoaded = true;
      this.logger.log(`Loaded ${overrides.length} translation overrides into cache.`);
    } catch {
      this.memoryCacheLoaded = true; // Don't retry on error
    }
  }

  /**
   * Translate a single Arabic text using dictionary + memory.
   * Returns the translated text and any unknown segments.
   */
  translatePhrase(arabicText: string): TranslationResult {
    if (!arabicText || !arabicText.trim()) {
      return { english: '', unknownSegments: [], source: 'dictionary' };
    }

    // 1. Check memory cache first (exact match)
    const cacheKey = this.normalizeKey(arabicText);
    const cached = this.memoryCache.get(cacheKey);
    if (cached) {
      return { english: cached, unknownSegments: [], source: 'memory' };
    }

    // 2. Phrase-based longest-match composition
    return this.composePhraseTranslation(arabicText);
  }

  /**
   * Translate color text using the specialized color dictionary.
   */
  translateColor(colorText: string): string {
    if (!colorText || !colorText.trim()) return '';

    // Check memory first
    const cacheKey = this.normalizeKey(colorText);
    const cached = this.memoryCache.get(`color:${cacheKey}`);
    if (cached) return cached;

    // Try exact color match (with and without ال prefix)
    const normalized = this.normalizeArabic(colorText);
    const stripped = normalized.startsWith('ال') ? normalized.slice(2) : normalized;
    for (const [arabic, english] of Object.entries(COLOR_PHRASES)) {
      const normArabic = this.normalizeArabic(arabic);
      if (normalized === normArabic || stripped === normArabic) {
        return english;
      }
    }

    // Try compositional color (e.g., "اسود + ميلانو" or "ابيض*التوب كابري")
    const parts = colorText.split(/\s*[+&]\s*|\s*\*\s*/);
    if (parts.length > 1) {
      const translated = parts.map(part => {
        const t = this.translateColor(part.trim());
        return t || part.trim();
      });
      return translated.join(' + ');
    }

    // Multi-word color: try translating each word individually
    const words = colorText.trim().split(/\s+/);
    if (words.length > 1) {
      const translated = words.map(w => this.translateColor(w));
      const result = translated.join(' ');
      if (result && !result.includes('undefined')) return result;
    }

    // Single word fallback through phrase dictionary
    const result = this.composePhraseTranslation(colorText);
    return result.english || colorText;
  }

  /**
   * Batch-translate items for Excel import.
   * Strategy:
   *   Phase 1 — Dictionary pass: fast, instant translation for fully-known cells.
   *   Phase 2 — AI pass: for any cell that has EVEN ONE unknown word, send the
   *             ENTIRE original Arabic text to AI for a full, context-aware translation.
   *   Phase 3 — Compose: use AI result (if available) or dictionary patchwork as fallback.
   */
  async translateBatch(
    items: BatchTranslationInput[],
    tenantId: string,
    sessionId: string,
  ): Promise<BatchTranslationInput[]> {
    await this.ensureMemoryCache(tenantId);

    // ── Phase 1: Dictionary translation ──────────────────────────────────────
    const itemTranslations: Array<{
      index: number;
      nameResult: TranslationResult;
      colorResult: TranslationResult;
      notesResult: TranslationResult;
    }> = [];

    // Collect full cells that need AI translation (have unknowns)
    const cellsForAi: Array<{ key: string; field: string; fullText: string }> = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const nameResult = this.translatePhrase(item.raw_text);
      const colorResult = this.translateColor(item.color);
      const notesResult = this.translatePhrase(item.notes);

      itemTranslations.push({
        index: i,
        nameResult,
        // Color uses dictionary-only result wrapped in TranslationResult shape
        colorResult: { english: colorResult, unknownSegments: [], source: 'dictionary' },
        notesResult,
      });

      // If ANY field has unknowns, queue the FULL original text for AI
      // IMPORTANT: colors are NEVER sent to AI — they use dictionary-only with passthrough
      if (nameResult.unknownSegments.length > 0 && (item.raw_text || '').trim()) {
        cellsForAi.push({ key: `name:${i}`, field: 'item_name', fullText: item.raw_text.trim() });
      }
      // Colors: NEVER send to AI. Dictionary handles known colors; unknown ones are kept as-is.
      if (notesResult.unknownSegments.length > 0 && (item.notes || '').trim()) {
        cellsForAi.push({ key: `notes:${i}`, field: 'notes', fullText: item.notes.trim() });
      }
    }

    this.logger.log(`[Phase 1] Complete. ${items.length - cellsForAi.length} cells fully resolved by dictionary. ${cellsForAi.length} cells need AI.`);

    // ── Phase 2: AI full-cell translation ────────────────────────────────────
    const aiFullTranslations = new Map<string, string>();
    if (cellsForAi.length > 0) {
      try {
        const ai = await this.aiService.getConfiguration().catch(() => ({ reachable: false }));
        if (ai.reachable) {
          this.logger.log(`[Phase 2] Sending ${cellsForAi.length} cells to ${(ai as any).provider || 'lm_studio'}...`);
          const aiResults = await this.translateFullCellsWithAi(cellsForAi, tenantId, sessionId);

          for (const [key, english] of Object.entries(aiResults)) {
            aiFullTranslations.set(key, english);
          }

          // Persist full-cell translations to DB for future reuse
          for (const cell of cellsForAi) {
            const english = aiFullTranslations.get(cell.key);
            if (english) {
              this.memoryCache.set(this.normalizeKey(cell.fullText), english);
              await this.saveToDb(tenantId, cell.fullText, english).catch(() => {});
            }
          }
        } else {
          this.logger.warn('LM Studio not reachable — cells with unknown terms will use dictionary patchwork.');
        }
      } catch (error) {
        this.logger.warn(`AI full-cell translation failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // ── Phase 3: Compose final results ───────────────────────────────────────
    const results: BatchTranslationInput[] = [];
    for (const { index, nameResult, colorResult, notesResult } of itemTranslations) {
      const item = { ...items[index] };

      // For name: prefer AI full translation > clean dictionary > patchwork > raw text
      const aiName = aiFullTranslations.get(`name:${index}`);
      const validatedAiName = aiName ? this.validateNameTranslation(items[index].raw_text, aiName) : null;

      item.normalized_name = validatedAiName
        || (nameResult.unknownSegments.length === 0 ? nameResult.english : null)
        || nameResult.english.replace(/\{[^}]+\}/g, (m) => m.slice(1, -1))
        || item.raw_text;

      // For color: dictionary-only, NEVER use AI
      item.color = colorResult.english || items[index].color;

      // For notes: prefer AI > dictionary > raw
      const aiNotes = aiFullTranslations.get(`notes:${index}`);

      item.notes_normalized = aiNotes
        || (notesResult.unknownSegments.length === 0 ? notesResult.english : null)
        || notesResult.english.replace(/\{[^}]+\}/g, (m) => m.slice(1, -1))
        || item.notes;

      results.push(item);
    }

    this.logger.log(
      `Translated ${items.length} items: ${cellsForAi.length} cells sent to AI, ` +
      `${aiFullTranslations.size} resolved.`,
    );

    return results;
  }

  // ─── Private Methods ──────────────────────────────────────────────────────

  /**
   * Longest-match-first phrase composition.
   * Handles Arabic definite article ال and conjunction و/وال prefixes.
   * Scans the Arabic text for the longest known phrase, translates it,
   * then continues scanning the remaining text.
   */
  private composePhraseTranslation(arabicText: string): TranslationResult {
    let remaining = arabicText.trim();
    const englishParts: string[] = [];
    const unknownSegments: string[] = [];
    let currentUnknown = '';

    while (remaining.length > 0) {
      // Remove leading separators (/ + - , ; | *)
      const sepMatch = remaining.match(/^[\s/+\-,،;؛|*]+/);
      if (sepMatch) {
        if (currentUnknown) {
          currentUnknown += sepMatch[0];
        } else if (englishParts.length > 0) {
          const sep = sepMatch[0].trim();
          if (sep === '/') englishParts.push(' / ');
          else if (sep === '+') englishParts.push(' + ');
          else if (sep === '-') englishParts.push(' — ');
        }
        remaining = remaining.slice(sepMatch[0].length);
        continue;
      }

      // Handle numbers with optional units (e.g., "30 سم", "160")
      const numMatch = remaining.match(/^(\d+(?:\.\d+)?)\s*(سم|مم|cm|mm|م)?\s*/);
      if (numMatch) {
        if (currentUnknown.trim()) {
          unknownSegments.push(currentUnknown.trim());
          const transliterated = this.transliterateArabicToLatin(currentUnknown.trim());
          englishParts.push(transliterated);
          currentUnknown = '';
        }
        const unit = numMatch[2] ? (numMatch[2] === 'سم' || numMatch[2] === 'cm' ? 'cm' : numMatch[2] === 'مم' || numMatch[2] === 'mm' ? 'mm' : 'm') : '';
        englishParts.push(numMatch[1] + (unit ? ` ${unit}` : ''));
        remaining = remaining.slice(numMatch[0].length);
        continue;
      }

      // Check for Arabic prefixes: و (and), ال (the), وال (and the), لل (to the), بال (in the), كال (as the)
      let prefix = '';
      let strippedRemaining = remaining;

      if (remaining.startsWith('وال') && remaining.length > 3) {
        prefix = 'and ';
        strippedRemaining = remaining.slice(3);
      } else if (remaining.startsWith('و') && remaining.length > 1 && /[\u0600-\u06FF]/.test(remaining[1])) {
        // و followed by Arabic letter = conjunction "and" + next word
        prefix = 'and ';
        strippedRemaining = remaining.slice(1);
        // Also try stripping ال after و
        if (strippedRemaining.startsWith('ال')) {
          strippedRemaining = strippedRemaining.slice(2);
        }
      } else if (remaining.startsWith('ال') && remaining.length > 2) {
        strippedRemaining = remaining.slice(2);
      } else if (remaining.startsWith('لل') && remaining.length > 2) {
        // لل = ل (to/for) + ال (the) merged — e.g., للأرض → to the Floor
        prefix = 'to the ';
        strippedRemaining = remaining.slice(2);
      } else if (remaining.startsWith('بال') && remaining.length > 3) {
        // بال = ب (in/with) + ال (the) — e.g., بالصورة → in the Picture
        prefix = 'in the ';
        strippedRemaining = remaining.slice(3);
      } else if (remaining.startsWith('كال') && remaining.length > 3) {
        // كال = ك (as/like) + ال (the) — e.g., كالمعتاد → as the Usual
        prefix = 'as the ';
        strippedRemaining = remaining.slice(3);
      } else if (remaining.startsWith('ب') && remaining.length > 1 && /[\u0600-\u06FF]/.test(remaining[1]) && !remaining.startsWith('بدون')) {
        // ب (with/in) prefix attached to next word — e.g., بوحدة → with Pedestal, برف → with Shelf
        // Skip بدون (without) which is a standalone word
        prefix = 'with ';
        strippedRemaining = remaining.slice(1);
        // Also try stripping ال after ب
        if (strippedRemaining.startsWith('ال')) {
          strippedRemaining = strippedRemaining.slice(2);
        }
      }

      // Try longest-match against dictionary (try both original and stripped versions)
      let matched = false;
      const candidates = [remaining];
      if (strippedRemaining !== remaining) candidates.push(strippedRemaining);

      for (const candidate of candidates) {
        for (const entry of this.dictionary) {
          const normalizedEntry = this.normalizeArabic(entry.arabic);
          const normalizedCandidate = this.normalizeArabic(candidate);

          if (normalizedCandidate.startsWith(normalizedEntry)) {
            // Word boundary check
            const matchLen = this.findActualMatchLength(candidate, entry.arabic);
            const nextChar = candidate[matchLen];
            if (nextChar && /[\u0600-\u06FF]/.test(nextChar)) {
              continue; // partial word match, skip
            }

            // Flush accumulated unknown text
            if (currentUnknown.trim()) {
              unknownSegments.push(currentUnknown.trim());
              const transliterated = this.transliterateArabicToLatin(currentUnknown.trim());
              englishParts.push(transliterated);
              currentUnknown = '';
            }

            // Add prefix if we stripped ال/و
            if (prefix && candidate !== remaining) {
              englishParts.push(prefix);
            }

            englishParts.push(entry.english);
            // Calculate how much of the original remaining to skip
            const skipLen = remaining.length - candidate.length + matchLen;
            remaining = remaining.slice(skipLen).trimStart();
            matched = true;
            break;
          }
        }
        if (matched) break;
      }

      if (!matched) {
        // Take one word
        const wordMatch = remaining.match(/^[\S]+/);
        if (wordMatch) {
          const word = wordMatch[0];
          // English/Latin words: pass through as-is (not unknown Arabic)
          if (/^[a-zA-Z][a-zA-Z0-9]*$/.test(word)) {
            if (currentUnknown.trim()) {
              unknownSegments.push(currentUnknown.trim());
              const transliterated = this.transliterateArabicToLatin(currentUnknown.trim());
              englishParts.push(transliterated);
              currentUnknown = '';
            }
            englishParts.push(word);
          } else {
            currentUnknown += (currentUnknown ? ' ' : '') + word;
          }
          remaining = remaining.slice(word.length).trimStart();
        } else {
          break;
        }
      }
    }

    // Flush remaining unknown
    if (currentUnknown.trim()) {
      unknownSegments.push(currentUnknown.trim());
      const transliterated = this.transliterateArabicToLatin(currentUnknown.trim());
      englishParts.push(transliterated);
    }

    const english = englishParts.join(' ')
      .replace(/\s+/g, ' ')
      .replace(/\s+([/+—,])/g, '$1')  // remove space before separator
      .replace(/([/+—,])\s+/g, '$1 ') // normalize space after separator
      .trim();
    const source = unknownSegments.length === 0 ? 'dictionary' as const : 'mixed' as const;

    return { english, unknownSegments, source };
  }

  /**
   * Find the actual character length in the candidate that corresponds
   * to an entry match (accounting for normalization differences).
   */
  private findActualMatchLength(candidate: string, entryArabic: string): number {
    // Try exact length first
    if (candidate.startsWith(entryArabic)) return entryArabic.length;
    
    // Try normalized comparison character by character
    const normalizedEntry = this.normalizeArabic(entryArabic);
    for (let len = entryArabic.length; len <= candidate.length; len++) {
      const sub = this.normalizeArabic(candidate.slice(0, len));
      if (sub === normalizedEntry) return len;
    }
    return entryArabic.length;
  }

  /**
   * Translate FULL cell texts with AI, processing in small batches.
   * Each cell is an entire Arabic sentence/paragraph from the spreadsheet.
   * AI translates the full text contextually, producing clean complete English.
   * Cells are batched (max 4 per call) to fit within the model's context window
   * and prevent timeouts.
   */
  private async translateFullCellsWithAi(
    cells: Array<{ key: string; field: string; fullText: string }>,
    tenantId: string,
    sessionId: string,
  ): Promise<Record<string, string>> {
    if (cells.length === 0) return {};

    const BATCH_SIZE = 4; // Keep batches small for the 14B model's 4096 context window
    const allResults: Record<string, string> = {};

    for (let batchStart = 0; batchStart < cells.length; batchStart += BATCH_SIZE) {
      const batch = cells.slice(batchStart, batchStart + BATCH_SIZE);

      const numbered = batch.map((c, i) =>
        `${i + 1}. (${c.field}) ${c.fullText}`
      ).join('\n');

      try {
        const response = await this.aiService.sendPrompt<{ translations: Array<{ index: number; english: string }> }>({
          tenantId,
          importSessionId: sessionId,
          purpose: 'translate_full_cells',
          modelPreference: 'understanding',
          timeoutMs: 120_000,
          maxTokens: Math.max(1200, batch.length * 250),
          maxRetries: 0,
          messages: [{
            role: 'user',
            content: [
              `Return strict JSON only: {"translations":[{"index":1,"english":"..."}]}`,
              '',
              'Translate these Arabic production order cells to professional English.',
              'CONTEXT: You are a professional translator working for a factory that manufactures office furniture, kitchen cabinets, and closets.',
              'Do not translate literally; translate according to industry-standard woodworking, metalworking, and furniture manufacturing terminology.',
              'The (field) tag is context only — it tells you what kind of text it is.',
              '',
              'CRITICAL OUTPUT RULES:',
              '- The "english" value must contain ONLY the translated text.',
              '- DO NOT include the field tag like [item_name], [color], [notes] in your output.',
              '- DO NOT wrap the translation in quotes.',
              '- DO NOT add any prefix or label — just the plain English translation.',
              '',
              'TRANSLATION RULES:',
              '- Translate EVERY cell completely. No Arabic words left untranslated.',
              '- Furniture terms: خشب=Wood/Wooden, سطح=Top, ستارة=Modesty Panel, مكتب=Desk, طاولة=Table, ادراج=Drawers,',
              '  جزامة=Shoe Cabinet, منجد/منجدة=Upholstered, من الاعلى/من الاعلي=on Top,',
              '  ضلفة=Door Panel, ارجل=Legs, طقم=Set, ملحق=Side Extension, سحابات=Soft-Close Slides,',
              '  مفصلات=Hinges, مشطورة=Beveled, مقسمة=Divided, زاوية=Angled, مقاس=Size, سمك=Thickness,',
              '  تعديل=Modified, لتكون=to be, مشترك=Shared, ملزوق=Laminated, قشرة=Veneer,',
              '  طبيعي=Natural, طبقا=As per, العينة=Sample, لرجل=for Leg, قشرة طبيعي=Natural Veneer,',
              '  علبة تمرير=Cable Pass-Through Box, علبة تمرير اسلاك=Cable Pass-Through Box',
              '- Color and Wood terminology:',
              '  - "خشب" = "Wood" / "Wooden" (NEVER translate plain "خشب" as "Walnut" or "Solid" unless explicitly specified!)',
              '  - "ولنت" or "والنت" or "جوز" = "Walnut" (do NOT split into "and Lent")',
              '  - "جوز اصل" or "اوريجن ولنت" or "اوريجان ولنت" or "جوز اوريجن" = "Origin Walnut"',
              '  - "ميلانو" or "ميلان" = "Milano"',
              '  - "البوكس" or "البوكس الامامي" = "Front Box"',
              '  - "ماعدا" or "ما عدا" = "except"',
              '- Brand/Model names: ONLY transliterate if the name actually appears in the Arabic text.',
              '  Examples: كراتوس=Kratos, سمينا=Semina, اناطوليا=Anatolia, جيتا=Gita.',
              '  CRITICAL: If you see "سمينا", it MUST be "Semina". If you see "كراتوس", it MUST be "Kratos".',
              '  Do NOT swap them or hallucinate brands that are not there.',
              '- Keep numbers, dimensions, English words, and | separators as-is.',
              '- "index" MUST match the line number.',
              '',
              numbered,
            ].join('\n'),
          }],
        });

        if (response.translations) {
          for (const t of response.translations) {
            if (t.index >= 1 && t.index <= batch.length && t.english) {
              const cell = batch[t.index - 1];
              allResults[cell.key] = this.sanitizeAiTranslation(t.english, cell.field);
            }
          }
        }

        this.logger.log(
          `AI batch ${Math.floor(batchStart / BATCH_SIZE) + 1}: ` +
          `translated ${Object.keys(response.translations || []).length}/${batch.length} cells.`
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.warn(`AI batch ${Math.floor(batchStart / BATCH_SIZE) + 1} failed: ${msg}`);
        // Continue with next batch — don't let one failure kill the whole translation
      }
    }

    this.logger.log(`AI full-cell translated ${Object.keys(allResults).length}/${cells.length} total cells.`);
    return allResults;
  }

  /**
   * Replace {unknown} placeholders in translations with AI results.
   * Uses normalized key matching as fallback when exact match fails.
   */
  private fillUnknowns(result: TranslationResult, aiResults: Map<string, string>): string {
    let text = result.english;
    for (const seg of result.unknownSegments) {
      const key = this.normalizeKey(seg);
      // Try exact match first
      let aiTranslation = aiResults.get(key);
      // Fallback: try matching without normalization
      if (!aiTranslation) {
        for (const [aiKey, aiValue] of aiResults.entries()) {
          if (this.normalizeKey(aiKey) === key) {
            aiTranslation = aiValue;
            break;
          }
        }
      }
      if (aiTranslation) {
        text = text.replace(`{${seg}}`, aiTranslation);
      } else {
        // Keep original Arabic if no translation available
        text = text.replace(`{${seg}}`, seg);
      }
    }
    return text;
  }

  /**
   * Strip AI response artifacts: [field_name] prefixes, surrounding quotes, etc.
   * The local model sometimes echoes back the field tag format from the prompt.
   */
  private sanitizeAiTranslation(text: string, field: string): string {
    let cleaned = text.trim();

    // Remove field prefixes like [item_name], [color], [notes], (item_name), (color), (notes)
    cleaned = cleaned.replace(/^\s*[\[(]?\s*(?:item_name|color|notes|field)\s*[\])]?\s*/i, '');

    // Remove leading/trailing double quotes that wrap the entire string
    if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    // Remove leading/trailing single quotes
    if (cleaned.startsWith("'") && cleaned.endsWith("'")) {
      cleaned = cleaned.slice(1, -1).trim();
    }

    // If the AI still starts with the field label in plain English (e.g. "Color: White"),
    // strip just the label prefix
    const labelPatterns: Record<string, RegExp> = {
      item_name: /^(?:Item\s*Name|Name|Item)\s*[:：]\s*/i,
      color: /^(?:Color|Colour)\s*[:：]\s*/i,
      notes: /^(?:Notes?|Remarks?)\s*[:：]\s*/i,
    };
    const labelRegex = labelPatterns[field];
    if (labelRegex) {
      cleaned = cleaned.replace(labelRegex, '');
    }

    return cleaned.trim();
  }

  /**
   * Save a translation to the database for future reuse.
   */
  private async saveToDb(tenantId: string, arabicText: string, englishText: string) {
    const sourceKey = this.normalizeKey(arabicText);
    await this.prisma.translationOverride.upsert({
      where: { tenantId_sourceKey: { tenantId, sourceKey } },
      create: { tenantId, sourceText: arabicText, sourceKey, englishText },
      update: { englishText, updatedAt: new Date() },
    });
  }

  /**
   * Validate AI name translation to catch common AI hallucination patterns.
   * Returns the AI translation if it passes, or null if it should be rejected.
   *
   * Checks:
   * 1. AI output should NOT contain Arabic characters (means incomplete translation).
   * 2. Numbers present in Arabic input should be preserved in English output.
   * 3. AI output should not be suspiciously short compared to input word count.
   */
  private validateNameTranslation(arabicInput: string, aiEnglish: string): string | null {
    if (!aiEnglish || !aiEnglish.trim()) return null;

    const cleaned = aiEnglish.trim();

    // Check 1: AI output should not contain Arabic characters
    if (/[\u0600-\u06FF]/.test(cleaned)) {
      this.logger.warn(`[AI Validation] Rejected — contains Arabic: "${cleaned}" ← "${arabicInput}"`);
      return null;
    }

    // Check 2: Numbers in input should be preserved in output (either as digits or spelled-out words)
    const NUMBER_WORDS: Record<number, string[]> = {
      1: ['1', 'one', 'single'],
      2: ['2', 'two', 'double', 'pair'],
      3: ['3', 'three', 'triple'],
      4: ['4', 'four', 'quad'],
      5: ['5', 'five'],
      6: ['6', 'six'],
      7: ['7', 'seven'],
      8: ['8', 'eight'],
      9: ['9', 'nine'],
      10: ['10', 'ten'],
    };

    const inputNumbers = (arabicInput.match(/\d+/g) || []).map(Number).filter(n => n > 0);
    const outputTokens = cleaned.toLowerCase().split(/\W+/);
    for (const num of inputNumbers) {
      const allowed = NUMBER_WORDS[num] || [String(num)];
      const hasMatch = allowed.some(token => outputTokens.includes(token)) || cleaned.includes(String(num));
      if (!hasMatch) {
        this.logger.warn(`[AI Validation] Rejected — dropped number ${num}: "${cleaned}" ← "${arabicInput}"`);
        return null;
      }
    }

    // Check 3: Output should not be suspiciously short
    // Count meaningful Arabic words (exclude particles/connectors under 2 chars)
    const arabicWords = arabicInput.trim().split(/\s+/).filter(w => w.length > 1).length;
    const englishWords = cleaned.trim().split(/\s+/).filter(w => w.length > 0).length;

    // If Arabic has 4+ words but English has less than 40% of that, AI likely dropped content
    if (arabicWords >= 4 && englishWords < arabicWords * 0.4) {
      this.logger.warn(
        `[AI Validation] Rejected — too short (${englishWords} EN words vs ${arabicWords} AR words): "${cleaned}" ← "${arabicInput}"`
      );
      return null;
    }

    return cleaned;
  }

  /**
   * Transliterate unknown Arabic words into Latin characters (English letters).
   * e.g. "هوش" -> "Housh", "جيرانو" -> "Gerano"
   */
  public transliterateArabicToLatin(text: string): string {
    if (!text || !text.trim()) return '';

    const wordMap: Record<string, string> = {
      'هوش': 'Housh',
      'هوشه': 'Houshe',
      'جيرانو': 'Gerano',
      'سيرا': 'Cera',
      'سييرا': 'Sierra',
      'كانتي': 'Canti',
      'فرنزا': 'Firenze',
      'فيرونا': 'Verona',
    };

    const words = text.trim().split(/\s+/);
    const result: string[] = [];

    for (const word of words) {
      const norm = word.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').toLowerCase();
      if (wordMap[norm]) {
        result.push(wordMap[norm]);
        continue;
      }

      if (!/[\u0600-\u06FF]/.test(word)) {
        result.push(word);
        continue;
      }

      let trans = word;
      let prefix = '';
      if (trans.startsWith('ال') && trans.length > 2) {
        prefix = 'Al-';
        trans = trans.slice(2);
      }

      const charMap: Record<string, string> = {
        'أ': 'A', 'إ': 'E', 'آ': 'A', 'ا': 'a',
        'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g',
        'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'zh',
        'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh',
        'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z',
        'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q',
        'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n',
        'ه': 'h', 'و': 'o', 'ي': 'i', 'ة': 'h',
        'ى': 'a', 'ؤ': 'w', 'ئ': 'y',
      };

      let converted = '';
      for (let i = 0; i < trans.length; i++) {
        const ch = trans[i];
        converted += charMap[ch] || ch;
      }

      converted = prefix + converted;
      if (converted) {
        result.push(converted.charAt(0).toUpperCase() + converted.slice(1));
      }
    }

    return result.join(' ');
  }

  private normalizeKey(text: string): string {
    return this.normalizeArabic(text).replace(/\s+/g, ' ').trim();
  }

  private normalizeArabic(text: string): string {
    return text
      .replace(/أ|إ|آ/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[\u064B-\u0652]/g, '')
      .trim();
  }
}
