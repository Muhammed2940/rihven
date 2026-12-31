// Esnaf paneli ekranları. Uygulamadaki esnaf ekranlarının web karşılığı; metinler lib/l10n/parts/esnaf.json (TR) ile aynı,
// hesaplar ve biçimler hesap.ts'te (uygulamayla birebir, testli).
//   anasayfa  ↔ merchant_home_screen.dart   (dükkan başlığı, pasif uyarısı, bugünün özeti, ödeme türü, son 5 işlem)
//   islemler  ↔ merchant_history_screen.dart (Bugün / 7 gün / 30 gün / Özel, ödeme türü, ayrıntı, iptal, gün sonu raporu)
//   dukkan    ↔ merchant_shop_info_screen.dart (açıklama, çalışma saatleri, telefon, WhatsApp, logo)
// Yeni işlem (QR okutma) bu aşamada uygulamada; web'e ikinci aşamada gelir.
import { bildir, csvIndir, doldur, dugme, el, hataGoster, ikon, onayla, pencere } from '../panel-ortak/ui';
import type { OturumKisi } from '../panel-ortak/oturum';
import {
  CSV_BASLIKLARI, csvSatiri, degerlendirmeOzeti, aralikBasi, aralikSonu, gunBasi, gunSonuRaporu, iptalEdilebilir, iptalMi, kuponluMu, logoAdresi, odemeAdi, odemeRengi, ozet,
  ODEME_TURLERI, sar, saat, suz, tamSayi, tarihKisa, tarihSaat, type Aralik, type Degerlendirme, type Dukkan, type Islem, type Ozet,
} from './hesap';
import type { EsnafVeri } from './veri';

export type BolumId = 'anasayfa' | 'yeni' | 'islemler' | 'degerlendirmeler' | 'dukkan';
type Git = (id: BolumId, ek?: string) => void;

/** Oturum boyunca ortak durum: dükkan (canlı) ve değerlendirmeler (canlı). */
export class Depo {
  dukkan: Dukkan | null = null;
  dukkanHazir = false;
  dukkanHata = '';
  degerlendirmeler = new Map<string, Degerlendirme>();
  private dinleyenler = new Set<() => void>();
  private kapat: (() => void)[] = [];

  constructor(readonly veri: EsnafVeri, readonly ben: OturumKisi) {
    if (!ben.shopId) {
      this.dukkanHazir = true;
      return;
    }
    this.kapat.push(veri.dukkanDinle(ben.shopId, (d) => {
      this.dukkan = d;
      this.dukkanHazir = true;
      this.dukkanHata = '';
      this.haber();
    }, (e) => {
      this.dukkanHazir = true;
      // Kurallar kendi dükkanı dışını okutmaz: izin hatası = hesaba bağlı dükkan yok (uygulamada "Dükkan bulunamadı").
      this.dukkanHata = /permission|insufficient/i.test(e.message) ? '' : e.message;
      this.dukkan = null;
      this.haber();
    }));
    // Okunamazsa boş kalır (uygulamadaki gibi; yalnız yıldızlar görünmez).
    this.kapat.push(veri.degerlendirmeleriDinle(ben.shopId, (m) => {
      this.degerlendirmeler = m;
      this.haber();
    }, () => {}));
  }
  abone(f: () => void) {
    this.dinleyenler.add(f);
    return () => this.dinleyenler.delete(f);
  }
  private haber() {
    this.dinleyenler.forEach((f) => f());
  }
  durdur() {
    this.kapat.forEach((f) => f());
  }
}
export type Baglam = { veri: EsnafVeri; ben: OturumKisi; depo: Depo };

// ------------------------------------------------------------------ ortak parçalar
const izinHatasi = (e: unknown) => /permission|insufficient/i.test((e as Error)?.message ?? '');

function mesajKutu(ikonAd: string, baslik: string, metin?: string, tur: 'hata' | 'uyari' = 'hata', eylem?: Node) {
  return el('div', { class: `es-mesaj es-${tur}` }, el('span', { class: 'es-mesaj-ikon' }, ikon(ikonAd, 30)), el('h3', {}, baslik), metin ? el('p', {}, metin) : null, eylem ?? null);
}
const yukleniyor = () => el('div', { class: 'yn-bos' }, el('span', { class: 'yn-donen' }), 'Yükleniyor…');

/** Dükkan yoksa ya da yüklenmediyse uygun ekran; varsa null. */
function dukkanYoksa(b: Baglam): Node | null {
  const d = b.depo;
  if (!d.dukkanHazir) return yukleniyor();
  if (d.dukkanHata) return mesajKutu('uyari', 'Veriler yüklenemedi', 'İnternet bağlantınızı kontrol edip tekrar deneyin.', 'hata', dugme('Tekrar Dene', () => location.reload(), 'ikincil', 'yenile'));
  if (!d.dukkan) return mesajKutu('paket', 'Dükkan bulunamadı', 'Hesabınıza bağlı bir dükkan yok. Lütfen acentenizle iletişime geçin.');
  return null;
}

