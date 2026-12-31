// Esnaf paneli saf hesapları (site/src/esnaf/hesap.ts) uygulamayla aynı mı? Çalıştır: node --test tool/esnaf_hesap.test.mjs
// Beklenen değerler uygulamadaki Dart kodunun (shop_transaction.dart, merchant_history_screen.dart, esnaf_widgets.dart)
// aynı girdiyle vereceği sonuçlardır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aralikBasi, aralikSonu, degerlendirmeOku, dukkanOku, gunSonuRaporu, iptalEdilebilir, islemOku, komisyon, logoAdresi,
  odemeAdi, ozet, sar, saat, suz, tarihSaat, tarihUzun, toDouble, toInt, toStr,
} from '../site/src/esnaf/hesap.ts';

const ts = (d) => ({ toDate: () => d });

test('dönüştürücüler firestore_utils.dart ile aynı', () => {
  assert.equal(toStr(null, 'x'), 'x');
  assert.equal(toStr(''), '');
  assert.equal(toStr(12), '12');
  assert.equal(toInt(7.9), 7);
  assert.equal(toInt(-7.9), -7);
  assert.equal(toInt('12'), 12);
  assert.equal(toInt('12.5'), 0);
  assert.equal(toInt(true), 0);
  assert.equal(toDouble('12.5'), 12.5);
  assert.equal(toDouble('abc'), 0);
  assert.equal(toDouble(null), 0);
});

test('işlem okuma: eksik alanlarda uygulamanın varsayılanları', () => {
  const t = islemOku('a', {});
  assert.equal(t.paymentMethod, 'nakit');
  assert.equal(t.status, 'ok');
  assert.equal(t.amountNet, 0);
  assert.equal(t.couponId, '');
  assert.equal(t.createdAt, null);
  // toStr yalnız null'da varsayılana düşer: boş metin boş kalır (Dart ile aynı).
  assert.equal(islemOku('b', { payment_method: '' }).paymentMethod, '');
  assert.equal(odemeAdi(''), 'Nakit');
});

const tarih = new Date(2027, 0, 5, 14, 30);
const kayitlar = [
  islemOku('t3', { created_at: ts(new Date(2027, 0, 5, 16, 5)), guest_name: 'Ayşe D.', payment_method: 'kart', amount_gross: 200, discount_percent: 10, discount_amount: 20, amount_net: 180, points_earned: 180, commission_percent: 5, status: 'ok' }),
  islemOku('t2', { created_at: ts(new Date(2027, 0, 5, 12, 0)), guest_name: 'Mehmet K.', payment_method: 'nakit', amount_gross: 100, discount_percent: 10, discount_amount: 10, amount_net: 90, status: 'iptal', cancel_reason: 'Yanlış tutar' }),
  islemOku('t1', { created_at: ts(new Date(2027, 0, 5, 9, 7)), guest_name: 'Fatma Ş.', payment_method: 'puan', amount_gross: 50.5, discount_percent: 10, discount_amount: 5.05, amount_net: 35.45, coupon_id: 'HOS10', coupon_discount: 10, points_spent: 709, commission_percent: 5 }),
];

test('özet: TransactionSummary.of (iptaller hariç)', () => {
  const s = ozet(kayitlar);
  assert.equal(s.count, 2);
  assert.equal(s.gross, 250.5);
  assert.equal(s.net, 215.45);
  assert.equal(s.discount, 25.05);
  assert.equal(s.couponDiscount, 10);
  assert.equal(s.pointsEarned, 180);
  assert.equal(s.pointsSpent, 709);
  assert.deepEqual(s.netByMethod, { kart: 180, puan: 35.45 });
  assert.equal(komisyon(kayitlar[1]), 0);
  assert.equal(komisyon(kayitlar[0]), 9);
});

test('biçimler: EsnafFmt (TR)', () => {
  assert.equal(sar(1234.5), '1.234,50 SAR');
  assert.equal(sar(0), '0,00 SAR');
  assert.equal(saat(tarih), '14:30');
  assert.equal(tarihSaat(tarih), '5 Oca 2027, 14:30');
  assert.equal(tarihUzun(new Date(2027, 7, 21)), '21 Ağustos 2027');
  assert.equal(tarihSaat(null), '—');
});

