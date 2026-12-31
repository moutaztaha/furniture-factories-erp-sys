import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

interface ConfirmModalProps {
  open: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open, title, message, confirmLabel, cancelLabel, variant = 'warning', onConfirm, onCancel,
}: ConfirmModalProps) {
  const { t } = useTranslation();
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onCancel]);

  if (!open) return null;

  const colors = {
    danger: { bg: 'rgba(255,107,107,0.15)', border: '#ff6b6b', btn: '#ff6b6b' },
    warning: { bg: 'rgba(255,212,59,0.15)', border: '#ffd43b', btn: '#f59e0b' },
    info: { bg: 'rgba(99,102,241,0.15)', border: '#6366f1', btn: '#6366f1' },
  }[variant];

  return (
    <div
      ref={overlayRef}
      onClick={(e) => { if (e.target === overlayRef.current) onCancel(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(2px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '20px',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div style={{
        background: 'var(--card-bg, #1e1e2e)', borderRadius: '12px',
        border: `1px solid ${colors.border}33`, padding: '24px',
        maxWidth: '420px', width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
      }}>
        {title && (
          <h3 id="confirm-modal-title" style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 700 }}>
            {title}
          </h3>
        )}
        <p style={{ margin: '0 0 20px', fontSize: '0.9rem', lineHeight: 1.5, color: 'var(--text-secondary, #aaa)' }}>
          {message}
        </p>
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button
            className="btn btn-outline"
            onClick={onCancel}
            style={{ minWidth: '80px' }}
          >
            {cancelLabel || t('common.cancel')}
          </button>
          <button
            className="btn"
            onClick={onConfirm}
            style={{ minWidth: '80px', background: colors.btn, color: '#fff', border: 'none' }}
          >
            {confirmLabel || t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