function logoDaire(d: Pick<Dukkan, 'logoBase64' | 'name'>, boyut: number) {
  const src = logoAdresi(d.logoBase64);
  return el('span', { class: 'es-logo', style: { width: `${boyut}px`, height: `${boyut}px` } },
    src ? el('img', { src, alt: `${d.name} logosu` }) : ikon('paket', Math.round(boyut * 0.5)));
}
const indirimRozeti = (yuzde: number) => el('span', { class: 'es-indirim' }, `%${yuzde} indirim`);

function dukkanBasligi(d: Dukkan) {
  return el('section', { class: 'es-baslik' }, logoDaire(d, 60), el('div', {},
    el('h2', {}, d.name),
    el('div', { class: 'es-baslik-alt' }, indirimRozeti(d.discountPercent), d.merchantCode ? el('span', {}, `Kod: ${d.merchantCode}`) : null)));
}
const pasifSeridi = () => el('div', { class: 'es-serit es-uyari' }, ikon('uyari', 20), el('span', {}, 'Dükkanınız şu an pasif. İşlem yapılamaz; acentenizle görüşün.'));

/** MerchantSummaryRow: İşlem · Net ciro (vurgulu) · Verilen indirim. */
function ozetSatiri(s: Ozet) {
  const k = (ik: string, etiket: string, deger: string, vurgu = false) =>
    el('div', { class: `es-kpi${vurgu ? ' es-vurgu' : ''}` }, ikon(ik, 20), el('strong', {}, deger), el('span', {}, etiket));
  return el('div', { class: 'es-kpi-satir' },
    k('dosya', 'İşlem', tamSayi(s.count)),
    k('para', 'Net ciro', sar(s.net), true),
    k('yildiz', 'Verilen indirim', sar(s.discount)));
}

/** MerchantMethodChart: halka grafik (sıra nakit, kart, puan) + açıklama. */
function odemeGrafigi(s: Ozet) {
  const toplam = Object.values(s.netByMethod).reduce((a, b) => a + b, 0);
  let aci = 0;
  const dilimler: string[] = [];
  if (toplam > 0) {
    for (const m of ODEME_TURLERI) {
      const v = s.netByMethod[m] ?? 0;
      if (v <= 0) continue;
      const son = aci + (v / toplam) * 360;
      dilimler.push(`${odemeRengi(m)} ${aci}deg ${son}deg`);
      aci = son;
    }
  }
  const halka = el('span', { class: 'es-halka', style: toplam > 0 ? { background: `conic-gradient(${dilimler.join(', ')})` } : {}, 'aria-hidden': 'true' });
  return el('div', { class: 'es-grafik' }, halka, el('div', {},
    el('strong', {}, 'Ödeme türüne göre'),
    el('ul', {}, ODEME_TURLERI.map((m) => el('li', {}, el('span', { class: 'es-nokta', style: { background: odemeRengi(m) } }), el('span', {}, odemeAdi(m)), el('b', {}, sar(s.netByMethod[m] ?? 0)))))));
}

function yildizlar(puan: number, sikayet: boolean) {
  return el('span', { class: 'es-yildiz', 'aria-label': `${puan}/5${sikayet ? ', şikâyet' : ''}` },
    ...[1, 2, 3, 4, 5].map((i) => el('span', { class: i <= puan ? 'dolu' : '' }, '★')),
    sikayet ? el('span', { class: 'es-sikayet' }, ' Şikâyet') : null);
}

const odemeIkonu = (m: string) => (m === 'kart' ? 'kart' : m === 'puan' ? 'yildiz' : 'para');

/** MerchantTransactionTile */
function islemSatiri(t: Islem, tarihli: boolean, d: Degerlendirme | undefined, tik?: () => void) {
  const iptal = iptalMi(t);
  const ne = tarihli ? tarihSaat(t.createdAt) : saat(t.createdAt);
  const indirim = t.discountAmount + t.couponDiscount;
  return el('button', { type: 'button', class: `es-satir${iptal ? ' es-iptal' : ''}`, onclick: tik },
    el('span', { class: 'es-satir-ikon' }, ikon(odemeIkonu(t.paymentMethod), 18)),
    el('span', { class: 'es-satir-orta' },
      el('span', { class: 'es-satir-ad' }, el('b', {}, t.guestName || '—'),
        iptal ? el('span', { class: 'es-etiket es-kirmizi' }, 'İptal') : null,
        kuponluMu(t) ? el('span', { class: 'es-etiket' }, t.couponId) : null),
      el('small', {}, `${ne} · ${odemeAdi(t.paymentMethod)}`),
      d ? yildizlar(d.rating, d.complaint) : null),
    el('span', { class: 'es-satir-tutar' }, el('b', {}, sar(t.amountNet)), indirim > 0 ? el('small', {}, `indirim ${sar(indirim)}`) : null));
}

