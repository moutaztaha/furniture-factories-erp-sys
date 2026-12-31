import { Module } from '@nestjs/common';
import { BomRulesController } from './bom-rules.controller';
import { BomRulesService } from './bom-rules.service';
import { BomRuleEngineService } from './bom-rule-engine.service';
import { LaborRatesController } from './labor-rates.controller';
import { LaborRatesService } from './labor-rates.service';
import { SheetFitCheckerService } from './sheet-fit-checker.service';
import { ThicknessSubstituterService } from './thickness-substituter.service';

@Module({
  controllers: [BomRulesController, LaborRatesController],
  providers: [BomRulesService, BomRuleEngineService, LaborRatesService, SheetFitCheckerService, ThicknessSubstituterService],
  exports: [BomRulesService, BomRuleEngineService, LaborRatesService, SheetFitCheckerService, ThicknessSubstituterService],
})
export class BomRulesModule {}
