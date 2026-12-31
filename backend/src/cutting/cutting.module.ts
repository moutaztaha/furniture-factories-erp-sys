import { Module } from '@nestjs/common';
import { BomModule } from '../bom/bom.module';
import { CuttingController } from './cutting.controller';
import { CuttingService } from './cutting.service';

@Module({
  imports: [BomModule],
  controllers: [CuttingController],
  providers: [CuttingService],
  exports: [CuttingService],
})
export class CuttingModule {}