// ------------------------------------------------------------------ ayrıntı ve iptal (merchant_history_screen.dart)
function ayrinti(b: Baglam, t: Islem) {
  const d = b.depo.degerlendirmeler.get(t.id);
  const satir = (k: string, v: string) => el('div', { class: 'es-ayr-satir' }, el('span', {}, k), el('b', {}, v));
  const govde = el('div', { class: 'es-ayrinti' },
    iptalMi(t) ? el('span', { class: 'es-etiket es-kirmizi' }, 'İptal') : null,
    satir('Zaman', tarihSaat(t.createdAt)),
    satir('Ödeme türü', odemeAdi(t.paymentMethod)),
    satir('Brüt tutar', sar(t.amountGross)),
    satir(`İndirim (%${t.discountPercent})`, `- ${sar(t.discountAmount)}`),
    kuponluMu(t) ? satir(`Kupon ${t.couponId}`, `- ${sar(t.couponDiscount)}`) : null,
    satir('Ödenecek', sar(t.amountNet)),
    t.pointsSpent > 0 ? satir('Harcanan puan', tamSayi(t.pointsSpent)) : null,
    t.pointsEarned > 0 ? satir('Kazanılan puan', tamSayi(t.pointsEarned)) : null,
    t.note ? satir('Not (isteğe bağlı)', t.note) : null,
    d ? el('div', { class: `es-degerlendirme${d.complaint ? ' es-sikayet-kutu' : ''}` },
      el('div', {}, el('b', {}, d.complaint ? 'Şikâyet' : 'Misafir değerlendirmesi'), yildizlar(d.rating, false)),
      d.comment ? el('p', {}, d.comment) : null) : null,
    iptalMi(t) ? satir('İptal sebebi', t.cancelReason || '—') : null,
    iptalMi(t) ? satir('İptal zamanı', tarihSaat(t.cancelledAt)) : null,
    !iptalMi(t) && !iptalEdilebilir(t, new Date()) ? el('p', { class: 'yn-ipucu' }, 'İşlemler yalnızca ilk 24 saat içinde iptal edilebilir.') : null,
  );
  const dugmeler: NonNullable<Parameters<typeof pencere>[2]> = [{ metin: 'Kapat' }];
  if (iptalEdilebilir(t, new Date())) dugmeler.unshift({ metin: 'İptal et', tur: 'tehlike', tik: () => void setTimeout(() => iptalAkisi(b, t), 0) });
  pencere(t.guestName || '—', govde, dugmeler);
}

function iptalAkisi(b: Baglam, t: Islem) {
  const sebep = el('input', { type: 'text', maxlength: '120', 'aria-label': 'İptal sebebi', placeholder: 'İptal sebebi' });
  const hata = el('p', { class: 'yn-hata-metin', hidden: true }, 'Lütfen kısa bir sebep yazın.');
  pencere('İşlemi iptal et', el('div', { class: 'yn-form' }, el('p', {}, 'İptal sebebini yazın. Acenteniz bu kaydı görür.'), sebep, hata), [
    { metin: 'Vazgeç' },
    {
      metin: 'Devam', tur: 'ana', tik: async () => {
        const r = sebep.value.trim();
        if (r.length < 3) {
          hata.hidden = false;
          sebep.focus();
          return false;
        }
        // Uygulamada iki adım: sebep → "Emin misiniz?" onayı.
        setTimeout(async () => {
          if (!(await onayla(`${t.guestName} adına ${sar(t.amountNet)} tutarındaki işlem iptal edilecek. Bu işlem geri alınamaz.`, 'İptal et', true))) return;
          try {
            await b.veri.iptalEt(t.id, r);
            bildir('İşlem iptal edildi.');
          } catch (e) {
            bildir(izinHatasi(e) ? 'İptal edilemedi: 24 saatlik iptal süresi dolmuş olabilir.' : 'Kaydedilemedi. Lütfen tekrar deneyin.', 'hata');
          }
        }, 0);
        return undefined;
      },
    },
  ]);
}

