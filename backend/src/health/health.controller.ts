import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Basic application and database health status' })
  async getHealth() {
    try {
      return await this.healthService.getStatus();
    } catch (error: any) {
      return {
        status: 'degraded',
        timestamp: new Date().toISOString(),
        message: 'Health check degraded',
        detail: error?.message || 'Unknown error',
        services: {
          api: 'up',
          database: 'down',
        },
      };
    }
  }
}
