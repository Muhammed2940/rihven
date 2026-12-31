// Bildirimler: Rıhven merkezinden uygulamalara bildirim gönderme ve geçmiş.
// İki yol, uygulamanın bugün dinlediği koleksiyonlar (uygulama deposu firestore.rules):
//  - genel_bildirimler/{id}: Rıhven → tüm uygulamalar (girişsiz dahil). Yalnız süper admin yazar/siler;
//    alanlar SABİT: title (≤80), message (≤600), tur, created_by == uid, created_at == request.time.
//  - notifications/{id}: acente/sefer duyurusu (acentenin tüm kullanıcıları; trip_id doluysa o seferin
//    hacıları + acente yetkilileri/rehberleri). Genel adminler (süper, yönetici) her acenteye yazar/siler.
// Uygulama bunları Firestore'u dinleyerek yerel bildirim olarak gösterir (NotificationWatcher,
// GenelBildirimWatcher); uygulama tamamen kapalıysa açılınca Bildirimler sayfasında görür.
import {
  addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, Timestamp,
  where, writeBatch, type Firestore,
} from 'firebase/firestore';

export const BASLIK_SINIR = 80;
export const MESAJ_SINIR = 600;

export type GenelTur = 'duyuru' | 'guncelleme' | 'degisiklik' | 'bakim';
export const GENEL_TUR_AD: Record<GenelTur, string> = {
  duyuru: 'Duyuru',
  guncelleme: 'Güncelleme',
  degisiklik: 'Değişiklik',
  bakim: 'Bakım',
};

export interface Sefer { id: string; ad: string; yer: string; baslangic: Date | null; bitis: Date | null }
export interface DuyuruHedefi { acenteId: string; seferId?: string }

export type GecmisKaydi = {
  id: string;
  tur: 'genel' | 'duyuru';
  baslik: string;
  mesaj: string;
  zaman: Date | null;
  /** genel: duyuru | guncelleme | …; duyuru: '' */
  genelTur: string;
  acenteId: string;
  seferId: string;
  /** Kişiye özel duyuru (uygulamada tek kişiye gönderilmiş); listede ayrıca belirtilir. */
  kisiye: boolean;
  gonderenAd: string;
  kaynak: string;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const tarih = (v: unknown) => (v instanceof Timestamp ? v.toDate() : null);
const temiz = (s: string, sinir: number) => s.replace(/\r\n?/g, '\n').trim().slice(0, sinir);

function denetle(baslik: string, mesaj: string) {
  const b = temiz(baslik, BASLIK_SINIR);
  const m = temiz(mesaj, MESAJ_SINIR);
  if (!b) throw new Error('Başlık boş olamaz.');
  if (!m) throw new Error('Mesaj boş olamaz.');
  if (baslik.trim().length > BASLIK_SINIR) throw new Error(`Başlık en çok ${BASLIK_SINIR} karakter olabilir.`);
  if (mesaj.trim().length > MESAJ_SINIR) throw new Error(`Mesaj en çok ${MESAJ_SINIR} karakter olabilir.`);
  return { b, m };
}

export class BildirimVerisi {
  constructor(private db: Firestore, private ben: () => { uid: string; ad: string }) {}

  /** Tüm uygulamalara genel bildirim (yalnız süper admin; kural alan listesini sabit ister). */
  async genelGonder(baslik: string, mesaj: string, tur: GenelTur) {
    const { b, m } = denetle(baslik, mesaj);
    const ref = await addDoc(collection(this.db, 'genel_bildirimler'), {
      title: b, message: m, tur, created_by: this.ben().uid, created_at: serverTimestamp(),
    });
    return ref.id;
  }

  /** Acente ya da sefer duyurusu: her hedef için bir notifications kaydı (uygulamanın yazdığı biçim). */
  async duyuruGonder(hedefler: DuyuruHedefi[], baslik: string, mesaj: string) {
    const { b, m } = denetle(baslik, mesaj);
    if (!hedefler.length) throw new Error('En az bir alıcı seçin.');
    const ben = this.ben();
    // Firestore toplu yazma sınırı 500; payla.
    for (let i = 0; i < hedefler.length; i += 400) {
      const batch = writeBatch(this.db);
      for (const h of hedefler.slice(i, i + 400)) {
        batch.set(doc(collection(this.db, 'notifications')), {
          title: b,
          message: m,
          user_token: null,
          agency_id: h.acenteId,
          ...(h.seferId ? { trip_id: h.seferId } : {}),
          created_at: serverTimestamp(),
          created_by: ben.uid,
          created_by_ad: ben.ad.slice(0, 120),
          kaynak: 'yonetim',
        });
      }
      await batch.commit();
    }
    return hedefler.length;
  }

  /** Acentenin seferleri (gruplar), başlangıç tarihine göre yeniden eskiye. */
  async seferler(acenteId: string): Promise<Sefer[]> {
    const s = await getDocs(query(collection(this.db, 'trips'), where('agency_id', '==', acenteId)));
    return s.docs
      .map((d): Sefer => {
        const x = d.data();
        return { id: d.id, ad: str(x.name) || 'Adsız sefer', yer: str(x.location), baslangic: tarih(x.start_date), bitis: tarih(x.end_date) };
      })
      .sort((a, b) => (b.baslangic?.getTime() ?? 0) - (a.baslangic?.getTime() ?? 0) || a.ad.localeCompare(b.ad, 'tr'));
  }

  /**
   * Son gönderilenler: genel bildirimler (herkes okur) ve tüm acentelerin duyuruları (genel admin okur).
   * İki dinleyici; biri okunamazsa diğeri sürer, hata ayrıca bildirilir.
   */
  gecmisDinle(cb: (l: GecmisKaydi[]) => void, hata: (kaynak: 'genel' | 'duyuru', e: Error) => void) {
    let genel: GecmisKaydi[] = [];
    let duyuru: GecmisKaydi[] = [];
    const yay = () => cb([...genel, ...duyuru].sort((a, b) => (b.zaman?.getTime() ?? Infinity) - (a.zaman?.getTime() ?? Infinity)));
    const k1 = onSnapshot(query(collection(this.db, 'genel_bildirimler'), orderBy('created_at', 'desc'), limit(50)), (s) => {
      genel = s.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id, tur: 'genel', baslik: str(x.title), mesaj: str(x.message), zaman: tarih(x.created_at), genelTur: str(x.tur),
          acenteId: '', seferId: '', kisiye: false, gonderenAd: '', kaynak: '',
        } satisfies GecmisKaydi;
      });
      yay();
    }, (e) => {
      genel = [];
      yay();
      hata('genel', e);
    });
    const k2 = onSnapshot(query(collection(this.db, 'notifications'), orderBy('created_at', 'desc'), limit(150)), (s) => {
      duyuru = s.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id, tur: 'duyuru', baslik: str(x.title), mesaj: str(x.message), zaman: tarih(x.created_at), genelTur: '',
          acenteId: str(x.agency_id), seferId: str(x.trip_id), kisiye: str(x.user_token) !== '', gonderenAd: str(x.created_by_ad), kaynak: str(x.kaynak),
        } satisfies GecmisKaydi;
      });
      yay();
    }, (e) => {
      duyuru = [];
      yay();
      hata('duyuru', e);
    });
    return () => {
      k1();
      k2();
    };
  }

  sil(k: Pick<GecmisKaydi, 'id' | 'tur'>) {
    return deleteDoc(doc(this.db, k.tur === 'genel' ? 'genel_bildirimler' : 'notifications', k.id));
  }
}
