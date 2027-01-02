import { Module } from '@nestjs/common';
import { BomModule } from '../bom/bom.module';
import { CuttingController } from './cutting.controller';
import { CuttingService } from './cutting.service';
import { CncPostProcessorRegistry } from './post-processors/post-processor.registry';

@Module({
  imports: [BomModule],
  controllers: [CuttingController],
  providers: [CuttingService, CncPostProcessorRegistry],
  exports: [CuttingService, CncPostProcessorRegistry],
})
export class CuttingModule {}
