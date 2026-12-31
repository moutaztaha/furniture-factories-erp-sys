// ============================================================
// Chat Page - Real-time messaging with attachments & read receipts
// ============================================================

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { io, Socket } from 'socket.io-client';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';
import { useRuntimeSettings } from '../../hooks/useRuntimeSettings';
import { dismissBannerForRoom } from '../../components/UnreadBanner';
import {
  HiOutlineChatAlt2,
  HiOutlinePaperClip,
  HiOutlineBell,
  HiOutlinePlus,
  HiOutlineX,
  HiOutlineCheck,
  HiOutlineCheckCircle,
  HiOutlineArrowLeft,
} from 'react-icons/hi';
import './Chat.css';

const WS_URL = (import.meta as any).env?.VITE_API_URL?.replace('/api/v1', '') || '';

interface ChatRoom {
  id: string;
  name: string;
  isGroup: boolean;
  members: { id: string; name: string; role: string }[];
  lastMessage: { text: string; senderName: string; createdAt: string } | null;
  lastReadAt: string;
  updatedAt: string;
}

interface ChatMsg {
  id: string;
  text: string | null;
  senderId: string;
  sender: { id: string; name: string; role: string };
  createdAt: string;
  orderNumber: string;
  attachments: { id: string; fileName: string; filePath: string; mimeType: string }[];
}

interface AvailableUser {
  id: string;
  name: string;
  role: string;
  email: string;
}

