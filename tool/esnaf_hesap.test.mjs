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
