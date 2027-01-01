// Panellerin kendi sunucumuzla (PHP API, PostgreSQL) oturumu: Kullanıcı ID + şifre → JWT çifti. Firebase YOK.
// Sözleşme: uygulama deposu server/umre-api/API_SOZLESME.md §1 (hata biçimi), §2 (auth), §3.1 (/v1/me).
//  - Erişim jetonu (15 dk) yalnız bellekte. Yenileme jetonu sayfa açıkken bellekte; sayfa kapanırken (pagehide)
//    sessionStorage'a yazılır, açılışta okunup hemen silinir. Böylece yeniden yüklemede oturum sürer, sekme
//    kapanınca düşer (Firebase'deki browserSessionPersistence gibi) ve çoğaltılan sekme aynı yenileme jetonunu
//    kopyalayamaz (ikisi aynı jetonla yenilerse sunucu `refresh_reused` ile tüm oturumu iptal ederdi).
//  - Yenileme tek uçuşlu: aynı anda tek /v1/auth/refresh; 401'ler onu bekleyip bir kez yeniden dener.
import { API_URL } from '../config';
import type { PanelTuru } from './panel-yollari';

export class ApiHatasi extends Error {
  constructor(
    message: string,
    readonly durum: number,
    readonly kod: string,
  ) {
    super(message);
    this.name = 'ApiHatasi';
  }
  /** Firestore hata kodlarıyla uyumlu kısa ad (mevcut ekranlar `code` alanına bakıyor). */
  get code() {
    return this.durum === 403 ? 'permission-denied' : this.durum === 404 ? 'not-found' : this.kod;
  }
}

/** GET /v1/me yanıtı (yalnız panelin kullandığı alanlar). */
export type ApiBen = {
  user: { id: string; login_id: string | null; user_type: string; account_kind: string; agency_id: string | null; shop_id: string | null; user_name: string | null; disabled?: boolean };
  role: string;
  amr: string;
  is_root: boolean;
};

type Jeton = { access_token: string; expires_in: number; refresh_token: string };
export type IstekAyar = { yontem?: string; govde?: unknown; form?: FormData; ham?: boolean; sinyal?: AbortSignal; oturumsuz?: boolean };

/** Yenilemeyle düzelebilecek 401'ler. `reauth_required` değil: o, yeniden giriş ister (yakın zamanlı giriş şartı). */
const YENILENIR = new Set(['token_expired', 'invalid_token', 'token_revoked', 'unauthorized']);
const OTURUM_BITTI = new Set(['invalid_refresh', 'refresh_reused']);

function cihazKimligi() {
  try {
    let id = localStorage.getItem('rh-cihaz');
    if (!id || !/^[A-Za-z0-9_.-]{1,128}$/.test(id)) {
      id = `web-${crypto.randomUUID()}`;
      localStorage.setItem('rh-cihaz', id);
    }
    return id;
  } catch {
    return undefined;
  }
}

async function yanitHatasi(r: Response): Promise<ApiHatasi> {
  const j = (await r.json().catch(() => ({}))) as { error?: string; message?: string };
  const kod = typeof j.error === 'string' ? j.error : `http_${r.status}`;
  let m = typeof j.message === 'string' && j.message ? j.message : `Sunucu hatası (${r.status})`;
  if (kod === 'forbidden_origin') m = 'Sunucu bu adresten gelen isteklere kapalı (CORS: panel_origins). Sistem yöneticisine bildirin.';
  if (r.status === 429) m = j.message || 'Çok fazla istek yapıldı; biraz sonra tekrar deneyin.';
  return new ApiHatasi(m, r.status, kod);
}

export class ApiOturum {
  private erisim: { jeton: string; bitis: number } | null = null;
  private yenilemeJetonu: string | null = null;
  private yenileniyor: Promise<void> | null = null;
  private readonly anahtar: string;
  /** Yenileme jetonu geçersizleşince (süre doldu, başka yerden iptal) çağrılır. */
  oturumDustu: ((e: ApiHatasi) => void) | null = null;

