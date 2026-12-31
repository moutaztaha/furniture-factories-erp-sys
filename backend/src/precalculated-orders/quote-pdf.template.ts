/**
 * HTML template for the quotation PDF. Mirrors the Majestic bilingual layout:
 *   - Company header: logo in the middle, EN contact block on the left, AR on the right
 *   - Quotation title bar
 *   - Client / quote-number / mobile / address / date / email grid (bilingual rows)
 *   - Items table (RTL) with: #, Code, Picture, Description, Color, Dimensions, Qty, Unit Price, Total
 *   - Totals: subtotal, VAT%, grand total
 *   - Delivery / Payment / Warranty / Validity rows
 *   - Signature + stamp block
 *   - Numbered terms
 *   - Footer strip with address + CR + VAT
 *
 * No framework — plain HTML + CSS. Puppeteer renders it to A4.
 */

interface RenderInput {
  pco: any;
  branding: Record<string, any>;
  quoteDefaults: Record<string, any>;
  currency: string;
  apiBase: string;
  fontRegularBase64?: string | null;
  fontBoldBase64?: string | null;
}

const esc = (v: any): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const money = (n: any, currency: string) => {
  const v = Number(n || 0);
  return `${currency} ${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const fmtDate = (d: any) => {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`;
};

function firstModelImage(apiBase: string, model: any): string {
  const imgs = Array.isArray(model?.imagesJson) ? model.imagesJson : [];
  if (!imgs.length) return '';
  const path = imgs[0].filePath || '';
  if (!path) return '';
  return path.startsWith('http') ? path : `${apiBase}${path}`;
}

