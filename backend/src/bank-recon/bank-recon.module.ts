import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { BankReconController } from './bank-recon.controller';
import { BankReconService } from './bank-recon.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule, MulterModule.register({ limits: { fileSize: 10 * 1024 * 1024 } })],
  controllers: [BankReconController],
  providers: [BankReconService],
  exports: [BankReconService],
})
export class BankReconModule {}
