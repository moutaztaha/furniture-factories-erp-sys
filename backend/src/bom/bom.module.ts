import { Module } from '@nestjs/common';
import { BomRulesModule } from '../bom-rules/bom-rules.module';
import { BomController } from './bom.controller';
import { BomService } from './bom.service';
import { FormulaInferenceService } from './formula-inference.service';

@Module({
  imports: [BomRulesModule],
  controllers: [BomController],
  providers: [BomService, FormulaInferenceService],
  exports: [BomService, FormulaInferenceService],
})
export class BomModule {}
