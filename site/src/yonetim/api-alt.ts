// ApiVeri'nin alt katmanları: uygulama (acente/kişi), saha (SOS/konum), bildirim, rehber, muhasebe. Firebase YOK.
// Her sınıf Firebase karşılığının açık yüzünü uygular (tipler.ts Acik<...>). Uç eşlemesi: docs/gecis/PANEL_KAPSAM.md.
import { ApiHatasi, isoTarih, yokla, type ApiOturum } from '../panel-ortak/api-oturum';
import { slugHatasi } from '../lib/acente-giris';
import { ucretOku } from '../lib/acente-ucret';
import type { MekanVerisi } from '../lib/rehber-panel';
import { MOBIL_LISTELER, type Acente, type AcenteAlanlari, type AtanabilirPaket, type Kisi, type MobilListe, type PaketHakki } from './uygulama-tipler';
import type { SahaKonum, SahaSos } from './saha-tipler';
import { denetle, type DuyuruHedefi, type GecmisKaydi, type GenelTur, type Sefer } from './bildirim-tipler';
import { GORSEL_SINIR, type AiIstek, type KayitGirdisi, type PanelKayit } from './rehber-tipler';
import type { Hareket, HareketGirdisi, Sozlesme } from './muhasebe-tipler';
import type { Acik, Kullanici } from './tipler';
import type { UygulamaVerisi } from './uygulama-verisi';
import type { SahaVerisi } from './saha-verisi';
import type { BildirimVerisi } from './bildirim-verisi';
import type { RehberVerisi } from './rehber-verisi';
import type { MuhasebeVerisi } from './muhasebe-verisi';

type J = Record<string, unknown>;
export type ApiBaglami = { api: ApiOturum; ben: () => Kullanici; tetik: Set<() => void>; tazele: () => void };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const nesne = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : {});
const yol = (v: string) => encodeURIComponent(v);
/** Blob → öneksiz base64. */
async function blobB64(b: Blob): Promise<string> {
  const u = await new Promise<string>((coz, red) => {
    const o = new FileReader();
    o.onload = () => coz(String(o.result));
    o.onerror = () => red(o.error);
    o.readAsDataURL(b);
  });
  return u.slice(u.indexOf(',') + 1);
}
const b64Blob = (b64: string, tur: string) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: tur });
const adSirasi = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' });
const acenteRolleri = ['misafir', 'acente_admin'];
/** Yenileme aralıkları (ms). */
const ARALIK = { liste: 30_000, sos: 15_000, konum: 15_000, yavas: 60_000 };

abstract class Alt {
  constructor(protected b: ApiBaglami) {}
  protected istek<T = J>(y: string, a?: Parameters<ApiOturum['istek']>[1]) {
    return this.b.api.istek<T>(y, a);
  }
  protected async liste(y: string, a?: Parameters<ApiOturum['istek']>[1]) {
    return (await this.istek<{ items?: J[] }>(y, a)).items ?? [];
  }
  protected izle<T>(getir: () => Promise<T>, cb: (v: T) => void, hata: (e: Error) => void, aralik = ARALIK.liste) {
    return yokla(getir, cb, hata, aralik, this.b.tetik);
  }
  /** 404 → null. */
  protected async belki<T>(p: Promise<T>): Promise<T | null> {
    try {
      return await p;
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 404) return null;
      throw e;
    }
  }
}

// ====================================================================== uygulama (acenteler, kişiler)

const tarihBicimi = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Asia/Riyadh' });
const TARIH_ALANI = new Set(['start_date', 'end_date', 'date', 'created_at']);
function hucreMetni(alan: string, deger: unknown) {
  if (typeof deger === 'string' && TARIH_ALANI.has(alan) && /^\d{4}-\d{2}-\d{2}T/.test(deger)) {
    const d = isoTarih(deger);
    return d ? tarihBicimi.format(d) : deger;
  }
  if (typeof deger === 'boolean') return deger ? 'Evet' : 'Hayır';
  if (typeof deger === 'number' || typeof deger === 'string') return String(deger);
  return '';
}
const gunYaz = (d: Date) => d.toISOString().slice(0, 10);
/** Mobil listelerin API karşılığı. Namaz vakitleri: yalnız elle düzeltilmiş günler (sunucu gerisini hesaplar). */
const MOBIL_API: Record<MobilListe, { yol: () => string; alan?: Record<string, string> }> = {
  trips: { yol: () => '/v1/trips' },
  hotels: { yol: () => '/v1/hotels' },
  rooms: { yol: () => '/v1/rooms' },
  events: { yol: () => '/v1/events' },
  notifications: { yol: () => '/v1/notifications?limit=100' },
  currencies: { yol: () => '/v1/currencies' },
  shops: { yol: () => '/v1/shops' },
  mekke_prayer_times: { yol: () => vakitYolu('mekke'), alan: { date: 'day' } },
  medine_prayer_times: { yol: () => vakitYolu('medine'), alan: { date: 'day' } },
};
function vakitYolu(sehir: string) {
  const bugun = Date.now();
  return `/v1/public/prayer-times?city=${sehir}&from=${gunYaz(new Date(bugun - 30 * 86400000))}&to=${gunYaz(new Date(bugun + 360 * 86400000))}`;
}

