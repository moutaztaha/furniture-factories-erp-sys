import { Module } from '@nestjs/common';
import { BomModule } from '../../bom/bom.module';
import { PolyBoardController } from './polyboard.controller';
import { PolyBoardService } from './polyboard.service';
import { PolyBoardParser } from './polyboard.parser';
import { PolyBoardMatcher } from './polyboard.matcher';

@Module({
  imports: [BomModule],
  controllers: [PolyBoardController],
  providers: [PolyBoardService, PolyBoardParser, PolyBoardMatcher],
  exports: [PolyBoardService],
})
export class PolyBoardModule {}