// ------------------------------------------------------------------ gün sonu raporu
function gunSonu(b: Baglam, d: Dukkan) {
  const bugun = gunBasi(new Date());
  const gunMetni = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const gunSec = el('input', { type: 'date', value: gunMetni(bugun), max: gunMetni(bugun), min: gunMetni(new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate() - 365)), 'aria-label': 'Rapor günü seçin' });
  pencere('Gün sonu raporu', el('div', { class: 'yn-form' }, el('label', { class: 'yn-alan' }, el('span', {}, 'Rapor günü seçin'), gunSec)), [
    { metin: 'Vazgeç' },
    {
      metin: 'Raporu göster', tur: 'ana', tik: async () => {
        const [y, a, g] = gunSec.value.split('-').map(Number);
        if (!y || !a || !g) return false;
        const bas = new Date(y, a - 1, g);
        const son = new Date(y, a - 1, g + 1);
        let liste: Islem[];
        try {
          const hepsi = await b.veri.islemleriGetir(d.id, bas, 1000);
          liste = hepsi.filter((t) => t.createdAt === null || t.createdAt.getTime() < son.getTime());
        } catch {
          bildir('Veriler yüklenemedi', 'hata');
          return false;
        }
        const metin = gunSonuRaporu(d.name, bas, liste);
        setTimeout(() => pencere('Gün sonu raporu', el('pre', { class: 'es-rapor' }, metin), [
          { metin: 'Kapat' },
          { metin: 'Kopyala', tur: 'ana', tik: async () => {
            await navigator.clipboard.writeText(metin);
            bildir('Rapor panoya kopyalandı.');
          } },
        ]), 0);
        return undefined;
      },
    },
  ]);
}

// ------------------------------------------------------------------ ANA SAYFA
export function anasayfa(kok: HTMLElement, b: Baglam, git: Git) {
  let bugunListe: Islem[] | null = null;
  let hata = '';
  let gun = gunBasi(new Date()).getTime();
  let kapatIslem: (() => void) | undefined;
  const dinle = () => {
    kapatIslem?.();
    bugunListe = null;
    hata = '';
    const d = b.depo.dukkan;
    if (!d) return;
    // Uygulama: shopTransactions(shopId, from: bugün, limit: 500)
    kapatIslem = b.veri.islemleriDinle(d.id, new Date(gun), 500, (l) => {
      bugunListe = l;
      hata = '';
      ciz();
    }, (e) => {
      hata = e.message;
      ciz();
    });
  };
  let dinlenenDukkan = '';
  const ciz = () => {
    const bos = dukkanYoksa(b);
    if (bos) return doldur(kok, bos);
    const d = b.depo.dukkan!;
    if (dinlenenDukkan !== d.id) {
      dinlenenDukkan = d.id;
      dinle();
    }
    const s = ozet(bugunListe ?? []);
    doldur(kok,
      dukkanBasligi(d),
      !d.isActive ? pasifSeridi() : null,
      el('button', { type: 'button', class: `es-qr es-qr-dugme${d.isActive ? '' : ' es-soluk'}`, disabled: !d.isActive, onclick: () => git('yeni') }, ikon('qr', 44),
        el('div', {}, el('strong', {}, 'QR Okut'), el('p', {}, 'Misafirin telefonundaki kodu okutun'))),
      el('h3', { class: 'es-bolum-bas' }, 'Bugünün özeti'),
      hata ? el('div', { class: 'es-serit es-hata' }, ikon('uyari', 20), el('span', {}, 'Veriler yüklenemedi'))
        : bugunListe === null ? yukleniyor()
        : el('div', {}, ozetSatiri(s), odemeGrafigi(s)),
      el('div', { class: 'es-bolum-bas es-bas-sag' }, el('h3', {}, 'Son işlemler'), dugme('Tüm işlemler', () => git('islemler'), 'sade', 'dosya')),
      bugunListe && !bugunListe.length ? el('p', { class: 'es-bos' }, 'Bugün henüz işlem yok.') : null,
      el('div', { class: 'es-liste' }, (bugunListe ?? []).slice(0, 5).map((t) => islemSatiri(t, false, b.depo.degerlendirmeler.get(t.id), () => git('islemler')))));
  };
  // Gün değişince (gece yarısı) "bugün" yeniden kurulur (uygulamadaki _ensureStreams).
  const saatlik = setInterval(() => {
    const yeni = gunBasi(new Date()).getTime();
    if (yeni !== gun) {
      gun = yeni;
      dinle();
    }
  }, 60_000);
  const birak = b.depo.abone(ciz);
  ciz();
  return () => {
    birak();
    clearInterval(saatlik);
    kapatIslem?.();
  };
}

