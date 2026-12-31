// ============================================================
// UnreadBanner - Sticky notification banner for new messages
// ============================================================

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import './UnreadBanner.css';

interface BannerItem {
  id: string;
  senderName: string;
  text: string;
  roomId: string;
  timestamp: number;
}

// Global store for banner messages (shared across renders)
let bannerItems: BannerItem[] = [];
let listeners: Set<(items: BannerItem[]) => void> = new Set();

function notify() {
  listeners.forEach(fn => fn([...bannerItems]));
}

export function pushBannerMessage(roomId: string, senderName: string, text: string) {
  const item: BannerItem = {
    id: `${roomId}-${Date.now()}`,
    senderName,
    text: text || '📎 Attachment',
    roomId,
    timestamp: Date.now(),
  };
  bannerItems = [item, ...bannerItems.filter(b => b.roomId !== roomId)].slice(0, 5);
  notify();
}

export function dismissBanner(id?: string) {
  if (id) {
    bannerItems = bannerItems.filter(b => b.id !== id);
  } else {
    bannerItems = [];
  }
  notify();
}

export function dismissBannerForRoom(roomId: string) {
  bannerItems = bannerItems.filter(b => b.roomId !== roomId);
  notify();
}

export default function UnreadBanner() {
  const [items, setItems] = useState<BannerItem[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    listeners.add(setItems);
    setItems([...bannerItems]);
    return () => { listeners.delete(setItems); };
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="unread-banner">
      {items.map(item => (
        <div key={item.id} className="unread-banner-item" onClick={() => {
          navigate('/chat');
          dismissBanner(item.id);
        }}>
          <div className="unread-banner-content">
            <span className="unread-banner-sender">💬 {item.senderName}</span>
            <span className="unread-banner-text">{item.text}</span>
          </div>
          <button
            className="unread-banner-close"
            onClick={(e) => { e.stopPropagation(); dismissBanner(item.id); }}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
