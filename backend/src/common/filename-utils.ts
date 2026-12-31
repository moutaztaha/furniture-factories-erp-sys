// ============================================================
// Filename Sanitization & Arabic Encoding Healing Utilities
// ============================================================

function isTruncatedArabicToken(token: string): boolean {
  if (!token || token.length < 2) return false;
  // If it contains lowercase Latin or uppercase Latin past 'J' (K-Z), it cannot be Arabic!
  if (/[a-zK-Z]/.test(token)) return false;
  // If it's a pure number or numbering like 260149-, (002), (1)
  if (/^[\d\-#]+$/.test(token) || /^\(\d+\)$/.test(token)) return false;
  // Truncated Arabic must contain signature punctuation or digits mixed with A-J
  return /[()*',]/.test(token) || (/[14579]/.test(token) && /[A-J]/.test(token));
}

/**
 * Safely decodes and sanitizes uploaded filenames.
 * - Preserves already valid Arabic and non-ASCII Unicode filenames.
 * - Restores UTF-8 mojibake (e.g. Ø·Ù„Ø¨ -> طلب).
 * - Recovers Arabic filenames previously corrupted by 8-bit Latin-1 truncation (e.g. CF( ,F'- 'DE31- -> كنب جناح المسرح).
 */
export function sanitizeUploadedFileName(raw: string): string {
  if (!raw) return '';

  // 1. If it ALREADY contains valid Arabic letters, IT IS NOT CORRUPTED. NEVER touch it!
  if (/[\u0600-\u06FF]/.test(raw)) {
    return raw;
  }

  // 2. If it contains UTF-8 mojibake (e.g. Ø·Ù„Ø¨ - high-ASCII Latin-1 bytes representing UTF-8 Arabic)
  if (/[\u0080-\u00FF]/.test(raw)) {
    try {
      const decoded = Buffer.from(raw, 'latin1').toString('utf8');
      if (decoded && !decoded.includes('\uFFFD') && /[\u0600-\u06FF]/.test(decoded)) {
        return decoded;
      }
    } catch {}
  }

  // 3. If it was truncated by the past Buffer.from(..., 'latin1') bug
  // Specific signature markers of Arabic words truncated to 8-bit ASCII:
  // 7D( (طلب), *5FJ9 (تصنيع), 41C) (شركة), CF( (كنب), ,F'- (جناح), 'DE (الـ), 1C'D (ركال/أمر)
  const TRUNCATED_ARABIC_MARKERS = [
    '7D(', '*5FJ9', '41C)', 'CF(', ',F\'-', '\'DE', '1C\'D', '1DE'
  ];

  const hasTruncatedMarker = TRUNCATED_ARABIC_MARKERS.some(marker => raw.includes(marker));
  if (!hasTruncatedMarker) {
    return raw;
  }

  const extMatch = raw.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[0] : '';
  const base = extMatch ? raw.slice(0, -ext.length) : raw;

  const tokens = base.split(' ');
  const recoveredTokens = tokens.map((token) => {
    if (!isTruncatedArabicToken(token)) {
      return token;
    }

    let out = '';
    let arabicCount = 0;
    for (let i = 0; i < token.length; i++) {
      const code = token.charCodeAt(i);
      if (code >= 0x21 && code <= 0x4A) {
        out += String.fromCharCode(0x0600 + code);
        arabicCount++;
      } else {
        out += token[i];
      }
    }

    return arabicCount >= 2 ? out : token;
  });

  return recoveredTokens.join(' ') + ext;
}