// ------------------------------------------------------------------ İŞLEM GEÇMİŞİ
export function islemler(kok: HTMLElement, b: Baglam) {
  let aralik: Aralik = 'bugun';
  let ozelBas: Date | null = null;
  let ozelSon: Date | null = null;
  let tur: string | null = null;
  let liste: Islem[] | null = null;
  let hata = '';
  let kapat: (() => void) | undefined;
  const ust = el('div');
  const govde = el('div');

  const abone = () => {
    kapat?.();
    liste = null;
    hata = '';
    const d = b.depo.dukkan;
    if (!d) return;
    kapat = b.veri.islemleriDinle(d.id, aralikBasi(aralik, new Date(), ozelBas), 1000, (l) => {
      liste = l;
      hata = '';
      govdeCiz();
    }, (e) => {
      hata = e.message;
      govdeCiz();
    });
  };

  const cip = (metin: string, secili: boolean, tik: () => void) =>
    el('button', { type: 'button', class: secili ? 'secili' : '', 'aria-pressed': String(secili), onclick: tik }, metin);

  const ozelSec = () => {
    const metin = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const bugun = gunBasi(new Date());
    const enEski = new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate() - 365);
    const bas = el('input', { type: 'date', min: metin(enEski), max: metin(bugun), value: metin(ozelBas ?? new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate() - 6)) });
    const son = el('input', { type: 'date', min: metin(enEski), max: metin(bugun), value: metin(ozelSon ?? bugun) });
    const coz = (s: string) => {
      const [y, a, g] = s.split('-').map(Number);
      return y && a && g ? new Date(y, a - 1, g) : null;
    };
    pencere('Tarih aralığı', el('div', { class: 'yn-form yn-ikili' }, el('label', { class: 'yn-alan' }, el('span', {}, 'Başlangıç'), bas), el('label', { class: 'yn-alan' }, el('span', {}, 'Bitiş'), son)), [
      { metin: 'Vazgeç' },
      {
        metin: 'Uygula', tur: 'ana', tik: () => {
          const x = coz(bas.value);
          const y = coz(son.value);
          if (!x || !y) return false;
          [ozelBas, ozelSon] = x <= y ? [x, y] : [y, x];
          aralik = 'ozel';
          ustCiz();
          abone();
          govdeCiz();
          return undefined;
        },
      },
    ]);
  };

  const ustCiz = () => {
    const d = b.depo.dukkan;
    const ozelYazi = ozelBas && ozelSon ? `${tarihKisa(ozelBas)} – ${tarihKisa(ozelSon)}` : 'Özel';
    doldur(ust,
      el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'İşlem geçmişi')),
        d ? el('div', { class: 'yn-bas-sag' }, dugme('CSV indir', () => csvAl(), 'ikincil', 'indir'), dugme('Gün sonu raporu', () => gunSonu(b, d), 'ikincil', 'not')) : null),
      el('div', { class: 'yn-sekmeler', role: 'group', 'aria-label': 'Tarih aralığı' },
        cip('Bugün', aralik === 'bugun', () => sec('bugun')),
        cip('7 gün', aralik === 'hafta', () => sec('hafta')),
        cip('30 gün', aralik === 'ay', () => sec('ay')),
        cip(ozelYazi, aralik === 'ozel', ozelSec)),
      el('div', { class: 'yn-sekmeler', role: 'group', 'aria-label': 'Ödeme türü' },
        cip('Tümü', tur === null, () => turSec(null)),
        ODEME_TURLERI.map((m) => cip(odemeAdi(m), tur === m, () => turSec(m)))));
  };
  const sec = (a: Aralik) => {
    aralik = a;
    ustCiz();
    abone();
    govdeCiz();
  };
  const turSec = (m: string | null) => {
    tur = m;
    ustCiz();
    govdeCiz();
  };

  /** Ekrandaki süzülmüş liste (tarih aralığı + ödeme türü), yeniden eskiye. */
  const gorunen = () => (liste ? suz(liste, aralikSonu(aralik, ozelSon), tur) : []);
  const csvAl = () => {
    const l = gorunen();
    if (!l.length) return bildir('Bu filtreye uygun işlem yok.', 'bilgi');
    const d = b.depo.dukkan!;
    const g = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    csvIndir(`islemler-${d.merchantCode || 'dukkan'}-${g(new Date())}.csv`, CSV_BASLIKLARI, l.map(csvSatiri));
  };

  function govdeCiz() {
    if (hata) return doldur(govde, mesajKutu('uyari', 'Veriler yüklenemedi', 'İnternet bağlantınızı kontrol edip tekrar deneyin.'));
    if (liste === null) return doldur(govde, yukleniyor());
    const l = gorunen();
    const s = ozet(l);
    doldur(govde,
      ozetSatiri(s),
      tur === null ? odemeGrafigi(s) : null,
      !l.length ? el('p', { class: 'es-bos' }, 'Bu filtreye uygun işlem yok.') : null,
      el('div', { class: 'es-liste' }, l.map((t) => islemSatiri(t, aralik !== 'bugun', b.depo.degerlendirmeler.get(t.id), () => ayrinti(b, t)))));
  }

  let dinlenenDukkan = '';
  const ciz = () => {
    const bos = dukkanYoksa(b);
    if (bos) return doldur(kok, bos);
    if (dinlenenDukkan !== b.depo.dukkan!.id) {
      dinlenenDukkan = b.depo.dukkan!.id;
      abone();
    }
    ustCiz();
    govdeCiz();
    if (!kok.contains(ust)) doldur(kok, ust, govde);
  };
  const birak = b.depo.abone(ciz);
  ciz();
  return () => {
    birak();
    kapat?.();
  };
}

