// Bildirim bölümü sabitleri ve tipleri (Firebase'siz; Firebase ve API katmanı ortak).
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

const temiz = (s: string, sinir: number) => s.replace(/\r\n?/g, '\n').trim().slice(0, sinir);

export function denetle(baslik: string, mesaj: string) {
  const b = temiz(baslik, BASLIK_SINIR);
  const m = temiz(mesaj, MESAJ_SINIR);
  if (!b) throw new Error('Başlık boş olamaz.');
  if (!m) throw new Error('Mesaj boş olamaz.');
  if (baslik.trim().length > BASLIK_SINIR) throw new Error(`Başlık en çok ${BASLIK_SINIR} karakter olabilir.`);
  if (mesaj.trim().length > MESAJ_SINIR) throw new Error(`Mesaj en çok ${MESAJ_SINIR} karakter olabilir.`);
  return { b, m };
}