function acenteCoz(x: J, logo = ''): Acente {
  return {
    id: str(x.id), demo: false, name: str(x.name), description: str(x.description), address: str(x.address),
    phone: str(x.phone), email: str(x.email), is_active: x.is_active === true,
    // Sunucuda logo dosya olarak (logo_file_id); panel öneksiz base64 bekler, ApiUygulama.logolar çevirir.
    logo_base64: logo, giris_slug: str(x.giris_slug),
  };
}

function kisiCoz(x: J): Kisi {
  const bireysel = x.account_kind === 'bireysel';
  const rol = str(x.user_type);
  return {
    id: str(x.id), ad: str(x.user_name).trim(), rol, agencyId: str(x.agency_id), loginId: str(x.login_id), bireysel, demo: false,
    devreDisi: x.disabled === true, tasinabilir: acenteRolleri.includes(rol), telefon: str(x.user_tel), eposta: str(x.email),
    konumIzni: !bireysel || x.location_consent === true,
  };
}

export class ApiUygulama extends Alt implements Acik<UygulamaVerisi> {
  /** logo_file_id → öneksiz base64 (her yenilemede yeniden indirilmesin). */
  private logoOnbellek = new Map<string, Promise<string>>();
  /** acente id → son okunan logo (base64), kayıtta değişti mi diye. */
  private acenteLogosu = new Map<string, string>();

  private logoOku(fileId: string) {
    let p = this.logoOnbellek.get(fileId);
    if (!p) {
      p = this.istek<Response>(`/v1/files/${yol(fileId)}`, { ham: true, oturumsuz: true })
        .then((r) => r.blob())
        .then(blobB64)
        .catch(() => {
          this.logoOnbellek.delete(fileId);
          return '';
        });
      this.logoOnbellek.set(fileId, p);
    }
    return p;
  }

  mobilListeyiDinle(liste: MobilListe, cb: (satirlar: string[][], onbellekten: boolean) => void, hata: (e: Error & { code?: string }) => void) {
    const { alanlar } = MOBIL_LISTELER[liste];
    const t = MOBIL_API[liste];
    return this.izle(
      async () => {
        const satirlar = (await this.liste(t.yol(), liste.endsWith('prayer_times') ? { oturumsuz: true } : undefined)).map((x) => [
          ...alanlar.map((a) => hucreMetni(a, x[t.alan?.[a] ?? a])),
          'Normal',
        ]);
        satirlar.sort((a, b) => a[0].localeCompare(b[0], 'tr', { numeric: true }));
        return satirlar;
      },
      (s) => cb(s, false),
      hata,
      ARALIK.yavas,
    );
  }

  acenteleriDinle(cb: (a: Acente[]) => void, hata: (e: Error) => void) {
    return this.izle(
      async () => {
        const l = await this.liste('/v1/agencies');
        const out = await Promise.all(l.map(async (x) => acenteCoz(x, str(x.logo_file_id) ? await this.logoOku(str(x.logo_file_id)) : '')));
        for (const a of out) this.acenteLogosu.set(a.id, a.logo_base64);
        return out.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      },
      cb,
      hata,
    );
  }

  kisileriDinle(cb: (k: Kisi[]) => void, hata: (e: Error) => void, acenteId?: string) {
    const q = acenteId ? `?agency_id=${yol(acenteId)}&limit=5000` : '?limit=5000';
    return this.izle(
      async () =>
        (await this.liste(`/v1/users${q}`))
          .map(kisiCoz)
          .sort((a, b) => Number(!a.ad) - Number(!b.ad) || adSirasi.compare(a.ad, b.ad) || a.id.localeCompare(b.id)),
      cb,
      hata,
    );
  }

