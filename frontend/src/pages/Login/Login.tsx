// ============================================================
// Login Page - Premium login with glassmorphism (i18n)
// ============================================================

import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/authStore';
import { LANGUAGES } from '../../i18n';
import toast from 'react-hot-toast';
import './Login.css';

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { login, isLoading } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await login(email, password);
      toast.success(t('login.welcome'));
      navigate('/');
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('login.failed'));
    }
  };

  return (
    <div className="login-page">
      <div className="login-bg-effects">
        <div className="login-orb login-orb-1" />
        <div className="login-orb login-orb-2" />
        <div className="login-orb login-orb-3" />
      </div>

      {/* Language switcher on login page */}
      <div className="login-lang">
        {LANGUAGES.map(lang => (
          <button
            key={lang.code}
            className={`login-lang-btn ${lang.code === i18n.language ? 'login-lang-active' : ''}`}
            onClick={() => i18n.changeLanguage(lang.code)}
          >
            {lang.label}
          </button>
        ))}
      </div>

      <div className="login-card animate-slide-up">
        <div className="login-header">
          <div className="login-logo">
            <img src="/logo.png" alt="Majestic Logo" style={{ width: '64px', height: 'auto', display: 'block', margin: '0 auto', filter: 'invert(1) brightness(1.5)', mixBlendMode: 'screen' }} />
          </div>
          <h1>{t('login.title')}</h1>
          <p>{t('login.subtitle')}</p>
        </div>

        {/*
          KEY: name="pms-login" + autocomplete attributes tell ALL browsers
          (Chrome, Safari, Firefox, Samsung Internet) to treat this as a
          standard login form and offer "Save Password" / auto-fill.
          This works even when the IP/origin changes.
        */}
        <form onSubmit={handleSubmit} className="login-form" name="pms-login" autoComplete="on">
          <div className="form-group">
            <label className="label" htmlFor="login-email">{t('login.email')}</label>
            <input
              id="login-email"
              name="username"
              type="email"
              className="input"
              placeholder="admin@pms.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              autoComplete="username"
            />
          </div>

          <div className="form-group">
            <label className="label" htmlFor="login-password">{t('login.password')}</label>
            <input
              id="login-password"
              name="password"
              type="password"
              className="input"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg w-full"
            disabled={isLoading}
            id="login-submit"
          >
            {isLoading ? (
              <span className="animate-pulse">{t('login.signingIn')}</span>
            ) : (
              t('login.signIn')
            )}
          </button>
        </form>

        <div className="login-footer">
          <p>{t('login.demo')}</p>
        </div>
      </div>
    </div>
  );
}

