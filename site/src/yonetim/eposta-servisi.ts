// E-posta servisi: EmailJS REST (https://www.emailjs.com/docs/rest-api/send/). Sunucusuz statik sitede tarayıcıdan
// gönderim içindir; SMTP şifresi EmailJS'te kalır. Bağlantı bilgileri platform_settings/eposta'da (süper admin yazar).
import type { EpostaBaglanti } from './tipler';

export const EMAILJS_URL = 'https://api.emailjs.com/api/v1.0/email/send';
/** EmailJS hesabı saniyede 1 istek kabul eder; toplu gönderimde istekler arası bekleme (ms). */
export const EMAILJS_ARALIK = 1100;

const KACIS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Düz metni EmailJS şablonundaki {{{govde_html}}} için güvenli HTML'e çevirir (satır sonu → <br>). */
export const govdeHtml = (t: string) => t.replace(/[&<>"']/g, (c) => KACIS[c]).replace(/\r?\n/g, '<br>');

export async function emailjsGonder(s: EpostaBaglanti, e: { kime: string; kime_ad: string; konu: string; govde: string }) {
  let r: Response;
  try {
    r = await fetch(EMAILJS_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({
        service_id: s.service_id.trim(),
        template_id: s.template_id.trim(),
        user_id: s.public_key.trim(),
        ...(s.access_token.trim() ? { accessToken: s.access_token.trim() } : {}),
        template_params: {
          kime: e.kime,
          kime_ad: e.kime_ad,
          konu: e.konu,
          govde: e.govde,
          govde_html: govdeHtml(e.govde),
          gonderen_ad: s.gonderen_ad.trim() || 'Rıhven',
          yanit_adresi: s.yanit_adresi.trim(),
        },
      }),
    });
  } catch {
    throw new Error('E-posta servisine (EmailJS) ulaşılamadı: internet bağlantısını ya da tarayıcı eklentilerini kontrol edin.');
  }
  if (!r.ok) {
    const t = (await r.text().catch(() => '')).trim().slice(0, 300);
    throw new Error(`E-posta servisi reddetti (${r.status})${t ? `: ${t}` : ''}`);
  }
}