export default function ChatPage() {
  const { user } = useAuthStore();
  const { settings, loaded } = useRuntimeSettings();
  const userId = user?.id || '';

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [memberReads, setMemberReads] = useState<{ userId: string; name: string; lastReadAt: string }[]>([]);
  const [text, setText] = useState('');
  const [orderNumberInput, setOrderNumberInput] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [search, setSearch] = useState('');
  const [msgFilterOrder, setMsgFilterOrder] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [availableUsers, setAvailableUsers] = useState<AvailableUser[]>([]);
  const [nudgeRoom, setNudgeRoom] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<Socket | null>(null);

  // -- Load rooms ----------------------------------
  const loadRooms = useCallback(async () => {
    if (!settings.notifications.chatEnabled) {
      setRooms([]);
      setLoading(false);
      return;
    }

    try {
      const { data } = await api.get('/chat/rooms');
      setRooms(data);
    } catch { /* silent */ }
    setLoading(false);
  }, []);

  useEffect(() => { loadRooms(); }, [loadRooms]);

  // -- WebSocket -----------------------------------
  useEffect(() => {
    if (!loaded || !settings.notifications.chatEnabled) {
      return;
    }

    const token = useAuthStore.getState().accessToken;
    const socket = io(`${WS_URL}/chat`, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      auth: { token },
    });
    socketRef.current = socket;

    socket.on('chat:message', (data: { roomId: string; message: ChatMsg }) => {
      // If message is for active room, add it
      if (activeRoom && data.roomId === activeRoom.id) {
        setMessages(prev => [...prev, data.message]);
        // Auto-mark as read
        api.post(`/chat/rooms/${data.roomId}/read`).catch(() => {});
      }
      // Refresh room list for updated preview & ordering
      loadRooms();
    });

    socket.on('chat:read', (data: { roomId: string; userId: string; readAt: string }) => {
      setMemberReads(prev =>
        prev.map(m => m.userId === data.userId ? { ...m, lastReadAt: data.readAt } : m)
      );
    });

    socket.on('chat:nudge', (data: { roomId: string; fromUserId: string }) => {
      if (data.fromUserId !== userId) {
        setNudgeRoom(data.roomId);
        setTimeout(() => setNudgeRoom(null), 2000);
      }
    });

    socket.on('chat:typing', (data: { roomId: string; userId: string; userName: string }) => {
      if (data.userId !== userId) {
        setTypingUsers(prev => ({ ...prev, [data.userId]: data.userName }));
        // Clear after 3 seconds of no typing
        if (typingTimers.current[data.userId]) clearTimeout(typingTimers.current[data.userId]);
        typingTimers.current[data.userId] = setTimeout(() => {
          setTypingUsers(prev => {
            const next = { ...prev };
            delete next[data.userId];
            return next;
          });
        }, 3000);
      }
    });

    return () => { socket.disconnect(); };
  }, [activeRoom?.id, userId, loadRooms, loaded, settings.notifications.chatEnabled]);

  // -- Load messages for active room ---------------
  useEffect(() => {
    if (!activeRoom) return;
    if (!settings.notifications.chatEnabled) return;
    (async () => {
      try {
        const { data } = await api.get(`/chat/rooms/${activeRoom.id}/messages`);
        setMessages(data.messages || []);
        setMemberReads(data.members || []);
        // Mark as read
        await api.post(`/chat/rooms/${activeRoom.id}/read`);
      } catch {
        toast.error('Failed to load messages');
      }
    })();
  }, [activeRoom?.id, settings.notifications.chatEnabled]);

  // -- Auto scroll ---------------------------------
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // -- Send message --------------------------------
  const handleSend = async () => {
    if (!activeRoom || orderNumberInput.trim() === '') return;
    if (!text.trim() && !file) return;

    try {
      if (file) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('orderNumber', orderNumberInput.trim());
        if (text.trim()) formData.append('text', text.trim());
        await api.post(`/chat/rooms/${activeRoom.id}/upload`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        await api.post(`/chat/rooms/${activeRoom.id}/messages`, { text: text.trim(), orderNumber: orderNumberInput.trim() });
      }
      setText('');
      setFile(null);
    } catch {
      toast.error('Failed to send message');
    }
  };

  // -- Nudge ---------------------------------------
  const handleNudge = async () => {
    if (!activeRoom) return;
    try {
      await api.post(`/chat/rooms/${activeRoom.id}/nudge`);
      toast.success('🔔 Bell sent!');
    } catch {
      toast.error('Failed to send nudge');
    }
  };

  // -- New Chat ------------------------------------
  const openNewChat = async () => {
    if (!settings.notifications.chatEnabled) return;
    try {
      const { data } = await api.get('/chat/users');
      setAvailableUsers(data);
      setShowNewChat(true);
    } catch {
      toast.error('Failed to load users');
    }
  };

  const startChat = async (otherUserId: string) => {
    try {
      const { data } = await api.post('/chat/rooms', { memberIds: [otherUserId] });
      setShowNewChat(false);
      await loadRooms();
      setActiveRoom({
        id: data.id,
        name: data.members?.find((m: any) => m.userId !== userId)?.user?.name || 'Chat',
        isGroup: false,
        members: data.members?.map((m: any) => m.user) || [],
        lastMessage: null,
        lastReadAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch {
      toast.error('Failed to create chat');
    }
  };

  // -- Helpers -------------------------------------
  const timeStr = (d: string) => {
    const dt = new Date(d);
    const now = new Date();
    const diff = now.getTime() - dt.getTime();
    if (diff < 60000) return 'now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
    if (diff < 86400000) return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const initial = (name: string) => name?.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';

  const isRead = (msg: ChatMsg) => {
    return memberReads.some(m =>
      m.userId !== userId && new Date(m.lastReadAt) >= new Date(msg.createdAt)
    );
  };

  const filteredRooms = rooms.filter(r =>
    r.name.toLowerCase().includes(search.toLowerCase())
  );

  const isImage = (mime: string) => mime.startsWith('image/');

  // Optional: Filter the displayed messages by the in-room filter state
  const displayedMessages = useMemo(() => {
    if (!msgFilterOrder.trim()) return messages;
    return messages.filter(m => m.orderNumber?.toUpperCase().includes(msgFilterOrder.trim().toUpperCase()));
  }, [messages, msgFilterOrder]);

  if (loaded && !settings.notifications.chatEnabled) {
    return (
      <div className="chat-page animate-fade-in">
        <div className="chat-empty">
          <HiOutlineChatAlt2 size={64} />
          <h3>Chat is disabled</h3>
          <p className="text-muted">Live chat and chat notifications are currently disabled for this tenant by operations settings.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`chat-page animate-fade-in ${activeRoom ? 'mobile-room-open' : ''}`}>
      {/* -- Left Panel: Room List -------------------- */}
      <div className="chat-sidebar">
        <div className="chat-sidebar-header">
          <h2>💬 Messages</h2>
          <button className="btn btn-primary btn-sm" onClick={openNewChat}>
            <HiOutlinePlus size={16} /> New
          </button>
        </div>

        <div className="chat-search">
          <input placeholder="Search conversations..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        <div className="chat-room-list">
          {loading ? (
            <div className="text-center text-muted" style={{ padding: '2rem' }}>Loading...</div>
          ) : filteredRooms.length === 0 ? (
            <div className="text-center text-muted" style={{ padding: '2rem' }}>
              No conversations yet. Click "New" to start.
            </div>
          ) : (
            filteredRooms.map(room => (
              <div
                key={room.id}
                className={`chat-room-item ${activeRoom?.id === room.id ? 'active' : ''} ${nudgeRoom === room.id ? 'chat-nudge-active' : ''}`}
                onClick={() => setActiveRoom(room)}
              >
                <div className="chat-avatar">{initial(room.name)}</div>
                <div className="chat-room-info">
                  <div className="chat-room-name">{room.name}</div>
                  <div className="chat-room-preview">
                    {room.lastMessage
                      ? `${room.lastMessage.senderName}: ${room.lastMessage.text || '📎 Attachment'}`
                      : 'No messages yet'}
                  </div>
                </div>
                <div className="chat-room-meta">
                  {room.lastMessage && (
                    <div className="chat-room-time">{timeStr(room.lastMessage.createdAt)}</div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* -- Right Panel: Messages -------------------- */}
      {activeRoom ? (
        <div className={`chat-main ${nudgeRoom === activeRoom.id ? 'chat-nudge-active' : ''}`}>
          <div className="chat-main-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button 
                className="btn btn-ghost btn-sm mobile-back-btn" 
                onClick={() => setActiveRoom(null)}
              >
                <HiOutlineArrowLeft size={20} />
              </button>
              <div>
                <h3>{activeRoom.name}</h3>
                <div className="text-xs text-muted">
                  {activeRoom.members.map(m => m.name).join(', ')}
                </div>
              </div>
            </div>
            <div className="chat-header-actions" style={{ display: 'flex', gap: '10px' }}>
              <input
                type="text"
                placeholder="Filter By Order #"
                className="form-control form-control-sm"
                style={{ maxWidth: '150px' }}
                value={msgFilterOrder}
                onChange={e => setMsgFilterOrder(e.target.value)}
              />
              <button className="btn btn-warning btn-sm" onClick={handleNudge} title="Ring bell - nudge user">
                <HiOutlineBell size={16} />
              </button>
            </div>
          </div>

          <div className="chat-messages">
            {displayedMessages.map(msg => {
              const isSent = msg.senderId === userId;
              return (
                <div key={msg.id} className={`chat-msg ${isSent ? 'sent' : 'received'}`}>
                  {!isSent && <div className="chat-msg-sender">{msg.sender.name}</div>}
                  <div className="chat-msg-bubble">
                    {msg.orderNumber && (
                      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--primary)', marginBottom: 4 }}>
                        Ord #: {msg.orderNumber}
                      </div>
                    )}
                    {msg.text}
                    {msg.attachments?.map(att => (
                      <div key={att.id} className="chat-msg-attachment">
                        {isImage(att.mimeType) ? (
                          <a href={att.filePath} target="_blank" rel="noopener">
                            <img src={att.filePath} alt={att.fileName} />
                          </a>
                        ) : (
                          <a href={att.filePath} target="_blank" rel="noopener">
                            📎 {att.fileName}
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="chat-msg-time">
                    {timeStr(msg.createdAt)}
                    {isSent && (
                      <span className="chat-msg-read" style={{ marginLeft: 6 }}>
                        {isRead(msg) ? (
                          <><HiOutlineCheckCircle size={10} style={{ color: 'var(--success)' }} /> Read</>
                        ) : (
                          <><HiOutlineCheck size={10} /> Sent</>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
            {/* Typing indicator */}
            {activeRoom && Object.keys(typingUsers).length > 0 && (
              <div className="chat-typing-indicator">
                <span className="typing-dots"><span>.</span><span>.</span><span>.</span></span>
                {Object.values(typingUsers).join(', ')} typing
              </div>
            )}
          </div>

          <div className="chat-input-bar">
            {/* Context Order Bar Input */}
            <div style={{ padding: '0 8px', minWidth: '120px' }}>
              <input
                type="text"
                required
                placeholder="Order # *"
                className="form-control form-control-sm"
                style={{ fontWeight: 600, color: 'var(--primary)', border: '1px solid var(--border-color)' }}
                value={orderNumberInput}
                onChange={e => setOrderNumberInput(e.target.value)}
              />
            </div>
            
            <label className="chat-file-label" title="Attach file">
              <HiOutlinePaperClip size={20} color="var(--text-muted)" />
              <input
                ref={fileInputRef}
                type="file"
                onChange={e => setFile(e.target.files?.[0] || null)}
              />
            </label>
            {file && (
              <div className="chat-file-preview">
                📎 {file.name}
                <HiOutlineX size={14} style={{ cursor: 'pointer' }} onClick={() => setFile(null)} />
              </div>
            )}
            <input
              type="text"
              placeholder="Type a message..."
              value={text}
              onChange={e => {
                setText(e.target.value);
                // Emit typing event (debounced by server)
                if (activeRoom && socketRef.current) {
                  socketRef.current.emit('chat:typing', {
                    roomId: activeRoom.id,
                    userId,
                    userName: user?.name || 'User',
                  });
                }
              }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            />
            <button 
              className="btn btn-primary btn-sm" 
              onClick={handleSend} 
              disabled={(!text.trim() && !file) || !orderNumberInput.trim()}
              title={!orderNumberInput.trim() ? "Order # is required" : ""}
            >
              Send
            </button>
          </div>
        </div>
      ) : (
        <div className="chat-empty">
          <HiOutlineChatAlt2 size={64} />
          <h3>Select a conversation</h3>
          <p className="text-muted">Choose a chat from the sidebar or start a new one</p>
        </div>
      )}

      {/* -- New Chat Modal --------------------------- */}
      {showNewChat && (
        <div className="chat-new-modal-overlay" onClick={() => setShowNewChat(false)}>
          <div className="chat-new-modal" onClick={e => e.stopPropagation()}>
            <h3>New Conversation</h3>
            <p className="text-muted text-sm">Select a user to start chatting:</p>
            {availableUsers.map(u => (
              <div key={u.id} className="chat-user-option" onClick={() => startChat(u.id)}>
                <div className="chat-avatar" style={{ width: 32, height: 32, fontSize: '0.75rem' }}>
                  {initial(u.name)}
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{u.name}</div>
                  <div className="chat-user-role">{u.role}</div>
                </div>
              </div>
            ))}
            {availableUsers.length === 0 && (
              <div className="text-muted text-center" style={{ padding: '1rem' }}>No other users available</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
