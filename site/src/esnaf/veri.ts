// Esnaf paneli canlı veri katmanı: esnaf hesabının oturumu, yalnız kendi dükkânı (users/{uid}.shop_id = kurallardaki myShop()).
// Sorgular ve yazmalar uygulamadakiyle AYNI (uygulama deposu):
//   ShopService.watchShop            → shops/{id} canlı
//   EsnafRepository.shopTransactions → shop_transactions where shop_id == X [and created_at >= from] orderBy created_at desc limit N
//   EsnafRepository.shopReviews      → shop_reviews where shop_id == X
//   EsnafRepository.cancelTransaction→ update {status:'iptal', cancel_reason, cancelled_at: serverTimestamp}
//   fetchToken / fetchCoupon        → shop_tokens/{id}, coupons/{CODE} tek okuma
//   recordTransaction               → TEK batch: shop_transactions/{tokenId} + (kuponluysa) coupon_redemptions/{CODE}_{guest}
//                                     + coupons/{CODE} used_count+1, last_tx_id + shop_tokens/{id} used
//   FirebaseShopRepository.updateMerchantInfo → update {description, working_hours, phone, whatsapp, logo_base64, updated_at}
// Kurallar (firestore.rules): esnaf yalnız bu alanları yazabilir, iptal 24 saat içinde.
import {
  collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, writeBatch, orderBy, query, serverTimestamp, Timestamp, updateDoc, where, limit as sinir, type Firestore,
} from 'firebase/firestore';
import { cikisYap, esnafGirisYap, firebaseKur, oturumDinle, type GirisHatasi, type OturumKisi } from '../panel-ortak/oturum';
import {
  degerlendirmeOku, dukkanOku, islemOku, kodOku, kuponOku, DURUM_IPTAL, type Degerlendirme, type Dukkan, type Islem, type Kod, type Kupon,
} from './hesap';

/** islemKaydi() çıktısı (hesap.ts); created_at burada sunucu zamanı olarak eklenir. */
export type IslemKaydi = Record<string, unknown> & { token_id: string; shop_id: string; shop_name: string; guest_uid: string; coupon_id: string; coupon_discount: number };

export type DukkanBilgisi = { description: string; workingHours: string; phone: string; whatsapp: string; logoBase64: string };

export interface EsnafVeri {
  oturum(cb: (k: OturumKisi | null, hata?: GirisHatasi) => void): void;
  girisYap(kod: string, pin: string): Promise<void>;
  cikis(): Promise<void>;
  /** null: belge yok ya da okunamıyor (uygulamada "Dükkan bulunamadı"). */
  dukkanDinle(shopId: string, cb: (d: Dukkan | null) => void, hata: (e: Error) => void): () => void;
  islemleriDinle(shopId: string, from: Date | null, limit: number, cb: (l: Islem[]) => void, hata: (e: Error) => void): () => void;
  /** Tek seferlik (gün sonu raporu): uygulamadaki shopTransactions(from, limit 1000).first ile aynı sorgu. */
  islemleriGetir(shopId: string, from: Date, limit: number): Promise<Islem[]>;
  degerlendirmeleriDinle(shopId: string, cb: (m: Map<string, Degerlendirme>) => void, hata: (e: Error) => void): () => void;
  iptalEt(id: string, sebep: string): Promise<void>;
  /** null: kod yok (ya da kurallar okutmadı: uygulamada da 'bulunamadı'). */
  kodGetir(id: string): Promise<Kod | null>;
  /** Tek işlem (değerlendirmeden işleme geçiş). */
  islemGetir(id: string): Promise<Islem | null>;
  kuponGetir(kod: string): Promise<Kupon | null>;
  islemKaydet(kayit: IslemKaydi, kupon: Kupon | null): Promise<void>;
  /** Oturumdaki esnaf hesabının uid'i (cashier_uid). */
  readonly uid: string;
  dukkanGuncelle(shopId: string, b: DukkanBilgisi): Promise<void>;
}

export class FirebaseEsnafVeri implements EsnafVeri {
  private fb = firebaseKur('esnaf');
  private db: Firestore = this.fb.db;

