// ============================================================
// API Client - Axios instance with JWT, retry, and offline queue
// ============================================================

import axios, { AxiosError } from 'axios';
import { useAuthStore } from '../store/authStore';
import { enqueue, replayQueue, getQueueSize } from '../utils/offlineQueue';

const MAX_RETRIES = 2;
const RETRY_DELAY = 1000; // ms

const api = axios.create({
  baseURL: '/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

// Request interceptor - attach JWT
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor - handle 401 + refresh + retry + offline queue
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as any;
    if (!originalRequest) return Promise.reject(error);

    // ── 401 Refresh ──────────────────────────────────────
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      const refreshToken = useAuthStore.getState().refreshToken;
      if (refreshToken) {
        try {
          const { data } = await axios.post('/api/v1/auth/refresh', { refreshToken });
          useAuthStore.getState().setTokens(data.accessToken, data.refreshToken);
          originalRequest.headers.Authorization = `Bearer ${data.accessToken}`;
          return api(originalRequest);
        } catch {
          useAuthStore.getState().logout();
          window.location.href = '/login';
        }
      } else {
        useAuthStore.getState().logout();
        window.location.href = '/login';
      }
      return Promise.reject(error);
    }

    // ── Retry on 5xx or network error ────────────────────
    const retryCount = originalRequest._retryCount || 0;
    const isRetryable = !error.response || (error.response.status >= 500 && error.response.status < 600);
    const isMutation = ['post', 'patch', 'put', 'delete'].includes(originalRequest.method?.toLowerCase());

    if (isRetryable && retryCount < MAX_RETRIES && !originalRequest._noRetry) {
      originalRequest._retryCount = retryCount + 1;
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY * (retryCount + 1)));
      return api(originalRequest);
    }

    // ── Offline queue for mutations ──────────────────────
    if (!navigator.onLine && isMutation && !originalRequest._skipQueue) {
      try {
        await enqueue({
          method: originalRequest.method,
          url: originalRequest.url,
          data: originalRequest.data ? JSON.parse(originalRequest.data) : undefined,
          headers: { Authorization: originalRequest.headers?.Authorization },
        });
        // Return a synthetic response so the UI doesn't crash
        return {
          data: { _queued: true, message: 'Saved offline — will sync when back online' },
          status: 202,
          statusText: 'Queued',
          headers: {},
          config: originalRequest,
        };
      } catch {
        // Queue failed — reject normally
      }
    }

    return Promise.reject(error);
  },
);

// ── Online event: replay queued mutations ────────────────────
if (typeof window !== 'undefined') {
  window.addEventListener('online', async () => {
    const size = await getQueueSize();
    if (size === 0) return;

    const { replayed, failed } = await replayQueue(async (mutation) => {
      try {
        await api({
          method: mutation.method as any,
          url: mutation.url,
          data: mutation.data,
          headers: mutation.headers,
          _skipQueue: true,
          _noRetry: true,
        } as any);
        return true;
      } catch {
        return false;
      }
    });

    if (replayed > 0) {
      // Dispatch a custom event so UI can show a toast
      window.dispatchEvent(new CustomEvent('pms:queue-replayed', { detail: { replayed, failed } }));
    }
  });
}

export default api;
