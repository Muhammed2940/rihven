// Yönetim panelinin kendi sunucumuzla (PHP API + PostgreSQL) çalışan veri katmanı. Firebase YOK.
// Veri sözleşmesi tipler.ts (Veri); Firebase karşılığı firebase.ts. Uç eşlemesi: docs/gecis/PANEL_KAPSAM.md.
// Canlı dinleme (onSnapshot) yerine aralıklı yenileme (yokla); yazma işlemlerinden sonra açık listeler hemen yenilenir.
import { ApiHatasi, ApiOturum, isoTarih, yokla } from '../panel-ortak/api-oturum';
import { panelRolHatasi, type GirisHatasi } from '../panel-ortak/panel-yollari';
import { ApiBildirim, ApiMuhasebe, ApiRehber, ApiSaha, ApiUygulama, type ApiBaglami } from './api-alt';
import type {
  Eposta,
  EpostaBaglanti,
  EpostaServisi,
  EpostaTaslak,
  GonderimSonucu,
  Hak,
  HakEdis,
  IcerikBelgesi,
  Kullanici,
  Lead,
  Olay,
  Paket,
  Rol,
  SatinAlma,
  SilmeTalebi,
  UygulamaAyarlari,
  Veri,
  YayinDurumu,
} from './tipler';

type J = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const sayi = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const ucDil = (v: unknown) => {
  const o = (v ?? {}) as J;
  return { tr: str(o.tr), en: str(o.en), ar: str(o.ar) };
};
const nesne = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : {});
const yol = (...p: string[]) => p.map(encodeURIComponent).join('/');

/** Yenileme aralıkları (ms). Başvurular ve SOS en sık. */
export const ARALIK = { leads: 20_000, eposta: 30_000 };

function leadCoz(x: J): Lead {
  return {
    id: str(x.id),
    tur: x.tur as Lead['tur'],
    durum: (x.durum as Lead['durum']) || 'yeni',
    ad: str(x.ad),
    eposta: str(x.eposta),
    telefon: str(x.telefon),
    firma: str(x.firma),
    sehir: str(x.sehir),
    mesaj: str(x.mesaj),
    alanlar: nesne(x.alanlar) as Record<string, string>,
    dil: (x.dil as Lead['dil']) || 'tr',
    belge: (x.belge as Lead['belge']) ?? null,
    okundu: x.okundu === true,
    atanan_uid: str(x.atanan_uid),
    atanan_ad: str(x.atanan_ad),
    son_islem: str(x.son_islem),
    created_at: isoTarih(x.created_at),
    updated_at: isoTarih(x.updated_at),
  };
}

class GirisReddi extends Error {
  constructor(readonly hata: GirisHatasi) {
    super(hata.mesaj);
  }
}

export class ApiVeri implements Veri {
  readonly sunucuPostasi = true;
  private api = new ApiOturum('yonetim');
  /** Açık yenileyiciler: yazmadan sonra hepsi hemen yenilenir. */
  private tetik = new Set<() => void>();
  private ben: Kullanici | null = null;
  private oturumCb: ((k: Kullanici | null, hata?: GirisHatasi) => void) | null = null;
  private tazeleZamani: ReturnType<typeof setTimeout> | undefined;

  private readonly b: ApiBaglami = {
    api: this.api,
    ben: () => this.k,
    tetik: this.tetik,
    tazele: () => this.tazele(),
  };
  readonly muhasebe = new ApiMuhasebe(this.b);
  readonly uygulama = new ApiUygulama(this.b);
  readonly saha = new ApiSaha(this.b);
  readonly rehber = new ApiRehber(this.b);
  readonly bildirim = new ApiBildirim(this.b);

  private get k() {
    if (!this.ben) throw new Error('Oturum yok');
    return this.ben;
  }
  private istek<T = J>(y: string, a?: Parameters<ApiOturum['istek']>[1]) {
    return this.api.istek<T>(y, a);
  }
  /** Yazmadan sonra açık listeleri yenile (kısa gecikmeyle, art arda yazmalar tek yenilemeye düşer). */
  private tazele() {
    clearTimeout(this.tazeleZamani);
    this.tazeleZamani = setTimeout(() => this.tetik.forEach((f) => f()), 250);
  }

