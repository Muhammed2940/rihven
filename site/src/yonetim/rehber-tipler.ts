// Gezilecek yerler (rehber) tipleri ve görsel hazırlama (Firebase'siz; Firebase ve API katmanı ortak).
import type { MekanVerisi } from '../lib/rehber-panel';

export type PanelKayit = {
  id: string;
  veri: MekanVerisi | null;
  durum: 'aktif' | 'gizli';
  yeni: boolean;
  sira: number | null;
  gorselId: string;
  gorselKaldir: boolean;
  gorselYazar: string;
  guncellendi: Date | null;
  guncelleyen: string;
};
/** "Yapay zekâ ile ekle" isteği (rehber_ai_istekleri); işleyen: GitHub Actions (tool/rehber_ai/isle.mjs). */
export type AiIstek = {
  id: string;
  ad: string;
  ipucu: string;
  durum: 'bekliyor' | 'isleniyor' | 'tamam' | 'hata';
  hata: string;
  mekanId: string;
  gorsel: boolean;
  isteyen: string;
  zaman: Date | null;
};
export type KayitGirdisi = Omit<PanelKayit, 'id' | 'gorselId' | 'guncellendi' | 'guncelleyen'>;

/** Firestore belge sınırı 1 MiB: base64 görsel bunun altında kalmalı. */
export const GORSEL_SINIR = 900_000;


/** Seçilen görseli en çok 1600 px genişlikte WebP'ye çevirir; sınırın altına inene dek kaliteyi düşürür. */
export async function gorselHazirla(dosya: File): Promise<{ b64: string; en: number; boy: number }> {
  if (!/^image\/(png|jpeg|webp|avif|gif)$/.test(dosya.type)) throw new Error('Görsel JPG, PNG, WebP ya da AVIF olmalı.');
  if (dosya.size > 25 * 1024 * 1024) throw new Error('Görsel 25 MB’tan küçük olmalı.');
  const url = URL.createObjectURL(dosya);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    for (const [maks, kalite] of [[1600, 0.82], [1400, 0.75], [1200, 0.7], [1000, 0.65], [800, 0.6]] as const) {
      const o = Math.min(1, maks / (img.naturalWidth || maks));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.naturalWidth || maks) * o));
      c.height = Math.max(1, Math.round((img.naturalHeight || maks) * o));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const veri = c.toDataURL('image/webp', kalite);
      if (!veri.startsWith('data:image/webp')) throw new Error('Tarayıcınız WebP üretemiyor; Chrome, Edge ya da Firefox ile deneyin.');
      const b64 = veri.split(',')[1] ?? '';
      if (b64.length <= GORSEL_SINIR) return { b64, en: c.width, boy: c.height };
    }
    throw new Error('Görsel küçültüldükten sonra da çok büyük; başka bir görsel deneyin.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