export function renderQuoteHtml(input: RenderInput): string {
  const { pco, branding, quoteDefaults, currency, apiBase, fontRegularBase64, fontBoldBase64 } = input;

  const fontFaces = [
    fontRegularBase64
      ? `@font-face { font-family: 'NotoNaskhArabic'; font-weight: 400; font-style: normal; src: url(data:font/ttf;base64,${fontRegularBase64}) format('truetype'); }`
      : '',
    fontBoldBase64
      ? `@font-face { font-family: 'NotoNaskhArabic'; font-weight: 700; font-style: normal; src: url(data:font/ttf;base64,${fontBoldBase64}) format('truetype'); }`
      : '',
  ].filter(Boolean).join('\n');

  const companyEn = branding.companyNameEn || 'YOUR COMPANY';
  const companyAr = branding.companyNameAr || '';
  const subtitleEn = branding.subtitleEn || '';
  const subtitleAr = branding.subtitleAr || '';
  const vatNumber = branding.vatNumber || '';
  const logoPath = branding.logoPath
    ? (branding.logoPath.startsWith('http') ? branding.logoPath : `${apiBase}${branding.logoPath}`)
    : '';
  const footerEn = branding.footerEn || '';
  const footerAr = branding.footerAr || '';

  const taxPct = Number(quoteDefaults.taxPct ?? 15);
  const deliveryEn = quoteDefaults.deliveryTermsEn || '';
  const deliveryAr = quoteDefaults.deliveryTermsAr || '';
  const paymentEn = quoteDefaults.paymentTermsEn || '';
  const paymentAr = quoteDefaults.paymentTermsAr || '';
  const warrantyEn = quoteDefaults.warrantyEn || '';
  const warrantyAr = quoteDefaults.warrantyAr || '';
  const validityEn = quoteDefaults.offerValidityEn || '';
  const validityAr = quoteDefaults.offerValidityAr || '';
  const terms: Array<{ en?: string; ar?: string }> = Array.isArray(quoteDefaults.terms) ? quoteDefaults.terms : [];

  // Items — rows match the Majestic column order when reading RTL.
  const itemsHtml = (pco.items || []).map((item: any, idx: number) => {
    const model = item.model || {};
    const params = (item.parametersJson as any) || {};
    const quantity = item.quantity ?? 1;
    const unit = Number(item.sellingPrice || item.lineTotal / quantity || 0);
    const line = Number(item.lineTotal || unit * quantity);
    const img = firstModelImage(apiBase, model);
    const dims = [
      params.width ? `W ${params.width}` : '',
      params.depth ? `D ${params.depth}` : '',
      params.height ? `H ${params.height}` : '',
    ].filter(Boolean).join(' ');
    const descAr = item.descriptionAr || model.nameAr || '';
    const descEn = model.name || '';
    const codeLabel = item.itemCode || model.code || '';
    const color = item.colorLabel || '';

    return `
      <tr>
        <td class="cell-total">${esc(money(line, currency))}</td>
        <td class="cell-unit">${esc(money(unit, currency))}</td>
        <td class="cell-qty">${quantity}</td>
        <td class="cell-dims">${esc(dims)}</td>
        <td class="cell-color">${esc(color)}</td>
        <td class="cell-desc">
          <div class="desc-ar">${esc(descAr)}</div>
          ${descEn ? `<div class="desc-en">${esc(descEn)}</div>` : ''}
        </td>
        <td class="cell-pic">${img ? `<img src="${esc(img)}" alt="" />` : ''}</td>
        <td class="cell-code">${esc(codeLabel)}</td>
        <td class="cell-idx">${idx + 1}</td>
      </tr>
    `;
  }).join('\n');

  const subtotal = (pco.items || []).reduce((s: number, it: any) => s + Number(it.lineTotal || 0), 0);
  const tax = subtotal * (taxPct / 100);
  const grandTotal = subtotal + tax;

  const termsHtml = terms.map((t, i) => `
    <tr class="term-row">
      <td class="term-index">/${i + 1}</td>
      <td class="term-ar" dir="rtl">${esc(t.ar || '')}</td>
    </tr>
  `).join('\n');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>Quotation ${esc(pco.orderNumber)}</title>
<style>
  ${fontFaces}
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: 'NotoNaskhArabic', "Segoe UI", Arial, sans-serif; color: #000; }
  body { font-size: 10pt; }
  .page { padding: 10mm 8mm; }
  table { border-collapse: collapse; width: 100%; }
  td, th { border: 1px solid #000; padding: 4pt 6pt; vertical-align: middle; }

  /* ── Header ─────────────────────────────────────────────── */
  .hdr { display: grid; grid-template-columns: 1fr 170pt 1fr; border: 1px solid #000; margin-bottom: 0; }
  .hdr > div { padding: 6pt 8pt; }
  .hdr-en { border-left: 1px solid #000; text-align: left; font-size: 9pt; line-height: 1.4; }
  .hdr-logo { display: flex; align-items: center; justify-content: center; border-left: 1px solid #000; padding: 4pt; }
  .hdr-logo img { max-height: 60pt; max-width: 100%; object-fit: contain; }
  .hdr-ar { direction: rtl; text-align: right; font-size: 9pt; line-height: 1.6; }

  /* ── Title bar ─────────────────────────────────────────── */
  .title { background: #d9d9d9; font-weight: 700; text-align: center; padding: 6pt 0; border: 1px solid #000; border-top: 0; font-size: 12pt; }

  /* ── Client block ──────────────────────────────────────── */
  .info { width: 100%; }
  .info td { padding: 3pt 6pt; font-size: 9pt; }
  .info .lbl-ar { width: 15%; direction: rtl; text-align: right; font-weight: 600; background: #f4f4f4; }
  .info .val-ar { width: 35%; direction: rtl; text-align: right; }
  .info .lbl-en { width: 15%; text-align: left; font-weight: 600; background: #f4f4f4; font-size: 8pt; }
  .info .val-en { width: 35%; text-align: center; }

  /* ── Items table ───────────────────────────────────────── */
  .items thead th {
    background: #f4f4f4;
    font-weight: 700;
    font-size: 9pt;
    text-align: center;
    padding: 3pt;
  }
  .items .ar-label { display: block; }
  .items .en-label { display: block; font-size: 8pt; color: #333; }
  .items td { text-align: center; font-size: 9pt; }
  .items .cell-desc { text-align: right; direction: rtl; font-size: 9pt; line-height: 1.5; width: 27%; padding: 6pt 8pt; }
  .items .cell-desc .desc-en { font-size: 8pt; color: #444; margin-top: 2pt; direction: ltr; text-align: left; }
  .items .cell-pic { width: 15%; padding: 4pt; }
  .items .cell-pic img { max-width: 100%; max-height: 100pt; object-fit: contain; }
  .items .cell-code { width: 7%; font-weight: 600; }
  .items .cell-idx { width: 4%; font-weight: 600; }
  .items .cell-color { width: 9%; }
  .items .cell-dims { width: 10%; font-size: 8.5pt; }
  .items .cell-qty { width: 5%; }
  .items .cell-unit { width: 10%; }
  .items .cell-total { width: 10%; font-weight: 600; }

  /* ── Totals & meta ─────────────────────────────────────── */
  .meta td { font-size: 9pt; padding: 4pt 6pt; }
  .meta .lbl-ar { direction: rtl; text-align: right; background: #f4f4f4; font-weight: 600; width: 18%; }
  .meta .val-ar { direction: rtl; text-align: right; width: 35%; }
  .meta .lbl-en { text-align: left; background: #f4f4f4; font-weight: 600; width: 15%; font-size: 8.5pt; }
  .meta .val-en { text-align: center; width: 32%; }
  .totals td { font-weight: 700; text-align: center; font-size: 10pt; padding: 5pt; }
  .totals .bg { background: #f4f4f4; }

  /* ── Signature block ───────────────────────────────────── */
  .sig { width: 100%; margin-top: 3pt; }
  .sig td { font-size: 9pt; padding: 6pt 10pt; }
  .sig .cap { direction: rtl; text-align: right; background: #f4f4f4; font-weight: 600; width: 12%; }

  /* ── Terms ─────────────────────────────────────────────── */
  .terms { margin-top: 3pt; }
  .terms td { font-size: 8.5pt; padding: 4pt 6pt; }
  .term-index { width: 4%; text-align: center; font-weight: 700; }
  .term-ar { direction: rtl; text-align: right; }

  /* ── Footer ────────────────────────────────────────────── */
  .footer { margin-top: 6pt; text-align: center; font-size: 8pt; line-height: 1.5; }
  .footer .ar { direction: rtl; }

  .hdr-en .vat { font-weight: 600; margin-top: 2pt; }
  .hdr-ar .subtitle-ar { font-size: 14pt; font-weight: 700; }
</style>
</head>
<body>
  <div class="page">

    <!-- ── Company header ── -->
    <div class="hdr">
      <div class="hdr-en">
        <div style="font-weight:700; font-size:10.5pt;">${esc(companyEn)}</div>
        <div>${esc(subtitleEn)}</div>
        <div class="vat">VAT #${esc(vatNumber)}</div>
      </div>
      <div class="hdr-logo">
        ${logoPath ? `<img src="${esc(logoPath)}" alt="logo" />` : '<div style="font-weight:700;">LOGO</div>'}
      </div>
      <div class="hdr-ar">
        <div class="subtitle-ar">${esc(companyAr)}</div>
        <div>${esc(subtitleAr)}</div>
      </div>
    </div>

    <!-- ── Title ── -->
    <div class="title">
      عرض الاسعار<br />
      <span style="font-size:10pt;">QUOTATION</span>
    </div>

    <!-- ── Client / quote info ── -->
    <table class="info">
      <tr>
        <td class="val-en">${esc(pco.orderNumber || '')}</td>
        <td class="lbl-en">(Quotation Number)</td>
        <td class="lbl-ar">رقم عرض السعر :</td>
        <td class="val-ar">${esc(pco.clientName || '')}</td>
        <td class="lbl-ar">إسم العميل :</td>
      </tr>
      <tr>
        <td class="val-en">${esc(pco.salesRep || '')}</td>
        <td class="lbl-en">(Sales Representative)</td>
        <td class="lbl-ar">مسئول المبيعات :</td>
        <td class="val-ar">${esc(pco.clientMobile || '')}</td>
        <td class="lbl-ar">رقم الجوال :</td>
      </tr>
      <tr>
        <td class="val-en">${esc(pco.salesRepMobile || '')}</td>
        <td class="lbl-en">(Mobile Number)</td>
        <td class="lbl-ar">رقم الجوال لمسئول المبيعات :</td>
        <td class="val-ar">${esc(pco.clientAddress || '')}</td>
        <td class="lbl-ar">العنوان :</td>
      </tr>
      <tr>
        <td class="val-en">${esc(pco.salesRepEmail || '')}</td>
        <td class="lbl-en">(E-mail)</td>
        <td class="lbl-ar">البريد الإلكتروني لمسئول المبيعات :</td>
        <td class="val-ar">${esc(fmtDate(pco.orderDate))}</td>
        <td class="lbl-ar">التاريخ :</td>
      </tr>
    </table>

    <!-- ── Items table ── -->
    <table class="items">
      <thead>
        <tr>
          <th>
            <span class="ar-label">إجمالي السعر</span>
            <span class="en-label">(Total Price)</span>
          </th>
          <th>
            <span class="ar-label">سعر الوحدة</span>
            <span class="en-label">(Unit Price)</span>
          </th>
          <th>
            <span class="ar-label">الكمية</span>
            <span class="en-label">(Quantity)</span>
          </th>
          <th>
            <span class="ar-label">المقاسات</span>
            <span class="en-label">(Dimension)</span>
          </th>
          <th>
            <span class="ar-label">اللون</span>
            <span class="en-label">(Color)</span>
          </th>
          <th>
            <span class="ar-label">وصف المنتج</span>
            <span class="en-label">(Description)</span>
          </th>
          <th>
            <span class="ar-label">صورة</span>
            <span class="en-label">(Picture)</span>
          </th>
          <th>
            <span class="ar-label">الكود</span>
            <span class="en-label">(Code)</span>
          </th>
          <th>م<br /><span class="en-label">Pso.</span></th>
        </tr>
      </thead>
      <tbody>
        ${itemsHtml}
      </tbody>
    </table>

    <!-- ── Totals ── -->
    <table class="totals">
      <tr>
        <td class="bg" style="width:60%;">
          <div style="direction:rtl;">إجمالي الأسعار قبل الضريبة</div>
          <div style="font-size:8.5pt;">(Total Price Before Taxes)</div>
        </td>
        <td>${esc(money(subtotal, currency))}</td>
      </tr>
      <tr>
        <td class="bg">
          <div style="direction:rtl;">ضريبة القيمة المضافة ${taxPct}%</div>
          <div style="font-size:8.5pt;">(Value Added Tax ${taxPct}%)</div>
        </td>
        <td>${esc(money(tax, currency))}</td>
      </tr>
      <tr>
        <td class="bg">
          <div style="direction:rtl;">إجمالي الأسعار شاملة الضريبة</div>
          <div style="font-size:8.5pt;">(Total Prices Including Tax)</div>
        </td>
        <td>${esc(money(grandTotal, currency))}</td>
      </tr>
    </table>

    <!-- ── Meta rows (Delivery / Payment / Warranty / Validity) ── -->
    <table class="meta">
      <tr>
        <td class="lbl-en">Delivery</td>
        <td class="val-en">${esc(deliveryEn)}</td>
        <td class="val-ar">${esc(deliveryAr)}</td>
        <td class="lbl-ar">التوصيل</td>
      </tr>
      <tr>
        <td class="lbl-en">Payment Method</td>
        <td class="val-en">${esc(paymentEn)}</td>
        <td class="val-ar">${esc(paymentAr)}</td>
        <td class="lbl-ar">طريقة الدفع</td>
      </tr>
      <tr>
        <td class="lbl-en">Warranty</td>
        <td class="val-en">${esc(warrantyEn)}</td>
        <td class="val-ar">${esc(warrantyAr)}</td>
        <td class="lbl-ar">الضمان</td>
      </tr>
      <tr>
        <td class="lbl-en">Offer Validity</td>
        <td class="val-en">${esc(validityEn)}</td>
        <td class="val-ar">${esc(validityAr)}</td>
        <td class="lbl-ar">صلاحية العرض</td>
      </tr>
    </table>

    <!-- ── Signature ── -->
    <table class="sig">
      <tr>
        <td style="width:35%; height:60pt;"></td>
        <td class="cap">الختم</td>
        <td style="width:35%; height:60pt;"></td>
        <td class="cap">التوقيع</td>
      </tr>
    </table>

    <!-- ── Terms ── -->
    ${terms.length ? `<table class="terms">${termsHtml}</table>` : ''}

    <!-- ── Footer ── -->
    ${footerAr || footerEn ? `
      <div class="footer">
        ${footerAr ? `<div class="ar">${esc(footerAr)}</div>` : ''}
        ${footerEn ? `<div>${esc(footerEn)}</div>` : ''}
      </div>
    ` : ''}

  </div>
</body>
</html>`;
}