  async acenteKaydet(alanlar: AcenteAlanlari, id?: string) {
    const slug = alanlar.giris_slug.trim();
    const hata = slugHatasi(slug);
    if (hata) throw new Error(hata);
    const eski = id ? ((await this.belki(this.istek<{ agency: J }>(`/v1/agencies/${yol(id)}`)))?.agency ?? null) : null;
    const govde = { name: alanlar.name, description: alanlar.description, phone: alanlar.phone, email: alanlar.email, address: alanlar.address, is_active: alanlar.is_active };
    const acenteId = id
      ? (await this.istek(`/v1/agencies/${yol(id)}`, { yontem: 'PATCH', govde }), id)
      : str((await this.istek<{ agency: J }>('/v1/agencies', { govde })).agency.id);
    if (slug) {
      try {
        await this.istek(`/v1/agencies/${yol(acenteId)}/giris`, { yontem: 'PUT', govde: { slug, ad: alanlar.name.trim().slice(0, 120), aktif: alanlar.is_active } });
      } catch (e) {
        if (e instanceof ApiHatasi && e.kod === 'slug_taken') throw new Error(`"${slug}" giriş adresi başka bir acentede kullanılıyor.`);
        throw e;
      }
    } else if (eski && str(eski.giris_slug)) await this.istek(`/v1/agencies/${yol(acenteId)}/giris`, { yontem: 'DELETE' }).catch(() => {});
    // Logo değiştiyse: PNG dosyası yüklenir (kind=agency_logo), acenteye bağlanır; silindiyse bağ kaldırılır.
    const onceki = id ? (this.acenteLogosu.get(id) ?? '') : '';
    if (alanlar.logo_base64 !== onceki) {
      let fileId: string | null = null;
      if (alanlar.logo_base64) {
        const form = new FormData();
        form.append('kind', 'agency_logo');
        form.append('file', b64Blob(alanlar.logo_base64, 'image/png'), 'logo.png');
        fileId = str((await this.istek<{ file: J }>('/v1/files', { form })).file.id);
        this.logoOnbellek.set(fileId, Promise.resolve(alanlar.logo_base64));
      }
      await this.istek(`/v1/agencies/${yol(acenteId)}`, { yontem: 'PATCH', govde: { logo_file_id: fileId } });
      this.acenteLogosu.set(acenteId, alanlar.logo_base64);
    }
    this.b.tazele();
  }

  async acenteDurumuDegistir(id: string, aktif: boolean) {
    const r = await this.istek<{ agency: J }>(`/v1/agencies/${yol(id)}`, { yontem: 'PATCH', govde: { is_active: aktif } });
    const slug = str(r.agency?.giris_slug);
    if (slug) await this.istek(`/v1/agencies/${yol(id)}/giris`, { yontem: 'PUT', govde: { slug, ad: str(r.agency.name).slice(0, 120), aktif } });
    this.b.tazele();
  }

