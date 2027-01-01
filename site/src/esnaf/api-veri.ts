// Esnaf paneli veri katmanı, API modu (config.ts ARKA_UC = 'api'): umre-api (PHP + PostgreSQL), Firebase YOK.
// Arayüz FirebaseEsnafVeri (veri.ts) ile aynı (EsnafVeri); alan adları sunucu DTO'larında Firestore'dakiyle aynı
// (snake_case), zamanlar ISO metin: hesap.ts okuyucuları (islemOku, dukkanOku …) ikisini de okur.
// Sözleşme: uygulama deposu server/umre-api/API_SOZLESME.md P3.1–P3.3.
// Firebase'den farklar (bilerek):
//  - İşlem kaydı sunucuda TEK işlem (POST /v1/shop-transactions {token_id, amount_gross, payment_method, note}):
//    indirim, kupon, puan ve komisyon SUNUCUDA hesaplanır, kod ve kupon satırı kilitlenir. Panelin hesapladığı alanlar
//    gönderilmez (gönderilse de sunucu yok sayar). Başarı ekranındaki rakam panelin hesabıdır; hesap.ts uygulamayla
//    birebir aynı olduğundan sunucuyla aynı çıkar (ayrışırsa geçerli olan sunucudaki kayıttır, işlem geçmişinde görünür).
//  - Canlı dinleme yok: dükkan 60 sn, işlemler ve değerlendirmeler 10 sn'de bir yoklanır; yazmadan sonra hemen.
import { ApiHatasi, ApiOturum, yokla } from '../panel-ortak/api-oturum';
import { ApiPanelOturumu } from '../panel-ortak/api-kisi';
import type { GirisHatasi, OturumKisi } from '../panel-ortak/oturum';
import { degerlendirmeOku, dukkanOku, islemOku, kodOku, kuponOku, type Degerlendirme, type Dukkan, type Islem, type Kod, type Kupon } from './hesap';
import type { DukkanBilgisi, EsnafVeri, IslemKaydi } from './veri';

type Nesne = Record<string, unknown>;
const yol = (v: string) => encodeURIComponent(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Sunucu hata kodu → ekranların baktığı Firestore kodu (yeni-islem.ts hataKodu):
 * kod/kupon kullanılamıyor → permission-denied; ağ → unavailable; bulunamadı → not-found.
 */
function ekranHatasi(e: unknown): Error {
  if (!(e instanceof ApiHatasi)) return e instanceof Error ? e : new Error(String(e));
  const k = e.kod;
  const code = k === 'network' ? 'unavailable'
    : e.durum === 404 || k === 'invalid_code' ? 'not-found'
    : ['code_used', 'code_expired', 'coupon_invalid', 'coupon_unavailable', 'insufficient_points', 'shop_not_allowed', 'shop_inactive'].includes(k) || e.durum === 403 ? 'permission-denied'
    : k;
  return Object.assign(new Error(e.message), { code, sunucuKodu: k });
}

const bulunamazsaNull = async <T,>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiHatasi && (e.durum === 404 || e.kod === 'invalid_code')) return null;
    throw ekranHatasi(e);
  }
};

export class ApiEsnafVeri implements EsnafVeri {
  private api = new ApiOturum('esnaf');
  private oturumu = new ApiPanelOturumu(this.api, 'esnaf');
  private tetik = new Set<() => void>();

  oturum(cb: (k: OturumKisi | null, hata?: GirisHatasi) => void) {
    this.oturumu.dinle(cb);
  }
  girisYap(kod: string, pin: string) {
    return this.oturumu.esnafGirisYap(kod, pin);
  }
  cikis() {
    return this.oturumu.cikis();
  }
  get uid() {
    return this.oturumu.ben?.uid ?? '';
  }
  private get<T>(u: string) {
    return this.api.istek<T>(u, { yontem: 'GET' });
  }
  private yenile() {
    for (const f of this.tetik) f();
  }

  dukkanDinle(shopId: string, cb: (d: Dukkan | null) => void, hata: (e: Error) => void) {
    return yokla(() => bulunamazsaNull(this.get<{ shop: Nesne }>(`/v1/shops/${yol(shopId)}`)), (r) => cb(r ? dukkanOku(shopId, r.shop) : null), hata, 60_000, this.tetik);
  }

