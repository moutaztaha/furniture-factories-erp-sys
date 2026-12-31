import { useAuthStore } from '../store/authStore';

export function usePermissions() {
  const { user } = useAuthStore();

  const hasPermission = (permission: string) => {
    // Failsafe if user is not logged in
    if (!user) return false;
    
    // Admins and Production Managers implicitly have all powers for safety
    if (['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role)) return true;
    
    // Check specific granular array
    const perms = user.permissions || [];
    return perms.includes(permission);
  };

  const hasAnyPermission = (permissions: string[]) => {
    if (!user) return false;
    if (['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role)) return true;
    
    const perms = user.permissions || [];
    return permissions.some(p => perms.includes(p));
  };

  return { hasPermission, hasAnyPermission, user };
}