  async acenteSil(acente: Acente) {
    const guncel = await this.belki(this.istek<{ agency: J }>(`/v1/agencies/${yol(acente.id)}`));
    if (!guncel) return;
    if (guncel.agency.is_active === true) throw new Error('Silmeden önce acenteyi pasife alın.');
    try {
      await this.istek(`/v1/agencies/${yol(acente.id)}`, { yontem: 'DELETE' });
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 409) throw new Error('Bu acenteye bağlı kayıt var. Bağlı kayıtları taşımadan veya kaldırmadan acente silinemez.');
      throw e;
    }
    this.b.tazele();
  }

  konumuDinle(kisi: Kisi, cb: (koordinat: { enlem: number; boylam: number; zaman: Date; dogruluk?: number } | null) => void, hata: (e: Error) => void) {
    if (!kisi.agencyId || kisi.devreDisi || !kisi.konumIzni) {
      cb(null);
      return () => {};
    }
    return this.izle(
      async () => {
        const r = await this.belki(this.istek<{ location: J }>(`/v1/locations/${yol(kisi.id)}`));
        const l = r?.location;
        if (!l || str(l.agency_id) !== kisi.agencyId) return null;
        const k = konumCoz(l);
        return k ? { enlem: k.lat, boylam: k.lng, zaman: k.zaman, dogruluk: k.dogruluk ?? undefined } : null;
      },
      cb,
      hata,
      ARALIK.konum,
    );
  }

  async ilkSifre(uid: string): Promise<string | null> {
    const r = await this.belki(this.istek<{ sifre?: string }>(`/v1/ilk-sifreler/${yol(uid)}`));
    return typeof r?.sifre === 'string' ? r.sifre : null;
  }

  /** `yerine`: giriş bilgisi yenilenirken değiştirilen eski hesap (API modunda kullanılmaz; uyum için). */
  async kisiEkle(ad: string, tc: string, telefon: string, rol: string, agencyId: string, yerine?: string) {
    if (!acenteRolleri.includes(rol)) throw new Error('Geçerli bir hesap türü seçin.');
    const a = await this.belki(this.istek<{ agency: J }>(`/v1/agencies/${yol(agencyId)}`));
    if (!a || a.agency.is_active !== true) throw new Error('Aktif bir acente seçin.');
    if (tc) {
      const ayni = await this.liste(`/v1/users?tc=${yol(tc)}`);
      if (ayni.some((x) => x.id !== yerine)) throw new Error('Bu T.C. kimlik numarasıyla kayıtlı bir profil var.');
    }
    const r = await this.istek<{ login_id: string; secret: string }>('/v1/admin/accounts', {
      govde: { user_type: rol, agency_id: agencyId, user_name: ad, user_tel: telefon || null, user_tc: tc || null },
    });
    this.b.tazele();
    return { loginId: r.login_id, sifre: r.secret };
  }

  async acenteyeAta(kisi: Kisi, agencyId: string) {
    if (!kisi.tasinabilir || (!agencyId && !kisi.bireysel)) throw new Error('Bu hesap için geçerli bir acente seçin.');
    if (agencyId) {
      const a = await this.belki(this.istek<{ agency: J }>(`/v1/agencies/${yol(agencyId)}`));
      if (!a || a.agency.is_active !== true) throw new Error('Aktif bir acente seçin.');
    }
    if (agencyId === kisi.agencyId) return;
    if (kisi.bireysel) {
      if (!agencyId) await this.istek(`/v1/users/${yol(kisi.id)}/unlink`, { yontem: 'POST' });
      else {
        if (kisi.agencyId) throw new Error('Bireysel kullanıcı önce mevcut acentesinden ayrılmalıdır.');
        const talep = await this.belki(this.istek<{ request: J }>(`/v1/link-requests/${yol(kisi.id)}`));
        if (str(talep?.request.agency_id) !== agencyId) throw new Error('Bu acente için kullanıcının mobil uygulamadan katılım talebi göndermesi gerekir.');
        await this.istek(`/v1/link-requests/${yol(kisi.id)}/approve`, { yontem: 'POST' });
      }
    } else {
      // Sunucu acente değişince sefer/otel/oda atamalarını ve konum erişimini kendisi temizler.
      await this.istek(`/v1/users/${yol(kisi.id)}`, { yontem: 'PATCH', govde: { agency_id: agencyId } });
    }
    this.b.tazele();
  }

  /** Aynı Kullanıcı ID'ye yeni şifre (sunucu açık oturumları kapatır, ilk şifreyi saklar). */
  async girisBilgisiYenile(kisi: Kisi): Promise<{ loginId: string; sifre: string; yeniHesap: boolean }> {
    if (kisi.rol !== 'acente_admin' || kisi.bireysel) throw new Error('Yalnız acente yetkilisi hesabının giriş bilgisi buradan yenilenir.');
    const r = await this.istek<{ login_id?: string; secret?: string }>('/v1/admin/reset-secret', { govde: { uid: kisi.id } });
    if (!r.login_id || !r.secret) throw new Error('Şifre sıfırlanamadı.');
    return { loginId: r.login_id, sifre: r.secret, yeniHesap: false };
  }

  async kisiKaldir(kisi: Kisi) {
    if (!kisi.tasinabilir || kisi.bireysel) throw new Error('Bu hesap bu ekrandan kaldırılamaz.');
    await this.istek(`/v1/users/${yol(kisi.id)}`, { yontem: 'DELETE' });
    this.b.tazele();
  }

  paketiDinle(uid: string, cb: (h: PaketHakki | null) => void, hata: (e: Error) => void) {
    return this.izle(
      async () => {
        const r = await this.belki(this.istek<{ entitlement: J | null }>(`/v1/admin/entitlements/${yol(uid)}`));
        const x = r?.entitlement;
        return x ? { paket: str(x.paket), durum: str(x.status), kaynak: str(x.source), bitis: isoTarih(x.paid_until) } : null;
      },
      cb,
      hata,
    );
  }

  async paketAta(kisi: Kisi, paket: AtanabilirPaket, gun: number, _ben: { uid: string; ad: string; rol: string }) {
    if (!kisi.bireysel) throw new Error('Paket yalnız Google/Apple ile kaydolan bireysel hesaplara atanır.');
    if (!['umre', 'aile', 'full'].includes(paket)) throw new Error('Geçersiz paket.');
    if (!Number.isInteger(gun) || gun < 1 || gun > 366) throw new Error('Süre 1 ile 366 gün arasında olmalı.');
    // Denetim kaydını sunucu yazar.
    await this.istek(`/v1/admin/entitlements/${yol(kisi.id)}`, { yontem: 'PUT', govde: { paket, days: gun } });
    this.b.tazele();
  }

  async paketKaldir(kisi: Kisi, _ben: { uid: string; ad: string; rol: string }) {
    await this.istek(`/v1/admin/entitlements/${yol(kisi.id)}`, { yontem: 'DELETE' });
    this.b.tazele();
  }
}

// ====================================================================== saha (SOS, konum)

const kesir = (v: unknown, sinir: number) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= sinir ? v : null);
function konumCoz(v: J): SahaKonum | null {
  const lat = kesir(v.latitude, 90);
  const lng = kesir(v.longitude, 180);
  const t = v.timestamp;
  if (lat === null || lng === null || typeof t !== 'number' || t <= 0 || t > Date.now() + 300000) return null;
  return { lat, lng, zaman: new Date(t), dogruluk: typeof v.accuracy === 'number' && v.accuracy >= 0 ? v.accuracy : null };
}

