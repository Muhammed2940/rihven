// Uygulama verisi (acenteler, kişiler, mobil listeler) tipleri: Firebase'siz; hem Firebase hem API katmanı kullanır.
import type { Rol } from './tipler';

const yonetim: Rol[] = ['super_admin', 'yonetici'];
const personel: Rol[] = [...yonetim, 'destek', 'muhasebe'];
export interface MobilListeTanimi {
  ad: string;
  roller: Rol[];
  basliklar: string[];
  alanlar: string[];
}

/** alanlar: Firestore alan adları (API karşılıkları api-uygulama.ts MOBIL_API'de). */
export const MOBIL_LISTELER = {
  trips: { ad: 'Seferler', roller: yonetim, basliklar: ['Sefer', 'Konum', 'Başlangıç', 'Bitiş'], alanlar: ['name', 'location', 'start_date', 'end_date'] },
  hotels: { ad: 'Oteller', roller: yonetim, basliklar: ['Otel', 'Şehir', 'Adres', 'Kapasite'], alanlar: ['name', 'city', 'address', 'capacity'] },
  rooms: { ad: 'Odalar', roller: yonetim, basliklar: ['Oda numarası', 'Kapasite'], alanlar: ['room_number', 'capacity'] },
  events: { ad: 'Etkinlikler', roller: yonetim, basliklar: ['Etkinlik', 'Tarih', 'Saat'], alanlar: ['title', 'date', 'time'] },
  notifications: { ad: 'Duyurular', roller: yonetim, basliklar: ['Duyuru', 'Mesaj', 'Tarih'], alanlar: ['title', 'message', 'created_at'] },
  currencies: { ad: 'Kurlar', roller: yonetim, basliklar: ['Para birimi', 'Değer'], alanlar: ['name', 'value'] },
  shops: { ad: 'Anlaşmalı işletmeler', roller: ['super_admin', 'muhasebe'], basliklar: ['İşletme', 'Şehir', 'Kategori', 'Aktif'], alanlar: ['name', 'city', 'category', 'is_active'] },
  mekke_prayer_times: { ad: 'Mekke namaz vakitleri', roller: personel, basliklar: ['Tarih', 'İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'], alanlar: ['date', 'imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'] },
  medine_prayer_times: { ad: 'Medine namaz vakitleri', roller: personel, basliklar: ['Tarih', 'İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı'], alanlar: ['date', 'imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'] },
} satisfies Record<string, MobilListeTanimi>;
export type MobilListe = keyof typeof MOBIL_LISTELER;

export interface AcenteAlanlari {
  name: string;
  description: string;
  phone: string;
  email: string;
  address: string;
  is_active: boolean;
  /** Acente logosu, öneksiz PNG base64 (en çok 256 px). Acente paneli girişinde Rıhven'in yanında. */
  logo_base64: string;
  /** Acenteye özel giriş adresi (rihven.app/<giris_slug>/); boşsa yok. Herkese açık kopya: acente_girisleri/{slug}. */
  giris_slug: string;
}

export interface Acente extends AcenteAlanlari {
  id: string;
  demo: boolean;
}

export type AtanabilirPaket = 'umre' | 'aile' | 'full';
export interface PaketHakki { paket: string; durum: string; kaynak: string; bitis: Date | null }

export interface Kisi {
  id: string;
  ad: string;
  rol: string;
  agencyId: string;
  loginId: string;
  bireysel: boolean;
  demo: boolean;
  devreDisi: boolean;
  telefon: string;
  eposta: string;
  tasinabilir: boolean;
  /** Kendi Google/Apple hesabıyla katılan kişi konum paylaşımına izin vermediyse false (uygulamadaki kural). */
  konumIzni: boolean;
}

