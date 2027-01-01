// Destek bilgileri derleme anında `platform_settings/app` belgesinden (herkese açık okuma) çekilir:
// ARKA_UC 'firebase' → Firestore REST, 'api' → GET /v1/public/settings/app (lib/app-ayar.ts).
// Kimlik bilgisi gerekmez; çekilemezse config.ts'teki yedek kullanılır. Canlıda değişirse siteyi yeniden derleyin.
import { DESTEK_YEDEK } from '../config';
import { appAyarOku, ayarMetni } from './app-ayar';

export type Destek = typeof DESTEK_YEDEK;

let onbellek: Promise<Destek> | undefined;

export function destekBilgisi(): Promise<Destek> {
  return (onbellek ??= cek());
}

async function cek(): Promise<Destek> {
  if (process.env.DESTEK_CEKME === '0') return DESTEK_YEDEK;
  try {
    const f = await appAyarOku(['support_phone_1', 'support_phone_2', 'support_whatsapp', 'support_email_1', 'support_email_2'], { zamanAsimi: 8000 });
    // Alan belgede varsa (boş olsa bile) o geçerli: panelden silinen kanal sitede de kaybolur.
    // Yedek yalnız alan hiç yoksa kullanılır.
    const al = (k: string, yedek: string) => ayarMetni(f, k) ?? yedek;
    const sonuc: Destek = {
      telefon1: al('support_phone_1', DESTEK_YEDEK.telefon1),
      telefon2: al('support_phone_2', DESTEK_YEDEK.telefon2),
      whatsapp: al('support_whatsapp', DESTEK_YEDEK.whatsapp),
      eposta1: al('support_email_1', DESTEK_YEDEK.eposta1),
      eposta2: al('support_email_2', DESTEK_YEDEK.eposta2),
    };
    console.log('[destek] platform_settings/app okundu');
    return sonuc;
  } catch (e) {
    console.warn(`[destek] platform_settings/app okunamadı, yedek kullanılıyor: ${(e as Error).message}`);
    return DESTEK_YEDEK;
  }
}

/** tel: bağlantısı: yalnız rakam ve baştaki +; yurt dışından da aranabilsin diye baştaki tek 0 → +90 */
export const telHref = (n: string) => `tel:${n.replace(/[^\d+]/g, '').replace(/^0(?=[1-9])/, '+90')}`;
/** wa.me bağlantısı yalnız rakam ister */
export const waHref = (n: string) => `https://wa.me/${n.replace(/\D/g, '')}`;