export class ApiSaha extends Alt implements Acik<SahaVerisi> {
  sosDinle(cb: (l: SahaSos[]) => void, hata: (e: Error) => void) {
    return this.izle(
      async () =>
        (await this.liste('/v1/sos?status=active&limit=500'))
          .map((x): SahaSos => {
            const lat = kesir(x.latitude, 90);
            const lng = kesir(x.longitude, 180);
            const varMi = lat !== null && lng !== null;
            return {
              id: str(x.id), uid: str(x.uid), acenteId: str(x.agency_id), ad: str(x.user_name), telefon: str(x.user_tel),
              seferAd: str(x.trip_name), otelAd: str(x.hotel_name), lat: varMi ? lat : null, lng: varMi ? lng : null,
              dogruluk: typeof x.accuracy === 'number' && x.accuracy >= 0 ? x.accuracy : null,
              konumZaman: isoTarih(x.location_at), zaman: isoTarih(x.created_at), gordu: str(x.acked_by_name),
            };
          })
          .sort((a, b) => (b.zaman?.getTime() ?? 0) - (a.zaman?.getTime() ?? 0)),
      cb,
      hata,
      ARALIK.sos,
    );
  }
  async sosGordum(id: string) {
    await this.istek(`/v1/sos/${yol(id)}/ack`, { yontem: 'POST' });
    this.b.tazele();
  }
  async sosCozuldu(id: string) {
    await this.istek(`/v1/sos/${yol(id)}/resolve`, { govde: { resolution: 'resolved' } });
    this.b.tazele();
  }
  /** Acente başına GET /v1/locations?agency_id= (RTDB'deki acente başına dinleyicinin karşılığı). */
  konumlariDinle(acenteIdler: string[], cb: (m: Map<string, SahaKonum>) => void, hata: (acenteId: string, e: Error) => void) {
    const parcalar = new Map<string, Map<string, SahaKonum>>();
    const yay = () => {
      const m = new Map<string, SahaKonum>();
      for (const [a, p] of parcalar) for (const [uid, k] of p) m.set(`${a}/${uid}`, k);
      cb(m);
    };
    const kapat = acenteIdler.map((a) =>
      this.izle(
        async () => {
          const p = new Map<string, SahaKonum>();
          for (const v of (await this.istek<{ items?: J[] }>(`/v1/locations?agency_id=${yol(a)}`)).items ?? []) {
            const k = konumCoz(v);
            if (k) p.set(str(v.uid), k);
          }
          return p;
        },
        (p) => {
          parcalar.set(a, p);
          yay();
        },
        (e) => {
          parcalar.delete(a);
          yay();
          hata(a, e);
        },
        ARALIK.konum,
      ),
    );
    if (!acenteIdler.length) queueMicrotask(() => cb(new Map()));
    return () => kapat.forEach((f) => f());
  }
}

// ====================================================================== bildirimler

export class ApiBildirim extends Alt implements Acik<BildirimVerisi> {
  /** Tüm uygulamalara genel bildirim (yalnız süper admin; sunucu herkese açık konuya push da gönderir). */
  async genelGonder(baslik: string, mesaj: string, tur: GenelTur): Promise<string> {
    const { b, m } = denetle(baslik, mesaj);
    const r = await this.istek<{ id?: string }>('/v1/admin/genel-bildirimler', { govde: { title: b, message: m, tur } });
    this.b.tazele();
    return str(r.id);
  }

  /** Acente ya da sefer duyurusu: hedef başına POST /v1/notifications (sunucu push'u da gönderir). */
  async duyuruGonder(hedefler: DuyuruHedefi[], baslik: string, mesaj: string) {
    const { b, m } = denetle(baslik, mesaj);
    if (!hedefler.length) throw new Error('En az bir alıcı seçin.');
    for (const h of hedefler) await this.istek('/v1/notifications', { govde: { agency_id: h.acenteId, title: b, message: m, ...(h.seferId ? { trip_id: h.seferId } : {}) } });
    this.b.tazele();
    return hedefler.length;
  }

  async seferler(acenteId: string): Promise<Sefer[]> {
    return (await this.liste(`/v1/trips?agency_id=${yol(acenteId)}`))
      .map((x): Sefer => ({ id: str(x.id), ad: str(x.name) || 'Adsız sefer', yer: str(x.location), baslangic: isoTarih(x.start_date), bitis: isoTarih(x.end_date) }))
      .sort((a, b) => (b.baslangic?.getTime() ?? 0) - (a.baslangic?.getTime() ?? 0) || a.ad.localeCompare(b.ad, 'tr'));
  }