  constructor(readonly panel: PanelTuru) {
    this.anahtar = `rh-api-oturum-${panel}`;
    try {
      this.yenilemeJetonu = sessionStorage.getItem(this.anahtar);
      sessionStorage.removeItem(this.anahtar);
    } catch {}
    const sakla = () => {
      try {
        if (this.yenilemeJetonu) sessionStorage.setItem(this.anahtar, this.yenilemeJetonu);
      } catch {}
    };
    addEventListener('pagehide', sakla);
    // İleri-geri önbellekten dönüldüyse jeton yine bellekte; depodaki kopyayı kaldır (çoğaltmaya karşı).
    addEventListener('pageshow', (e) => {
      if ((e as PageTransitionEvent).persisted) {
        try {
          sessionStorage.removeItem(this.anahtar);
        } catch {}
      }
    });
  }

  /** Önceki sayfa yüklemesinden kalan oturum var mı (yenilenerek doğrulanır)? */
  get kayitliOturumVar() {
    return !!this.yenilemeJetonu;
  }

  private jetonAl(j: Jeton) {
    if (typeof j.access_token !== 'string' || typeof j.refresh_token !== 'string') throw new ApiHatasi('Sunucudan geçersiz oturum yanıtı.', 500, 'bad_response');
    this.erisim = { jeton: j.access_token, bitis: Date.now() + Math.max(60, Number(j.expires_in) || 900) * 1000 };
    this.yenilemeJetonu = j.refresh_token;
  }

  private temizle() {
    this.erisim = null;
    this.yenilemeJetonu = null;
    try {
      sessionStorage.removeItem(this.anahtar);
    } catch {}
  }