  // ---------- oturum ----------
  private benCoz(me: { user: J; role: string; amr: string; is_root: boolean }): Kullanici {
    if (me.amr === 'google' || me.amr === 'apple') throw new GirisReddi({ mesaj: 'Google/Apple hesabıyla panele girilemez.' });
    const h = panelRolHatasi('yonetim', me.role);
    if (h) throw new GirisReddi(h);
    const u = me.user;
    return { uid: str(u.id), ad: str(u.user_name).trim() || (me.is_root ? 'Kök yönetici' : 'Personel'), rol: me.role as Rol, loginId: str(u.login_id) };
  }
  private async reddet(e: unknown) {
    await this.api.cikis();
    this.ben = null;
    this.oturumCb?.(null, e instanceof GirisReddi ? e.hata : { mesaj: e instanceof Error ? e.message : String(e) });
  }

  oturum(cb: (k: Kullanici | null, hata?: GirisHatasi) => void) {
    this.oturumCb = cb;
    this.api.oturumDustu = (e) => {
      if (!this.ben) return;
      this.ben = null;
      cb(null, { mesaj: e.message });
    };
    if (!this.api.kayitliOturumVar) return cb(null);
    // Sayfa yenilendi: kayıtlı yenileme jetonuyla oturumu sürdür.
    this.api
      .yenile()
      .then(() => this.istek<{ user: J; role: string; amr: string; is_root: boolean }>('/v1/me'))
      .then((me) => {
        this.ben = this.benCoz(me);
        cb(this.ben);
      })
      .catch((e) => {
        if (e instanceof ApiHatasi && e.durum === 401) return cb(null);
        void this.reddet(e);
      });
  }

  async girisYap(loginId: string, sifre: string) {
    const me = await this.api.giris(loginId, sifre);
    try {
      this.ben = this.benCoz(me as unknown as { user: J; role: string; amr: string; is_root: boolean });
    } catch (e) {
      await this.reddet(e);
      return;
    }
    this.oturumCb?.(this.ben);
  }

  async cikis() {
    await this.api.cikis();
    this.ben = null;
    this.oturumCb?.(null);
  }

  apiJetonu() {
    return this.api.jeton();
  }

  // ---------- başvurular ----------
  leadleriDinle(cb: (l: Lead[]) => void, hata: (e: Error) => void) {
    return yokla(
      async () => ((await this.istek<{ items: J[] }>('/v1/admin/leads?limit=1000')).items ?? []).map(leadCoz),
      cb,
      hata,
      ARALIK.leads,
      this.tetik,
    );
  }

