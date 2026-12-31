import { useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useRuntimeSettingsStore } from '../store/runtimeSettingsStore';

export function useRuntimeSettings() {
  const { isAuthenticated } = useAuthStore();
  const { settings, loaded, loading, fetchSettings, reset } = useRuntimeSettingsStore();

  useEffect(() => {
    if (isAuthenticated) {
      fetchSettings();
    } else {
      reset();
    }
  }, [isAuthenticated, fetchSettings, reset]);

  return { settings, loaded, loading, refreshSettings: fetchSettings };
}
