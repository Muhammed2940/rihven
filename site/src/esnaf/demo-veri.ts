// Yalnız geliştirme: /esnaf-paneli/?demo. Uydurma verilerle girişsiz açılır (tasarım denetimi); hiçbir yere yazılmaz.
import type { GirisHatasi, OturumKisi } from '../panel-ortak/oturum';
import { degerlendirmeOku, dukkanOku, islemOku, kodOku, kuponOku, type Degerlendirme, type Dukkan, type Islem, type Kod, type Kupon } from './hesap';
import type { DukkanBilgisi, EsnafVeri, IslemKaydi } from './veri';

// Deneme kodları (QR içeriği olarak yapıştırın): UMRE1:demoKod1234567890 (kuponsuz), UMRE1:demoKupon1234567890
// (HOS20 kuponlu), UMRE1:demoKullanildi12345 (kullanılmış), UMRE1:demoBaskaAcente1234 (başka acente; dükkan 'all' olduğundan geçer).

const simdi = Date.now();
const ts = (dk: number) => ({ toDate: () => new Date(simdi - dk * 60_000) });
const ADLAR = ['Ayşe D.', 'Mehmet K.', 'Fatma Ş.', 'Ali A.', 'Zeynep A.', 'Yusuf D.', 'Emine Y.', 'Ömer P.'];
const TURLER = ['nakit', 'kart', 'puan', 'kart', 'nakit'];

export class DemoEsnafVeri implements EsnafVeri {
  private dukkan: Dukkan = dukkanOku('demo_shop', {
    name: 'Zemzem Hediyelik', discount_percent: 10, merchant_code: 'K7P2QX', is_active: true, agency_id: 'all',
    description: 'Tesbih, seccade ve hediyelik eşya.', working_hours: '09:00 – 23:00', phone: '+966 55 000 00 00', whatsapp: '+966 55 000 00 00',
  });
  private islemler: Islem[] = Array.from({ length: 26 }, (_, i) => {
    const brut = 40 + ((i * 37) % 260);
    const tur = TURLER[i % TURLER.length];
    const indirim = Math.round(brut * 10) / 100;
    const kupon = i === 3 ? 10 : 0;
    const net = Math.round((brut - indirim - kupon) * 100) / 100;
    return islemOku(`tx${i}`, {
      created_at: ts(i * 190 + 12), guest_name: ADLAR[i % ADLAR.length], payment_method: tur, amount_gross: brut,
      discount_percent: 10, discount_amount: indirim, amount_net: net, points_earned: tur === 'puan' ? 0 : Math.floor(net),
      points_spent: tur === 'puan' ? Math.ceil(net / 0.05) : 0, status: i === 5 ? 'iptal' : 'ok', cancel_reason: i === 5 ? 'Yanlış tutar girildi' : '',
      cancelled_at: i === 5 ? ts(i * 190) : null, coupon_id: kupon ? 'HOSGELDIN' : '', coupon_discount: kupon, shop_id: 'demo_shop',
    });
  });
  private degerlendirmeler = new Map<string, Degerlendirme>([
    ['tx1', degerlendirmeOku('tx1', { rating: 5, comment: 'Çok ilgiliydiler, teşekkürler.' })],
    ['tx4', degerlendirmeOku('tx4', { rating: 2, complaint: true, comment: 'İndirim uygulanmadı sandım.' })],
  ]);
  private kodlar = new Map<string, Record<string, unknown>>();
  private kuponlar = new Map<string, Record<string, unknown>>([
    ['HOS20', { title: 'Hoş geldin', type: 'percent', value: 20, max_discount: 15, min_spend: 50, active: true, agency_id: 'all', shop_id: 'all', max_uses: 100, used_count: 12 }],
  ]);
  private d = new Set<() => void>();
  readonly uid = 'demo';
  private kodVer(id: string) {
    if (!this.kodlar.has(id)) {
      const temel = { guest_uid: 'g_demo', guest_name: 'Hatice K.', agency_id: 'demo-acente', agency_name: 'Demo Turizm', trip_name: 'Şubat Umresi', points_available: 420, created_at: { toDate: () => new Date() }, used: false, coupon_id: '' };
      if (id.startsWith('demoKupon')) this.kodlar.set(id, { ...temel, coupon_id: 'HOS20' });
      else if (id.startsWith('demoKullanildi')) this.kodlar.set(id, { ...temel, used: true, used_by_shop_name: 'Mekke Hurma Evi' });
      else if (id.startsWith('demo')) this.kodlar.set(id, temel);
      else return null;
    }
    return this.kodlar.get(id)!;
  }
  async kodGetir(id: string): Promise<Kod | null> {
    await new Promise((r) => setTimeout(r, 300));
    const k = this.kodVer(id);
    return k ? kodOku(id, k) : null;
  }
  async kuponGetir(kod: string): Promise<Kupon | null> {
    await new Promise((r) => setTimeout(r, 400));
    const c = this.kuponlar.get(kod);
    return c ? kuponOku(kod, c) : null;
  }
  async islemGetir(id: string) {
    return this.islemler.find((t) => t.id === id) ?? null;
  }
  async islemKaydet(k: IslemKaydi) {
    await new Promise((r) => setTimeout(r, 500));
    const kod = this.kodlar.get(k.token_id);
    if (!kod || kod.used) throw Object.assign(new Error('kullanılmış'), { code: 'permission-denied' });
    kod.used = true;
    kod.used_by_shop_name = k.shop_name;
    this.islemler = [islemOku(k.token_id, { ...k, created_at: new Date() }), ...this.islemler];
    this.yay();
  }
  private yay() {
    this.d.forEach((f) => f());
  }

  oturum(cb: (k: OturumKisi | null, hata?: GirisHatasi) => void) {
    cb({ uid: 'demo', ad: 'Zemzem Hediyelik', rol: 'esnaf', loginId: 'K7P2QX', agencyId: '', shopId: 'demo_shop' });
  }
  async girisYap() {}
  async cikis() {
    location.reload();
  }
  dukkanDinle(_id: string, cb: (d: Dukkan | null) => void) {
    const f = () => cb({ ...this.dukkan });
    this.d.add(f);
    setTimeout(f, 80);
    return () => void this.d.delete(f);
  }
  islemleriDinle(_id: string, from: Date | null, limit: number, cb: (l: Islem[]) => void) {
    const f = () => cb(this.islemler.filter((t) => !from || (t.createdAt && t.createdAt >= from)).slice(0, limit));
    this.d.add(f);
    setTimeout(f, 120);
    return () => void this.d.delete(f);
  }
  async islemleriGetir(_id: string, from: Date, limit: number) {
    return this.islemler.filter((t) => t.createdAt && t.createdAt >= from).slice(0, limit);
  }
  degerlendirmeleriDinle(_id: string, cb: (m: Map<string, Degerlendirme>) => void) {
    setTimeout(() => cb(this.degerlendirmeler), 100);
    return () => {};
  }
  async iptalEt(id: string, sebep: string) {
    this.islemler = this.islemler.map((t) => (t.id === id ? { ...t, status: 'iptal', cancelReason: sebep, cancelledAt: new Date() } : t));
    this.yay();
  }
  async dukkanGuncelle(_id: string, b: DukkanBilgisi) {
    this.dukkan = { ...this.dukkan, description: b.description, workingHours: b.workingHours, phone: b.phone, whatsapp: b.whatsapp, logoBase64: b.logoBase64 };
    this.yay();
  }
}
