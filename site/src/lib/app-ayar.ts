// Herkese açık platform ayarları (`platform_settings/app`): destek iletişimi, bakım bayrağı, mağaza bağlantıları.
// Kaynak ARKA_UC bayrağıyla seçilir (config.ts):
//   'firebase': Firestore REST (mask.fieldPaths ile yalnız istenen alanlar, kimlik yok)
//   'api'     : GET API_URL/v1/public/settings/app → {id, data, updated_at} (girişsiz; sunucu sözleşmesi P2.8)
// Her iki yolda da dönüş düz JS nesnesidir (Firestore değer sarmalayıcısı çözülür). Belge yoksa {}.
// Tarayıcıda (bakım, destek sayfası, panel kabuğu) ve derlemede (lib/destek.ts) aynı işlev kullanılır.
import { API_URL, ARKA_UC, FIREBASE_PROJE } from '../config';

type FsDeger = {
  stringValue?: string; booleanValue?: boolean; integerValue?: string; doubleValue?: number; nullValue?: null;
  arrayValue?: { values?: FsDeger[] }; mapValue?: { fields?: Record<string, FsDeger> }; timestampValue?: string;
};

/** Firestore REST değeri → düz JS. */
export function fsCoz(v: FsDeger | undefined): unknown {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue?.values ?? []).map(fsCoz);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue?.fields ?? {}).map(([k, x]) => [k, fsCoz(x)]));
  return null;
}

export type AyarSecenek = { zamanAsimi?: number; onbellek?: RequestCache };

/**
 * `platform_settings/app` belgesinin istenen alanları. Alan belgede yoksa sonuçta da yoktur
 * (çağıran "yoksa yedek" ile "boş bırakılmış" ayrımını yapabilsin). Ağ/HTTP hatasında fırlatır.
 */
export async function appAyarOku(alanlar: string[], s: AyarSecenek = {}): Promise<Record<string, unknown>> {
  // cache yalnız verilirse (Node'un fetch'i derlemede her önbellek kipini desteklemez).
  const ortak: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(s.zamanAsimi ?? 6000), ...(s.onbellek ? { cache: s.onbellek } : {}) };
  if (ARKA_UC === 'api') {
    const r = await fetch(`${API_URL}/v1/public/settings/app`, ortak);
    if (r.status === 404) return {};
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = ((await r.json()) as { data?: Record<string, unknown> }).data ?? {};
    return Object.fromEntries(alanlar.filter((a) => a in data).map((a) => [a, data[a]]));
  }
  const maske = alanlar.map((a) => `mask.fieldPaths=${encodeURIComponent(a)}`).join('&');
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJE}/databases/(default)/documents/platform_settings/app?${maske}`, ortak);
  if (r.status === 404) return {};
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const f = ((await r.json()) as { fields?: Record<string, FsDeger> }).fields ?? {};
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fsCoz(v)]));
}

/** Metin alanı: belgede metin olarak varsa kırpılmış değeri, yoksa undefined. */
export const ayarMetni = (o: Record<string, unknown>, k: string): string | undefined => (typeof o[k] === 'string' ? (o[k] as string).trim() : undefined);
