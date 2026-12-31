// Esnaf paneli: uygulamayla BİREBİR aynı olması gereken saf hesaplar ve biçimler (Firebase'e bağımlı değil; test edilir:
// tool/esnaf_hesap.test.mjs). Kaynaklar (uygulama deposu C:\dev\umrerehberim):
//   lib/features/esnaf/models/shop_transaction.dart   ShopTransaction.fromMap, TransactionSummary.of, commissionAmount
//   lib/features/shops/models/shop_model.dart          ShopModel.fromMap
//   lib/features/esnaf/models/shop_review.dart         ShopReview.fromMap
//   lib/features/esnaf/esnaf_config.dart               PaymentMethod, cancelWindow (24 sa)
//   lib/features/esnaf/widgets/esnaf_widgets.dart      EsnafFmt (sayı, SAR, tarih; rakamlar hep Latin)
//   lib/features/esnaf/screens/merchant_history_screen.dart  aralıklar, filtre, _canCancel, _reportText
//   lib/core/utils/firestore_utils.dart                toStr / toInt / toDateTime
//   lib/l10n/parts/esnaf.json                          metinler (TR)
// Bu dosyada bir şey değişirse uygulamadaki karşılığı da aynı değişmeli (ve tersi).

// ------------------------------------------------------------------ dönüştürücüler (firestore_utils.dart)
/** toStr: null/undefined → yedek; diğer her şey metne (Dart value.toString()). */
export function toStr(v: unknown, yedek = ''): string {
  if (v === null || v === undefined) return yedek;
  return typeof v === 'string' ? v : String(v);
}
/** toInt: tam sayı aynen; ondalık sayı sıfıra doğru kesilir (num.toInt); metin yalnız tam sayıysa (int.tryParse). */
export function toInt(v: unknown, yedek = 0): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : yedek;
  if (typeof v === 'string') return /^\s*[+-]?\d+\s*$/.test(v) ? parseInt(v, 10) : yedek;
  return yedek;
}
/** ShopTransaction._d: sayı aynen; metin double.tryParse; diğerleri 0. */
export function toDouble(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return 0;
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}
/** toDateTime: Firestore Timestamp (toDate), Date, ISO metin, milisaniye. */
export function toDate(v: unknown): Date | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object' && typeof (v as { toDate?: unknown }).toDate === 'function') return (v as { toDate(): Date }).toDate();
  if (typeof v === 'string') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof v === 'number' && Number.isInteger(v)) return new Date(v);
  return null;
}

// ------------------------------------------------------------------ ödeme türleri (esnaf_config.dart PaymentMethod)
export const ODEME = { nakit: 'nakit', kart: 'kart', puan: 'puan' } as const;
export const ODEME_TURLERI = ['nakit', 'kart', 'puan'] as const;
/** EsnafFmt.methodLabel: bilinmeyen tür "Nakit" görünür (uygulamadaki switch'in varsayılanı). */
export const odemeAdi = (m: string) => (m === ODEME.kart ? 'Kredi kartı' : m === ODEME.puan ? 'Puan' : 'Nakit');
/** EsnafFmt.methodColor (uygulama paleti). */
export const odemeRengi = (m: string) => (m === ODEME.kart ? '#163832' : m === ODEME.puan ? '#8EB69B' : '#235347');

// ------------------------------------------------------------------ modeller
export const DURUM_OK = 'ok';
export const DURUM_IPTAL = 'iptal';
/** EsnafConfig.cancelWindow */
export const IPTAL_SURESI_MS = 24 * 60 * 60 * 1000;

export interface Islem {
  id: string;
  shopId: string;
  shopName: string;
  shopAgencyId: string;
  guestUid: string;
  guestName: string;
  guestAgencyId: string;
  amountGross: number;
  discountPercent: number;
  discountAmount: number;
  amountNet: number;
  paymentMethod: string;
  pointsEarned: number;
  pointsSpent: number;
  commissionPercent: number;
  cashierUid: string;
  status: string;
  note: string;
  cancelReason: string;
  createdAt: Date | null;
  cancelledAt: Date | null;
  couponId: string;
  couponDiscount: number;
}

