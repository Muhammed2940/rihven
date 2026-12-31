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
export const odemeRengi = (m: string) => (m === ODEME.kart ? '#0B2B26' : m === ODEME.puan ? '#8EB69B' : '#235347');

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
  hasLocation: boolean;
}
/** ShopModel._toDouble: sayı ya da virgüllü/noktalı metin; diğerleri null. */
function konumSayi(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return null;
  const t = v.replace(/,/g, '.').trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return null;
  return Number(t);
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
    hasLocation: konumSayi(d.latitude) !== null && konumSayi(d.longitude) !== null,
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

// ================================================================== YENİ İŞLEM (aşama 2)
// Kaynaklar: esnaf_config.dart (parseQr, tokenTtl, maxAmountSar, pointsFor, pointValueSar), models/shop_token.dart,
// models/coupon.dart (discountFor, check), data/esnaf_service.dart (calculate),
// screens/merchant_transaction_screen.dart (akış, hata eşlemesi), widgets/esnaf_widgets.dart (parseAmount, CouponText).

export const QR_ONEK = 'UMRE1:';
export const KOD_SURESI_MS = 2 * 60 * 1000; // EsnafConfig.tokenTtl
export const AZAMI_TUTAR = 20000; // EsnafConfig.maxAmountSar
export const PUAN_DEGERI = 0.05; // EsnafConfig.pointValueSar
export const PUAN_ORANI = 1; // EsnafConfig.pointsPerSar

/** EsnafConfig.parseQr: "UMRE1:<id>" → id; tanınmayan içerik null. */
export function qrCoz(ham: string): string | null {
  const s = ham.trim();
  if (!s.startsWith(QR_ONEK)) return null;
  const id = s.slice(QR_ONEK.length).trim();
  return /^[A-Za-z0-9]{15,40}$/.test(id) ? id : null;
}

/** AmountInputFormatter: en çok 6 tam hane, ayraç (. , ٫) ve en çok 2 ondalık; Arap-Hint rakamları da. */
export const TUTAR_DESENI = /^[0-9٠-٩]{0,6}([.,٫][0-9٠-٩]{0,2})?$/;
const latinRakam = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
/** EsnafFmt.parseAmount: boşsa null; değilse double.tryParse (geçersizse null). */
export function tutarCoz(ham: string): number | null {
  const s = latinRakam(ham.trim()).replace(/٫/g, '.').replace(/,/g, '.');
  if (!s) return null;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export const tutarGecerli = (a: number | null): a is number => a !== null && a > 0 && a <= AZAMI_TUTAR;

export interface Kod {
  id: string;
  guestUid: string;
  guestName: string;
  agencyId: string;
  agencyName: string;
  tripName: string;
  pointsAvailable: number;
  createdAt: Date | null;
  used: boolean;
  usedByShopId: string | null;
  usedByShopName: string | null;
  couponId: string;
}
/** ShopToken.fromMap */
export function kodOku(id: string, d: Record<string, unknown>): Kod {
  const ya = (v: unknown) => (v === null || v === undefined ? null : String(v));
  return {
    id,
    guestUid: toStr(d.guest_uid),
    guestName: toStr(d.guest_name),
    agencyId: toStr(d.agency_id),
    agencyName: toStr(d.agency_name),
    tripName: toStr(d.trip_name),
    pointsAvailable: toInt(d.points_available),
    createdAt: toDate(d.created_at),
    used: d.used === true,
    usedByShopId: ya(d.used_by_shop),
    usedByShopName: ya(d.used_by_shop_name),
    couponId: toStr(d.coupon_id),
  };
}
/** ShopToken.isExpired: sunucu zamanı yoksa geçerli. */
export const kodSuresiDoldu = (k: Kod, simdi: Date) => !!k.createdAt && simdi.getTime() - k.createdAt.getTime() > KOD_SURESI_MS;
/** _remaining: kalan süre (ms); sunucu zamanı yoksa null; eksiye düşmez. */
export function kalanSure(k: Kod, simdi: Date): number | null {
  if (!k.createdAt) return null;
  const r = KOD_SURESI_MS - (simdi.getTime() - k.createdAt.getTime());
  return r < 0 ? 0 : r;
}
/** "mm:ss" (Dart: inMinutes, inSeconds % 60). */
export function sureYaz(ms: number): string {
  const sn = Math.trunc(ms / 1000);
  return `${String(Math.trunc(sn / 60)).padStart(2, '0')}:${String(sn % 60).padStart(2, '0')}`;
}

/** Kodun okunma sorunu (merchant_transaction_screen _Problem). */
export type KodSorunu = 'notOurs' | 'notFound' | 'used' | 'expired' | 'otherAgency' | 'loadFailed';
/** _load: sıra uygulamadakiyle aynı. */
export function kodDenetle(k: Kod | null, dukkan: Pick<Dukkan, 'agencyId'>, simdi: Date): KodSorunu | null {
  if (!k) return 'notFound';
  if (k.used) return 'used';
  if (kodSuresiDoldu(k, simdi)) return 'expired';
  if (dukkan.agencyId !== 'all' && dukkan.agencyId !== k.agencyId) return 'otherAgency';
  return null;
}
export const KOD_SORUN_METNI: Record<KodSorunu, [string, string]> = {
  notOurs: ['Bu bir Rıhven kodu değil', 'Misafirden uygulamadaki esnaf kodunu açmasını isteyin.'],
  notFound: ['Kod bulunamadı', 'Bu kod geçersiz, süresi dolmuş ya da daha önce kullanılmış.'],
  used: ['Kod daha önce kullanılmış', 'Misafirden yeni bir kod oluşturmasını isteyin.'],
  expired: ['Kodun süresi doldu', 'Kodun süresi doldu. Misafirden yeni kod isteyip tekrar okutun.'],
  otherAgency: ['Anlaşmalı acente değil', 'Bu misafirin acentesiyle dükkanınızın indirim anlaşması yok.'],
  loadFailed: ['Veriler yüklenemedi', 'İnternet bağlantınızı kontrol edip tekrar deneyin.'],
};
/** esnafErrUsedAt: dükkan adı biliniyorsa. */
export const kullanildiMetni = (k: Kod | null) =>
  k?.usedByShopName ? `Bu kod "${k.usedByShopName}" dükkanında kullanıldı. Misafirden yeni kod isteyin.` : KOD_SORUN_METNI.used[1];

// ------------------------------------------------------------------ kupon (models/coupon.dart)
export interface Kupon {
  code: string;
  title: string;
  description: string;
  type: string;
  value: number;
  minSpend: number;
  maxDiscount: number;
  validFrom: Date | null;
  validUntil: Date | null;
  agencyId: string;
  shopId: string;
  maxUses: number;
  usedCount: number;
  active: boolean;
}
/** Coupon._d: sayı aynen; diğerleri double.tryParse('$v') ?? 0. */
const kuponSayi = (v: unknown) => (typeof v === 'number' ? v : toDouble(v === null || v === undefined ? 'null' : String(v)));
/** Coupon.fromMap */
export function kuponOku(id: string, d: Record<string, unknown>): Kupon {
  return {
    code: id,
    title: toStr(d.title),
    description: toStr(d.description),
    type: toStr(d.type, 'percent'),
    value: kuponSayi(d.value),
    minSpend: kuponSayi(d.min_spend),
    maxDiscount: kuponSayi(d.max_discount),
    validFrom: toDate(d.valid_from),
    validUntil: toDate(d.valid_until),
    agencyId: toStr(d.agency_id, 'all'),
    shopId: toStr(d.shop_id, 'all'),
    maxUses: toInt(d.max_uses),
    usedCount: toInt(d.used_count),
    active: d.active === true,
  };
}
const yuzdelik = (c: Kupon) => c.type === 'percent';
/** capFor */
export function kuponTavani(c: Kupon, brut: number): number {
  let d = yuzdelik(c) ? (brut * c.value) / 100 : c.value;
  if (c.maxDiscount > 0) d = Math.min(d, c.maxDiscount);
  return d < 0 ? 0 : d;
}
/** discountFor: mağaza indiriminden sonra kalanı aşmaz, alt limit altında 0, kuruşa AŞAĞI yuvarlanır. */
export function kuponIndirimi(c: Kupon, brut: number, magazaSonrasi: number): number {
  if (brut <= 0 || brut < c.minSpend) return 0;
  const d = Math.min(kuponTavani(c, brut), magazaSonrasi);
  if (d <= 0) return 0;
  return Math.floor(d * 100) / 100;
}
export type KuponSorunu = 'ok' | 'notFound' | 'inactive' | 'notStarted' | 'expired' | 'exhausted' | 'otherAgency' | 'otherShop' | 'minSpend' | 'alreadyUsed' | 'zero';
/** Coupon.check */
export function kuponDenetle(c: Kupon, simdi: Date, shopId: string, misafirAcente: string, brut?: number | null, magazaSonrasi?: number | null): KuponSorunu {
  if (!c.active) return 'inactive';
  if (c.validFrom && simdi.getTime() < c.validFrom.getTime()) return 'notStarted';
  if (c.validUntil && simdi.getTime() > c.validUntil.getTime()) return 'expired';
  if (c.maxUses > 0 && c.usedCount >= c.maxUses) return 'exhausted';
  if (!(c.agencyId === 'all' || c.agencyId === misafirAcente)) return 'otherAgency';
  if (!(c.shopId === 'all' || c.shopId === shopId)) return 'otherShop';
  if (brut !== null && brut !== undefined && brut > 0) {
    if (brut < c.minSpend) return 'minSpend';
    if (kuponIndirimi(c, brut, magazaSonrasi ?? brut) <= 0) return 'zero';
  }
  return 'ok';
}
/** CouponText._num: tam sayıysa ondalıksız, değilse 2 hane (nokta ile; Dart toStringAsFixed). */
const kuponNum = (v: number) => (v === Math.round(v) ? v.toFixed(0) : v.toFixed(2));
/** CouponText.value: "%10 indirim · en fazla 50,00 SAR" / "25,00 SAR indirim". */
export function kuponDegerMetni(c: Kupon): string {
  const bas = yuzdelik(c) ? `%${kuponNum(c.value)} indirim` : `${sar(c.value)} indirim`;
  return [bas, yuzdelik(c) && c.maxDiscount > 0 ? `en fazla ${sar(c.maxDiscount)}` : null].filter(Boolean).join(' · ');
}
/** CouponText.minSpend */
export const kuponAltLimitMetni = (c: Kupon) => (c.minSpend > 0 ? `en az ${sar(c.minSpend)} alışverişte` : '');
/** CouponText.problem */
export function kuponSorunMetni(p: KuponSorunu, c: Kupon | null): string {
  switch (p) {
    case 'ok': return '';
    case 'notFound': return 'Kupon bulunamadı.';
    case 'inactive': return 'Kupon pasif.';
    case 'notStarted': return 'Kupon henüz başlamadı.';
    case 'expired': return 'Kuponun süresi dolmuş.';
    case 'exhausted': return 'Kupon kullanım sınırına ulaştı.';
    case 'otherAgency': return 'Kupon bu misafirin acentesi için geçerli değil.';
    case 'otherShop': return 'Kupon bu dükkanda geçerli değil.';
    case 'minSpend': return `Bu kupon en az ${sar(c?.minSpend ?? 0)} alışverişte geçerli.`;
    case 'alreadyUsed': return 'Misafir bu kuponu daha önce kullanmış.';
    case 'zero': return 'Bu tutarda kupon indirimi uygulanamıyor.';
  }
}

// ------------------------------------------------------------------ hesap (EsnafService.calculate)
const yuvarla2 = (v: number) => Math.round(v * 100) / 100; // Dart roundToDouble (pozitifte aynı)
export interface Hesap { discount: number; couponDiscount: number; payable: number; pointsSpent: number; pointsEarned: number }
/** brüt → mağaza indirimi → kupon → ödenecek; puanla ödemede kuruş üzerinden gereken puan (yukarı). */
export function hesapla(brut: number, indirimYuzde: number, tur: string, kupon: Kupon | null): Hesap {
  const discount = yuvarla2((brut * indirimYuzde) / 100);
  const afterShop = yuvarla2(brut - discount);
  const couponDiscount = kupon ? kuponIndirimi(kupon, brut, afterShop) : 0;
  let payable = yuvarla2(afterShop - couponDiscount);
  if (payable < 0) payable = 0;
  if (tur === ODEME.puan) {
    const kurus = Math.round(payable * 100);
    const birim = Math.round(PUAN_DEGERI * 100);
    const gerek = Math.floor((kurus + birim - 1) / birim);
    return { discount, couponDiscount, payable, pointsSpent: gerek, pointsEarned: 0 };
  }
  return { discount, couponDiscount, payable, pointsSpent: 0, pointsEarned: Math.floor(payable * PUAN_ORANI) };
}

/** ShopTransaction.toCreateMap (created_at sunucu zamanı veri katmanında eklenir). */
export function islemKaydi(k: Kod, d: Dukkan, kasiyer: string, brut: number, tur: string, h: Hesap, not: string) {
  return {
    token_id: k.id,
    shop_id: d.id,
    shop_name: d.name,
    shop_agency_id: d.agencyId,
    guest_uid: k.guestUid,
    guest_name: k.guestName,
    guest_agency_id: k.agencyId,
    amount_gross: brut,
    discount_percent: d.discountPercent,
    discount_amount: h.discount,
    amount_net: h.payable,
    payment_method: tur,
    points_earned: h.pointsEarned,
    points_spent: h.pointsSpent,
    commission_percent: d.commissionPercent,
    cashier_uid: kasiyer,
    status: DURUM_OK,
    note: not,
    coupon_id: k.couponId,
    coupon_discount: k.couponId === '' ? 0 : h.couponDiscount,
  };
}

// ------------------------------------------------------------------ değerlendirme özeti ve CSV
export interface DegerlendirmeOzeti { count: number; average: number; complaints: number; byStar: number[] }
/** Ortalama yalnız 1–5 puanlılardan (0 = puansız kayıt sayılmaz). byStar[0] = 1 yıldız … byStar[4] = 5 yıldız. */
export function degerlendirmeOzeti(liste: Iterable<Degerlendirme>): DegerlendirmeOzeti {
  let count = 0, toplam = 0, puanli = 0, complaints = 0;
  const byStar = [0, 0, 0, 0, 0];
  for (const r of liste) {
    count++;
    if (r.complaint) complaints++;
    if (r.rating >= 1) {
      puanli++;
      toplam += r.rating;
      byStar[r.rating - 1]++;
    }
  }
  return { count, average: puanli ? toplam / puanli : 0, complaints, byStar };
}

export const CSV_BASLIKLARI = ['Tarih', 'Saat', 'Misafir', 'Ödeme türü', 'Brüt (SAR)', 'İndirim %', 'İndirim (SAR)', 'Kupon', 'Kupon indirimi (SAR)', 'Ödenecek (SAR)', 'Kazanılan puan', 'Harcanan puan', 'Durum', 'İptal sebebi', 'Not', 'İşlem no'];
const csvTarih = (d: Date | null) => (d ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}` : '');
/** Tutarlar metin olarak TR biçiminde ("1.234,50"): Türkçe Excel doğru okur. */
export function csvSatiri(t: Islem): string[] {
  return [
    csvTarih(t.createdAt), t.createdAt ? saat(t.createdAt) : '', t.guestName, odemeAdi(t.paymentMethod),
    sayi(t.amountGross), String(t.discountPercent), sayi(t.discountAmount), t.couponId, sayi(t.couponDiscount), sayi(t.amountNet),
    String(t.pointsEarned), String(t.pointsSpent), iptalMi(t) ? 'İptal' : 'Geçerli', t.cancelReason, t.note, t.id,
  ];
}
