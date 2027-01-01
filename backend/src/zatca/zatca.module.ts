import { Module } from '@nestjs/common';
import { ZatcaController } from './zatca.controller';
import { ZatcaService } from './zatca.service';
import { FatooritySdkService } from './fatoority-sdk.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [PrismaModule, SettingsModule],
  controllers: [ZatcaController],
  providers: [ZatcaService, FatooritySdkService],
  exports: [ZatcaService, FatooritySdkService],
})
export class ZatcaModule {}
