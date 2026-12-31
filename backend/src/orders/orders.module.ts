import { Module } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { OrdersController } from './orders.controller';

import { TrackingModule } from '../tracking/tracking.module';
import { AlertsModule } from '../alerts/alerts.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { SuggestionsModule } from '../suggestions/suggestions.module';
import { InventoryModule } from '../inventory/inventory.module';
import { AccountingModule } from '../accounting/accounting.module';

@Module({
  imports: [TrackingModule, AlertsModule, WorkflowsModule, SuggestionsModule, InventoryModule, AccountingModule],
  providers: [OrdersService],
  controllers: [OrdersController],
  exports: [OrdersService],
})
export class OrdersModule {}
