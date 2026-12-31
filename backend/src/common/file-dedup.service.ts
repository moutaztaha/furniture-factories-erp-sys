import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DEDUP_DIR = path.join(UPLOADS_DIR, '_dedup');

/**
 * File Deduplication Service
 *
 * Stores files by SHA-256 content hash. If the same file is uploaded
 * multiple times (e.g. same company logo on 100 orders), it stores
 * only ONE copy and returns the same path each time.
 *
 * Storage: uploads/_dedup/{first2chars}/{hash}.{ext}
 */
@Injectable()
export class FileDedupService {
  private readonly logger = new Logger(FileDedupService.name);

  constructor() {
    if (!fs.existsSync(DEDUP_DIR)) {
      fs.mkdirSync(DEDUP_DIR, { recursive: true });
    }
  }

  /**
   * Store a file with deduplication.
   * @returns Relative path from uploads/ (e.g. "_dedup/ab/abcdef...789.png")
   */
  storeFile(buffer: Buffer, originalName: string): string {
    const hash = this.computeHash(buffer);
    const ext = path.extname(originalName).toLowerCase() || '.bin';
    const prefix = hash.substring(0, 2);
    const dedupSubDir = path.join(DEDUP_DIR, prefix);
    const fileName = `${hash}${ext}`;
    const fullPath = path.join(dedupSubDir, fileName);
    const relativePath = path.relative(UPLOADS_DIR, fullPath).replace(/\\/g, '/');

    if (fs.existsSync(fullPath)) {
      return relativePath;
    }

    if (!fs.existsSync(dedupSubDir)) {
      fs.mkdirSync(dedupSubDir, { recursive: true });
    }
    fs.writeFileSync(fullPath, buffer);
    this.logger.debug(`Stored: ${originalName} → ${relativePath}`);
    return relativePath;
  }

  /**
   * Store from an existing file path. Does NOT delete the original.
   */
  storeFromPath(filePath: string, originalName?: string): string {
    const buffer = fs.readFileSync(filePath);
    return this.storeFile(buffer, originalName || path.basename(filePath));
  }

  /**
   * Compute SHA-256 hash of content.
   */
  computeHash(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }
}