test('aralıklar ve süzgeç: merchant_history_screen', () => {
  const simdi = new Date(2027, 0, 5, 23, 59);
  assert.equal(aralikBasi('bugun', simdi).getTime(), new Date(2027, 0, 5).getTime());
  assert.equal(aralikBasi('hafta', simdi).getTime(), new Date(2026, 11, 30).getTime());
  assert.equal(aralikBasi('ay', simdi).getTime(), new Date(2026, 11, 7).getTime());
  assert.equal(aralikSonu('bugun', new Date()), null);
  const son = aralikSonu('ozel', new Date(2027, 0, 5, 8));
  assert.equal(son.getTime(), new Date(2027, 0, 6).getTime());
  assert.deepEqual(suz(kayitlar, new Date(2027, 0, 5, 12, 0), null).map((t) => t.id), ['t1']);
  assert.deepEqual(suz(kayitlar, null, 'kart').map((t) => t.id), ['t3']);
});

test('iptal süresi 24 saat', () => {
  const t = kayitlar[0];
  assert.equal(iptalEdilebilir(t, new Date(t.createdAt.getTime() + 23 * 3600e3)), true);
  assert.equal(iptalEdilebilir(t, new Date(t.createdAt.getTime() + 24 * 3600e3)), false);
  assert.equal(iptalEdilebilir(kayitlar[1], new Date(2027, 0, 5, 13)), false);
});

test('gün sonu raporu: _reportText ile harfi harfine aynı', () => {
  const metin = gunSonuRaporu('Zemzem Hediyelik', new Date(2027, 0, 5), kayitlar);
  assert.equal(metin, [
    'Zemzem Hediyelik – Gün sonu raporu',
    '5 Ocak 2027',
    '------------------------------',
    'İşlem: 2',
    'Brüt tutar: 250,50 SAR',
    'Verilen indirim: 25,05 SAR',
    'Net ciro: 215,45 SAR',
    '  • Nakit: 0,00 SAR',
    '  • Kredi kartı: 180,00 SAR',
    '  • Puan: 35,45 SAR',
    'Harcanan puan: 709',
    'Kazanılan puan: 180',
    'İptal edilen işlem: 1',
    '------------------------------',
    '09:07  Fatma Ş.  Puan  35,45 SAR',
    '12:00  Mehmet K.  Nakit  90,00 SAR [İptal]',
    '16:05  Ayşe D.  Kredi kartı  180,00 SAR',
    '------------------------------',
    'Rıhven – Esnaf Paneli',
  ].join('\n'));
});

test('dükkan ve değerlendirme okuma', () => {
  const d = dukkanOku('s1', { name: 'X', discount_percent: 10.0, is_active: null });
  assert.equal(d.isActive, true);
  assert.equal(d.category, 'Diğer');
  assert.equal(d.discountPercent, 10);
  assert.equal(dukkanOku('s2', { is_active: false }).isActive, false);
  assert.equal(degerlendirmeOku('r', { rating: 9 }).rating, 5);
  assert.equal(degerlendirmeOku('r', { rating: -2, complaint: 'true' }).complaint, false);
  assert.equal(logoAdresi(''), '');
  assert.ok(logoAdresi('/9j/4AAQ').startsWith('data:image/jpeg;base64,'));
  assert.ok(logoAdresi('data:image/png;base64,iVBORw0').startsWith('data:image/png;base64,iVBORw0'));
});

// ------------------------------------------------------------------ aşama 2: yeni işlem
import {
  qrCoz, tutarCoz, tutarGecerli, TUTAR_DESENI, kodOku, kodDenetle, kalanSure, sureYaz, kuponOku, kuponIndirimi, kuponDenetle,
  kuponDegerMetni, kuponAltLimitMetni, kuponSorunMetni, hesapla, islemKaydi, degerlendirmeOzeti, csvSatiri, kullanildiMetni,
} from '../site/src/esnaf/hesap.ts';

test('QR çözme: EsnafConfig.parseQr', () => {
  assert.equal(qrCoz('UMRE1:abcDEF1234567890'), 'abcDEF1234567890');
  assert.equal(qrCoz('  UMRE1: abcDEF1234567890  '), 'abcDEF1234567890');
  assert.equal(qrCoz('UMRE1:kisa'), null);
  assert.equal(qrCoz('UMRE1:abc-DEF1234567890'), null);
  assert.equal(qrCoz('https://x.y/abcDEF1234567890'), null);
  assert.equal(qrCoz('umre1:abcDEF1234567890'), null);
});

