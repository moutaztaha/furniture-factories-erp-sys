/**
 * Item Demand Normalizer
 * Provides intelligent text normalization, domain stop-phrase stripping,
 * model-code protection (e.g. S, GS), and transliteration canonicalization (e.g. سمبل / سيمبل).
 */

// Domain stop-phrases that represent context / drawing notes rather than product identity
// Sorted longest first so more specific multi-word phrases match before shorter ones
const DRAWING_STOP_PHRASES = [
  // Wire grommet and electrical pass-through notes
  'والسطح به علبه تمرير اسلاك في المنتصف من الامام',
  'والسطح به علبة تمرير اسلاك في المنتصف من الامام',
  'والسطح به علبه تمرير اسلاك',
  'والسطح به علبة تمرير اسلاك',
  'به علبه تمرير اسلاك في المنتصف من الامام',
  'به علبة تمرير اسلاك في المنتصف من الامام',
  'به علبه تمرير اسلاك',
  'به علبة تمرير اسلاك',
  'مع علبه تمرير اسلاك',
  'مع علبة تمرير اسلاك',
  'علبه تمرير اسلاك في المنتصف من الامام',
  'علبة تمرير اسلاك في المنتصف من الامام',
  'علبه تمرير اسلاك',
  'علبة تمرير اسلاك',
  'فتحة تمرير اسلاك في المنتصف من الامام',
  'فتحه تمرير اسلاك في المنتصف من الامام',
  'فتحة تمرير اسلاك',
  'فتحه تمرير اسلاك',
  'علبة كهرباء في المنتصف من الامام',
  'علبه كهرباء في المنتصف من الامام',
  'علبة كهرباء',
  'علبه كهرباء',
  'في المنتصف من الامام',
  'في المنتصف',
  'من الامام',

  // Drawing & approval stop-phrases
  'كما بالرسم المرسل',
  'كما بالرسم المرفق',
  'كما بالرسم المعتمد',
  'كما في الرسم المرسل',
  'كما في الرسم المرفق',
  'كما في الرسم',
  'كما بالرسم',
  'حسب الرسم المرسل',
  'حسب الرسم المرفق',
  'حسب الرسم المعتمد',
  'حسب الرسم',
  'حسب المخطط المرسل',
  'حسب المخطط المرفق',
  'حسب المخطط المعتمد',
  'حسب المخطط',
  'حسب العينة المعتمدة',
  'حسب العينة',
  'طبقا للرسم المرسل',
  'طبقا للرسم المرفق',
  'طبقا للرسم المعتمد',
  'طبقا للرسم',
  'طبقا للمواصفات المعتمدة',
  'طبقا للمواصفات',
  'وفقا للرسم المرفق',
  'وفقا للرسم المرسل',
  'وفقا للرسم',
  'وفقا للمخطط',
  'مرفق بالرسم',
  'مرفق الرسم',
  'مرفق المخطط',
  'مرفق صورة',
  'حسب الصورة',
  'كما بالصورة',
  'حسب الطلب',
  'حسب الاتفاق',
  'بدون ملحق',
];

// Orientation phrases that should be stripped for high-level grouping
const ORIENTATION_PHRASES = [
  'جهة اليمين',
  'جهة اليسار',
  'اتجاه اليمين',
  'اتجاه اليسار',
  'ناحية اليمين',
  'ناحية اليسار',
  'يمين',
  'يسار',
  'ايمن',
  'ايسر',
];

// Known transliteration equivalences (e.g., Simple -> سمبل / سيمبل)
const TRANSLITERATION_MAP: Record<string, string> = {
  'سيمبل': 'سمبل',
  'سيمبلز': 'سمبل',
  'سميل': 'سمبل',
  'ملحمه': 'ملحقه',
  'ستيل': 'ستيل',
  'اوفيس': 'اوفيس',
};

// Model suffixes and codes that must NEVER be stripped and define distinct SKUs
// Examples: S, GS, XL, PRO, PLUS, VIP, MAX, etc.
const PROTECTED_SUFFIX_REGEX = /\b([A-Z]{1,4}(?:-[A-Z0-9]+)?|[0-9]{2,4}[A-Z]?)\b/g;

/**
 * Standardize Arabic characters (Alef variants, Taa Marbuta, Yaa, Tashkeel)
 */
export function canonicalizeArabic(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u064B-\u0652\u0670]/g, '') // Remove tashkeel / harakat
    .replace(/\u0640/g, '') // Remove tatweel (kashida)
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes a single token, including transliteration equivalence
 */
