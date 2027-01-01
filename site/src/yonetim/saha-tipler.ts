// Saha (SOS + konum) tipleri (Firebase'siz; Firebase ve API katmanı ortak).
export type SahaSos = {
  id: string; uid: string; acenteId: string; ad: string; telefon: string; seferAd: string; otelAd: string;
  lat: number | null; lng: number | null; dogruluk: number | null; konumZaman: Date | null; zaman: Date | null; gordu: string;
};
export type SahaKonum = { lat: number; lng: number; zaman: Date; dogruluk: number | null };

