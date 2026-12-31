import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SequenceService } from './sequence.service';
import { FileDedupService } from './file-dedup.service';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [SequenceService, FileDedupService],
  exports: [SequenceService, FileDedupService],
})
export class CommonModule {}