  /** Genel bildirimler ve tüm acentelerin duyuruları; biri okunamazsa diğeri sürer, hata ayrıca bildirilir. */
  gecmisDinle(cb: (l: GecmisKaydi[]) => void, hata: (kaynak: 'genel' | 'duyuru', e: Error) => void) {
    let genel: GecmisKaydi[] = [];
    let duyuru: GecmisKaydi[] = [];
    const yay = () => cb([...genel, ...duyuru].sort((a, b) => (b.zaman?.getTime() ?? Infinity) - (a.zaman?.getTime() ?? Infinity)));
    const k1 = this.izle(
      async () =>
        (await this.liste('/v1/admin/genel-bildirimler?limit=50')).map(
          (x): GecmisKaydi => ({
            id: str(x.id), tur: 'genel', baslik: str(x.title), mesaj: str(x.message), zaman: isoTarih(x.created_at), genelTur: str(x.tur),
            acenteId: '', seferId: '', kisiye: false, gonderenAd: str(x.created_by_ad), kaynak: '',
          }),
        ),
      (l) => {
        genel = l;
        yay();
      },
      (e) => {
        genel = [];
        yay();
        hata('genel', e);
      },
    );
    const k2 = this.izle(
      async () =>
        (await this.liste('/v1/notifications?limit=100')).map(
          (x): GecmisKaydi => ({
            id: str(x.id), tur: 'duyuru', baslik: str(x.title), mesaj: str(x.message), zaman: isoTarih(x.created_at), genelTur: '',
            acenteId: str(x.agency_id), seferId: str(x.trip_id), kisiye: str(x.target_user_id) !== '', gonderenAd: str(x.created_by_ad), kaynak: '',
          }),
        ),
      (l) => {
        duyuru = l;
        yay();
      },
      (e) => {
        duyuru = [];
        yay();
        hata('duyuru', e);
      },
    );
    return () => {
      k1();
      k2();
    };
  }

  async sil(k: Pick<GecmisKaydi, 'id' | 'tur'>) {
    await this.istek(k.tur === 'genel' ? `/v1/admin/genel-bildirimler/${yol(k.id)}` : `/v1/notifications/${yol(k.id)}`, { yontem: 'DELETE' });
    this.b.tazele();
  }
}

// ====================================================================== rehber (gezilecek yerler)

export class ApiRehber extends Alt implements Acik<RehberVerisi> {
  /** gorsel_id → file_id (görsel adresi için). */
  private dosyalar = new Map<string, string>();

  dinle(oku: (m: Map<string, PanelKayit>) => void, hata: (e: Error) => void) {
    return this.izle(
      async () => {
        const m = new Map<string, PanelKayit>();
        for (const x of await this.liste('/v1/public/rehber-mekanlar', { oturumsuz: true })) {
          const veri = nesne(x.veri);
          const id = str(x.id);
          m.set(id, {
            id, veri: Object.keys(veri).length ? (veri as unknown as MekanVerisi) : null, durum: x.durum === 'gizli' ? 'gizli' : 'aktif', yeni: x.yeni === true,
            sira: Number.isInteger(x.sira) ? (x.sira as number) : null, gorselId: str(x.gorsel_id), gorselKaldir: x.gorsel_kaldir === true,
            gorselYazar: str(x.gorsel_yazar), guncellendi: isoTarih(x.updated_at), guncelleyen: str(x.updated_by_ad),
          });
        }
        return m;
      },
      oku,
      hata,
    );
  }

  /** Kayıt (görsel hariç). `veri` null: metinler uygulamadaki haliyle kalır (sunucuda boş nesne). */
  async kaydet(id: string, k: KayitGirdisi) {
    await this.istek(`/v1/admin/rehber-mekanlar/${yol(id)}`, {
      yontem: 'PUT',
      govde: { veri: k.veri ?? {}, durum: k.durum, yeni: k.yeni, sira: k.sira ?? null, gorsel_kaldir: k.gorselKaldir, gorsel_yazar: k.gorselYazar.slice(0, 120) },
    });
    this.b.tazele();
  }