test('tutar: AmountInputFormatter + parseAmount', () => {
  assert.ok(TUTAR_DESENI.test('123456,99'));
  assert.ok(!TUTAR_DESENI.test('1234567'));
  assert.ok(!TUTAR_DESENI.test('12,345'));
  assert.ok(TUTAR_DESENI.test('١٢٣٫٥'));
  assert.equal(tutarCoz('12,5'), 12.5);
  assert.equal(tutarCoz('١٢٣٫٥'), 123.5);
  assert.equal(tutarCoz(''), null);
  assert.equal(tutarCoz('.'), null);
  assert.equal(tutarCoz('5.'), 5);
  assert.equal(tutarGecerli(20000), true);
  assert.equal(tutarGecerli(20000.01), false);
  assert.equal(tutarGecerli(0), false);
});

test('hesap: EsnafService.calculate', () => {
  assert.deepEqual(hesapla(100, 10, 'nakit', null), { discount: 10, couponDiscount: 0, payable: 90, pointsSpent: 0, pointsEarned: 90 });
  assert.deepEqual(hesapla(33.33, 10, 'puan', null), { discount: 3.33, couponDiscount: 0, payable: 30, pointsSpent: 600, pointsEarned: 0 });
  // 13,71 × %10 → 1,37; ödenecek 12,34 → 1234 kuruş / 5 = 246,8 → 247 puan (yukarı)
  assert.deepEqual(hesapla(13.71, 10, 'puan', null), { discount: 1.37, couponDiscount: 0, payable: 12.34, pointsSpent: 247, pointsEarned: 0 });
  assert.equal(hesapla(99.99, 0, 'kart', null).pointsEarned, 99);
  const yuzde = kuponOku('HOS20', { type: 'percent', value: 20, max_discount: 15, min_spend: 50, active: true });
  assert.deepEqual(hesapla(100, 10, 'kart', yuzde), { discount: 10, couponDiscount: 15, payable: 75, pointsSpent: 0, pointsEarned: 75 });
  const sabit = kuponOku('SABIT25', { type: 'fixed', value: 25, active: true });
  assert.deepEqual(hesapla(20, 10, 'nakit', sabit), { discount: 2, couponDiscount: 18, payable: 0, pointsSpent: 0, pointsEarned: 0 });
  // Kupon kuruşa AŞAĞI: 99,99 × %7,5 = 7,49925 → 7,49
  assert.equal(kuponIndirimi(kuponOku('K', { type: 'percent', value: 7.5, active: true }), 99.99, 99.99), 7.49);
  assert.equal(kuponIndirimi(yuzde, 40, 36), 0);
});

test('kupon: Coupon.fromMap, check ve metinler', () => {
  const simdi = new Date(2027, 0, 10, 12);
  const c = kuponOku('HOS20', {
    type: 'percent', value: 20, max_discount: 15, min_spend: 50, active: true, agency_id: 'ac1', shop_id: 'all',
    valid_from: { toDate: () => new Date(2027, 0, 1) }, valid_until: { toDate: () => new Date(2027, 0, 31) }, max_uses: 10, used_count: 3,
  });
  assert.equal(kuponDenetle(c, simdi, 's1', 'ac1'), 'ok');
  assert.equal(kuponDenetle(c, simdi, 's1', 'ac2'), 'otherAgency');
  assert.equal(kuponDenetle(c, simdi, 's1', 'ac1', 40, 36), 'minSpend');
  assert.equal(kuponDenetle(c, new Date(2027, 1, 1), 's1', 'ac1'), 'expired');
  assert.equal(kuponDenetle(c, new Date(2026, 11, 31), 's1', 'ac1'), 'notStarted');
  assert.equal(kuponDenetle({ ...c, usedCount: 10 }, simdi, 's1', 'ac1'), 'exhausted');
  assert.equal(kuponDenetle({ ...c, shopId: 's9' }, simdi, 's1', 'ac1'), 'otherShop');
  assert.equal(kuponDenetle({ ...c, active: false }, simdi, 's1', 'ac1'), 'inactive');
  assert.equal(kuponOku('X', { active: 'true' }).active, false);
  assert.equal(kuponOku('X', {}).agencyId, 'all');
  assert.equal(kuponOku('X', { value: '12.5' }).value, 12.5);
  assert.equal(kuponDegerMetni(c), '%20 indirim · en fazla 15,00 SAR');
  assert.equal(kuponDegerMetni({ ...c, value: 7.5 }), '%7.50 indirim · en fazla 15,00 SAR');
  assert.equal(kuponDegerMetni(kuponOku('S', { type: 'fixed', value: 25 })), '25,00 SAR indirim');
  assert.equal(kuponAltLimitMetni(c), 'en az 50,00 SAR alışverişte');
  assert.equal(kuponSorunMetni('minSpend', c), 'Bu kupon en az 50,00 SAR alışverişte geçerli.');
});