  private islemSorgusu(shopId: string, from: Date | null, limit: number) {
    const q = new URLSearchParams({ shop_id: shopId, limit: String(limit) });
    if (from) q.set('from', from.toISOString());
    return `/v1/shop-transactions?${q}`;
  }
  islemleriDinle(shopId: string, from: Date | null, limit: number, cb: (l: Islem[]) => void, hata: (e: Error) => void) {
    return yokla(() => this.get<{ items?: Nesne[] }>(this.islemSorgusu(shopId, from, limit)), (r) => cb((r.items ?? []).map((d) => islemOku(str(d.id), d))), hata, 10_000, this.tetik);
  }
  async islemleriGetir(shopId: string, from: Date, limit: number) {
    const r = await this.get<{ items?: Nesne[] }>(this.islemSorgusu(shopId, from, limit));
    return (r.items ?? []).map((d) => islemOku(str(d.id), d));
  }

  degerlendirmeleriDinle(shopId: string, cb: (m: Map<string, Degerlendirme>) => void, hata: (e: Error) => void) {
    // Firestore'da belge kimliği işlem kimliğidir (shop_reviews/{txId}); API öğesinde tx_id.
    return yokla(() => this.get<{ items?: Nesne[] }>(`/v1/shop-reviews?shop_id=${yol(shopId)}`),
      (r) => cb(new Map((r.items ?? []).map((d) => [str(d.tx_id), degerlendirmeOku(str(d.tx_id), d)]))), hata, 10_000, this.tetik);
  }

  async iptalEt(id: string, sebep: string) {
    try {
      await this.api.istek(`/v1/shop-transactions/${yol(id)}/cancel`, { yontem: 'POST', govde: { reason: sebep } });
    } catch (e) {
      throw ekranHatasi(e);
    }
    this.yenile();
  }

  async kodGetir(id: string): Promise<Kod | null> {
    const r = await bulunamazsaNull(this.get<{ token: Nesne }>(`/v1/shop-tokens/${yol(id)}`));
    return r ? kodOku(id, r.token) : null;
  }

  async islemGetir(id: string): Promise<Islem | null> {
    const r = await bulunamazsaNull(this.get<{ transaction: Nesne }>(`/v1/shop-transactions/${yol(id)}`));
    return r ? islemOku(id, r.transaction) : null;
  }

  async kuponGetir(kod: string): Promise<Kupon | null> {
    const r = await bulunamazsaNull(this.get<{ coupon: Nesne }>(`/v1/coupons/${yol(kod)}`));
    return r ? kuponOku(str(r.coupon.code) || kod, r.coupon) : null;
  }

  async islemKaydet(kayit: IslemKaydi, kupon: Kupon | null) {
    if (kayit.coupon_id && (!kupon || kupon.code !== kayit.coupon_id)) throw new Error('Kuponlu işlem için kupon belgesi gerekli');
    const not = typeof kayit.note === 'string' ? kayit.note : '';
    try {
      await this.api.istek('/v1/shop-transactions', {
        yontem: 'POST',
        govde: { token_id: kayit.token_id, amount_gross: kayit.amount_gross, payment_method: kayit.payment_method, ...(not ? { note: not } : {}) },
      });
    } catch (e) {
      throw ekranHatasi(e);
    }
    this.yenile();
  }

  async dukkanGuncelle(shopId: string, b: DukkanBilgisi) {
    try {
      await this.api.istek(`/v1/shops/${yol(shopId)}`, {
        yontem: 'PATCH',
        govde: { description: b.description, working_hours: b.workingHours, phone: b.phone, whatsapp: b.whatsapp, logo_base64: b.logoBase64 },
      });
    } catch (e) {
      // Sunucu gövde sınırı 16 KB: büyük logo şimdilik yüklenemez (sözleşme P3.1 açık iş).
      if (e instanceof ApiHatasi && e.durum === 413) throw new Error('Logo çok büyük; daha küçük bir görsel seçin.');
      throw ekranHatasi(e);
    }
    this.yenile();
  }
}
