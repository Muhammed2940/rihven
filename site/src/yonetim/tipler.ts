// Yönetim paneli veri tipleri. Sözleşme: docs/YONETIM_SOZLESME.md
import type { PaketId, UcDil } from '../lib/paket';

export type Rol = 'super_admin' | 'yonetici' | 'destek' | 'muhasebe';
export const ROL_AD: Record<Rol, string> = {
  super_admin: 'Süper admin',
  yonetici: 'Yönetici',
  destek: 'Destek',
  muhasebe: 'Muhasebe',
};

export type Kullanici = { uid: string; ad: string; rol: Rol; loginId: string };

export type LeadTur = 'acente' | 'esnaf' | 'rehber' | 'destek' | 'full_umre' | 'silme';
export const LEAD_TUR_AD: Record<LeadTur, string> = {
  acente: 'Acente demo talebi',
  esnaf: 'Esnaf başvurusu',
  rehber: 'Rehber başvurusu',
  destek: 'Destek / iletişim',
  full_umre: 'Full Umre başvurusu',
  silme: 'Hesap silme (web)',
};
export const LEAD_TUR_KISA: Record<LeadTur, string> = {
  acente: 'Acente',
  esnaf: 'Esnaf',
  rehber: 'Rehber',
  destek: 'Destek',
  full_umre: 'Full Umre',
  silme: 'Silme',
};

export type LeadDurum = 'yeni' | 'inceleniyor' | 'iletisimde' | 'olumlu' | 'olumsuz' | 'kapandi';
export const DURUM_AD: Record<LeadDurum, string> = {
  yeni: 'Yeni',
  inceleniyor: 'İnceleniyor',
  iletisimde: 'İletişimde',
  olumlu: 'Olumlu',
  olumsuz: 'Olumsuz',
  kapandi: 'Kapandı',
};
export const DURUMLAR = Object.keys(DURUM_AD) as LeadDurum[];

export type Lead = {
  id: string;
  tur: LeadTur;
  durum: LeadDurum;
  ad: string;
  eposta: string;
  telefon: string;
  firma: string;
  sehir: string;
  mesaj: string;
  alanlar: Record<string, string>;
  dil: 'tr' | 'en' | 'ar';
  belge?: { ad: string; boyut: number; tur: string; anahtar: string } | null;
  okundu: boolean;
  atanan_uid: string;
  atanan_ad: string;
  son_islem: string;
  created_at: Date | null;
  updated_at: Date | null;
};

export type OlayTip = 'not' | 'durum' | 'eposta' | 'sistem';
export type Olay = { id: string; tip: OlayTip; metin: string; yazan_ad: string; zaman: Date | null };

export type EpostaDurum = 'bekliyor' | 'gonderiliyor' | 'gonderildi' | 'hata';
export type Eposta = {
  id: string;
  kime: string;
  kime_ad: string;
  konu: string;
  govde: string;
  lead_id: string;
  durum: EpostaDurum;
  hata: string;
  olusturan_ad: string;
  created_at: Date | null;
  gonderildi_at: Date | null;
};

/**
 * E-posta servisi bağlantısı (platform_settings/eposta; süper admin yazar, HQ okur). Sağlayıcı EmailJS:
 * sunucusuz (statik) sitede tarayıcıdan gönderime izin veren tür; SMTP şifresi EmailJS'te kalır, panele/siteye girmez.
 * EmailJS şablonu: Alıcı {{kime}}, Konu {{konu}}, İçerik {{{govde_html}}}, Gönderen adı {{gonderen_ad}}, Yanıt {{yanit_adresi}}.
 */