// ------------------------------------------------------------------ DÜKKAN BİLGİLERİM
const LOGO_SINIR = 150 * 1024; // LogoEncoder.maxBase64Length

/** LogoEncoder.pick: 256 px'e küçült, JPEG %70; büyükse 192 px. Öneksiz base64 döner. */
async function logoKodla(dosya: File): Promise<string> {
  const url = URL.createObjectURL(dosya);
  try {
    const img = await new Promise<HTMLImageElement>((coz, red) => {
      const i = new Image();
      i.onload = () => coz(i);
      i.onerror = () => red(new Error('Görsel açılamadı.'));
      i.src = url;
    });
    const kodla = (azami: number) => {
      const oran = Math.min(1, azami / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * oran));
      c.height = Math.max(1, Math.round(img.naturalHeight * oran));
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff'; // JPEG'de saydam alan siyah olmasın
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.7).split(',')[1] ?? '';
    };
    let b64 = kodla(256);
    if (b64.length > LOGO_SINIR) b64 = kodla(192);
    if (b64.length > LOGO_SINIR) throw new Error(`Logo çok büyük (${Math.round(b64.length / 1024)} KB). Daha küçük bir görsel seçin.`);
    return b64;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function dukkan(kok: HTMLElement, b: Baglam) {
  let kurulan = '';
  const ciz = () => {
    const bos = dukkanYoksa(b);
    if (bos) {
      kurulan = '';
      return doldur(kok, bos);
    }
    const d = b.depo.dukkan!;
    // Form bir kez kurulur; canlı güncelleme yazılan metni silmesin.
    if (kurulan === d.id) return;
    kurulan = d.id;
    let logo = d.logoBase64;
    const alanKur = (deger: string, cok = false) => {
      const g = cok ? el('textarea', { rows: '4', maxlength: '500' }) : el('input', { type: 'text', maxlength: '60' });
      g.value = deger;
      return g;
    };
    const aciklama = alanKur(d.description, true) as HTMLTextAreaElement;
    const saatler = alanKur(d.workingHours) as HTMLInputElement;
    saatler.placeholder = '09:00 – 23:00';
    const tel = alanKur(d.phone) as HTMLInputElement;
    const wa = alanKur(d.whatsapp) as HTMLInputElement;
    tel.type = wa.type = 'tel';
    const onizleme = el('div', { class: 'es-logo-onizleme' });
    const dosya = el('input', { type: 'file', accept: 'image/*', hidden: true });
    const kaldir = dugme('Logoyu kaldır', () => {
      logo = '';
      logoCizici();
    }, 'sade', 'silme');
    let logoCizici: () => void = () => {};
    const logoCiz = () => {
      doldur(onizleme, logoDaire({ logoBase64: logo, name: d.name }, 104));
      kaldir.hidden = !logo;
    };
    dosya.onchange = async () => {
      const f = dosya.files?.[0];
      dosya.value = '';
      if (!f) return;
      try {
        logo = await logoKodla(f);
        logoCizici();
      } catch (e) {
        hataGoster(e);
      }
    };
    logoCiz();
    const kaydet = dugme('Kaydet', async () => {
      try {
        await b.veri.dukkanGuncelle(d.id, {
          description: aciklama.value.trim(),
          workingHours: saatler.value.trim(),
          phone: tel.value.trim(),
          whatsapp: wa.value.trim(),
          logoBase64: logo,
        });
        bildir('Dükkan bilgileri kaydedildi.');
      } catch (e) {
        bildir(izinHatasi(e) ? 'Kaydedilemedi: bu alanları değiştirme yetkiniz yok.' : 'Kaydedilemedi. Lütfen tekrar deneyin.', 'hata');
      }
    }, 'ana');
    const alan = (etiket: string, g: HTMLElement) => el('label', { class: 'yn-alan' }, el('span', {}, etiket), g);
    const vitrin = el('div', { class: 'es-vitrin' });
    const vitrinCiz = () => doldur(vitrin, vitrinOnizleme({
      ...d, description: aciklama.value.trim(), workingHours: saatler.value.trim(), phone: tel.value.trim(), whatsapp: wa.value.trim(), logoBase64: logo,
    }));
    [aciklama, saatler, tel, wa].forEach((g) => g.addEventListener('input', vitrinCiz));
    const eskiLogoCiz = logoCiz;
    logoCizici = () => {
      eskiLogoCiz();
      vitrinCiz();
    };
    vitrinCiz();
    doldur(kok,
      el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Dükkan bilgilerim'))),
      el('div', { class: 'es-dukkan-izgara' },
      el('section', { class: 'yn-kart' },
        el('div', { class: 'es-dukkan-ust' }, onizleme,
          el('div', { class: 'es-logo-dugmeler' }, dugme('Logo seç', () => dosya.click(), 'ikincil', 'dosya'), kaldir, dosya),
          el('h3', {}, d.name), indirimRozeti(d.discountPercent),
          el('p', { class: 'yn-ipucu' }, 'Dükkan adı ve indirim oranını yalnızca acenteniz değiştirebilir.')),
        el('div', { class: 'yn-form' }, alan('Açıklama', aciklama), alan('Çalışma saatleri', saatler), el('div', { class: 'yn-ikili' }, alan('Telefon', tel), alan('WhatsApp', wa))),
        el('div', { class: 'yn-kart-alt' }, kaydet)),
      el('aside', { class: 'es-vitrin-kap', 'aria-label': 'Vitrin önizlemesi' },
        el('h3', {}, 'Misafirler nasıl görüyor?'),
        el('p', { class: 'yn-ipucu' }, 'Rıhven uygulamasındaki dükkan listesi ve dükkan sayfası. Yazdıkça güncellenir; kaydedince misafirlere yansır.'),
        vitrin)));
  };
  const birak = b.depo.abone(ciz);
  ciz();
  return () => birak();
}

