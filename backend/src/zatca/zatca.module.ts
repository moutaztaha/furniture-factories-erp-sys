import { Module } from '@nestjs/common';
import { ZatcaController } from './zatca.controller';
import { ZatcaService } from './zatca.service';
import { ZatcaXmlService } from './zatca-xml.service';
import { ZatcaQrService } from './zatca-qr.service';
import { FatooritySdkService } from './fatoority-sdk.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ZatcaController],
  providers: [ZatcaService, ZatcaXmlService, ZatcaQrService, FatooritySdkService],
  exports: [ZatcaService, FatooritySdkService],
})
export class ZatcaModule {}
