import { create } from 'zustand';
import api from '../api/client';
import { useAuthStore } from './authStore';

export const DEFAULT_DELAY_REASONS = [
  'تأخر توريد المواد الخام',
  'أعطال وصيانة ماكينات',
  'تعديل مواصفات أو تصميم من العميل',
  'ضغط وجدولة خطوط الإنتاج',
  'تأخر اعتمادات العينات',
];

export interface RuntimeSettings {
  operations: {
    acknowledgements: {
      firstStepRequired: boolean;
      woodRouteRequiresEveryStep: boolean;
      nonWoodIntermediateAutoAcknowledge: boolean;
    };
    delayReasons?: string[];
  };
  notifications: {
    pushEnabled: boolean;
    chatEnabled: boolean;
    alertBroadcastEnabled: boolean;
  };
  regional: {
    currency: string;
  };
}

const DEFAULT_RUNTIME_SETTINGS: RuntimeSettings = {
  operations: {
    acknowledgements: {
      firstStepRequired: true,
      woodRouteRequiresEveryStep: true,
      nonWoodIntermediateAutoAcknowledge: true,
    },
    delayReasons: DEFAULT_DELAY_REASONS,
  },
  notifications: {
    pushEnabled: true,
    chatEnabled: true,
    alertBroadcastEnabled: true,
  },
  regional: {
    currency: 'SAR',
  },
};

interface RuntimeSettingsState {
  settings: RuntimeSettings;
  loaded: boolean;
  loading: boolean;
  fetchSettings: () => Promise<void>;
  reset: () => void;
}

export const useRuntimeSettingsStore = create<RuntimeSettingsState>((set, get) => ({
  settings: DEFAULT_RUNTIME_SETTINGS,
  loaded: false,
  loading: false,

  fetchSettings: async () => {
    if (!useAuthStore.getState().isAuthenticated) {
      set({ settings: DEFAULT_RUNTIME_SETTINGS, loaded: false, loading: false });
      return;
    }

    if (get().loading) {
      return;
    }

    set({ loading: true });
    try {
      const { data } = await api.get('/settings/runtime');
      set({ settings: data, loaded: true, loading: false });
    } catch {
      set({ settings: DEFAULT_RUNTIME_SETTINGS, loaded: false, loading: false });
    }
  },

  reset: () => {
    set({ settings: DEFAULT_RUNTIME_SETTINGS, loaded: false, loading: false });
  },
}));
