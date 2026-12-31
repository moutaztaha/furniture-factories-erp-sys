// ============================================================
// useSocket - Real-time WebSocket hook for production tracking
// ============================================================

import { useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import toast from 'react-hot-toast';
import { useAuthStore } from '../store/authStore';
import api from '../api/client';
import {
  ChatMessageEvent,
  ChatNudgeEvent,
  TrackingAlertEvent,
  TrackingAmendmentEvent,
  TrackingOrderCompletedEvent,
  TrackingStepCompletedEvent,
  TrackingStepEvent,
  TrackingStepUpdateEvent,
} from '@pms/shared';
import { useRuntimeSettingsStore } from '../store/runtimeSettingsStore';
import { playRingtone, playMessageChime } from '../utils/ringtone';
import {
  flashTabTitle, vibrateMessage, vibrateNudge,
  showOSNotification, requestNotificationPermission,
} from '../utils/notifications';

import { pushBannerMessage } from '../components/UnreadBanner';
import { pushAmendmentAlert } from '../components/AmendmentBanner/AmendmentBanner';

// Prefer an explicit websocket URL, then derive from the API URL, then fall back
// to the current origin so local proxying works without noisy failed handshakes.
const env = (import.meta as any).env || {};
const WS_URL =
  env.VITE_WS_URL ||
  env.VITE_API_URL?.replace('/api/v1', '') ||
  window.location.origin;

type EventHandler = (data: any) => void;

export function useSocket(options?: {
  onStepUpdate?: EventHandler;
  onStepStarted?: EventHandler;
  onStepCompleted?: EventHandler;
  onOrderCompleted?: EventHandler;
  onNewAlert?: EventHandler;
  onChatMessage?: EventHandler;
  showToasts?: boolean;
}) {
  const socketRef = useRef<Socket | null>(null);
  const chatSocketRef = useRef<Socket | null>(null);
  const chatRoomIdsRef = useRef<Set<string>>(new Set());
  const { user } = useAuthStore();
  const runtimeSettings = useRuntimeSettingsStore((state) => state.settings);
  const runtimeLoaded = useRuntimeSettingsStore((state) => state.loaded);
  const {
    onStepUpdate,
    // ... we don't need to destructure everything here if we just use a ref for options
  } = options || {};

  const callbacksRef = useRef(options || {});
  
  // Keep the ref always updated with the latest callbacks without causing re-renders
  useEffect(() => {
    callbacksRef.current = options || {};
  });

  useEffect(() => {
    let cancelled = false;

    if (!user?.id) {
      chatRoomIdsRef.current = new Set();
      return;
    }

    api.get('/chat/rooms')
      .then((response) => {
        if (cancelled) return;
        const roomIds = new Set<string>(
          (response.data || []).map((room: { id: string }) => room.id).filter(Boolean),
        );
        chatRoomIdsRef.current = roomIds;
      })
      .catch(() => {
        if (!cancelled) {
          chatRoomIdsRef.current = new Set();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    const token = useAuthStore.getState().accessToken;

    if (!user?.id || !token || !runtimeLoaded) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      chatSocketRef.current?.disconnect();
      chatSocketRef.current = null;
      return;
    }

    // 1. Tracking Socket
    const socket = io(`${WS_URL}/tracking`, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
      auth: { token },
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[WS] Connected to tracking');
      // Request notification permission on first connect
      requestNotificationPermission();
    });

    socket.on('step:update', (data: TrackingStepUpdateEvent) => {
      callbacksRef.current.onStepUpdate?.(data);
      const showToasts = callbacksRef.current.showToasts ?? true;
      if (showToasts && data.productName) {
        toast(`📋 ${data.productName} - ${data.stepName}: ${data.type}`, { duration: 3000 });
      }
    });

    socket.on('step:started', (data: TrackingStepEvent) => {
      callbacksRef.current.onStepStarted?.(data);
      const showToasts = callbacksRef.current.showToasts ?? true;
      if (showToasts && data.productName) {
        toast(`▶ ${data.productName} - ${data.stepName} started`, { duration: 3000, icon: '🔧' });
      }
    });

    socket.on('step:completed', (data: TrackingStepCompletedEvent) => {
      callbacksRef.current.onStepCompleted?.(data);
      const showToasts = callbacksRef.current.showToasts ?? true;
      if (showToasts && data.productName) {
        toast.success(`✓ ${data.productName} - ${data.stepName} completed`, { duration: 3000 });
      }
    });

    socket.on('order:completed', (data: TrackingOrderCompletedEvent) => {
      callbacksRef.current.onOrderCompleted?.(data);
      const showToasts = callbacksRef.current.showToasts ?? true;
      if (showToasts) {
        toast.success(`🎉 Order ${data.orderNumber} completed!`, { duration: 5000 });
      }
    });

    socket.on('alert:new', (data: TrackingAlertEvent) => {
      // Filter out alerts meant for other departments
      const currentUser = useAuthStore.getState().user;
      if (
        data.departmentId &&
        currentUser &&
        ['SUPERVISOR', 'OPERATOR'].includes(currentUser.role) &&
        currentUser.departmentId &&
        currentUser.departmentId !== data.departmentId
      ) {
        return; // Silently ignore without ringing the bell
      }

      if (!runtimeSettings.notifications.alertBroadcastEnabled) {
        return;
      }

      callbacksRef.current.onNewAlert?.(data);
      const showToasts = callbacksRef.current.showToasts ?? true;
      if (showToasts && data.title) {
        flashTabTitle('🔔 New Alert!', 1);
        vibrateMessage();
        showOSNotification(`🔔 ${data.title}`, {
          body: data.message || '',
          tag: 'alert-new',
        });
        toast(
          `🔔 ${data.title}\n${data.message || ''}`,
          { duration: 6000, icon: '🔔', style: { cursor: 'pointer' } },
        );
      }
    });

    socket.on('disconnect', () => {
      console.log('[WS] Disconnected from tracking');
    });

    // ── Amendment alerts — loud department-level warnings ────
    socket.on('amendment:alert', (data: TrackingAmendmentEvent) => {
      const currentUser = useAuthStore.getState().user;
      // Show to everyone (managers need to see all, dept users filter by departmentId)
      const isAffectedDept = !currentUser?.departmentId ||
        data.affectedDepartmentIds.includes(currentUser.departmentId) ||
        ['ADMIN', 'PRODUCTION_MANAGER'].includes(currentUser?.role || '');
      if (!isAffectedDept) return;

      // Push to the global AmendmentBanner overlay
      pushAmendmentAlert(data);

      // Play loud alert
      playRingtone(3, 1.0);
      vibrateNudge();
      flashTabTitle('⚠️ ORDER AMENDMENT!', 2);
      showOSNotification(`⚠️ Amendment: ${data.orderNumber}`, {
        body: `${data.changes.length} change(s) — Impact: ${data.severity}`,
        tag: `amendment-${data.amendmentId}`,
      });
    });

    // 2. Chat Socket (Global Notifications)
    let chatSocket: Socket | null = null;

    // ── AI Log events — dispatch to window for Import page live viewer ──
    socket.on('ai:log', (data: any) => {
      window.dispatchEvent(new CustomEvent('pms:ai-log', { detail: data }));
    });

    if (runtimeSettings.notifications.chatEnabled) {
      chatSocket = io(`${WS_URL}/chat`, {
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
        reconnectionDelay: 2000,
        auth: { token },
      });
      chatSocketRef.current = chatSocket;

      chatSocket.on('chat:message', (data: ChatMessageEvent<any>) => {
        if (!chatRoomIdsRef.current.has(data.roomId)) {
          return;
        }

        callbacksRef.current.onChatMessage?.(data);
        const showToasts = callbacksRef.current.showToasts ?? true;
        if (showToasts && user && data.message.senderId !== user.id) {
          const senderName = data.message.sender?.name || 'User';
          const msgText = data.message.text || '📎 Attachment';
          playMessageChime(0.7);
          vibrateMessage();
          flashTabTitle(`💬 ${senderName}`, 1);
          showOSNotification(`💬 ${senderName}`, {
            body: msgText,
            tag: `chat-${data.roomId}`,
            onClick: () => { window.location.hash = ''; window.location.pathname = '/chat'; },
          });
          pushBannerMessage(data.roomId, senderName, msgText);
          toast(`💬 ${senderName}: ${msgText}`, {
            duration: 6000,
            position: 'top-right'
          });
        }
      });

      chatSocket.on('chat:nudge', (data: ChatNudgeEvent) => {
        if (!chatRoomIdsRef.current.has(data.roomId)) {
          return;
        }

        const showToasts = callbacksRef.current.showToasts ?? true;
        if (showToasts && user && data.fromUserId !== user.id) {
          playRingtone(4, 0.9);
          vibrateNudge();
          flashTabTitle('🔔 RING RING!', 1);
          showOSNotification('🔔 Ring Ring!', {
            body: 'Someone needs your attention!',
            tag: `nudge-${data.roomId}`,
            onClick: () => { window.location.hash = ''; window.location.pathname = '/chat'; },
          });
          toast(`🔔 Someone is calling for your attention!`, {
            duration: 8000,
            icon: '🔔',
            position: 'top-right'
          });
        }
      });
    } else {
      chatSocketRef.current = null;
    }

    return () => {
      socket.disconnect();
      socketRef.current = null;
      chatSocket?.disconnect();
      chatSocketRef.current = null;
    };
  }, [
    user?.id,
    runtimeSettings.notifications.chatEnabled,
    runtimeSettings.notifications.alertBroadcastEnabled,
    runtimeLoaded,
  ]);

  const emit = useCallback((event: string, data: any) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { socket: socketRef, emit };
}