/** ShopTransaction.fromMap */
export function islemOku(id: string, d: Record<string, unknown>): Islem {
  return {
    id,
    shopId: toStr(d.shop_id),
    shopName: toStr(d.shop_name),
    shopAgencyId: toStr(d.shop_agency_id),
    guestUid: toStr(d.guest_uid),
    guestName: toStr(d.guest_name),
    guestAgencyId: toStr(d.guest_agency_id),
    amountGross: toDouble(d.amount_gross),
    discountPercent: toInt(d.discount_percent),
    discountAmount: toDouble(d.discount_amount),
    amountNet: toDouble(d.amount_net),
    paymentMethod: toStr(d.payment_method, 'nakit'),
    pointsEarned: toInt(d.points_earned),
    pointsSpent: toInt(d.points_spent),
    commissionPercent: toInt(d.commission_percent),
    cashierUid: toStr(d.cashier_uid),
    status: toStr(d.status, DURUM_OK),
    note: toStr(d.note),
    cancelReason: toStr(d.cancel_reason),
    createdAt: toDate(d.created_at),
    cancelledAt: toDate(d.cancelled_at),
    couponId: toStr(d.coupon_id),
    couponDiscount: toDouble(d.coupon_discount),
  };
}
export const iptalMi = (t: Islem) => t.status === DURUM_IPTAL;
export const kuponluMu = (t: Islem) => t.couponId !== '';
/** commissionAmount: net üzerinden, iptalde 0. */
export const komisyon = (t: Islem) => (iptalMi(t) ? 0 : (t.amountNet * t.commissionPercent) / 100);

export interface Dukkan {
  id: string;
  agencyId: string;
  name: string;
  category: string;
  description: string;
  discountPercent: number;
  discountNote: string;
  city: string;
  address: string;
  phone: string;
  whatsapp: string;
  workingHours: string;
  logoBase64: string;
  isActive: boolean;
  merchantCode: string;
  commissionPercent: number;
}
/** ShopModel.fromMap (esnaf panelinin kullandığı alanlar). */
export function dukkanOku(id: string, d: Record<string, unknown>): Dukkan {
  return {
    id,
    agencyId: toStr(d.agency_id),
    name: toStr(d.name),
    category: toStr(d.category, 'Diğer'),
    description: toStr(d.description),
    discountPercent: toInt(d.discount_percent),
    discountNote: toStr(d.discount_note),
    city: toStr(d.city, 'Diğer'),
    address: toStr(d.address),
    phone: toStr(d.phone),
    whatsapp: toStr(d.whatsapp),
    workingHours: toStr(d.working_hours),
    logoBase64: toStr(d.logo_base64),
    isActive: d.is_active !== false,
    merchantCode: toStr(d.merchant_code),
    commissionPercent: toInt(d.commission_percent),
  };
}
/** ShopLogo: "data:...;base64,xxx" ya da öneksiz base64 → img src (yoksa ''). Uygulama PNG/JPEG baytlarını çözer. */
export function logoAdresi(b64: string): string {
  if (!b64) return '';
  const ham = b64.includes(',') ? b64.split(',').pop()! : b64;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(ham)) return '';
  const tur = ham.startsWith('/9j/') ? 'image/jpeg' : ham.startsWith('UklGR') ? 'image/webp' : ham.startsWith('R0lGOD') ? 'image/gif' : 'image/png';
  return `data:${tur};base64,${ham.replace(/\s/g, '')}`;
}

export interface Degerlendirme { txId: string; shopId: string; rating: number; comment: string; complaint: boolean; createdAt: Date | null }
/** ShopReview.fromMap: puan 0..5 aralığına kısılır. */
export function degerlendirmeOku(id: string, d: Record<string, unknown>): Degerlendirme {
  return {
    txId: id,
    shopId: toStr(d.shop_id),
    rating: Math.min(5, Math.max(0, toInt(d.rating))),
    comment: toStr(d.comment),
    complaint: d.complaint === true,
    createdAt: toDate(d.created_at),
  };
}

// ------------------------------------------------------------------ özet (TransactionSummary.of)
export interface Ozet {
  count: number;
  gross: number;
  net: number;
  discount: number;
  commission: number;
  netByMethod: Record<string, number>;
  pointsEarned: number;
  pointsSpent: number;
  couponDiscount: number;
}
/** İptaller hariç; toplama sırası uygulamayla aynı (kayan nokta sonucu da aynı çıksın). */
export function ozet(liste: Iterable<Islem>): Ozet {
  let count = 0, earned = 0, spent = 0;
  let gross = 0, net = 0, discount = 0, commission = 0, coupon = 0;
  const byMethod: Record<string, number> = {};
  for (const t of liste) {
    if (iptalMi(t)) continue;
    count++;
    coupon += t.couponDiscount;
    gross += t.amountGross;
    net += t.amountNet;
    discount += t.discountAmount;
    commission += komisyon(t);
    earned += t.pointsEarned;
    spent += t.pointsSpent;
    byMethod[t.paymentMethod] = (byMethod[t.paymentMethod] ?? 0) + t.amountNet;
  }
  return { count, gross, net, discount, commission, netByMethod: byMethod, pointsEarned: earned, pointsSpent: spent, couponDiscount: coupon };
}