function normalizeToken(token: string): string {
  const canonical = canonicalizeArabic(token);
  return TRANSLITERATION_MAP[canonical] || canonical;
}

/**
 * Safely removes a phrase from Arabic text without relying on ASCII \b
 */
function removePhrase(text: string, phrase: string): string {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match phrase when bounded by string edges, whitespace, or punctuation
  const regex = new RegExp(`(^|\\s|[()[\\]{}"'،,;\\-_*])${escaped}($|\\s|[()[\\]{}"'،,;\\-_*])`, 'gi');
  let prev = text;
  let curr = text.replace(regex, '$1 $2');
  while (curr !== prev) {
    prev = curr;
    curr = curr.replace(regex, '$1 $2');
  }
  return curr;
}

/**
 * Clean a product name for display: removes drawing notes and orientations,
 * preserves protected model codes (e.g. "كراتوس GS").
 */
export function cleanCanonicalItemName(rawName: string): string {
  if (!rawName) return '';

  let cleaned = rawName;

  // 1. Remove orientation combos in parentheses like (يمين - يسار) or (يمين-يسار)
  cleaned = cleaned.replace(/\((?:يمين|يسار|ايمن|ايسر)\s*[-–/]\s*(?:يمين|يسار|ايمن|ايسر)\s*\)/gi, ' ');
  cleaned = cleaned.replace(/(?:يمين|يسار|ايمن|ايسر)\s*[-–/]\s*(?:يمين|يسار|ايمن|ايسر)/gi, ' ');

  // 2. Remove drawing/spec stop-phrases
  for (const phrase of DRAWING_STOP_PHRASES) {
    cleaned = removePhrase(cleaned, phrase);
  }

  // 3. Remove drawing / image / attachment references (e.g. كماب الصوره المرفقه, كما بالصورة, و الصور, والصور, حسب الرسم المرسل, مرفق صورة)
  cleaned = cleaned.replace(/(?:و\s*)?(?:كما\s*بـ?|كماب|حسب|طبقا\s*لـ?|وفقا\s*لـ?|مرفق)\s*(?:ال)?(?:صوره|صورة|صور|رسم|مخطط|عينه|عينات)(?:\s*(?:المرفق[هة]|المرسل[هة]|المعتمد[هة]))?/gui, ' ');
  cleaned = cleaned.replace(/(^|\s)(?:و\s*)?(?:ال)?صور[هة]?(?:\s*(?:مرفق[هة]|مرسل[هة]|معتمد[هة]))?(?=\s|$)/gui, ' ');

  // 4. Desk surface notes & grommets / electrical cutouts / positions (e.g. بالمنتصف, و السطح منتصف السطح اعلي الملحق)
  cleaned = cleaned.replace(/(?:و\s*)?(?:ال)?سطح\s+(?:به\s+)?علب[هة]\s+تمرير\s+اسلاك(?:\s+في\s+المنتصف|\s+بالمنتصف)?(?:\s+من\s+الامام)?/gui, ' ');
  cleaned = cleaned.replace(/(?:و\s*)?علب[هة]\s+(?:تمرير\s+اسلاك|كهرباء)(?:\s+في\s+المنتصف|\s+بالمنتصف)?(?:\s+من\s+الامام)?/gui, ' ');
  cleaned = cleaned.replace(/(?:و\s*)?فتح[هة]\s+تمرير\s+اسلاك(?:\s+في\s+المنتصف|\s+بالمنتصف)?(?:\s+من\s+الامام)?/gui, ' ');
  cleaned = cleaned.replace(/(?:و\s*)?(?:ال)?سطح\s+منتصف\s+(?:ال)?سطح(?:\s+اعلي\s+(?:ال)?ملحق)?/gui, ' ');
  cleaned = cleaned.replace(/(^|\s)(?:في\s+)?المنتصف\s+من\s+الامام(?=\s|$)/gui, ' ');
  cleaned = cleaned.replace(/(^|\s)(?:في\s+|ب)(?:ال)?منتصف(?=\s|$)/gui, ' ');
  cleaned = cleaned.replace(/(^|\s)من\s+الامام(?=\s|$)/gui, ' ');
  cleaned = cleaned.replace(/(^|\s)اعلي\s+(?:ال)?ملحق(?=\s|$)/gui, ' ');

  // 5. Remove orientation phrases
  for (const phrase of ORIENTATION_PHRASES) {
    cleaned = removePhrase(cleaned, phrase);
  }

  // 6. Normalize "ملحق" vs "مع ملحق جانبي" for office desks
  cleaned = cleaned.replace(/(^|\s)(?:مع\s+|بـ?)(?:ال)?ملحق(?!\s+جانبي)(?!\s+\d)(?=\s|$)/gui, '$1مع ملحق جانبي');
  cleaned = cleaned.replace(/(^|\s)بملحق\s+جانبي(?=\s|$)/gui, '$1مع ملحق جانبي');
  cleaned = cleaned.replace(/(^|\s)بملحق(?=\s|$)/gui, '$1مع ملحق جانبي');

  // 7. Common typos & transliterations
  cleaned = cleaned.replace(/(^|\s)ملحمه(?=\s|$)/gu, '$1ملحقه');
  cleaned = cleaned.replace(/(^|\s)سميل(?=\s|$)/gu, '$1سمبل');
  cleaned = cleaned.replace(/(^|\s)سيمبل(?=\s|$)/gu, '$1سمبل');
  cleaned = cleaned.replace(/(^|\s)بالمكتب(?=\s|$)/gu, '$1المكتب');

  // 8. Redundant material "خشب" after furniture category (مكتب خشب موديل -> مكتب موديل)
  cleaned = cleaned.replace(/(^|\s)(مكتب|طاول[هة]|دولاب|كاونتر|وحد[هة] ادراج)\s+خشب\s+(موديل|مع|بملحق|بدون)?/gui, '$1$2 $3');

  // 9. Remove punctuation like parentheses, commas, quotes, dashes
  cleaned = cleaned
    .replace(/[()\[\]{}"'،,;\-_*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 8. Normalize transliterated words in display string (e.g. سيمبل -> سمبل)
  const words = cleaned.split(/\s+/).filter(Boolean);
  const normalizedWords = words.map((w) => {
    const isLatin = /^[A-Za-z0-9]+$/.test(w);
    if (isLatin) return w.toUpperCase(); // preserve model codes like 'S', 'GS' in uppercase
    return normalizeToken(w);
  });

  return normalizedWords.join(' ');
}

/**
 * Generates an invariant grouping key for grouping:
 * 1. Cleans the name
 * 2. Extracts protected model codes/suffixes (e.g. S, GS)
 * 3. Sorts tokens alphabetically so word order differences match
 * 4. Produces a unique hash/string identifier for the group
 */
export function generateItemGroupingKey(rawName: string): string {
  if (!rawName) return '';

  // Extract any protected Latin / model suffix codes (e.g. S, GS, PRO, 160)
  const matches = rawName.match(PROTECTED_SUFFIX_REGEX) || [];
  const modelSuffixes = Array.from(new Set(matches.map((m) => m.toUpperCase().trim()))).sort().join('_');

  const cleanDisplay = cleanCanonicalItemName(rawName);

  // Common Arabic stop words that should not differentiate products (connectors / prepositions)
  const STOP_WORDS = new Set([
    'مع', 'به', 'في', 'من', 'و', 'والسطح', 'له', 'لها', 'ذات', 'ذو', 'علي', 'على', 'الي', 'الى', 'كما', 'نفس', 'بها', 'فيه'
  ]);

  // Split into tokens, canonicalize, and filter stop words
  let tokens = cleanDisplay
    .split(/\s+/)
    .map((t) => normalizeToken(t.toLowerCase()))
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t));

  // If the product is a standard furniture type (desk, table, wardrobe, counter, drawer unit),
  // omit redundant "خشب" token so "مكتب خشب سمبل" and "مكتب سمبل" produce identical keys!
  const hasCoreType = tokens.some((t) => ['مكتب', 'طاوله', 'طاولة', 'دولاب', 'كاونتر', 'ادراج'].includes(t));
  if (hasCoreType) {
    tokens = tokens.filter((t) => t !== 'خشب');
  }

  // De-duplicate tokens and sort for word-order invariance
  const sortedTokens = Array.from(new Set(tokens)).sort();

  // The grouping key joins sorted tokens + explicitly attached model suffixes
  // This guarantees "كراتوس", "كراتوس S", and "كراتوس GS" produce 3 DIFFERENT keys:
  // - "كراتوس" -> "كراتوس"
  // - "كراتوس S" -> "[S] s كراتوس"
  // - "كراتوس GS" -> "[GS] gs كراتوس"
  const suffixPart = modelSuffixes ? `[${modelSuffixes}] ` : '';
  return `${suffixPart}${sortedTokens.join(' ')}`.trim();
}

/**
 * Checks whether two item names should be considered the same product
 */
export function areItemsEquivalent(nameA: string, nameB: string): boolean {
  if (!nameA || !nameB) return false;
  if (nameA.trim() === nameB.trim()) return true;
  return generateItemGroupingKey(nameA) === generateItemGroupingKey(nameB);
}
