// Muhasebe tipleri (Firebase'siz; Firebase ve API katmanı ortak). Tutarlar kuruş.
import type { AcenteUcreti } from '../lib/acente-ucret';

export type HareketTuru = 'gelir' | 'gider' | 'borc' | 'acente_borcu' | 'acente_tahsilati';
export type GiderTuru = 'diger' | 'vergi' | 'calisan';
export type Sozlesme = AcenteUcreti;
export type HareketGirdisi = {
  tur: HareketTuru;
  kategori: GiderTuru;
  acenteId: string;
  aciklama: string;
  tutar: number;
  tarih: string;
};
export type Hareket = HareketGirdisi & {
  id: string;
  odenen: number;
  ekleyenAd: string;
  guncelleyenAd: string;
};

