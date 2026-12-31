export interface NormalizedDraftItem {
  raw_text: string;
  normalized_name: string;
  product_type: string;
  category: string;
  color: string;
  notes?: string;
  notes_normalized?: string;
  quantity: number;
  length?: number;
  width?: number;
  height?: number;
  thickness?: number;
  source: string;
  source_type: 'item_list' | 'notes';
  sort_order?: number;
  sort_label?: string;   // display label like "1-3" or "2-5" for multi-section orders
  images?: Array<{ filename: string; url: string }>;
}

/* ================================================================
   PRODUCT ALIASES
   Order matters: more specific entries must come before generic ones.
   ================================================================ */
const PRODUCT_ALIASES: Array<{
  target: string;
  aliases: string[];
  productType: string;
  category: string;
}> = [
  // ── Wood Panels / Tops ──────────────────────────────────────────
  {
    target: 'Curved Wood Top',
    aliases: ['سطح خشب مكيرف', 'سطح مكيرف', 'سطح بكيرف', 'سطح خشب كيرف'],
    productType: 'Wood Top',
    category: 'Wood Panel',
  },
  {
    target: 'Straight Wood Top',
    aliases: ['سطح خشب مستقيم', 'سطح مستقيم', 'سطح خشب'],
    productType: 'Wood Top',
    category: 'Wood Panel',
  },
  {
    target: 'L-Shape Wood Top',
    aliases: ['سطح خشب l', 'سطح ل شكل', 'سطح على شكل l', 'سطح زاوية'],
    productType: 'Wood Top',
    category: 'Wood Panel',
  },
  // ── Modesty Panels ──────────────────────────────────────────────
  {
    target: 'Curved Modesty Panel',
    aliases: ['ستارة خشب مكيرف', 'ستارة مكيرف', 'ستاره مكيرف'],
    productType: 'Modesty Panel',
    category: 'Wood Panel',
  },
  {
    target: 'Straight Wood Modesty Panel',
    aliases: ['ستارة خشب مستقيم', 'ستاره خشب مستقيم', 'ستارة مستقيم', 'ستاره مستقيم'],
    productType: 'Modesty Panel',
    category: 'Wood Panel',
  },
  // ── Dividers / Partitions ────────────────────────────────────────
  {
    target: 'Curved Wood Divider',
    aliases: ['فاصل خشب بكيرف', 'فاصل بكيرف', 'فاصل كيرف', 'فاصل مكيرف'],
    productType: 'Wood Divider',
    category: 'Wood Panel',
  },
  {
    target: 'Straight Wood Divider',
    aliases: ['فاصل خشب مستقيم', 'فاصل مستقيم'],
    productType: 'Wood Divider',
    category: 'Wood Panel',
  },
  {
    target: 'Glass Partition',
    aliases: ['فاصل زجاج', 'حاجز زجاج', 'كبائن زجاجية', 'حواجز زجاجية'],
    productType: 'Glass Partition',
    category: 'Wood Panel',
  },
  // ── Pedestals / Drawers ──────────────────────────────────────────
  {
    target: '2-Drawer Pedestal',
    aliases: ['وحدة ادراج 2 درج', 'وحدة أدراج 2 درج', 'وحدة 2 درج', 'وحدة ادراج درجين', 'برج 2 درج'],
    productType: 'Drawer Unit',
    category: 'Wood Panel',
  },
  {
    target: '3-Drawer Pedestal',
    aliases: ['وحدة ادراج 3 درج', 'وحدة أدراج 3 درج', 'وحدة 3 درج', 'وحدة ادراج ثلاث درج', 'برج 3 درج'],
    productType: 'Drawer Unit',
    category: 'Wood Panel',
  },
  {
    target: '4-Drawer Pedestal',
    aliases: ['وحدة ادراج 4 درج', 'وحدة أدراج 4 درج', 'وحدة 4 درج', 'برج 4 درج'],
    productType: 'Drawer Unit',
    category: 'Wood Panel',
  },
  {
    target: 'Drawer Unit',
    aliases: ['وحدة ادراج', 'وحدة أدراج', 'ادراج', 'أدراج', 'drawer unit', 'pedestal'],
    productType: 'Drawer Unit',
    category: 'Wood Panel',
  },
  // ── Cabinets / Wardrobes ─────────────────────────────────────────
  {
    target: 'Overhead Cabinet',
    aliases: ['خزانة علوية', 'رف علوي', 'وحدة علوية', 'خزانة فوقية'],
    productType: 'Cabinet',
    category: 'Wood Panel',
  },
  {
    target: 'Tall Cabinet',
    aliases: ['خزانة طويلة', 'دولاب طويل', 'خزانة كاملة الارتفاع'],
    productType: 'Cabinet',
    category: 'Wood Panel',
  },
  {
    target: 'Filing Cabinet',
    aliases: ['خزانة ملفات', 'خزانة أرشيف', 'أرشيف'],
    productType: 'Filing Cabinet',
    category: 'Wood Panel',
  },
  {
    target: 'Wardrobe',
    aliases: ['خزانة ملابس', 'دولاب ملابس', 'غرفة ملابس'],
    productType: 'Wardrobe',
    category: 'Wood Panel',
  },
  {
    target: 'Plant Cabinet',
    aliases: ['دولاب زرع', 'دولاب زرع خشب', 'خزانة زرع', 'دولاب نباتات'],
    productType: 'Plant Cabinet',
    category: 'Wood Panel',
  },
  {
    target: 'Kitchen Cabinet',
    aliases: ['دولاب مطبخ', 'خزانة مطبخ'],
    productType: 'Kitchen Cabinet',
    category: 'Wood Panel',
  },
  {
    target: 'Storage Cabinet',
    aliases: ['دولاب تخزين', 'دولاب خزين', 'خزانة تخزين'],
    productType: 'Storage Cabinet',
    category: 'Wood Panel',
  },
  {
    target: 'Display Cabinet',
    aliases: ['دولاب عرض', 'خزانة عرض', 'فاترينة'],
    productType: 'Display Cabinet',
    category: 'Wood Panel',
  },
  {
    target: 'Cabinet',
    aliases: ['خزانة', 'دولاب', 'cabinet', 'cupboard'],
    productType: 'Cabinet',
    category: 'Wood Panel',
  },
  // ── Desks / Tables ───────────────────────────────────────────────
  {
    target: 'L-Shape Desk',
    aliases: ['مكتب l', 'مكتب على شكل l', 'مكتب زاوية', 'مكتب ركني'],
    productType: 'Desk',
    category: 'Wood Panel',
  },
  {
    target: 'Desk',
    aliases: ['مكتب', 'طاولة مكتب', 'desk', 'office desk', 'workstation'],
    productType: 'Desk',
    category: 'Wood Panel',
  },
  {
    target: 'Meeting Table',
    aliases: ['طاولة اجتماعات', 'طاولة مؤتمرات', 'conference table', 'meeting table'],
    productType: 'Meeting Table',
    category: 'Wood Panel',
  },
  {
    target: 'Reception Desk',
    aliases: ['كاونتر استقبال', 'ريسبشن', 'مكتب استقبال', 'reception desk', 'reception counter'],
    productType: 'Reception Desk',
    category: 'Wood Panel',
  },
  {
    target: 'Side Table',
    aliases: ['طاولة جانبية', 'طاوله جانبيه', 'side table', 'end table'],
    productType: 'Side Table',
    category: 'Wood Panel',
  },
  {
    target: 'Coffee Table',
    aliases: ['طاولة قهوة', 'طاولة وسط', 'coffee table', 'center table'],
    productType: 'Coffee Table',
    category: 'Wood Panel',
  },
  {
    target: 'TV Unit',
    aliases: ['وحدة تلفزيون', 'وحده تلفزيون', 'tv unit', 'television unit', 'media unit'],
    productType: 'TV Unit',
    category: 'Wood Panel',
  },
  {
    target: 'Table',
    aliases: ['طاولة', 'table'],
    productType: 'Table',
    category: 'Wood Panel',
  },
  {
    target: 'Bar',
    aliases: ['بار خشب', 'بار'],
    productType: 'Bar',
    category: 'Wood Panel',
  },
  // ── Shelves / Book Cases ──────────────────────────────────────────
  {
    target: 'Bookshelf',
    aliases: ['رف كتب', 'مكتبة', 'رفوف كتب', 'bookshelf', 'bookcase', 'library shelves'],
    productType: 'Bookshelf',
    category: 'Wood Panel',
  },
  {
    target: 'Wall Shelf',
    aliases: ['رف حائط', 'رف قائم على الحائط', 'wall shelf', 'wall-mounted shelf'],
    productType: 'Shelf',
    category: 'Wood Panel',
  },
  // ── Metal Legs ───────────────────────────────────────────────────
  {
    target: 'Simple Leg Set',
    aliases: ['طقم ارجل سمبل', 'طقم أرجل سمبل', 'ارجل سمبل', 'أرجل سمبل', 'simple legs'],
    productType: 'Metal Legs',
    category: 'Metal',
  },
  {
    target: 'Universal Shared Leg',
    aliases: ['رجل مشترك يونفرسال', 'رجل مشترك يونيفرسال', 'يونفرسال سمبل', 'يونيفرسال سمبل'],
    productType: 'Metal Legs',
    category: 'Metal',
  },
  {
    target: 'Gita Legs',
    aliases: ['ارجل جيتا', 'أرجل جيتا', 'رجل جيتا', 'الجيتا'],
    productType: 'Metal Legs',
    category: 'Metal',
  },
  {
    target: 'Metal Legs',
    aliases: ['ارجل', 'أرجل', 'رجل', 'metal legs', 'legs', 'leg set'],
    productType: 'Metal Legs',
    category: 'Metal',
  },
  // ── Paint / Finishing ────────────────────────────────────────────
  {
    target: 'Gita Paint Match',
    aliases: ['دهان نفس درجة الرجل الجيتا', 'دهان نفس درجه الرجل الجيتا'],
    productType: 'Paint',
    category: 'Painting',
  },
  {
    target: 'Paint Finish',
    aliases: ['دهان', 'طلاء', 'paint', 'paint finish', 'coating'],
    productType: 'Paint',
    category: 'Painting',
  },
  // ── Upholstery ─────────────────────────────────────────────────
  {
    target: 'Sofa',
    aliases: ['كنبة', 'كنب', 'أريكة', 'اريكة', 'sofa', 'couch', 'settee'],
    productType: 'Sofa',
    category: 'Upholstery',
  },
  {
    target: 'Chair',
    aliases: ['كرسي', 'chair'],
    productType: 'Chair',
    category: 'Upholstery',
  },
  {
    target: 'Office Chair',
    aliases: ['كرسي مكتب', 'كرسي دوار', 'كرسي تنفيذي', 'office chair', 'executive chair'],
    productType: 'Office Chair',
    category: 'Upholstery',
  },
  {
    target: 'Visitor Chair',
    aliases: ['كرسي زوار', 'كرسي انتظار', 'visitor chair', 'guest chair', 'waiting chair'],
    productType: 'Visitor Chair',
    category: 'Upholstery',
  },
  {
    target: 'Upholstered Panel',
    aliases: ['لوحة منجدة', 'لوحة تنجيد', 'حاجز منجد', 'upholstered panel'],
    productType: 'Upholstered Panel',
    category: 'Upholstery',
  },
];

