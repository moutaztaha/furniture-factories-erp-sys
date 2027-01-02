import { BadRequestException, Injectable } from '@nestjs/common';
import {
  CncExportFormat,
  CncExportOptions,
  CncExportResult,
  CncFormatMeta,
  CncPostProcessor,
  CncSheetJob,
} from './types';
import { DxfPostProcessor } from './dxf.processor';
import { GcodePostProcessor } from './gcode.processor';
import { BiesseCixPostProcessor } from './biesse-cix.processor';
import { HomagMprPostProcessor } from './homag-mpr.processor';
import { ScmXcsPostProcessor, ScmXxlPostProcessor } from './scm-xxl.processor';
import { PtxBeamSawPostProcessor, SawListPostProcessor } from './beam-saw.processor';

@Injectable()
export class CncPostProcessorRegistry {
  private readonly processors: Map<CncExportFormat, CncPostProcessor>;

  constructor() {
    const list: CncPostProcessor[] = [
      new DxfPostProcessor(),
      new GcodePostProcessor(),
      new BiesseCixPostProcessor(),
      new HomagMprPostProcessor(),
      new ScmXxlPostProcessor(),
      new ScmXcsPostProcessor(),
      new PtxBeamSawPostProcessor(),
      new SawListPostProcessor(),
    ];
    this.processors = new Map(list.map((p) => [p.meta.format, p]));
  }

  listFormats(): CncFormatMeta[] {
    return Array.from(this.processors.values()).map((p) => p.meta);
  }

  getProcessor(format: string): CncPostProcessor {
    const key = (format || '').toLowerCase() as CncExportFormat;
    const processor = this.processors.get(key);
    if (!processor) {
      const supported = Array.from(this.processors.keys()).join(', ');
      throw new BadRequestException(
        `Unsupported CNC export format "${format}". Supported formats: ${supported}`,
      );
    }
    return processor;
  }

  exportSheets(
    format: string,
    sheets: CncSheetJob[],
    baseName: string,
    options?: CncExportOptions,
  ): CncExportResult {
    const processor = this.getProcessor(format);
    const content = processor.export(sheets, options);
    const safeName = (baseName || 'cutting-export').replace(/[^A-Za-z0-9_-]/g, '_');
    return {
      format: processor.meta.format,
      filename: `${safeName}.${processor.meta.extension}`,
      mimeType: processor.meta.mimeType,
      content,
    };
  }
}
