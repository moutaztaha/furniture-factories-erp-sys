import { Module } from '@nestjs/common';
import { ImportController } from './import.controller';
import { ImportAiService } from './import-ai.service';
import { ImportPipelineService } from './import-pipeline.service';
import { TranslationService } from './translation.service';
import { SuggestionsModule } from '../suggestions/suggestions.module';
import { TrackingModule } from '../tracking/tracking.module';

@Module({
  imports: [SuggestionsModule, TrackingModule],
  controllers: [ImportController],
  providers: [ImportAiService, ImportPipelineService, TranslationService],
  exports: [ImportPipelineService, ImportAiService],
})
export class ImportModule {}