export type EpostaServisi = {
  saglayici: 'emailjs';
  service_id: string;
  template_id: string;
  public_key: string;
  /** EmailJS "Private Key" (isteğe bağlı, önerilir): EmailJS'te "Use Private Key" açıkken zorunlu. */
  access_token: string;
  gonderen_ad: string;
  yanit_adresi: string;
  updated_at: Date | null;
  updated_by_ad: string;
};
export const epostaServisiHazir = (s: EpostaServisi | null | undefined): s is EpostaServisi => !!(s && s.service_id && s.template_id && s.public_key);
export type GonderimSonucu = { gonderildi: number; hata: number; kuyrukta: number; ilkHata: string };
export type EpostaTaslak = { kime: string; kime_ad: string; konu: string; govde: string; lead_id: string };
export type EpostaBaglanti = Pick<EpostaServisi, 'service_id' | 'template_id' | 'public_key' | 'access_token' | 'gonderen_ad' | 'yanit_adresi'>;

export type SilmeTalebi = {
  uid: string;
  user_name: string;
  user_type: string;
  agency_id: string;
  login_id: string;
  created_at: Date | null;
};

export type Paket = {
  id: PaketId;
  sira: number;
  aktif: boolean;
  ad: UcDil;
  rozet: UcDil;
  sure_metni: UcDil;
  fiyat: number;
  para: 'TRY' | 'USD';
  sure_gun: number;
  kisi: number;
  maddeler: UcDil[];
  magaza_urun: { android: string; ios: string };
  updated_at: Date | null;
  updated_by_ad: string;
  /** Firestore'da henüz yok: paketler.json varsayılanı gösteriliyor */
  varsayilan?: boolean;
};

export type SatinAlma = {
  id: string;
  uid: string;
  platform: string;
  product: string;
  paket: string;
  paid_until: Date | null;
  created_at: Date | null;
};
export type Hak = {
  uid: string;
  paket: string;
  status: string;
  source: string;
  paid_until: Date | null;
  updated_at: Date | null;
};
export type HakEdis = {
  id: string;
  shop_name: string;
  period: string;
  tx_count: number;
  gross: number;
  net: number;
  commission_total: number;
  platform_share: number;
  agency_share: number;
  status: string;
  paid_at: Date | null;
};

export type IcerikBelgesi = {
  tr: Record<string, unknown>;
  en: Record<string, unknown>;
  ar: Record<string, unknown>;
  updated_at: Date | null;
  updated_by_ad: string;
};

export type UygulamaAyarlari = {
  support_phone_1: string;
  support_phone_2: string;
  support_whatsapp: string;
  support_email_1: string;
  support_email_2: string;
  /** Mağaza bağlantıları (site rozetleri, paketler sayfası). Boşsa sitede "Yakında". */
  store_url_android: string;
  store_url_ios: string;
  /** Tüm site bakımda. */
  web_bakim: boolean;
  /** Yalnız bu sayfalar bakımda (lib/bakim.ts BAKIM_SAYFALARI anahtarları); web_bakim açıkken anlamsız. */
  web_bakim_sayfalar: string[];
  web_bakim_baslik: UcDil;
  web_bakim_mesaj: UcDil;
  web_bakim_updated_at: Date | null;
};

/** yayinlandi_at: yayındaki sitenin derlenme zamanı (sitedeki yayin.json; GitHub iş akışı yazar). */
export type YayinDurumu = { istendi_at: Date | null; istendi_by_ad: string; not: string; son_icerik_at: Date | null; yayinlandi_at: Date | null };
/** Panelde kaydedilmiş ama yayındaki sitede henüz olmayan değişiklik var mı? */
export const yayinBekliyor = (y: YayinDurumu | null | undefined) => {
  if (!y?.son_icerik_at) return false;
  const son = y.yayinlandi_at ?? y.istendi_at;
  return !son || y.son_icerik_at > son;
};
/** Otomatik yayın aralığı (main dalı site-zamanli.yml). */
export const YAYIN_ARALIK_DK = 10;

/** Sınıfın yalnız açık üyeleri (özel alanlar olmadan): API katmanı aynı yüzü başka sınıfla uygular. */
export type Acik<T> = { [K in keyof T]: T[K] };