  async leadGuncelle(id: string, alanlar: Partial<Pick<Lead, 'durum' | 'okundu' | 'atanan_uid' | 'atanan_ad'>>, olay?: { tip: 'not' | 'durum' | 'eposta'; metin: string }) {
    const govde: J = { ...alanlar };
    if (olay) govde.son_islem = `${this.k.ad}: ${olay.metin}`.slice(0, 200);
    if (Object.keys(govde).length) await this.istek(`/v1/admin/leads/${yol(id)}`, { yontem: 'PATCH', govde });
    if (olay) await this.istek(`/v1/admin/leads/${yol(id)}/olaylar`, { govde: { tip: olay.tip, metin: olay.metin.slice(0, 4000) } });
    this.tazele();
  }
  async olaylar(leadId: string): Promise<Olay[]> {
    const r = await this.istek<{ lead: { olaylar?: J[] } }>(`/v1/admin/leads/${yol(leadId)}`);
    return (r.lead.olaylar ?? [])
      .map((x) => ({ id: str(x.id), tip: x.tip as Olay['tip'], metin: str(x.metin), yazan_ad: str(x.yazan_ad), zaman: isoTarih(x.zaman) }))
      .reverse();
  }
  notEkle(leadId: string, metin: string) {
    return this.leadGuncelle(leadId, {}, { tip: 'not', metin });
  }
  async leadSil(id: string) {
    await this.istek(`/v1/admin/leads/${yol(id)}`, { yontem: 'DELETE' });
    this.tazele();
  }
  async leadDosyasi(lead: Lead) {
    const r = await this.istek<Response>(`/v1/admin/lead-file?id=${encodeURIComponent(lead.id)}`, { ham: true });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = lead.belge?.ad || 'belge';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------- e-posta (kuyruk sunucuda; bin/mail_gonder.php SMTP ile gönderir) ----------
  private async kuyrugaYaz(liste: EpostaTaslak[]) {
    let n = 0;
    for (const e of liste) {
      await this.istek('/v1/admin/email-outbox', {
        govde: { kime: e.kime.trim(), kime_ad: e.kime_ad.slice(0, 120), konu: e.konu.slice(0, 200), govde: e.govde.slice(0, 20000), lead_id: e.lead_id || '' },
      });
      n++;
      if (e.lead_id) await this.leadGuncelle(e.lead_id, {}, { tip: 'eposta', metin: `E-posta gönderim kuyruğuna alındı: ${e.konu}` }).catch(() => {});
    }
    this.tazele();
    return n;
  }
  epostaKuyruga(liste: EpostaTaslak[]) {
    return this.kuyrugaYaz(liste);
  }
  epostalariDinle(cb: (e: Eposta[]) => void, hata: (e: Error) => void) {
    return yokla(
      async () =>
        ((await this.istek<{ items: J[] }>('/v1/admin/email-outbox?limit=300')).items ?? []).map(
          (x): Eposta => ({
            id: str(x.id),
            kime: str(x.kime),
            kime_ad: str(x.kime_ad),
            konu: str(x.konu),
            govde: str(x.govde),
            lead_id: str(x.lead_id),
            durum: x.durum as Eposta['durum'],
            hata: str(x.hata),
            olusturan_ad: str(x.olusturan_ad),
            created_at: isoTarih(x.created_at),
            gonderildi_at: isoTarih(x.gonderildi_at),
          }),
        ),
      cb,
      hata,
      ARALIK.eposta,
      this.tetik,
    );
  }
  async epostaGonder(liste: EpostaTaslak[]): Promise<GonderimSonucu> {
    // Sunucu kuyruğu birkaç dakika içinde işler; tarayıcı göndermez.
    const n = await this.kuyrugaYaz(liste);
    return { gonderildi: 0, hata: 0, kuyrukta: n, ilkHata: '' };
  }
  /** Hatalı kayıtları yeniden kuyruğa alır (POST …/retry: hata → bekliyor); gönderimi sunucu yapar. */
  async epostaYenidenGonder(idler: string[], ilerleme?: (yapilan: number, toplam: number) => void): Promise<GonderimSonucu> {
    const sonuc: GonderimSonucu = { gonderildi: 0, hata: 0, kuyrukta: 0, ilkHata: '' };
    for (let i = 0; i < idler.length; i++) {
      try {
        await this.istek(`/v1/admin/email-outbox/${yol(idler[i])}/retry`, { yontem: 'POST' });
        sonuc.kuyrukta++;
      } catch (e) {
        sonuc.hata++;
        sonuc.ilkHata ||= e instanceof Error ? e.message : String(e);
      }
      ilerleme?.(i + 1, idler.length);
    }
    this.tazele();
    return sonuc;
  }
  async epostaServisi(): Promise<EpostaServisi | null> {
    return null; // EmailJS bağlantısı API modunda kullanılmaz (sunucu SMTP).
  }
  async epostaServisiKaydet(_s: EpostaBaglanti) {
    throw new Error('E-posta sunucudan gönderiliyor; EmailJS bağlantısı gerekmez.');
  }
  async epostaDene(_s: EpostaBaglanti, _kime: string) {
    throw new Error('E-posta sunucudan gönderiliyor; EmailJS bağlantısı gerekmez.');
  }

  async silmeTalepleri(): Promise<SilmeTalebi[]> {
    const r = await this.istek<{ items: J[] }>('/v1/admin/deletion-requests');
    return (r.items ?? []).map((x) => ({
      uid: str(x.uid),
      user_name: str(x.user_name),
      user_type: str(x.user_type),
      agency_id: str(x.agency_id),
      login_id: str(x.login_id),
      created_at: isoTarih(x.created_at),
    }));
  }

  // ---------- paketler ----------
  async paketler(): Promise<Paket[]> {
    const r = await this.istek<{ items: J[] }>('/v1/public/paketler', { oturumsuz: true });
    return (r.items ?? []).map((x) => ({
      id: str(x.id) as Paket['id'],
      sira: sayi(x.sira),
      aktif: x.aktif !== false,
      ad: ucDil(x.ad),
      rozet: ucDil(x.rozet),
      sure_metni: ucDil(x.sure_metni),
      fiyat: sayi(x.fiyat),
      para: x.para === 'USD' ? 'USD' : 'TRY',
      sure_gun: sayi(x.sure_gun),
      kisi: sayi(x.kisi),
      maddeler: Array.isArray(x.maddeler) ? x.maddeler.map(ucDil) : [],
      magaza_urun: { android: str(nesne(x.magaza_urun).android), ios: str(nesne(x.magaza_urun).ios) },
      updated_at: isoTarih(x.updated_at),
      updated_by_ad: str(x.updated_by_ad),
    }));
  }
  async paketKaydet(p: Paket) {
    await this.istek(`/v1/admin/paketler/${yol(p.id)}`, {
      yontem: 'PUT',
      govde: {
        sira: Math.round(p.sira),
        aktif: p.aktif,
        ad: p.ad,
        rozet: p.rozet,
        sure_metni: p.sure_metni,
        fiyat: p.fiyat,
        para: p.para,
        sure_gun: Math.round(p.sure_gun),
        kisi: Math.round(p.kisi),
        maddeler: p.maddeler.filter((m) => m.tr.trim()),
        magaza_urun: p.magaza_urun,
      },
    });
  }

  // ---------- site içeriği ----------
  async icerik(sayfa: string): Promise<IcerikBelgesi | null> {
    try {
      const r = await this.istek<{ sayfa: J }>(`/v1/public/site-icerik/${yol(sayfa)}`, { oturumsuz: true });
      const x = r.sayfa;
      return { tr: nesne(x.tr), en: nesne(x.en), ar: nesne(x.ar), updated_at: isoTarih(x.updated_at), updated_by_ad: str(x.updated_by_ad) };
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 404) return null;
      throw e;
    }
  }
  async icerikKaydet(sayfa: string, d: { tr: Record<string, unknown>; en: Record<string, unknown>; ar: Record<string, unknown> }) {
    await this.istek(`/v1/admin/site-icerik/${yol(sayfa)}`, { yontem: 'PUT', govde: { tr: d.tr, en: d.en, ar: d.ar } });
  }
  async yayinDurumu(): Promise<YayinDurumu> {
    const [s, paketler] = await Promise.all([this.istek<{ items: J[] }>('/v1/public/site-icerik', { oturumsuz: true }), this.paketler().catch(() => [])]);
    let son: Date | null = null;
    let y: J = {};
    for (const x of s.items ?? []) {
      if (x.sayfa === '_yayin') y = x;
      else {
        const t = isoTarih(x.updated_at);
        if (t && (!son || t > son)) son = t;
      }
    }
    for (const p of paketler) if (p.updated_at && (!son || p.updated_at > son)) son = p.updated_at;
    // Yayındaki sitenin derlenme zamanı: aynı sunucudaki yayin.json (panel /yonetim/ altında, site kökte).
    let yayinlandi: Date | null = null;
    try {
      const r = await fetch(new URL('../yayin.json', document.baseURI), { cache: 'no-store', credentials: 'omit' });
      if (r.ok) yayinlandi = isoTarih(String((await r.json()).zaman ?? ''));
    } catch {}
    return { istendi_at: isoTarih(y.istendi_at), istendi_by_ad: str(y.istendi_by_ad), not: str(y.not), son_icerik_at: son, yayinlandi_at: yayinlandi };
  }
  async yayinIste(not: string): Promise<'api' | 'elle'> {
    try {
      await this.istek('/v1/admin/site/publish', { govde: { not } });
    } catch (e) {
      if (e instanceof ApiHatasi && e.durum === 429) throw new Error('Az önce yayın istendi; bir dakika sonra tekrar deneyin.');
      throw e;
    }
    // Derleme tetiklendikten SONRA kayıt (başarısız istek "Güncel" göstermesin).
    await this.istek('/v1/admin/site-icerik/_yayin', { yontem: 'PUT', govde: { istendi: true, not: not.slice(0, 1000) } });
    return 'api';
  }

