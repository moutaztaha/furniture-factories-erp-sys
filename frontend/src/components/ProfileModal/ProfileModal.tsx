import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import './ProfileModal.css';

interface ProfileModalProps {
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ onClose }) => {
  const { t } = useTranslation();
  const { user, updateUser } = useAuthStore();
  
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [password, setPassword] = useState('');
  
  const [avatarObj, setAvatarObj] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(user?.avatarUrl || null);
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const modalRef = useRef<HTMLDivElement>(null);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setError(t('profile.imageSizeError'));
        return;
      }
      setAvatarObj(file);
      setAvatarPreview(URL.createObjectURL(file));
      setError('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setSuccess('');

    try {
      // 1. Upload Text Data
      const updatePayload: any = {};
      if (name !== user?.name) updatePayload.name = name;
      if (phone !== user?.phone) updatePayload.phone = phone;
      if (password) updatePayload.password = password;

      if (Object.keys(updatePayload).length > 0) {
        await api.patch('/users/me/profile', updatePayload);
        updateUser({ name, phone }); // Omit password from frontend store
      }

      // 2. Upload Avatar
      let newAvatarUrl = user?.avatarUrl;
      if (avatarObj) {
        const formData = new FormData();
        formData.append('file', avatarObj);
        const { data } = await api.post('/users/me/avatar', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        // Assuming data returns updated user or we just construct the URL manually if standard.
        // Actually the backend endpoint returns the updated user object.
        newAvatarUrl = data.avatarUrl;
        updateUser({ avatarUrl: newAvatarUrl });
      }

      setSuccess(t('profile.successUpdate'));
      
      // Close after a brief delay so user sees success.
      setTimeout(() => onClose(), 1500);
    } catch (err: any) {
      setError(err.response?.data?.message || t('profile.errorUpdate'));
    } finally {
      setIsLoading(false);
    }
  };

  const initialLet = user?.name ? user.name.charAt(0).toUpperCase() : '?';

  return (
    <div className="profile-modal-overlay" onClick={handleBackdropClick}>
      <div className="profile-modal" ref={modalRef}>
        <div className="profile-modal-header">
          <h2>{t('profile.editProfile')}</h2>
          <button className="profile-modal-close" onClick={onClose} aria-label="Close">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="profile-modal-body">
          {error && <div className="profile-error">{error}</div>}
          {success && <div className="profile-success">{success}</div>}

          <div className="profile-avatar-section">
            <div className="profile-avatar-preview">
              {avatarPreview ? (
                <img src={avatarPreview} alt="Avatar Preview" />
              ) : (
                <span>{initialLet}</span>
              )}
            </div>
            <label className="profile-avatar-upload-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              {t('profile.uploadPhoto')}
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="profile-avatar-upload-input"
              />
            </label>
          </div>

          <div className="profile-form-group">
            <label>{t('profile.name')}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="profile-form-input"
              required
            />
          </div>

          <div className="profile-form-group">
            <label>{t('profile.phone')}</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="profile-form-input"
              placeholder="+123456789"
            />
          </div>

          <div className="profile-form-group">
            <label>{t('profile.newPassword')}</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="profile-form-input"
              placeholder={t('profile.keepPassword')}
            />
          </div>

          <div className="profile-modal-footer">
            <button type="button" onClick={onClose} className="profile-btn-cancel">
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={isLoading} className="profile-btn-save">
              {isLoading ? t('profile.saving') : t('profile.saveChanges')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