  private async ham(yol: string, init: RequestInit) {
    try {
      return await fetch(API_URL + yol, { ...init, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    } catch {
      // fetch TypeError: ağ yok ya da CORS reddi (tarayıcı ikisini ayırt ettirmez).
      throw new ApiHatasi('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin (sunucu bu adrese kapalı da olabilir: CORS).', 0, 'network');
    }
  }

  /** Giriş uçları ortak: jeton çifti + me (yoksa /v1/me). `hataliMetin`: kimlik bilgisi yanlışsa gösterilecek tek mesaj. */
  private async girisYap(uc: string, govde: Record<string, unknown>, hataliMetin: string): Promise<ApiBen> {
    const r = await this.ham(uc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...govde, device: { id: cihazKimligi(), platform: 'web' } }),
    });
    if (!r.ok) {
      const h = await yanitHatasi(r);
      if (h.kod === 'invalid_credentials' || h.kod === 'invalid_request') throw new ApiHatasi(hataliMetin, h.durum, h.kod);
      throw h;
    }
    const j = (await r.json()) as Jeton & { me?: ApiBen };
    this.jetonAl(j);
    return j.me ?? (await this.istek<ApiBen>('/v1/me'));
  }

  /** Kullanıcı ID (7 hane) ya da T.C. + şifre. Başarılıysa /v1/me yanıtı. */
  giris(loginId: string, sifre: string): Promise<ApiBen> {
    return this.girisYap('/v1/auth/login', { login_id: loginId.trim(), secret: sifre }, 'Kullanıcı ID veya şifre hatalı ya da çok fazla deneme yapıldı; biraz sonra tekrar deneyin.');
  }

  /** Esnaf girişi: dükkan kodu + 6 haneli PIN (POST /v1/auth/merchant; istek U1, sunucuda henüz yoksa 404 döner). */
  esnafGiris(kod: string, pin: string): Promise<ApiBen> {
    return this.girisYap('/v1/auth/merchant', { merchant_code: kod.trim().toUpperCase(), pin: pin.trim() }, 'Esnaf kodu ya da PIN hatalı.');
  }

  /** Tek uçuşlu yenileme. Yenileme jetonu geçersizse oturum düşer. */
  yenile(): Promise<void> {
    this.yenileniyor ??= (async () => {
      const rt = this.yenilemeJetonu;
      if (!rt) throw new ApiHatasi('Oturum yok. Lütfen giriş yapın.', 401, 'invalid_refresh');
      const r = await this.ham('/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }) });
      if (!r.ok) {
        const h = await yanitHatasi(r);
        if (r.status === 401 || OTURUM_BITTI.has(h.kod)) {
          this.temizle();
          const d = new ApiHatasi('Oturumunuzun süresi doldu ya da kapatıldı. Lütfen yeniden giriş yapın.', 401, h.kod);
          this.oturumDustu?.(d);
          throw d;
        }
        throw h;
      }
      this.jetonAl((await r.json()) as Jeton);
    })().finally(() => (this.yenileniyor = null));
    return this.yenileniyor;
  }

  /** Geçerli erişim jetonu (bitmesine 30 sn kala yenilenir). */
  async jeton(): Promise<string> {
    if (this.yenileniyor) await this.yenileniyor;
    if (!this.erisim || this.erisim.bitis - Date.now() < 30_000) await this.yenile();
    return this.erisim!.jeton;
  }

  /** JSON isteği (govde) ya da form (form: multipart). ham: Response döner (dosya indirme). */
  async istek<T = unknown>(yol: string, a: IstekAyar = {}): Promise<T> {
    const yap = async () => {
      const h: Record<string, string> = {};
      if (!a.oturumsuz) h.authorization = `Bearer ${await this.jeton()}`;
      let body: BodyInit | undefined;
      if (a.form) body = a.form;
      else if (a.govde !== undefined) {
        h['content-type'] = 'application/json';
        body = JSON.stringify(a.govde);
      }
      return this.ham(yol, { method: a.yontem ?? (body ? 'POST' : 'GET'), headers: h, body, signal: a.sinyal });
    };
    let r = await yap();
    if (r.status === 401 && !a.oturumsuz) {
      const h = await yanitHatasi(r.clone());
      if (YENILENIR.has(h.kod)) {
        this.erisim = null;
        await this.yenile();
        r = await yap();
      }
    }
    if (!r.ok) throw await yanitHatasi(r);
    if (a.ham) return r as unknown as T;
    if (r.status === 204) return {} as T;
    return (await r.json()) as T;
  }

  /** Bu cihazın oturum ailesini kapatır (sunucu her durumda 200 döner). */
  async cikis() {
    const rt = this.yenilemeJetonu;
    this.temizle();
    if (rt) await this.ham('/v1/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: rt }) }).catch(() => {});
  }
}

/**
 * Aralıklı yenileme (Firestore onSnapshot yerine). İlk yükleme hata verirse `hata` çağrılır ve durur (onSnapshot
 * gibi); sonraki hatalar sessizce geçilir, son veri ekranda kalır. Sekme gizliyken beklenir, görününce hemen yenilenir.
 * `tetik` kümesine kayıt olur: yazma işlemlerinden sonra hemen yenilemek için.
 */
export function yokla<T>(getir: () => Promise<T>, cb: (v: T) => void, hata: (e: Error) => void, aralikMs: number, tetik?: Set<() => void>): () => void {
  let bitti = false;
  let zaman: ReturnType<typeof setTimeout> | undefined;
  let calisiyor = false;
  let tekrar = false;
  let oldu = false;
  const kur = () => {
    clearTimeout(zaman);
    if (!bitti) zaman = setTimeout(tur, aralikMs);
  };
  const tur = async () => {
    if (bitti) return;
    if (calisiyor) {
      tekrar = true;
      return;
    }
    if (document.hidden && oldu) return kur();
    calisiyor = true;
    try {
      const v = await getir();
      if (!bitti) {
        oldu = true;
        cb(v);
      }
    } catch (e) {
      if (!oldu && !bitti) {
        bitti = true;
        hata(e instanceof Error ? e : new Error(String(e)));
      }
    } finally {
      calisiyor = false;
    }
    if (tekrar) {
      tekrar = false;
      void tur();
    } else kur();
  };
  const gorunur = () => !document.hidden && void tur();
  document.addEventListener('visibilitychange', gorunur);
  const simdi = () => void tur();
  tetik?.add(simdi);
  void tur();
  return () => {
    bitti = true;
    clearTimeout(zaman);
    document.removeEventListener('visibilitychange', gorunur);
    tetik?.delete(simdi);
  };
}

/** ISO zaman → Date (geçersizse null). */
export const isoTarih = (v: unknown): Date | null => {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