  /** Yeni görsel: dosya yüklenir (/v1/files), görsel kaydı açılır, mekân ona bağlanır, eski görsel silinir. */
  async gorselYukle(id: string, b64: string, en: number, boy: number, eskiId: string) {
    if (b64.length > GORSEL_SINIR) throw new Error('Görsel çok büyük; daha küçük bir görsel seçin.');
    const baytlar = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const form = new FormData();
    form.append('kind', 'rehber_gorsel');
    form.append('file', new Blob([baytlar], { type: 'image/webp' }), `${id}.webp`);
    const dosya = await this.istek<{ file: J }>('/v1/files', { form });
    const fileId = str(dosya.file.id);
    // Görsel kaydı mekânın var olmasını ister (panelde yeni eklenen yer henüz kaydedilmemiş olabilir).
    await this.istek(`/v1/admin/rehber-mekanlar/${yol(id)}`, { yontem: 'PUT', govde: { gorsel_kaldir: false } });
    const gid = `${id.slice(0, 40)}-${Date.now().toString(36)}`;
    await this.istek('/v1/admin/rehber-gorseller', { govde: { id: gid, mekan_id: id, file_id: fileId, en, boy } });
    await this.istek(`/v1/admin/rehber-mekanlar/${yol(id)}`, { yontem: 'PUT', govde: { gorsel_id: gid, gorsel_kaldir: false } });
    this.dosyalar.set(gid, fileId);
    if (eskiId) await this.istek(`/v1/admin/rehber-gorseller/${yol(eskiId)}`, { yontem: 'DELETE' }).catch(() => {});
    this.b.tazele();
    return gid;
  }

  async gorselSil(id: string, gorselId: string) {
    await this.istek(`/v1/admin/rehber-mekanlar/${yol(id)}`, { yontem: 'PUT', govde: { gorsel_id: '' } });
    if (gorselId) await this.istek(`/v1/admin/rehber-gorseller/${yol(gorselId)}`, { yontem: 'DELETE' }).catch(() => {});
    this.b.tazele();
  }

  /** Önizleme için data: URL (CSP img-src yalnız 'self' ve data: izinli); yoksa ''. */
  async gorselAdresi(gorselId: string) {
    if (!gorselId) return '';
    let fileId = this.dosyalar.get(gorselId);
    if (!fileId) {
      for (const g of await this.liste('/v1/public/rehber-gorseller', { oturumsuz: true })) this.dosyalar.set(str(g.id), str(g.file_id));
      fileId = this.dosyalar.get(gorselId);
    }
    if (!fileId) return '';
    const r = await this.istek<Response>(`/v1/files/${yol(fileId)}`, { ham: true, oturumsuz: true });
    const blob = await r.blob();
    return new Promise<string>((coz, red) => {
      const o = new FileReader();
      o.onload = () => coz(String(o.result));
      o.onerror = () => red(o.error);
      o.readAsDataURL(blob);
    });
  }

  /** Panel kaydını tamamen siler: uygulamadan gelen yer ilk haline döner, panelde eklenen yer silinir. */
  async sil(k: PanelKayit) {
    await this.istek(`/v1/admin/rehber-mekanlar/${yol(k.id)}`, { yontem: 'DELETE' });
    if (k.gorselId) await this.istek(`/v1/admin/rehber-gorseller/${yol(k.gorselId)}`, { yontem: 'DELETE' }).catch(() => {});
    await this.istek(`/v1/admin/rehber-notlari/${yol(k.id)}`, { yontem: 'DELETE' }).catch(() => {});
    this.b.tazele();
  }

  aiDinle(oku: (l: AiIstek[]) => void, hata: (e: Error) => void) {
    return this.izle(
      async () =>
        (await this.liste('/v1/admin/rehber-ai-istekleri')).slice(0, 20).map((x): AiIstek => {
          const durum = (['bekliyor', 'isleniyor', 'tamam', 'hata'].includes(str(x.durum)) ? x.durum : 'bekliyor') as AiIstek['durum'];
          return {
            id: str(x.id), ad: str(x.ad), ipucu: str(x.ipucu), durum, hata: str(x.hata), mekanId: str(x.mekan_id), gorsel: x.gorsel === true,
            isteyen: str(x.isteyen_ad), zaman: isoTarih(x.guncellendi) ?? isoTarih(x.created_at),
          };
        }),
      oku,
      hata,
    );
  }

  async aiIste(ad: string, ipucu: string) {
    await this.istek('/v1/admin/rehber-ai-istekleri', { govde: { ad: ad.trim().slice(0, 120), ipucu: ipucu.trim().slice(0, 500) } });
    this.b.tazele();
  }

  async aiSil(id: string) {
    await this.istek(`/v1/admin/rehber-ai-istekleri/${yol(id)}`, { yontem: 'DELETE' });
    this.b.tazele();
  }

  async notOku(id: string) {
    const n = (await this.liste('/v1/admin/rehber-notlari')).find((x) => x.id === id);
    return str(n?.not);
  }
  async notKaydet(id: string, not: string) {
    if (!not.trim()) await this.istek(`/v1/admin/rehber-notlari/${yol(id)}`, { yontem: 'DELETE' });
    else await this.istek(`/v1/admin/rehber-notlari/${yol(id)}`, { yontem: 'PUT', govde: { not: not.slice(0, 4000) } });
  }
}

// ====================================================================== muhasebe