/* ================================================================
   COLOR ALIASES
   Order: most SPECIFIC phrases first to prevent shorter aliases from
   matching prematurely (e.g. "Walnut" must not eat "Origin Walnut").
   ================================================================ */
export const COLOR_ALIASES: Array<{ target: string; aliases: string[] }> = [
  // ── Whites / Neutrals ────────────────────────────────────────────
  { target: 'Off White', aliases: ['اوف وايت', 'أوف وايت', 'off white', 'off-white', 'offwhite', 'اوفوايت'] },
  { target: 'Broken White', aliases: ['وايت مكسور', 'ابيض مكسور', 'broken white'] },
  { target: 'Ivory', aliases: ['عاجي', 'عاج', 'ivory'] },
  { target: 'Cream', aliases: ['كريمي', 'كريم', 'cream', 'créme'] },
  { target: 'Champagne', aliases: ['شمبانيا', 'شمبانيه', 'شامبين', 'champagne'] },
  { target: 'Pearl', aliases: ['لؤلؤي', 'pearl', 'pearlescent'] },
  { target: 'White', aliases: ['ابيض', 'أبيض', 'بيضاء', 'white', 'wh'] },

  // ── Blacks / Charcoals ──────────────────────────────────────────
  { target: 'Matte Black', aliases: ['اسود مط', 'أسود مط', 'مات بلاك', 'matte black', 'mat black'] },
  { target: 'Charcoal', aliases: ['شاركول', 'فحمي', 'charcoal'] },
  { target: 'Black', aliases: ['اسود', 'أسود', 'سوداء', 'black', 'bk'] },

  // ── Grays ────────────────────────────────────────────────────────
  { target: 'Dark Gray', aliases: ['رمادي غامق', 'رمادي داكن', 'dark gray', 'dark grey', 'gray dark', 'grey dark', 'رمادي قاتم'] },
  { target: 'Light Gray', aliases: ['رمادي فاتح', 'رمادي خفيف', 'light gray', 'light grey'] },
  { target: 'Silver', aliases: ['فضي', 'فضه', 'سيلفر', 'silver', 'metallic silver'] },
  { target: 'Slate', aliases: ['سليت', 'رصاصي', 'slate'] },
  { target: 'Gray', aliases: ['رمادي', 'رمادية', 'grey', 'gray'] },

  // ── Browns / Earth Tones ─────────────────────────────────────────
  { target: 'Dark Brown', aliases: ['بني غامق', 'بني داكن', 'dark brown', 'dark chocolate'] },
  { target: 'Chocolate', aliases: ['شوكولاتة', 'شوكولاته', 'chocolate', 'chocolat'] },
  { target: 'Mocha', aliases: ['موكا', 'mocha', 'moka', 'mocca'] },
  { target: 'Caramel', aliases: ['كاراميل', 'caramel', 'caramello'] },
  { target: 'Tan', aliases: ['تان', 'tan', 'tanned'] },
  { target: 'Brown', aliases: ['بني', 'بنية', 'brown', 'marron'] },

  // ── Wood Finishes / Grains ───────────────────────────────────────
  { target: 'Origin Walnut', aliases: ['جوز اصل', 'جوز أصل', 'جوز اوريجن', 'جوز طبيعي', 'origin walnut', 'natural walnut', 'walnut origin'] },
  { target: 'Dark Walnut', aliases: ['جوز غامق', 'جوز داكن', 'dark walnut'] },
  { target: 'Light Walnut', aliases: ['جوز فاتح', 'light walnut'] },
  { target: 'Walnut', aliases: ['جوز', 'walnut', 'wlnt'] },
  { target: 'White Oak', aliases: ['بلوط ابيض', 'بلوط أبيض', 'white oak', 'oak white'] },
  { target: 'Gray Oak', aliases: ['بلوط رمادي', 'gray oak', 'grey oak', 'oak grey'] },
  { target: 'Dark Oak', aliases: ['بلوط غامق', 'بلوط داكن', 'dark oak', 'oak dark'] },
  { target: 'Natural Oak', aliases: ['بلوط طبيعي', 'natural oak', 'oak natural'] },
  { target: 'Oak', aliases: ['بلوط', 'oak'] },
  { target: 'Teak', aliases: ['ساج', 'خشب ساج', 'teak'] },
  { target: 'Pine', aliases: ['صنوبر', 'خشب صنوبر', 'pine'] },
  { target: 'Mahogany', aliases: ['ماهوجني', 'خشب ماهوجني', 'mahogany'] },
  { target: 'Cherry', aliases: ['شيري', 'خشب كرز', 'cherry wood', 'cherry'] },
  { target: 'Ash', aliases: ['رماد', 'خشب دردار', 'ash wood', 'ash'] },
  { target: 'Wenge', aliases: ['وينجي', 'ونجه', 'wenge'] },
  { target: 'Natural Wood', aliases: ['خشب طبيعي', 'طبيعي', 'natural wood', 'wood finish'] },

  // ── Decor Brands / Laminate Collections ─────────────────────────
  { target: 'Milano', aliases: ['ميلانو', 'milano', 'milano decor'] },
  { target: 'Leverano', aliases: ['ليفرانو', 'leverano', 'livrano', 'livorno'] },
  { target: 'Armani', aliases: ['ارماني', 'armani decor', 'armani'] },
  { target: 'Ferrara', aliases: ['فيرارا', 'ferrara'] },
  { target: 'Rovere', aliases: ['روفيري', 'rovere'] },
  { target: 'Capri', aliases: ['كابري', 'كابري كحلي', 'capri', 'kabri', 'cabri'] },

  // ── Special Client Color / Finish Specifications ─────────────────
  { target: 'Approved National Water', aliases: ['المعتمد للمياة الوطنية', 'المعتمد للمياه الوطنية', 'approved for national water', 'approved national water', 'llmiah al-otnih', 'approved llmiah al-otnih'] },

  // ── Beiges / Sands / Taupes ──────────────────────────────────────
  { target: 'Sand', aliases: ['رملي', 'لون الرمل', 'sand', 'sandy'] },
  { target: 'Taupe', aliases: ['تاوب', 'taupe'] },
  { target: 'Linen', aliases: ['لينن', 'linen'] },
  { target: 'Beige', aliases: ['بيج', 'بيجي', 'beige'] },

  // ── Blues / Teals / Navies ───────────────────────────────────────
  { target: 'Navy Blue', aliases: ['كحلي', 'نيلي', 'ازرق داكن', 'navy blue', 'navy', 'نافي'] },
  { target: 'Petrol Blue', aliases: ['بترولي', 'ازرق بترولي', 'petrol', 'petrol blue'] },
  { target: 'Teal', aliases: ['تيل', 'تيلي', 'teal'] },
  { target: 'Turquoise', aliases: ['تركواز', 'فيروزي', 'turquoise'] },
  { target: 'Sky Blue', aliases: ['سماوي', 'ازرق سماوي', 'sky blue', 'light blue'] },
  { target: 'Blue', aliases: ['ازرق', 'أزرق', 'زرقاء', 'blue'] },

  // ── Greens ───────────────────────────────────────────────────────
  { target: 'Olive Green', aliases: ['زيتي', 'اخضر زيتي', 'olive', 'olive green'] },
  { target: 'Emerald', aliases: ['زمردي', 'اخضر زمردي', 'emerald', 'emerald green'] },
  { target: 'Sage Green', aliases: ['اخضر مريمي', 'sage green', 'sage'] },
  { target: 'Green', aliases: ['اخضر', 'أخضر', 'خضراء', 'green'] },

  // ── Reds / Pinks / Burgundies ────────────────────────────────────
  { target: 'Burgundy', aliases: ['عنابي', 'بورجاندي', 'احمر خمري', 'burgundy', 'wine', 'maroon'] },
  { target: 'Rust', aliases: ['صدأ', 'اصدأ', 'بني محمر', 'rust', 'rusty'] },
  { target: 'Coral', aliases: ['كورال', 'مرجاني', 'coral'] },
  { target: 'Rose Gold', aliases: ['روز جولد', 'ذهبي وردي', 'rose gold'] },
  { target: 'Pink', aliases: ['وردي', 'زهري', 'pink', 'light pink'] },
  { target: 'Red', aliases: ['احمر', 'أحمر', 'حمراء', 'red'] },

  // ── Yellows / Golds / Mustards ───────────────────────────────────
  { target: 'Gold', aliases: ['ذهبي', 'ذهب', 'جولد', 'golden', 'gold'] },
  { target: 'Mustard', aliases: ['خردلي', 'مسطردة', 'mustard', 'mustard yellow'] },
  { target: 'Yellow', aliases: ['اصفر', 'أصفر', 'صفراء', 'yellow'] },

  // ── Purples / Lilacs ─────────────────────────────────────────────
  { target: 'Lilac', aliases: ['ليلكي', 'بنفسجي فاتح', 'lilac', 'lavender'] },
  { target: 'Purple', aliases: ['بنفسجي', 'purple', 'violet'] },

  // ── Copper / Bronze ──────────────────────────────────────────────
  { target: 'Copper', aliases: ['نحاسي', 'نحاس', 'copper'] },
  { target: 'Bronze', aliases: ['برونزي', 'bronze'] },

  // ── Powder / Soft Tones ──────────────────────────────────────────
  { target: 'Powder Blue', aliases: ['بودري ازرق', 'powder blue'] },
  { target: 'Powder Pink', aliases: ['بودري وردي', 'بودري', 'powder pink', 'powder'] },
  { target: 'Peach', aliases: ['خوخي', 'ليموني وردي', 'peach'] },
  { target: 'Nude', aliases: ['نيود', 'nude', 'skin', 'nude beige'] },

  // ── Midnight / Dark Shades ───────────────────────────────────────
  { target: 'Midnight Blue', aliases: ['ازرق منتصف الليل', 'midnight blue'] },
  { target: 'Midnight', aliases: ['منتصف الليل', 'مدنايت', 'midnight'] },

  // ── Orange ───────────────────────────────────────────────────────
  { target: 'Orange', aliases: ['برتقالي', 'orange'] },
];