  // ---------- ayarlar (platform_settings/app) ----------
  async ayarlar(): Promise<UygulamaAyarlari> {
    const x = nesne((await this.istek<{ data: J }>('/v1/settings/app')).data);
    return {
      support_phone_1: str(x.support_phone_1),
      support_phone_2: str(x.support_phone_2),
      support_whatsapp: str(x.support_whatsapp),
      support_email_1: str(x.support_email_1),
      support_email_2: str(x.support_email_2),
      store_url_android: str(x.store_url_android),
      store_url_ios: str(x.store_url_ios),
      web_bakim: x.web_bakim === true,
      web_bakim_sayfalar: Array.isArray(x.web_bakim_sayfalar) ? x.web_bakim_sayfalar.filter((v: unknown): v is string => typeof v === 'string') : [],
      web_bakim_baslik: ucDil(x.web_bakim_baslik),
      web_bakim_mesaj: ucDil(x.web_bakim_mesaj),
      web_bakim_updated_at: isoTarih(x.web_bakim_updated_at),
    };
  }
  async ayarlarKaydet(a: Partial<UygulamaAyarlari>) {
    const { web_bakim_updated_at: _, ...kalan } = a;
    const data: J = { ...kalan };
    if ('web_bakim' in a || 'web_bakim_sayfalar' in a) data.web_bakim_updated_at = new Date().toISOString();
    // merge: uygulamanın kendi alanlarına (en düşük sürüm vb.) dokunmaz. Sunucu son 15 dk içinde giriş ister.
    await this.istek('/v1/admin/settings/app', { yontem: 'PUT', govde: { data, merge: true } });
  }