// ------------------------------------------------------------------ DEĞERLENDİRMELER
// Uygulamada esnaf değerlendirmeleri işlem geçmişinde görür (yıldız, ayrıntıda yorum); web'de ayrıca toplu liste.
export function degerlendirmeler(kok: HTMLElement, b: Baglam) {
  let suzgec: 'hepsi' | 'sikayet' | number = 'hepsi';
  const ciz = () => {
    const bos = dukkanYoksa(b);
    if (bos) return doldur(kok, bos);
    const hepsi = [...b.depo.degerlendirmeler.values()].sort((x, y) => (y.createdAt?.getTime() ?? 0) - (x.createdAt?.getTime() ?? 0));
    const o = degerlendirmeOzeti(hepsi);
    const liste = hepsi.filter((r) => (suzgec === 'hepsi' ? true : suzgec === 'sikayet' ? r.complaint : r.rating === suzgec));
    const cip = (metin: string, secili: boolean, tik: () => void) => el('button', { type: 'button', class: secili ? 'secili' : '', 'aria-pressed': String(secili), onclick: tik }, metin);
    const sec = (x: typeof suzgec) => () => {
      suzgec = x;
      ciz();
    };
    const enCok = Math.max(1, ...o.byStar);
    doldur(kok,
      el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Değerlendirmeler'), el('p', {}, 'Misafirlerin alışverişten sonra verdiği puan ve yorumlar.'))),
      el('section', { class: 'es-dg-ozet' },
        el('div', { class: 'es-dg-ortalama' }, el('strong', {}, o.count ? o.average.toFixed(1).replace('.', ',') : '—'), yildizlar(Math.round(o.average), false), el('span', {}, `${tamSayi(o.count)} değerlendirme`)),
        el('div', { class: 'es-dg-dagilim' }, [5, 4, 3, 2, 1].map((y) => el('div', { class: 'es-dg-cubuk' },
          el('span', {}, `${y} ★`), el('span', { class: 'es-dg-iz' }, el('span', { style: { width: `${(o.byStar[y - 1] / enCok) * 100}%` } })), el('b', {}, tamSayi(o.byStar[y - 1]))))),
        el('div', { class: `es-dg-sikayet${o.complaints ? ' var' : ''}` }, ikon('uyari', 22), el('strong', {}, tamSayi(o.complaints)), el('span', {}, 'Şikâyet'))),
      el('div', { class: 'yn-sekmeler', role: 'group', 'aria-label': 'Süzgeç' },
        cip('Tümü', suzgec === 'hepsi', sec('hepsi')),
        cip(`Şikâyetler (${o.complaints})`, suzgec === 'sikayet', sec('sikayet')),
        [5, 4, 3, 2, 1].map((y) => cip(`${y} ★`, suzgec === y, sec(y)))),
      !liste.length ? el('p', { class: 'es-bos' }, o.count ? 'Bu filtreye uygun değerlendirme yok.' : 'Henüz değerlendirme yok.') : null,
      el('div', { class: 'es-liste' }, liste.map((r) => el('article', { class: `es-dg${r.complaint ? ' es-sikayet-kutu' : ''}` },
        el('div', { class: 'es-dg-bas' }, yildizlar(r.rating, r.complaint), el('small', {}, tarihSaat(r.createdAt))),
        r.comment ? el('p', {}, r.comment) : el('p', { class: 'es-soluk-yazi' }, 'Yorum yazılmamış.'),
        dugme('İşlemi gör', async () => {
          try {
            const t = await b.veri.islemGetir(r.txId);
            if (t) ayrinti(b, t);
            else bildir('İşlem bulunamadı.', 'hata');
          } catch {
            bildir('Veriler yüklenemedi', 'hata');
          }
        }, 'sade', 'dosya')))));
  };
  const birak = b.depo.abone(ciz);
  ciz();
  return () => birak();
}