const SOURCE_ALIASES: Array<{ target: string; aliases: string[] }> = [
  { target: 'wood', aliases: ['wood', 'خشب', 'نجارة', 'carpentry', 'الاخشاب'] },
  { target: 'metal', aliases: ['metal', 'حداد', 'حديد', 'leg', 'رجل', 'ارجل', 'الحدادة'] },
  { target: 'upholstery', aliases: ['upholstery', 'تنجيد', 'fabric', 'التنجيد'] },
  { target: 'warehouse', aliases: ['warehouse', 'مستودع', 'المستودع'] },
  { target: 'painting', aliases: ['painting', 'دهان', 'paint', 'الدهانات'] },
  { target: 'purchasing', aliases: ['purchasing', 'purchase', 'شراء', 'مشتريات', 'خارجي'] },
];

/* ================================================================
   CORE TEXT NORMALIZATION
   ================================================================ */
export function normalizeArabicText(input: string): string {
  return (input || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[ًٌٍَُِّْ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeWhitespace(input: string): string {
  return (input || '').replace(/\s+/g, ' ').trim();
}

/* ================================================================
   COLOR NORMALIZATION
   Strategy:
   1. Split on multi-color separators (+  /  &  ,  و  and).
   2. For each part, try EXACT match first, then prefix match,
      then substring match — longest alias wins to avoid "Walnut"
      eating "Origin Walnut".
   3. If no alias matched, fall back to title-cased raw value.
   ================================================================ */
export function normalizeColor(input?: string): string {
  const raw = normalizeWhitespace(input || '');
  if (!raw) return '';

  const normalizedRaw = normalizeArabicText(raw);

  // Split on genuine multi-color separators (+  /  *  &  ,  x  X  ×  ✕  ✖  و  and)
  const parts = normalizedRaw
    .split(/\s*(?:[+/*×✕✖&,]|\s+[xX]\s+|\s+و\s+|\s+and\s+)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const targets: string[] = [];
  for (const part of parts.length > 0 ? parts : [normalizedRaw]) {
    const best = findBestColorAlias(part);
    if (best && !targets.includes(best)) {
      targets.push(best);
    } else if (!best) {
      // Unknown color — title-case and keep it
      const rawPart = toTitleCase(part);
      if (rawPart && !targets.includes(rawPart)) targets.push(rawPart);
    }
  }

  if (targets.length > 0) {
    targets.sort();
    return targets.join(' + ');
  }

  return toTitleCase(raw);
}

/**
 * Normalizes a color string for fuzzy comparison across imports, AI translations,
 * and OCR character variations (e.g. English "Dark gray x white" vs "Gray Dark × White",
 * "Gray x Blue" vs "Gray × Blue", "approved for national water" vs "Approved Llmiah Al-otnih").
 */
export function normalizeColorForComparison(color?: string | null): string {
  if (!color) return '';

  let c = (color || '').trim().toLowerCase();

  // 1. Normalize Arabic characters
  c = c
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[ًٌٍَُِّْ]/g, '');

  // 2. Normalize separators & multiplication signs: × ✕ ✖ * + / & ,
  c = c.replace(/[\u00d7\u2715\u2716*+/&,]/g, ' ');

  // 3. Remove punctuation
  c = c.replace(/[()[\]{}_.:;'"!?-]/g, ' ');

  // 4. Strip boilerplate noise phrases (English and Arabic)
  c = c.replace(/\b(as\s+(?:shown\s+)?in\s+(?:the\s+)?(?:picture|photo|image))\b/gi, ' ');
  c = c.replace(/\b(same\s+as\s+(?:photo|picture|image))\b/gi, ' ');
  c = c.replace(/\b(كما\s+(?:هو\s+)?(?:في\s+|بال)?(?:صورة|صوره))\b/gi, ' ');
  c = c.replace(/\b(نفس\s+(?:ال)?(?:صورة|صوره))\b/gi, ' ');

  // 5. Replace synonyms & transliterations
  c = c.replace(/\bgrey\b/gi, 'gray');
  c = c.replace(/\b(?:kabri|cabri|كابري)\b/gi, 'capri');
  c = c.replace(/\b(?:national\s+water|llmiah\s+al[- ]?otnih|al[- ]?otnih|llmiah|مياه\s+وطنيه|مياه\s+وطنية|المياه\s+الوطنية|المياة\s+الوطنية)\b/gi, 'national_water');
  c = c.replace(/\b(?:معتمد|المعتمد)\b/gi, 'approved');
  c = c.replace(/\b(?:glsh|glsha|جلسه|جلسة|seating)\b/gi, 'session');

  // 6. Tokenize words
  let tokens = c
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !['x', 'and', 'the', 'for', 'in', 'as', 'of', 'من', 'في', 'مع', 'و'].includes(t));

  // If secondary noise tokens like 'session' exist alongside another color token (e.g. 'blue'), filter out 'session'
  if (tokens.length > 1 && tokens.includes('session')) {
    tokens = tokens.filter((t) => t !== 'session');
  }

  tokens.sort();
  return tokens.join(' ');
}

export function areColorsEquivalent(c1?: string | null, c2?: string | null): boolean {
  const s1 = (c1 || '').trim();
  const s2 = (c2 || '').trim();
  if (!s1 && !s2) return true;
  if (!s1 || !s2) return false;
  if (s1.toLowerCase() === s2.toLowerCase()) return true;

  // Try direct alias normalization
  const normColor1 = normalizeColor(s1);
  const normColor2 = normalizeColor(s2);
  if (normColor1 && normColor2 && normColor1.toLowerCase() === normColor2.toLowerCase()) {
    return true;
  }

  // Token-based comparison
  return normalizeColorForComparison(s1) === normalizeColorForComparison(s2);
}

/**
 * Find the best matching color alias for a normalized (Arabic-normalized,
 * lower-cased) color string.  Exact match > prefix match > substring match;
 * longest alias wins in case of tie.
 */
function findBestColorAlias(value: string): string | null {
  let bestTarget: string | null = null;
  let bestScore = 0;
  let bestExact = false;

  for (const entry of COLOR_ALIASES) {
    for (const alias of entry.aliases) {
      const normAlias = normalizeArabicText(alias);
      if (!normAlias) continue;

      const isExact = value === normAlias;
      const isPrefix = value.startsWith(normAlias) || normAlias.startsWith(value);
      const isSubstring = value.includes(normAlias);

      if (!isExact && !isPrefix && !isSubstring) continue;

      // Exact beats prefix beats substring; within same category prefer longer alias
      const score = isExact ? 10000 + normAlias.length
        : isPrefix ? 1000 + normAlias.length
        : normAlias.length;

      if (score > bestScore || (score === bestScore && isExact && !bestExact)) {
        bestTarget = entry.target;
        bestScore = score;
        bestExact = isExact;
      }
    }
  }

  return bestTarget;
}

/* ================================================================
   NOTES NORMALIZATION
   Strips noise tokens, trims, and returns a cleaned Arabic note.
   The AI will translate it; this just removes junk before sending.
   ================================================================ */
export function normalizeNotes(input?: string): string {
  return normalizeWhitespace(
    (input || '')
      .replace(/\b(ملاحظه|ملاحظة|note|notes)\b/gi, '')
      .replace(/^[:\-–—\s]+/, '')
      .replace(/[:\-–—\s]+$/, ''),
  );
}

/* ================================================================
   PRODUCT NAME NORMALIZATION
   ================================================================ */
export function detectSource(input?: string): string {
  const value = normalizeArabicText(input || '');
  if (!value) return 'wood';

  for (const entry of SOURCE_ALIASES) {
    if (entry.aliases.some((alias) => value.includes(normalizeArabicText(alias)))) {
      return entry.target;
    }
  }

  return 'wood';
}

export function normalizeProductName(
  input: string,
): { normalizedName: string; productType: string; category: string } {
  const text = normalizeArabicText(input);

  for (const entry of PRODUCT_ALIASES) {
    if (entry.aliases.some((alias) => text.includes(normalizeArabicText(alias)))) {
      return {
        normalizedName: entry.target,
        productType: entry.productType,
        category: entry.category,
      };
    }
  }

  const cleaned = toTitleCase(
    removeNoiseTokens(removeColorTokens(stripMeasurementTokens(normalizeWhitespace(input)))),
  );

  return {
    normalizedName: cleaned || 'Unclassified Item',
    productType: cleaned || 'Unknown',
    category: inferCategoryFromName(cleaned),
  };
}

/* ================================================================
   KEY BUILDERS
   ================================================================ */
export function createComparisonKey(
  item: Pick<
    NormalizedDraftItem,
    'normalized_name' | 'product_type' | 'category' | 'length' | 'width' | 'height' | 'thickness'
  >,
): string {
  return [
    normalizeArabicText(item.normalized_name),
    normalizeArabicText(item.product_type),
    normalizeArabicText(item.category),
    normalizeDimension(item.length),
    normalizeDimension(item.width),
    normalizeDimension(item.height),
    normalizeDimension(item.thickness),
  ].join('|');
}

export function createVariantKey(color?: string): string {
  return normalizeArabicText(color || '') || 'default';
}

export function itemsMatch(
  a: Pick<NormalizedDraftItem, 'normalized_name' | 'color' | 'category' | 'length' | 'width' | 'height' | 'thickness'>,
  b: Pick<NormalizedDraftItem, 'normalized_name' | 'color' | 'category' | 'length' | 'width' | 'height' | 'thickness'>,
): boolean {
  return (
    normalizeArabicText(a.normalized_name) === normalizeArabicText(b.normalized_name)
    && normalizeArabicText(a.category) === normalizeArabicText(b.category)
    && normalizeArabicText(a.color || '') === normalizeArabicText(b.color || '')
    && normalizeDimension(a.length) === normalizeDimension(b.length)
    && normalizeDimension(a.width) === normalizeDimension(b.width)
    && normalizeDimension(a.height) === normalizeDimension(b.height)
    && normalizeDimension(a.thickness) === normalizeDimension(b.thickness)
  );
}

export function createRawDedupKey(input: Pick<NormalizedDraftItem, 'raw_text'>): string {
  return normalizeArabicText(
    normalizeWhitespace(input.raw_text || '')
      .replace(/^\d+\s+/, '')
      .replace(/[+]+/g, ' ')
      .trim(),
  );
}

/* ================================================================
   SANITIZE FINAL ITEM
   Strategy:
   - raw_text is always preserved as-is (Arabic original).
   - normalized_name: if AI already returned an English translation
     (no Arabic characters), preserve it entirely. Only run alias
     lookup when the value is still in Arabic.
   - color: same rule — English color descriptions from the AI
     (e.g. "Origin Walnut with Gloss") are kept as-is.
   - product_type / category: always derived from the Arabic raw_text
     so classification is based on the true source, not the translation.
   ================================================================ */
export function sanitizeFinalItem(input: Partial<NormalizedDraftItem>): NormalizedDraftItem {
  const rawText = normalizeWhitespace(input.raw_text || input.normalized_name || '');

  // Derive product classification from the Arabic raw text.
  const productInfo = normalizeProductName(rawText);

  // normalized_name: keep AI's English translation if present;
  // fall back to alias lookup only when value is still Arabic.
  const incomingName = normalizeWhitespace(input.normalized_name || '');
  const normalizedName = incomingName
    ? (isArabic(incomingName) ? normalizeWhitespace(normalizeProductName(incomingName).normalizedName) : incomingName)
    : normalizeWhitespace(productInfo.normalizedName);

  // product_type: accept AI's English label; derive from raw if Arabic.
  const incomingType = normalizeWhitespace(input.product_type || '');
  const productType = incomingType && !isArabic(incomingType)
    ? incomingType
    : normalizeWhitespace(productInfo.productType);

  // color: keep AI's rich English description; normalize only Arabic values.
  const incomingColor = normalizeWhitespace(input.color || '');
  const color = incomingColor
    ? (isArabic(incomingColor) ? normalizeColor(incomingColor) : incomingColor)
    : '';

  const notes = normalizeWhitespace(input.notes || '');
  const notesNormalized = normalizeWhitespace(input.notes_normalized || '');

  return {
    raw_text: rawText,
    normalized_name: normalizedName,
    product_type: productType,
    category: normalizeWhitespace(input.category || productInfo.category),
    color,
    notes: notes || undefined,
    notes_normalized: notesNormalized || undefined,
    quantity: Math.max(1, Number(input.quantity || 1)),
    length: normalizeOptionalNumber(input.length),
    width: normalizeOptionalNumber(input.width),
    height: normalizeOptionalNumber(input.height),
    thickness: normalizeOptionalNumber(input.thickness),
    source: detectSource(input.source || input.category || input.product_type || productInfo.productType),
    source_type: input.source_type === 'notes' ? 'notes' : 'item_list',
    sort_order: input.sort_order,
    sort_label: input.sort_label,
    images: input.images,
  };
}

/** Returns true if the string contains at least one Arabic character. */
function isArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

/* ================================================================
   PRIVATE HELPERS
   ================================================================ */
function normalizeOptionalNumber(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function normalizeDimension(value: unknown): string {
  const parsed = normalizeOptionalNumber(value);
  return parsed == null ? '' : String(parsed);
}

function removeColorTokens(input: string): string {
  let next = input;
  for (const entry of COLOR_ALIASES) {
    for (const alias of entry.aliases) {
      next = next.replace(new RegExp(alias, 'ig'), ' ');
    }
  }
  return normalizeWhitespace(next);
}

function stripMeasurementTokens(input: string): string {
  return normalizeWhitespace(
    input
      .replace(/\b\d{1,4}\b/g, ' ')
      .replace(/[|/\\xX]+/g, ' ')
      .replace(/\b(سم|mm|cm|m)\b/gi, ' '),
  );
}

function removeNoiseTokens(input: string): string {
  return normalizeWhitespace(
    input
      .replace(/\b(الطول|العرض|الارتفاع|السمك|الكمية|الوصف|القسم|ملاحظات|ملاحظه)\b/gi, ' ')
      .replace(/\b(note|notes|qty|description|department)\b/gi, ' '),
  );
}

function inferCategoryFromName(name: string): string {
  const lowered = normalizeArabicText(name);
  if (lowered.includes('sofa') || lowered.includes('chair') || lowered.includes('fabric') || lowered.includes('upholster')) return 'Upholstery';
  if (lowered.includes('paint') || lowered.includes('دهان') || lowered.includes('coating')) return 'Painting';
  if (lowered.includes('warehouse') || lowered.includes('مستودع')) return 'Warehouse';
  if (lowered.includes('metal') || lowered.includes('leg') || lowered.includes('steel')) return 'Metal';
  return 'Wood Panel';
}

function toTitleCase(value: string): string {
  return value
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
