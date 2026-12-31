import { Module } from '@nestjs/common';
import { ProductConfigController } from './product-config.controller';
import { ProductConfigService } from './product-config.service';

@Module({
  controllers: [ProductConfigController],
  providers: [ProductConfigService],
  exports: [ProductConfigService],
})
export class ProductConfigModule {}
