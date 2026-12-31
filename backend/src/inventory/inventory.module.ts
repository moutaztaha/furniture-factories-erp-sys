import { Module, forwardRef } from '@nestjs/common';
import { BomModule } from '../bom/bom.module';
import { AccountingModule } from '../accounting/accounting.module';
import { PaymentsModule } from '../payments/payments.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { QuickReceiptService } from './quick-receipt.service';

@Module({
  imports: [BomModule, AccountingModule, forwardRef(() => PaymentsModule)],
  controllers: [InventoryController],
  providers: [InventoryService, QuickReceiptService],
  exports: [InventoryService],
})
export class InventoryModule {}
