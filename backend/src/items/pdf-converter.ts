// ============================================================
// PDF to Image Converter
// Converts each page of a PDF to a PNG image using MuPDF (self-contained)
// ============================================================

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface ConvertedPage {
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  pageNumber: number;
}

/**
 * Convert a PDF file to multiple PNG images (one per page).
 * Uses MuPDF which is fully self-contained (no external tools needed).
 * 
 * @param pdfPath     Absolute path to the uploaded PDF file
 * @param originalName  Original file name (e.g. "design.pdf")
 * @param outputDir   Directory to save the generated images
 * @param dpi         Resolution in DPI (default 200 for good mobile quality)
 */
export async function convertPdfToImages(
  pdfPath: string,
  originalName: string,
  outputDir: string,
  dpi: number = 200,
): Promise<ConvertedPage[]> {
  // Ensure output dir exists
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Dynamic import (mupdf is ESM-only, bypass TS module resolution)
  const mupdfModule = 'mupdf';
  const mupdf: any = await import(mupdfModule);

  const fileData = fs.readFileSync(pdfPath);
  const doc = mupdf.Document.openDocument(fileData, 'application/pdf');
  const numPages = doc.countPages();
  const baseName = path.basename(originalName, path.extname(originalName));
  const results: ConvertedPage[] = [];

  // Scale factor: MuPDF default is 72 DPI, so scale = dpi / 72
  const scale = dpi / 72;

  for (let pageNum = 0; pageNum < numPages; pageNum++) {
    const page = doc.loadPage(pageNum);
    const pixmap = page.toPixmap(
      mupdf.Matrix.scale(scale, scale),
      mupdf.ColorSpace.DeviceRGB,
      false, // no alpha
      true,  // annots
    );

    // Convert to PNG buffer
    const pngBuffer = pixmap.asPNG();

    // Save to file
    const outFileName = `${crypto.randomUUID()}.png`;
    const outPath = path.join(outputDir, outFileName);
    fs.writeFileSync(outPath, pngBuffer);

    const displayPage = pageNum + 1;
    results.push({
      fileName: numPages > 1 ? `${baseName}_page_${displayPage}.png` : `${baseName}.png`,
      filePath: `/uploads/items/${outFileName}`,
      fileSize: pngBuffer.length,
      mimeType: 'image/png',
      pageNumber: displayPage,
    });
  }

  return results;
}
