// Acente paneli veri katmanı, API modu (config.ts ARKA_UC = 'api'): umre-api (PHP + PostgreSQL), Firebase YOK.
// Arayüz ve davranış FirebaseAcenteVeri (veri.ts) ile aynı (AcenteVeri). Sözleşme: uygulama deposu
// server/umre-api/API_SOZLESME.md §3, §6 (rt/poll), §7 (kullanıcı/sefer/otel/oda/katılım), P2.3 (etkinlik), P3.6 (muhasebe),
// P5 (sos, konum). Yetki sunucuda: acente admini yalnız kendi acentesi (başka acente 404/403).
// Firebase'den farklar (bilerek):
//  - Canlı dinleme yok: açılışta hepsi çekilir; /v1/rt/poll (agency:<A>, sos:<A>) 10 sn'de bir yoklanır, olay gelince
//    ya da 60 sn'de bir yeniden çekilir. Yazmadan sonra hemen yenilenir.
//  - Hesap açma sunucuda tek işlem (POST /v1/admin/accounts): users + ilk şifre + giriş ID'si. RTDB roles aynası ve
//    guide_assignments yazımı YOK (sunucu sefer/rehber yetkisini trip_managers ve users.rehber_uid'den kendisi çözer).
//  - Yeni giriş bilgisi: POST /v1/admin/reset-secret (aynı hesap, yeni PIN/şifre; hesap yeniden açılmaz).
import { ucretOku } from '../lib/acente-ucret';
import { ApiHatasi, ApiOturum, yokla } from '../panel-ortak/api-oturum';
import { ApiPanelOturumu, zamanOku } from '../panel-ortak/api-kisi';
import type { BeklenenAcente, GirisHatasi, OturumKisi } from '../panel-ortak/oturum';
import type { AcenteBilgi, AcenteOzet, AcenteVeri } from './veri';
import type {
  AcenteHareket, Atama, Durum, EtkinlikGirdisi, GirisBilgisi, KatilimKodu, Kisi, KisiGirdisi, Konaklama, Konum, OdaGirdisi, OtelGirdisi,
  SeferGirdisi, Sehir,
} from './tipler';

type Nesne = Record<string, unknown>;
type Liste = { items?: Nesne[] };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const sayi = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const enlem = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const sehir = (v: unknown): Sehir => (str(v).toLocaleLowerCase('tr') === 'medine' ? 'Medine' : 'Mekke');
const konak = (d: Nesne, s: 'mekke' | 'medine'): Konaklama => ({ sefer: str(d[`${s}_seferi_id`]), otel: str(d[`${s}_otel_id`]), oda: str(d[`${s}_oda_id`]) });
const bosaNull = (v: string) => (v ? v : null);
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const yol = (v: string) => encodeURIComponent(v);

function kisiOku(d: Nesne): Kisi {
  return {
    id: str(d.id), ad: str(d.user_name), tur: str(d.user_type), loginId: str(d.login_id), telefon: str(d.user_tel), tc: str(d.user_tc),
    cinsiyet: str(d.cinsiyet), dogum: str(d.dogum_tarihi), bireysel: d.account_kind === 'bireysel', rehberUid: str(d.rehber_uid),
    mekke: konak(d, 'mekke'), medine: konak(d, 'medine'), sonAktif: zamanOku(d.last_active_at) ?? zamanOku(d.updated_at),
    konumIzni: d.account_kind !== 'bireysel' || d.location_consent === true,
  };
}

function konaklamaAlanlari(g: Pick<KisiGirdisi, 'mekke' | 'medine'>) {
  return {
    mekke_seferi_id: bosaNull(g.mekke.sefer), mekke_otel_id: bosaNull(g.mekke.otel), mekke_oda_id: bosaNull(g.mekke.oda),
    medine_seferi_id: bosaNull(g.medine.sefer), medine_otel_id: bosaNull(g.medine.otel), medine_oda_id: bosaNull(g.medine.oda),
  };
}