// ------------------------------------------------------------------ tarih aralıkları (merchant_history_screen.dart)
export type Aralik = 'bugun' | 'hafta' | 'ay' | 'ozel';
export const gunBasi = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const gunEkle = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** _from: bugün; 7 gün = bugün − 6; 30 gün = bugün − 29; özel = başlangıç günü. */
export function aralikBasi(a: Aralik, simdi: Date, ozelBas?: Date | null): Date {
  const bugun = gunBasi(simdi);
  if (a === 'hafta') return gunEkle(bugun, -6);
  if (a === 'ay') return gunEkle(bugun, -29);
  if (a === 'ozel') return gunBasi(ozelBas ?? bugun);
  return bugun;
}
/** _to: yalnız özel aralıkta, bitiş gününün ertesi (hariç). */
export function aralikSonu(a: Aralik, ozelSon?: Date | null): Date | null {
  return a === 'ozel' && ozelSon ? gunEkle(gunBasi(ozelSon), 1) : null;
}
/** _filter: üst sınır (tarihsiz kayıt kalır) ve ödeme türü. */
export function suz(liste: Islem[], son: Date | null, tur: string | null): Islem[] {
  return liste.filter((t) => {
    if (son && t.createdAt && !(t.createdAt.getTime() < son.getTime())) return false;
    if (tur !== null && t.paymentMethod !== tur) return false;
    return true;
  });
}
/** _canCancel: iptal edilmemiş, tarihi var, 24 saatten yeni. */
export function iptalEdilebilir(t: Islem, simdi: Date): boolean {
  if (iptalMi(t) || !t.createdAt) return false;
  return simdi.getTime() - t.createdAt.getTime() < IPTAL_SURESI_MS;
}

// ------------------------------------------------------------------ biçimler (EsnafFmt, TR)
const SAYI = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2, numberingSystem: 'latn' });
const TAM = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0, numberingSystem: 'latn' });
const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const AY_UZUN = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const iki = (n: number) => String(n).padStart(2, '0');

/** "1.234,50" */
export const sayi = (v: number) => SAYI.format(v === 0 ? 0 : v);
/** "1.234" */
export const tamSayi = (v: number) => TAM.format(v);
/** esnafSar: "{amount} SAR" */
export const sar = (v: number) => `${sayi(v)} SAR`;
/** "HH:mm" */
export const saat = (d: Date | null) => (d ? `${iki(d.getHours())}:${iki(d.getMinutes())}` : '—');
/** "d MMM yyyy, HH:mm" */
export const tarihSaat = (d: Date | null) => (d ? `${d.getDate()} ${AY_KISA[d.getMonth()]} ${d.getFullYear()}, ${saat(d)}` : '—');
/** "d MMMM yyyy" */
export const tarihUzun = (d: Date) => `${d.getDate()} ${AY_UZUN[d.getMonth()]} ${d.getFullYear()}`;
/** "d MMM" */
export const tarihKisa = (d: Date) => `${d.getDate()} ${AY_KISA[d.getMonth()]}`;

// ------------------------------------------------------------------ gün sonu raporu (_reportText)
/** Liste, o günün kayıtları (yeniden eskiye, uygulamadaki sorgu sırası). Metin uygulamadakiyle harfi harfine aynı. */
export function gunSonuRaporu(dukkanAdi: string, gun: Date, liste: Islem[]): string {
  const s = ozet(liste);
  const iptal = liste.filter(iptalMi).length;
  const c: string[] = [];
  c.push(`${dukkanAdi} – Gün sonu raporu`);
  c.push(tarihUzun(gun));
  c.push('------------------------------');
  c.push(`İşlem: ${tamSayi(s.count)}`);
  c.push(`Brüt tutar: ${sar(s.gross)}`);
  c.push(`Verilen indirim: ${sar(s.discount)}`);
  c.push(`Net ciro: ${sar(s.net)}`);
  for (const m of ODEME_TURLERI) c.push(`  • ${odemeAdi(m)}: ${sar(s.netByMethod[m] ?? 0)}`);
  if (s.pointsSpent > 0) c.push(`Harcanan puan: ${tamSayi(s.pointsSpent)}`);
  if (s.pointsEarned > 0) c.push(`Kazanılan puan: ${tamSayi(s.pointsEarned)}`);
  if (iptal > 0) c.push(`İptal edilen işlem: ${tamSayi(iptal)}`);
  if (liste.length) {
    c.push('------------------------------');
    for (const t of [...liste].reverse()) {
      const isaret = iptalMi(t) ? ' [İptal]' : '';
      c.push(`${saat(t.createdAt)}  ${t.guestName}  ${odemeAdi(t.paymentMethod)}  ${sar(t.amountNet)}${isaret}`);
    }
  }
  c.push('------------------------------');
  // Dart StringBuffer: her writeln satır sonu ekler, son satır write (sonda satır sonu yok).
  return c.join('\n') + '\n' + 'Rıhven – Esnaf Paneli';
}
