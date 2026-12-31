import { Module, forwardRef } from '@nestjs/common';
import { BomRulesModule } from '../bom-rules/bom-rules.module';
import { CuttingModule } from '../cutting/cutting.module';
import { FinancialsModule } from '../financials/financials.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ProductConfigModule } from '../product-config/product-config.module';
import { SettingsModule } from '../settings/settings.module';
import { PreCalculatedOrdersController } from './precalculated-orders.controller';
import { PreCalculatedOrdersService } from './precalculated-orders.service';
import { QuotePdfService } from './quote-pdf.service';

@Module({
  imports: [ProductConfigModule, CuttingModule, BomRulesModule, InventoryModule, FinancialsModule, SettingsModule],
  controllers: [PreCalculatedOrdersController],
  providers: [PreCalculatedOrdersService, QuotePdfService],
})
export class PreCalculatedOrdersModule {}