const RT_ARALIK = 10_000;
const TAM_ARALIK = 60_000;
const KONUM_ARALIK = 15_000;

export class ApiAcenteVeri implements AcenteVeri {
  private api = new ApiOturum('acente');
  private oturumu: ApiPanelOturumu;
  private sonDurum: Durum | null = null;
  private tetik = new Set<() => void>();

  constructor(beklenen?: BeklenenAcente) {
    this.oturumu = new ApiPanelOturumu(this.api, 'acente', beklenen);
  }

  oturum(cb: (k: OturumKisi | null, hata?: GirisHatasi) => void) {
    this.oturumu.dinle(cb);
  }
  girisYap(loginId: string, sifre: string) {
    return this.oturumu.girisYap(loginId, sifre);
  }
  cikis() {
    return this.oturumu.cikis();
  }
  private get acenteId() {
    const a = this.oturumu.ben?.agencyId;
    if (!a) throw new Error('Oturum yok');
    return a;
  }
  private istek<T>(yolu: string, yontem = 'GET', govde?: unknown) {
    return this.api.istek<T>(yolu, { yontem, ...(govde === undefined ? {} : { govde }) });
  }
  /** Yazmadan sonra ekranı hemen tazele. */
  private yenile() {
    for (const f of this.tetik) f();
  }