  oturum(cb: (k: OturumKisi | null, hata?: GirisHatasi) => void) {
    oturumDinle(this.fb.auth, this.db, 'esnaf', cb);
  }
  girisYap(kod: string, pin: string) {
    return esnafGirisYap(this.fb.auth, kod, pin);
  }
  cikis() {
    return cikisYap(this.fb.auth);
  }

  dukkanDinle(shopId: string, cb: (d: Dukkan | null) => void, hata: (e: Error) => void) {
    return onSnapshot(doc(this.db, 'shops', shopId), (s) => cb(s.exists() ? dukkanOku(s.id, s.data()) : null), hata);
  }

  private islemSorgusu(shopId: string, from: Date | null, limit: number) {
    const kosul = [where('shop_id', '==', shopId)];
    if (from) kosul.push(where('created_at', '>=', Timestamp.fromDate(from)));
    return query(collection(this.db, 'shop_transactions'), ...kosul, orderBy('created_at', 'desc'), sinir(limit));
  }
  islemleriDinle(shopId: string, from: Date | null, limit: number, cb: (l: Islem[]) => void, hata: (e: Error) => void) {
    return onSnapshot(this.islemSorgusu(shopId, from, limit), (s) => cb(s.docs.map((d) => islemOku(d.id, d.data()))), hata);
  }
  async islemleriGetir(shopId: string, from: Date, limit: number) {
    const s = await getDocsFromServer(this.islemSorgusu(shopId, from, limit));
    return s.docs.map((d) => islemOku(d.id, d.data()));
  }

  degerlendirmeleriDinle(shopId: string, cb: (m: Map<string, Degerlendirme>) => void, hata: (e: Error) => void) {
    const q = query(collection(this.db, 'shop_reviews'), where('shop_id', '==', shopId));
    return onSnapshot(q, (s) => cb(new Map(s.docs.map((d) => [d.id, degerlendirmeOku(d.id, d.data())]))), hata);
  }

  iptalEt(id: string, sebep: string) {
    return updateDoc(doc(this.db, 'shop_transactions', id), { status: DURUM_IPTAL, cancel_reason: sebep, cancelled_at: serverTimestamp() });
  }

  get uid() {
    return this.fb.auth.currentUser?.uid ?? '';
  }

  async kodGetir(id: string) {
    const d = await getDocFromServer(doc(this.db, 'shop_tokens', id));
    return d.exists() ? kodOku(d.id, d.data()) : null;
  }

  async islemGetir(id: string) {
    const d = await getDocFromServer(doc(this.db, 'shop_transactions', id));
    return d.exists() ? islemOku(d.id, d.data()) : null;
  }

  async kuponGetir(kod: string) {
    const d = await getDocFromServer(doc(this.db, 'coupons', kod));
    return d.exists() ? kuponOku(d.id, d.data()) : null;
  }

  async islemKaydet(kayit: IslemKaydi, kupon: Kupon | null) {
    const id = kayit.token_id;
    const b = writeBatch(this.db);
    b.set(doc(this.db, 'shop_transactions', id), { ...kayit, created_at: serverTimestamp() });
    if (kayit.coupon_id) {
      if (!kupon || kupon.code !== kayit.coupon_id) throw new Error('Kuponlu işlem için kupon belgesi gerekli');
      b.set(doc(this.db, 'coupon_redemptions', `${kupon.code}_${kayit.guest_uid}`), {
        coupon_id: kupon.code,
        guest_uid: kayit.guest_uid,
        shop_id: kayit.shop_id,
        tx_id: id,
        discount: kayit.coupon_discount,
        created_at: serverTimestamp(),
      });
      b.update(doc(this.db, 'coupons', kupon.code), { used_count: kupon.usedCount + 1, last_tx_id: id });
    }
    b.update(doc(this.db, 'shop_tokens', id), {
      used: true,
      used_by_shop: kayit.shop_id,
      used_by_shop_name: kayit.shop_name,
      used_at: serverTimestamp(),
    });
    await b.commit();
  }

  dukkanGuncelle(shopId: string, b: DukkanBilgisi) {
    return updateDoc(doc(this.db, 'shops', shopId), {
      description: b.description,
      working_hours: b.workingHours,
      phone: b.phone,
      whatsapp: b.whatsapp,
      logo_base64: b.logoBase64,
      updated_at: serverTimestamp(),
    });
  }
}