// ------------------------------------------------------------------ vitrin önizlemesi (shops: ShopCard + shop_detail_screen)
const VITRIN_PALET = ['#235347', '#163832', '#0B2B26', '#2E7D5B', '#B7791F', '#5E7A6E']; // ShopLogo._palette
/** ShopLogo: logo yoksa baş harfli renkli kare (renk ada göre; Dart hashCode web'de üretilemez, yaklaşık). */
function vitrinLogo(d: Pick<Dukkan, 'logoBase64' | 'name'>, boyut: number) {
  const src = logoAdresi(d.logoBase64);
  const yaricap = `${boyut * 0.25}px`;
  if (src) return el('span', { class: 'es-v-logo', style: { width: `${boyut}px`, height: `${boyut}px`, borderRadius: yaricap } }, el('img', { src, alt: '' }));
  const ad = d.name.trim();
  let h = 0;
  for (const c of ad) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return el('span', { class: 'es-v-logo es-v-harf', style: { width: `${boyut}px`, height: `${boyut}px`, borderRadius: yaricap, background: VITRIN_PALET[h % VITRIN_PALET.length], fontSize: `${boyut * 0.45}px` } },
    ad ? [...ad][0].toLocaleUpperCase('tr-TR') : '?');
}
/** DiscountBadge */
function vitrinRozet(yuzde: number, buyuk: boolean) {
  if (yuzde <= 0) return el('span', { class: `es-v-rozet es-v-ozel${buyuk ? ' buyuk' : ''}` }, 'ÖZEL FİYAT');
  return el('span', { class: `es-v-rozet${buyuk ? ' buyuk' : ''}` }, el('b', {}, `%${yuzde}`), el('small', {}, 'İNDİRİM'));
}
function vitrinOnizleme(d: Dukkan) {
  const satir = (ik: string, etiket: string, deger: string, ltr = false) =>
    el('div', { class: 'es-v-satir' }, ikon(ik, 18), el('div', {}, el('small', {}, etiket), el('span', ltr ? { dir: 'ltr' } : {}, deger)));
  const eylem = (ik: string, metin: string) => el('span', { class: 'es-v-eylem' }, ikon(ik, 18), metin);
  return el('div', { class: 'es-v' },
    el('div', { class: 'es-v-etiket' }, 'Dükkan listesinde'),
    el('div', { class: 'es-v-kart' }, vitrinLogo(d, 58),
      el('div', { class: 'es-v-orta' }, el('b', {}, d.name), el('span', { class: 'es-v-kat' }, d.category), el('small', {}, d.city)),
      vitrinRozet(d.discountPercent, false)),
    el('div', { class: 'es-v-etiket' }, 'Dükkan sayfasında'),
    el('div', { class: 'es-v-telefon' },
      el('div', { class: 'es-v-ust' }, el('span', {}, d.name)),
      el('div', { class: 'es-v-govde' },
        el('div', { class: 'es-v-bolum es-v-bas' }, vitrinLogo(d, 64),
          el('div', { class: 'es-v-orta' }, el('b', {}, d.name), el('span', { class: 'es-v-kat' }, `${d.category} · ${d.city}`)),
          vitrinRozet(d.discountPercent, true)),
        d.discountNote ? el('div', { class: 'es-v-not' }, ikon('etiket', 18), el('span', {}, d.discountNote)) : null,
        d.description ? el('div', { class: 'es-v-bolum' }, el('div', { class: 'es-v-baslik' }, ikon('bilgi', 18), 'Hakkında'), el('p', {}, d.description)) : null,
        d.address || d.workingHours || d.phone ? el('div', { class: 'es-v-bolum' }, el('div', { class: 'es-v-baslik' }, ikon('paket', 18), 'Bilgiler'),
          d.address ? satir('konum', 'Adres', d.address) : null,
          d.workingHours ? satir('saat', 'Çalışma saatleri', d.workingHours) : null,
          d.phone ? satir('telefon', 'Telefon', d.phone, true) : null) : null,
        d.phone || d.whatsapp || d.hasLocation ? el('div', { class: 'es-v-eylemler' },
          d.phone ? eylem('telefon', 'Ara') : null, d.whatsapp ? eylem('mesaj', 'WhatsApp') : null, d.hasLocation ? eylem('konum', 'Yol Tarifi') : null) : null,
        el('span', { class: 'es-v-kod' }, ikon('qr', 18), 'İndirim Kodumu Göster'))));
}
