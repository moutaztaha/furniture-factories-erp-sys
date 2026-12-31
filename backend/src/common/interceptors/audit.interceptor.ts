// ============================================================
// Audit Interceptor - logs all mutations to AuditLog table
// ============================================================

import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(private prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const method = request.method;

    // Only audit mutations
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return next.handle();
    }

    const user = request.user;
    const url = request.url;
    const body = request.body;

    // Determine action from HTTP method
    let action: string;
    switch (method) {
      case 'POST':
        action = 'CREATE';
        break;
      case 'PUT':
      case 'PATCH':
        action = 'UPDATE';
        break;
      case 'DELETE':
        action = 'DELETE';
        break;
      default:
        action = 'UPDATE';
    }

    // Extract entity from URL path
    const pathParts = url.replace(/^\/api\/v1\//, '').split('/');
    const entity = pathParts[0] || 'unknown';
    const entityId = pathParts[1] || null;

    return next.handle().pipe(
      tap(async (responseData) => {
        try {
          await this.prisma.auditLog.create({
            data: {
              tenantId: user?.tenantId || 'default-tenant',
              userId: user?.sub || null,
              action: action as any,
              entity,
              entityId: responseData?.id || entityId,
              newValue: body || null,
              ipAddress: request.ip || request.connection?.remoteAddress,
            },
          });
        } catch (error) {
          // Don't fail the request if audit logging fails
          this.logger.error('Audit log error', error instanceof Error ? error.stack : undefined);
        }
      }),
    );
  }
}
