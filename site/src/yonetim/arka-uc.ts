// Yönetim panelinin hangi arka uçla çalıştığı (tek yer). Bayrak: config.ts PANEL_ARKA_UC (kesme günü 'api').
// Yalnız `npm run dev`: /yonetim/?arka=api ya da ?arka=firebase geçici seçer (yayın derlemesinde bu dal silinir).
import { API_HAZIR, PANEL_ARKA_UC } from '../config';

function sec(): 'firebase' | 'api' {
  if (import.meta.env.DEV) {
    const q = new URLSearchParams(location.search).get('arka');
    if (q === 'api' || q === 'firebase') return q;
  }
  return PANEL_ARKA_UC;
}

export const YONETIM_ARKA_UC = sec();
/** Panel kendi sunucumuzla (PHP API) mı çalışıyor? */
export const YONETIM_API = YONETIM_ARKA_UC === 'api';
/** PHP uçları (şifre sıfırlama, yayın tetikleme, dosya indirme) kullanılabilir mi? API modunda her zaman. */
export const SUNUCU_UCLARI = API_HAZIR || YONETIM_API;
