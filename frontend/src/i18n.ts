// ============================================================
// i18n Configuration - English, Arabic (RTL), Hindi
// ============================================================

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from './locales/en.json';
import ar from './locales/ar.json';
import hi from './locales/hi.json';

export const LANGUAGES = [
  { code: 'en', label: 'English', dir: 'ltr' as const },
  { code: 'ar', label: 'العربية', dir: 'rtl' as const },
  { code: 'hi', label: 'हिन्दी', dir: 'ltr' as const },
];

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      ar: { translation: ar },
      hi: { translation: hi },
    },
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
    },
  });

// Apply document direction on language change
i18n.on('languageChanged', (lng) => {
  const lang = LANGUAGES.find(l => l.code === lng) || LANGUAGES[0];
  document.documentElement.dir = lang.dir;
  document.documentElement.lang = lang.code;
});

// Set initial direction
const initLang = LANGUAGES.find(l => l.code === i18n.language) || LANGUAGES[0];
document.documentElement.dir = initLang.dir;
document.documentElement.lang = initLang.code;

export default i18n;
