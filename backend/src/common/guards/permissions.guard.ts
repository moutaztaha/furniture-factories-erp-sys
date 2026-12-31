import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user) {
      throw new ForbiddenException('No user found in request');
    }

    // Admins and Managers bypass all granular permission checks
    if (user.role === 'ADMIN' || user.role === 'PRODUCTION_MANAGER') return true;

    // Check if user has ANY of the required permissions (OR logic)
    const userPermissions: string[] = user.permissions || [];
    const hasPermission = requiredPermissions.some((perm) => userPermissions.includes(perm));
    
    if (!hasPermission) {
      throw new ForbiddenException(
        `Access denied. You lack the necessary granular permissions: ${requiredPermissions.join(', ')}`,
      );
    }

    return true;
  }
}
