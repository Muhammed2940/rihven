// API modunda (ARKA_UC = 'api') panel oturumu → OturumKisi. Firebase'e BAĞLI DEĞİL (Firebase paketi yüklenmez).
// Denetimler oturum.ts kisiCoz ile AYNI: rol → panel (panelRolHatasi), Google/Apple oturumu reddi, devre dışı hesap,
// acente panelinde acente bağı, acenteye özel giriş sayfasında yalnız o acente. Rol: /v1/me `role` (etkin rol; kökte
// super_admin), user_type değil (sözleşme §3.1). Oturum: panel-ortak/api-oturum.ts (yönetim paneliyle ortak).
import { ApiHatasi, type ApiBen, type ApiOturum } from './api-oturum';
import { KOK_ID, panelAdresi, panelRolHatasi, type GirisHatasi, type PanelTuru } from './panel-yollari';
import type { BeklenenAcente, OturumKisi } from './oturum';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export class ApiGirisReddi extends Error {
  constructor(readonly hata: GirisHatasi) {
    super(hata.mesaj);
  }
}

/** /v1/me → OturumKisi; panele giremiyorsa ApiGirisReddi. esnafKodu: esnaf girişinde yazılan kod (me'de olmayabilir). */
export function apiKisiCoz(me: ApiBen & { user: { disabled?: boolean } }, panel: PanelTuru, beklenen?: BeklenenAcente, esnafKodu = ''): OturumKisi {
  if (me.amr === 'google' || me.amr === 'apple') throw new ApiGirisReddi({ mesaj: 'Google/Apple hesabıyla panele girilemez.' });
  const u = me.user;
  const rol = str(me.role);
  if (u.disabled === true) throw new ApiGirisReddi({ mesaj: 'Bu hesap devre dışı.' });
  const rolHatasi = panelRolHatasi(panel, rol);
  if (rolHatasi) throw new ApiGirisReddi(rolHatasi);
  const agencyId = str(u.agency_id);
  if (panel === 'acente' && !agencyId) throw new ApiGirisReddi({ mesaj: 'Hesabınız bir acenteye bağlı değil. Merkezle iletişime geçin.' });
  if (beklenen && agencyId !== beklenen.id)
    throw new ApiGirisReddi({ mesaj: `Bu giriş sayfası ${beklenen.ad} acentesine ait. Kendi acentenizin giriş bağlantısını kullanın.`, bag: { metin: 'Genel acente girişine git', href: panelAdresi('acente') } });
  if (panel === 'esnaf') return { uid: u.id, ad: str(u.user_name) || 'Esnaf', rol, loginId: (esnafKodu || str(u.login_id)).toUpperCase(), agencyId, shopId: str(u.shop_id) };
  return { uid: u.id, ad: str(u.user_name) || (me.is_root ? 'Kök yönetici' : 'Personel'), rol, loginId: str(u.login_id) || (me.is_root ? KOK_ID : ''), agencyId, shopId: '' };
}

type Dinleyici = (k: OturumKisi | null, hata?: GirisHatasi) => void;

/**
 * Firebase'deki oturumDinle + girisYap + cikisYap'ın API karşılığı. Sayfa yeniden yüklenince kayıtlı oturum
 * (api-oturum.ts: sessionStorage) yenilenip /v1/me ile doğrulanır; reddedilen oturum kapatılır.
 */
export class ApiPanelOturumu {
  private cb: Dinleyici | null = null;
  private esnafKodu = '';
  private readonly kodAnahtar: string;
  ben: OturumKisi | null = null;

  constructor(readonly api: ApiOturum, private panel: PanelTuru, private beklenen?: BeklenenAcente) {
    this.kodAnahtar = `rh-esnaf-kod-${panel}`;
    try {
      this.esnafKodu = sessionStorage.getItem(this.kodAnahtar) ?? '';
    } catch {
      /* gizli sekme */
    }
    api.oturumDustu = () => this.yay(null);
  }

  private yay(k: OturumKisi | null, hata?: GirisHatasi) {
    this.ben = k;
    this.cb?.(k, hata);
  }

  private async kabul(me: ApiBen) {
    try {
      this.yay(apiKisiCoz(me, this.panel, this.beklenen, this.esnafKodu));
    } catch (e) {
      await this.api.cikis();
      this.yay(null, e instanceof ApiGirisReddi ? e.hata : { mesaj: (e as Error).message });
    }
  }

  dinle(cb: Dinleyici) {
    this.cb = cb;
    void (async () => {
      if (!this.api.kayitliOturumVar) return cb(null);
      try {
        await this.api.yenile();
        await this.kabul(await this.api.istek<ApiBen>('/v1/me'));
      } catch {
        cb(null);
      }
    })();
  }

  async girisYap(loginId: string, sifre: string) {
    try {
      await this.kabul(await this.api.giris(loginId, sifre));
    } catch (e) {
      throw girisHatasi(e, 'Kullanıcı ID veya şifre hatalı.');
    }
  }

  /** Esnaf: kod + PIN (POST /v1/auth/merchant; api-oturum.ts esnafGiris). */
  async esnafGirisYap(kod: string, pin: string) {
    const o = this.api as ApiOturum & { esnafGiris?: (k: string, p: string) => Promise<ApiBen> };
    if (typeof o.esnafGiris !== 'function') throw new Error('Esnaf girişi sunucuda henüz açılmadı.');
    try {
      this.esnafKodu = kod.trim().toUpperCase();
      try {
        sessionStorage.setItem(this.kodAnahtar, this.esnafKodu);
      } catch {
        /* yok */
      }
      await this.kabul(await o.esnafGiris(this.esnafKodu, pin.trim()));
    } catch (e) {
      throw girisHatasi(e, 'Esnaf kodu ya da PIN hatalı.');
    }
  }

  async cikis() {
    try {
      sessionStorage.removeItem(this.kodAnahtar);
    } catch {
      /* yok */
    }
    await this.api.cikis();
    this.yay(null);
  }
}

/** Giriş hatası → panelin Firebase'deki metinleri (sunucu ayrıntısı sızdırılmaz). */
function girisHatasi(e: unknown, yanlis: string): Error {
  if (e instanceof ApiHatasi) {
    if (e.kod === 'rate_limited' || e.durum === 429) return new Error('Çok fazla deneme yapıldı; biraz sonra tekrar deneyin.');
    if (e.kod === 'network') return new Error(e.message);
    if (e.durum >= 500 || e.kod === 'forbidden_origin') return new Error(e.message);
    return new Error(yanlis);
  }
  return e instanceof Error ? e : new Error(yanlis);
}

/** ISO metin ya da ms → Date (geçersizse null). */
export const zamanOku = (v: unknown): Date | null => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return new Date(v);
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