  // ---------- gelir ----------
  /** baslangic: yalnız bu tarihten sonraki satışlar. */
  async satinAlmalar(baslangic?: Date): Promise<SatinAlma[]> {
    const q = `?limit=2000${baslangic ? `&from=${encodeURIComponent(baslangic.toISOString())}` : ''}`;
    const r = await this.istek<{ items: J[] }>(`/v1/admin/purchases${q}`);
    return (r.items ?? []).map((x) => ({
      id: str(x.id), uid: str(x.uid), platform: str(x.platform), product: str(x.product), paket: str(x.paket),
      paid_until: isoTarih(x.paid_until), created_at: isoTarih(x.created_at),
    }));
  }
  async haklar(yalnizFullBekleyen = false): Promise<Hak[]> {
    const r = await this.istek<{ items: J[] }>('/v1/admin/entitlements');
    return (r.items ?? [])
      .filter((x) => !yalnizFullBekleyen || (x.paket === 'full' && x.status === 'pending_approval'))
      .map((x) => ({ uid: str(x.uid), paket: str(x.paket), status: str(x.status), source: str(x.source), paid_until: isoTarih(x.paid_until), updated_at: isoTarih(x.updated_at) }));
  }
  async hakEdisler(): Promise<HakEdis[]> {
    const r = await this.istek<{ items: J[] }>('/v1/settlements');
    return (r.items ?? [])
      .map((x) => ({
        id: str(x.id),
        shop_name: str(x.shop_name),
        period: str(x.period),
        tx_count: sayi(x.tx_count),
        gross: sayi(x.gross),
        net: sayi(x.net),
        commission_total: sayi(x.commission_total),
        platform_share: sayi(x.platform_share),
        agency_share: sayi(x.agency_share),
        status: str(x.status),
        paid_at: isoTarih(x.paid_at),
      }))
      .sort((a, b) => b.period.localeCompare(a.period));
  }
}