  async acente(): Promise<AcenteBilgi | null> {
    try {
      const { agency: a } = await this.istek<{ agency: Nesne }>(`/v1/agencies/${yol(this.acenteId)}`);
      // Logo: API'de acente kaydı logo_base64 taşımaz (dosya modülü, logo_file_id); taşırsa kullanılır.
      return { ad: str(a.name), telefon: str(a.phone), eposta: str(a.email), adres: str(a.address), logo: str(a.logo_base64), demo: a.demo_seed === true };
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 404) return null;
      throw e;
    }
  }

  async ozet(): Promise<AcenteOzet> {
    const A = yol(this.acenteId);
    const say = (u: string) => this.istek<Liste>(u).then((r) => r.items?.length ?? 0).catch(() => null);
    const [haci, sefer, otel] = await Promise.all([say(`/v1/users?agency_id=${A}&type=misafir&limit=5000`), say(`/v1/trips?agency_id=${A}`), say(`/v1/hotels?agency_id=${A}`)]);
    return { haci, sefer, otel };
  }

  /** Tüm kaynaklar; okunamayan kaynak `hatalar`a girer, diğerleri gelir (Firestore'daki ayrı dinleyiciler gibi). */
  private async hepsi(A: string): Promise<Durum> {
    const a = yol(A);
    const liste = (u: string) => this.istek<Liste>(u).then((r) => r.items ?? []);
    const kaynaklar = {
      kisiler: liste(`/v1/users?agency_id=${a}&limit=5000`),
      seferler: liste(`/v1/trips?agency_id=${a}`),
      oteller: liste(`/v1/hotels?agency_id=${a}`),
      odalar: liste(`/v1/rooms?agency_id=${a}`),
      etkinlikler: liste(`/v1/events?agency_id=${a}&limit=1000`),
      sos: liste(`/v1/sos?agency_id=${a}&status=active`),
      talepler: liste(`/v1/agencies/${a}/link-requests`),
      atamalar: liste(`/v1/trip-managers?agency_id=${a}`),
      kodlar: liste(`/v1/agencies/${a}/codes`),
      ucret: this.istek<{ ucret: Nesne | null }>(`/v1/muhasebe/acente-ucretleri/${a}`).then((r) => r.ucret),
      hareketler: liste(`/v1/muhasebe/hareketler?acente_id=${a}`),
    };
    const adlar = Object.keys(kaynaklar) as (keyof typeof kaynaklar)[];
    const sonuc = await Promise.allSettled(adlar.map((k) => kaynaklar[k]));
    const al = <T,>(k: keyof typeof kaynaklar, yedek: T): T => {
      const s = sonuc[adlar.indexOf(k)];
      return s.status === 'fulfilled' ? (s.value as T) : yedek;
    };
    const L = (k: keyof typeof kaynaklar) => al<Nesne[]>(k, []);
    const d: Durum = {
      kisiler: L('kisiler').map(kisiOku).sort((x, y) => x.ad.localeCompare(y.ad, 'tr')),
      seferler: L('seferler').map((x) => ({ id: str(x.id), ad: str(x.name), yer: sehir(x.location), not: str(x.note), baslangic: zamanOku(x.start_date), bitis: zamanOku(x.end_date) }))
        .sort((x, y) => (x.baslangic?.getTime() ?? 0) - (y.baslangic?.getTime() ?? 0)),
      oteller: L('oteller').map((x) => ({
        id: str(x.id), ad: str(x.name), sehir: sehir(x.city), adres: str(x.address), telefon: str(x.phone), kapasite: sayi(x.capacity), seferId: str(x.trip_id),
        lat: enlem(x.lat), lng: enlem(x.lng),
      })).sort((x, y) => x.ad.localeCompare(y.ad, 'tr')),
      odalar: L('odalar').map((x) => ({ id: str(x.id), otelId: str(x.hotel_id), no: str(x.room_number), kapasite: sayi(x.capacity), cinsiyet: str(x.gender), not: str(x.note) }))
        .sort((x, y) => x.no.localeCompare(y.no, 'tr', { numeric: true })),
      etkinlikler: L('etkinlikler').map((x) => ({
        id: str(x.id), baslik: str(x.title), aciklama: str(x.description), tarih: zamanOku(x.date), saat: str(x.time) || '09:00', sure: sayi(x.duration), seferId: str(x.trip_id) || null,
      })).sort((x, y) => (x.tarih?.getTime() ?? 0) - (y.tarih?.getTime() ?? 0) || x.saat.localeCompare(y.saat)),
      sos: L('sos').map((x) => ({
        id: str(x.id), uid: str(x.uid), ad: str(x.user_name), telefon: str(x.user_tel), seferAd: str(x.trip_name), otelAd: str(x.hotel_name),
        lat: enlem(x.latitude), lng: enlem(x.longitude), zaman: zamanOku(x.created_at), gordu: str(x.acked_by_name),
      })).sort((x, y) => (y.zaman?.getTime() ?? 0) - (x.zaman?.getTime() ?? 0)),
      talepler: L('talepler').map((x) => ({ uid: str(x.uid), ad: str(x.user_name), eposta: str(x.email), telefon: str(x.phone), cinsiyet: str(x.gender), zaman: zamanOku(x.created_at), kod: str(x.code) })),
      atamalar: L('atamalar').map((x): Atama => ({ id: str(x.id), seferId: str(x.trip_id), rehberUid: str(x.user_id) })),
      kodlar: L('kodlar').map((x): KatilimKodu | null => {
        const bitis = zamanOku(x.expires_at);
        return bitis && bitis.getTime() < Date.now() ? null : { kod: str(x.code), not: str(x.note), bitis };
      }).filter((x): x is KatilimKodu => x !== null).sort((x, y) => (y.bitis?.getTime() ?? 0) - (x.bitis?.getTime() ?? 0)),
      ucret: sonuc[adlar.indexOf('ucret')].status === 'fulfilled' ? ucretOku(al<Nesne | null>('ucret', null)) : undefined,
      hareketler: L('hareketler').filter((x) => x.tur === 'acente_borcu' || x.tur === 'acente_tahsilati')
        .map((x): AcenteHareket => ({ id: str(x.id), tur: x.tur === 'acente_borcu' ? 'acente_borcu' : 'acente_tahsilati', tutar: sayi(x.tutar), tarih: str(x.tarih), aciklama: str(x.aciklama) }))
        .sort((x, y) => y.tarih.localeCompare(x.tarih)),
      hatalar: adlar.filter((_, i) => sonuc[i].status === 'rejected'),
      yuklendi: true,
    };
    return d;
  }

  dinle(cb: (d: Durum) => void) {
    const A = this.acenteId;
    let imlec = 0;
    const yay = (d: Durum) => {
      this.sonDurum = d;
      cb(d);
    };
    const tam = yokla(() => this.hepsi(A), yay, () => {}, TAM_ARALIK, this.tetik);
    // Gerçek zaman: olay yalnız "yenile" sinyali (sözleşme §6). İlk çağrı imleci alır; hata yoklamayı durdurmasın.
    const rt = yokla(async () => {
      try {
        const r = await this.api.istek<{ events?: unknown[]; next?: number }>(`/v1/rt/poll?k=${yol(`agency:${A},sos:${A}`)}&since=${imlec}`);
        const ilk = imlec === 0;
        imlec = typeof r.next === 'number' ? r.next : imlec;
        return !ilk && (r.events?.length ?? 0) > 0;
      } catch {
        return false;
      }
    }, (degisti) => degisti && this.yenile(), () => {}, RT_ARALIK);
    return () => {
      tam();
      rt();
    };
  }

  // ------------------------------------------------------------------ kişiler (hacı, rehber)
  async kisiEkle(tur: 'misafir' | 'rehber', g: KisiGirdisi): Promise<GirisBilgisi> {
    const A = this.acenteId;
    if (g.tc) {
      const { items } = await this.istek<Liste>(`/v1/users?agency_id=${yol(A)}&tc=${yol(g.tc)}`);
      if ((items ?? []).length) throw new Error('Bu T.C. kimlik numarasıyla acentenizde kayıtlı bir kişi var.');
    }
    const y = await this.istek<{ uid: string; login_id: string; secret: string }>('/v1/admin/accounts', 'POST', {
      user_type: tur, agency_id: A, user_name: g.ad, user_tel: g.telefon, user_tc: g.tc,
      ...(g.cinsiyet ? { cinsiyet: g.cinsiyet } : {}), ...(g.dogum ? { dogum_tarihi: g.dogum } : {}),
      ...(tur === 'misafir' && g.rehberUid ? { rehber_uid: g.rehberUid } : {}),
    });
    if (tur === 'misafir') {
      const k = konaklamaAlanlari(g);
      if (Object.values(k).some((v) => v !== null)) {
        try {
          await this.istek(`/v1/users/${yol(y.uid)}`, 'PATCH', k);
        } catch (e) {
          // Yarım kayıt kalmasın (Firebase'deki geriAl gibi).
          await this.istek(`/v1/users/${yol(y.uid)}`, 'DELETE').catch(() => {});
          throw e;
        }
      }
    }
    this.yenile();
    return { loginId: y.login_id, sifre: y.secret };
  }

  async kisiGuncelle(k: Kisi, g: KisiGirdisi) {
    await this.istek(`/v1/users/${yol(k.id)}`, 'PATCH', {
      user_name: g.ad, user_tel: g.telefon || null,
      ...(k.bireysel ? {} : { user_tc: g.tc || null, cinsiyet: g.cinsiyet || null, dogum_tarihi: g.dogum || null }),
      ...(k.tur === 'misafir' ? { ...konaklamaAlanlari(g), rehber_uid: g.rehberUid || null } : {}),
    });
    this.yenile();
  }

  async kisiSil(k: Kisi) {
    if (k.bireysel) {
      // Kendi hesabıyla katılmış kullanıcı silinmez, acenteden çıkarılır (atamalar sunucuda temizlenir).
      await this.istek(`/v1/users/${yol(k.id)}/unlink`, 'POST', {});
    } else {
      const d = this.sonDurum;
      if (k.tur === 'rehber' && d) {
        await Promise.allSettled([
          ...d.atamalar.filter((x) => x.rehberUid === k.id).map((a) => this.istek(`/v1/trip-managers/${yol(a.seferId)}/${yol(k.id)}`, 'DELETE')),
          ...d.kisiler.filter((x) => x.rehberUid === k.id).map((h) => this.istek(`/v1/users/${yol(h.id)}`, 'PATCH', { rehber_uid: null })),
        ]);
      }
      await this.istek(`/v1/users/${yol(k.id)}`, 'DELETE');
    }
    this.yenile();
  }

  async yeniGiris(k: Kisi): Promise<GirisBilgisi> {
    if (k.bireysel) throw new Error('Bu kişi uygulamaya kendi Google/Apple hesabıyla giriyor; şifresi yoktur.');
    if (k.tur !== 'misafir' && k.tur !== 'rehber') throw new Error('Bu hesabın şifresi buradan yenilenemez.');
    const y = await this.istek<{ login_id: string; secret: string }>('/v1/admin/reset-secret', 'POST', { uid: k.id });
    this.yenile();
    return { loginId: y.login_id, sifre: y.secret };
  }

  async ilkSifreler() {
    const { items } = await this.istek<{ items?: Nesne[] }>(`/v1/ilk-sifreler?agency_id=${yol(this.acenteId)}`);
    return new Map((items ?? []).filter((x) => typeof x.sifre === 'string' && (x.user_type === 'misafir' || x.user_type === 'rehber'))
      .map((x) => [str(x.user_id), x.sifre as string]));
  }

  konumlariDinle(cb: (m: Map<string, Konum>) => void, hata: (e: Error) => void) {
    const A = yol(this.acenteId);
    return yokla(() => this.istek<{ items?: Nesne[] }>(`/v1/locations?agency_id=${A}`), (r) => {
      const m = new Map<string, Konum>();
      const simdi = Date.now();
      for (const v of r.items ?? []) {
        const lat = v.latitude, lng = v.longitude, t = v.timestamp, acc = v.accuracy;
        if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180 || typeof t !== 'number' || t <= 0 || t > simdi + 300000) continue;
        m.set(str(v.uid), { lat, lng, zaman: new Date(t), dogruluk: typeof acc === 'number' && acc >= 0 ? acc : null });
      }
      cb(m);
    }, hata, KONUM_ARALIK);
  }

  // ------------------------------------------------------------------ sefer, otel, oda
  private async kaydet(kol: 'trips' | 'hotels' | 'rooms' | 'events', tekil: string, veri: Nesne, id?: string): Promise<string> {
    const sonuc = id
      ? await this.istek<Record<string, Nesne>>(`/v1/${kol}/${yol(id)}`, 'PATCH', veri)
      : await this.istek<Record<string, Nesne>>(`/v1/${kol}`, 'POST', kol === 'rooms' ? veri : { ...veri, agency_id: this.acenteId });
    this.yenile();
    return str(sonuc[tekil]?.id) || str(sonuc.id) || id || '';
  }
  seferKaydet(g: SeferGirdisi, id?: string) {
    return this.kaydet('trips', 'trip', { name: g.ad, location: g.yer, note: g.not || null, start_date: iso(g.baslangic), end_date: iso(g.bitis) }, id);
  }
  async seferSil(id: string) {
    const d = this.sonDurum;
    if (d?.kisiler.some((k) => k.mekke.sefer === id || k.medine.sefer === id)) throw new Error('Bu sefere atanmış hacılar var. Önce hacıları başka sefere alın.');
    if (d?.oteller.some((o) => o.seferId === id)) throw new Error('Bu sefere bağlı oteller var. Önce otelleri silin ya da başka sefere bağlayın.');
    await this.istek(`/v1/trips/${yol(id)}`, 'DELETE'); // sefer yöneticileri sunucuda aynı işlemde kalkar
    this.yenile();
  }
  otelKaydet(g: OtelGirdisi, id?: string) {
    return this.kaydet('hotels', 'hotel', {
      name: g.ad, city: g.sehir, address: g.adres || null, phone: g.telefon || null, capacity: g.kapasite, trip_id: g.seferId || null, lat: g.lat, lng: g.lng,
    }, id);
  }
  async otelSil(id: string) {
    if (this.sonDurum?.kisiler.some((k) => k.mekke.otel === id || k.medine.otel === id)) throw new Error('Bu otelde kalan hacılar var. Önce hacıları başka otele alın.');
    await this.istek(`/v1/hotels/${yol(id)}`, 'DELETE'); // odalar sunucuda aynı işlemde silinir
    this.yenile();
  }
  odaKaydet(g: OdaGirdisi, id?: string) {
    return this.kaydet('rooms', 'room', { hotel_id: g.otelId, room_number: g.no, capacity: g.kapasite, gender: g.cinsiyet || null, note: g.not || null }, id);
  }
  async odaSil(id: string) {
    if (this.sonDurum?.kisiler.some((k) => k.mekke.oda === id || k.medine.oda === id)) throw new Error('Bu odada kalan hacılar var. Önce hacıları başka odaya alın.');
    await this.istek(`/v1/rooms/${yol(id)}`, 'DELETE');
    this.yenile();
  }
  async odayaYerlestir(kisiId: string, s: Sehir, k: Konaklama) {
    const on = s === 'Mekke' ? 'mekke' : 'medine';
    await this.istek(`/v1/users/${yol(kisiId)}`, 'PATCH', { [`${on}_seferi_id`]: bosaNull(k.sefer), [`${on}_otel_id`]: bosaNull(k.otel), [`${on}_oda_id`]: bosaNull(k.oda) });
    this.yenile();
  }

  // ------------------------------------------------------------------ program
  async etkinlikKaydet(g: EtkinlikGirdisi, id?: string) {
    if (!g.tarih && !id) throw new Error('Etkinlik tarihi gerekli.');
    await this.kaydet('events', 'event', {
      title: g.baslik, description: g.aciklama || null, ...(g.tarih ? { date: g.tarih.toISOString() } : {}), time: g.saat || null, duration: g.sure, trip_id: g.seferId || null,
    }, id);
  }
  async etkinlikSil(id: string) {
    await this.istek(`/v1/events/${yol(id)}`, 'DELETE');
    this.yenile();
  }

  // ------------------------------------------------------------------ rehber ataması (sefer bazlı)
  async rehberAta(seferId: string, rehberUid: string, atanmis: boolean) {
    if (atanmis) await this.istek('/v1/trip-managers', 'POST', { trip_id: seferId, user_id: rehberUid });
    else await this.istek(`/v1/trip-managers/${yol(seferId)}/${yol(rehberUid)}`, 'DELETE');
    this.yenile();
  }

  // ------------------------------------------------------------------ SOS
  async sosGordum(id: string) {
    await this.istek(`/v1/sos/${yol(id)}/ack`, 'POST', {});
    this.yenile();
  }
  async sosCozuldu(id: string) {
    await this.istek(`/v1/sos/${yol(id)}/resolve`, 'POST', { resolution: 'resolved' });
    this.yenile();
  }

  // ------------------------------------------------------------------ katılım
  async talepOnayla(uid: string) {
    await this.istek(`/v1/link-requests/${yol(uid)}/approve`, 'POST', {});
    this.yenile();
  }
  async talepReddet(uid: string) {
    await this.istek(`/v1/link-requests/${yol(uid)}`, 'DELETE');
    this.yenile();
  }
  async kodUret(sureSaat: number, not: string) {
    // Sunucu sınırı 300 sn – 7 gün.
    const ttl = Math.max(300, Math.min(Math.round(sureSaat * 3600), 7 * 86400));
    const { code } = await this.istek<{ code: Nesne }>(`/v1/agencies/${yol(this.acenteId)}/codes`, 'POST', { ttl_seconds: ttl, ...(not.trim() ? { note: not.trim().slice(0, 60) } : {}) });
    this.yenile();
    return str(code.code);
  }
  async kodSil(kod: string) {
    await this.istek(`/v1/agencies/${yol(this.acenteId)}/codes/${yol(kod)}`, 'DELETE');
    this.yenile();
  }
}