function hareketCoz(x: J): Hareket {
  return {
    id: str(x.id), tur: x.tur as Hareket['tur'], kategori: (x.kategori as Hareket['kategori']) || 'diger', acenteId: str(x.acente_id),
    aciklama: str(x.aciklama), tutar: Number(x.tutar) || 0, tarih: str(x.tarih), odenen: Number(x.odenen) || 0,
    ekleyenAd: str(x.ekleyen_ad), guncelleyenAd: str(x.guncelleyen_ad),
  };
}

export class ApiMuhasebe extends Alt implements Acik<MuhasebeVerisi> {
  private hareketler = new Map<string, Hareket>();

  sozlesmeDinle(acenteId: string, oku: (s: Sozlesme | null) => void, hata: (e: Error) => void) {
    return this.izle(
      async () => ucretOku((await this.istek<{ ucret: J | null }>(`/v1/muhasebe/acente-ucretleri/${yol(acenteId)}`)).ucret),
      oku,
      hata,
    );
  }

  async sozlesmeKaydet(acenteId: string, s: Sozlesme) {
    await this.istek(`/v1/muhasebe/acente-ucretleri/${yol(acenteId)}`, {
      yontem: 'PUT',
      govde: { donem: s.donem, tutar: s.donem === 'yok' ? 0 : s.tutar, kisi_basi: s.kisiBasi || null, ...(s.baslangic ? { baslangic: s.baslangic } : {}), not: s.not },
    });
    this.b.tazele();
  }

  hareketleriDinle(oku: (h: Hareket[]) => void, hata: (e: Error) => void, acenteId?: string) {
    const q = acenteId ? `?acente_id=${yol(acenteId)}&limit=5000` : '?limit=5000';
    return this.izle(
      async () => {
        const l = (await this.liste(`/v1/muhasebe/hareketler${q}`)).map(hareketCoz).sort((a, b) => b.tarih.localeCompare(a.tarih));
        for (const h of l) this.hareketler.set(h.id, h);
        return l;
      },
      oku,
      hata,
    );
  }

  async hareketEkle(h: HareketGirdisi) {
    await this.istek('/v1/muhasebe/hareketler', { govde: { tur: h.tur, kategori: h.kategori, acente_id: h.acenteId || null, aciklama: h.aciklama, tutar: h.tutar, tarih: h.tarih } });
    this.b.tazele();
  }

  /** Dönem borcu: tutar ve kimlik (acente_<id>_<dönem>) sunucuda ücret belgesinden doğrulanır. */
  async donemBorcuEkle(acenteId: string, tarih: string) {
    const u = ucretOku((await this.istek<{ ucret: J | null }>(`/v1/muhasebe/acente-ucretleri/${yol(acenteId)}`)).ucret);
    if (!u || u.donem === 'yok' || !u.tutar) throw new Error('Önce aylık ya da yıllık paket ücretini kaydedin.');
    const donem = u.donem === 'yillik' ? tarih.slice(0, 4) : tarih.slice(0, 7);
    try {
      await this.istek('/v1/muhasebe/hareketler', {
        govde: { tur: 'acente_borcu', kategori: 'diger', acente_id: acenteId, aciklama: `${donem} ${u.donem === 'yillik' ? 'yıllık' : 'aylık'} paket ücreti`, tutar: u.tutar, tarih },
      });
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 409) throw new Error('Bu dönemin borcu daha önce kaydedilmiş.');
      throw e;
    }
    this.b.tazele();
  }

  /** Kişi başı ücret için acentenin hacı (misafir) sayısı. */
  async haciSayisi(acenteId: string) {
    return (await this.liste(`/v1/users?agency_id=${yol(acenteId)}&type=misafir&limit=5000`)).length;
  }

  async hareketSil(id: string) {
    await this.istek(`/v1/muhasebe/hareketler/${yol(id)}`, { yontem: 'DELETE' });
    this.hareketler.delete(id);
    this.b.tazele();
  }

  /** Sunucu toplam ödeneni ister (yalnız artar, tutarı aşamaz). */
  async borcaOde(id: string, tutar: number) {
    let h = this.hareketler.get(id);
    if (!h) {
      for (const x of (await this.liste('/v1/muhasebe/hareketler?tur=borc&limit=5000')).map(hareketCoz)) this.hareketler.set(x.id, x);
      h = this.hareketler.get(id);
    }
    if (!h || h.tur !== 'borc') throw new Error('Borç kaydı bulunamadı.');
    if (tutar > h.tutar - h.odenen) throw new Error('Ödeme, kalan borcu aşamaz.');
    const r = await this.istek<{ hareket: J }>(`/v1/muhasebe/hareketler/${yol(id)}`, { yontem: 'PATCH', govde: { odenen: h.odenen + tutar } });
    this.hareketler.set(id, hareketCoz(r.hareket));
    this.b.tazele();
  }
}