/**
 * Panelin canlı veri arayüzü. İki uygulaması var: FirebaseVeri (firebase.ts, kesmeye kadar canlı) ve ApiVeri
 * (api-veri.ts, kendi sunucumuz). Seçim: config.ts PANEL_ARKA_UC. Tipler yalnız `import type` (Firebase yüklenmez).
 */
export interface Veri {
  muhasebe: Acik<import('./muhasebe-verisi').MuhasebeVerisi>;
  uygulama: Acik<import('./uygulama-verisi').UygulamaVerisi>;
  saha: Acik<import('./saha-verisi').SahaVerisi>;
  rehber: Acik<import('./rehber-verisi').RehberVerisi>;
  bildirim: Acik<import('./bildirim-verisi').BildirimVerisi>;
  /** true: e-postayı sunucu gönderir (kuyruk, SMTP); EmailJS bağlantısı kullanılmaz. */
  readonly sunucuPostasi?: boolean;
  oturum(cb: (k: Kullanici | null, hata?: import('../panel-ortak/oturum').GirisHatasi) => void): void;
  girisYap(loginId: string, sifre: string): Promise<void>;
  cikis(): Promise<void>;

  leadleriDinle(cb: (l: Lead[]) => void, hata: (e: Error) => void): () => void;
  leadGuncelle(id: string, alanlar: Partial<Pick<Lead, 'durum' | 'okundu' | 'atanan_uid' | 'atanan_ad'>>, olay?: { tip: 'not' | 'durum' | 'eposta'; metin: string }): Promise<void>;
  olaylar(leadId: string): Promise<Olay[]>;
  notEkle(leadId: string, metin: string): Promise<void>;
  leadSil(id: string): Promise<void>;
  leadDosyasi(lead: Lead): Promise<void>;
  /** PHP API (api.rihven.com) çağrıları için oturum jetonu (gelen kutusu). API modunda kendi JWT'miz. */
  apiJetonu(): Promise<string>;

  epostaKuyruga(e: EpostaTaslak[]): Promise<number>;
  epostalariDinle(cb: (e: Eposta[]) => void, hata: (e: Error) => void): () => void;
  /** Servis bağlıysa hemen gönderir (kayıt geçmişte kalır); değilse kuyruğa alır. */
  epostaGonder(e: EpostaTaslak[], ilerleme?: (yapilan: number, toplam: number) => void): Promise<GonderimSonucu>;
  /** Kuyrukta bekleyen, hatalı ya da yarım kalmış kayıtları yeniden gönderir. */
  epostaYenidenGonder(idler: string[], ilerleme?: (yapilan: number, toplam: number) => void): Promise<GonderimSonucu>;
  epostaServisi(): Promise<EpostaServisi | null>;
  epostaServisiKaydet(s: EpostaBaglanti): Promise<void>;
  /** Verilen ayarlarla deneme e-postası (geçmişe kayıt düşmez). */
  epostaDene(s: EpostaBaglanti, kime: string): Promise<void>;

  silmeTalepleri(): Promise<SilmeTalebi[]>;

  paketler(): Promise<Paket[]>;
  paketKaydet(p: Paket): Promise<void>;

  icerik(sayfa: string): Promise<IcerikBelgesi | null>;
  icerikKaydet(sayfa: string, d: { tr: Record<string, unknown>; en: Record<string, unknown>; ar: Record<string, unknown> }): Promise<void>;
  yayinDurumu(): Promise<YayinDurumu>;
  yayinIste(not: string): Promise<'api' | 'elle'>;

  ayarlar(): Promise<UygulamaAyarlari>;
  ayarlarKaydet(a: Partial<UygulamaAyarlari>): Promise<void>;

  /** baslangic: yalnız bu tarihten sonraki satışlar (genel bakış: ay başı). */
  satinAlmalar(baslangic?: Date): Promise<SatinAlma[]>;
  /** yalnizFullBekleyen: yalnız onay bekleyen Full Umre hakları. */
  haklar(yalnizFullBekleyen?: boolean): Promise<Hak[]>;
  hakEdisler(): Promise<HakEdis[]>;
}