test('kod: ShopToken, süre ve denetim sırası', () => {
  const olus = new Date(2027, 0, 10, 12, 0, 0);
  const k = kodOku('abcDEF1234567890', { guest_uid: 'g1', guest_name: 'Ayşe D.', agency_id: 'ac1', points_available: 300, created_at: { toDate: () => olus }, used: false });
  assert.equal(kalanSure(k, new Date(olus.getTime() + 30_000)), 90_000);
  assert.equal(sureYaz(90_000), '01:30');
  assert.equal(sureYaz(59_999), '00:59');
  assert.equal(kalanSure(k, new Date(olus.getTime() + 200_000)), 0);
  assert.equal(kodDenetle(k, { agencyId: 'all' }, new Date(olus.getTime() + 60_000)), null);
  assert.equal(kodDenetle(k, { agencyId: 'ac2' }, new Date(olus.getTime() + 60_000)), 'otherAgency');
  assert.equal(kodDenetle(k, { agencyId: 'ac1' }, new Date(olus.getTime() + 121_000)), 'expired');
  assert.equal(kodDenetle({ ...k, used: true }, { agencyId: 'ac2' }, olus), 'used');
  assert.equal(kodDenetle(null, { agencyId: 'all' }, olus), 'notFound');
  assert.equal(kodDenetle({ ...k, createdAt: null }, { agencyId: 'all' }, new Date(2030, 0, 1)), null);
  assert.equal(kullanildiMetni({ ...k, usedByShopName: 'Zemzem' }), 'Bu kod "Zemzem" dükkanında kullanıldı. Misafirden yeni kod isteyin.');
});

test('işlem kaydı: ShopTransaction.toCreateMap alanları', () => {
  const k = kodOku('abcDEF1234567890', { guest_uid: 'g1', guest_name: 'Ayşe D.', agency_id: 'ac1', coupon_id: '' });
  const d = dukkanOku('s1', { name: 'Zemzem', agency_id: 'all', discount_percent: 10, commission_percent: 5 });
  const r = islemKaydi(k, d, 'u1', 100, 'kart', hesapla(100, 10, 'kart', null), 'not');
  assert.deepEqual(Object.keys(r).sort(), ['amount_gross', 'amount_net', 'cashier_uid', 'commission_percent', 'coupon_discount', 'coupon_id', 'discount_amount', 'discount_percent', 'guest_agency_id', 'guest_name', 'guest_uid', 'note', 'payment_method', 'points_earned', 'points_spent', 'shop_agency_id', 'shop_id', 'shop_name', 'status', 'token_id'].sort());
  assert.equal(r.amount_net, 90);
  assert.equal(r.coupon_discount, 0);
  assert.equal(r.status, 'ok');
  assert.equal(r.shop_agency_id, 'all');
});

test('değerlendirme özeti ve CSV satırı', () => {
  const o = degerlendirmeOzeti([degerlendirmeOku('a', { rating: 5 }), degerlendirmeOku('b', { rating: 2, complaint: true }), degerlendirmeOku('c', { rating: 0 })]);
  assert.equal(o.count, 3);
  assert.equal(o.average, 3.5);
  assert.equal(o.complaints, 1);
  assert.deepEqual(o.byStar, [0, 1, 0, 0, 1]);
  const s = csvSatiri(kayitlar[1]);
  assert.deepEqual(s.slice(0, 4), ['05.01.2027', '12:00', 'Mehmet K.', 'Nakit']);
  assert.equal(s[9], '90,00');
  assert.equal(s[12], 'İptal');
});
