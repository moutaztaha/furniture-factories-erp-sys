import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SuggestionsService } from './suggestions.service';

@ApiTags('Suggestions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('suggestions')
export class SuggestionsController {
  constructor(private readonly suggestionsService: SuggestionsService) {}

  @Get()
  @ApiOperation({ summary: 'Search autocomplete suggestions' })
  async search(
    @CurrentUser('tenantId') tenantId: string,
    @Query('type') type: string,
    @Query('q') q: string,
  ) {
    if (!type || !q) return [];
    const results = await this.suggestionsService.search(tenantId, type, q);
    return results.map(r => r.value);
  }
}
