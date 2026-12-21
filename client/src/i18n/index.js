/**
 * Kannada / English language mode.
 *
 * t('English text') returns the Kannada translation from kn.js when the
 * Kannada mode is on, and the English text otherwise. Mixed labels such as
 * "Citizen / ನಾಗರಿಕ" are split and the side in the current language is shown.
 * Switching language reloads the app so every label, including module-level
 * constants, is rebuilt in the chosen language.
 */
import KN from './kn';

const KEY = 'prajakeeya_lang';
export const LANG = (() => {
  try { return localStorage.getItem(KEY) === 'kn' ? 'kn' : 'en'; } catch { return 'en'; }
})();
export const isKn = LANG === 'kn';
export const LOCALE = isKn ? 'kn-IN' : 'en-IN';

if (typeof document !== 'undefined') document.documentElement.lang = LANG;

const KANNADA = /[ಀ-೿]/;

export function t(text) {
  if (text == null || typeof text !== 'string') return text;
  const key = text.trim();
  if (!key) return text;
  if (isKn && KN[key] !== undefined) return text.replace(key, KN[key]);
  // "English / ಕನ್ನಡ" or "ಕನ್ನಡ / English" → pick the side for the current language
  const sep = key.includes(' / ') ? ' / ' : key.includes(' · ') ? ' · ' : null;
  if (sep) {
    const parts = key.split(sep);
    const kn = parts.find(p => KANNADA.test(p));
    const en = parts.find(p => !KANNADA.test(p));
    if (kn && en) {
      // keep the parts in the current language; in Kannada also translate English parts we know
      const keep = isKn
        ? parts.map(p => (KANNADA.test(p) ? p : KN[p.trim()])).filter(Boolean)
        : parts.filter(p => !KANNADA.test(p));
      return text.replace(key, [...new Set(keep)].join(sep));
    }
  }
  return text;
}

/** Pick a localized field from an API object: pick(dept, 'name') → name_kn in Kannada mode. */
export function pick(obj, field) {
  if (!obj) return '';
  if (isKn && obj[field + '_kn']) return obj[field + '_kn'];
  return isKn && typeof obj[field] === 'string' ? t(obj[field]) : obj[field];
}

export function setLang(lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* */ }
  window.location.reload();
}

export function toggleLang() {
  setLang(isKn ? 'en' : 'kn');
}
