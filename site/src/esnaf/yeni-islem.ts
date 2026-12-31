// Yeni işlem ↔ uygulamadaki merchant_transaction_screen.dart (+ ana sayfadaki "QR Okut").
// Akış uygulamayla aynı: kodu oku → (sorun varsa sorun ekranı) → misafir kartı + geri sayım, kupon kartı, tutar, ödeme
// türü, canlı hesap, not → İşlemi kaydet → başarı ekranı. Hesap ve denetimler hesap.ts'te (testli).
// Web'e özgü olan yalnız kodun okunma yolu: kasadaki barkod okuyucu (klavye gibi yazar + Enter), yapıştırma ya da
// tarayıcı destekliyorsa kamera (BarcodeDetector).
import { doldur, dugme, el, ikon, pencere } from '../panel-ortak/ui';
import {
  AZAMI_TUTAR, KOD_SORUN_METNI, ODEME, ODEME_TURLERI, TUTAR_DESENI, hesapla, islemKaydi, kalanSure, kodDenetle, kullanildiMetni,
  kuponAltLimitMetni, kuponDegerMetni, kuponDenetle, kuponSorunMetni, odemeAdi, qrCoz, sar, sureYaz, tamSayi, tarihSaat, tutarCoz,
  tutarGecerli, type Dukkan, type Kod, type KodSorunu, type Kupon, type KuponSorunu,
} from './hesap';
import type { Baglam, BolumId } from './ekranlar';

type Git = (id: BolumId, ek?: string) => void;
type Kayitli = { kod: Kod; tur: string; brut: number; h: ReturnType<typeof hesapla>; zaman: Date; indirimYuzde: number };

const hataKodu = (e: unknown) => String((e as { code?: string })?.code ?? '').replace(/^firestore\//, '');
const zamanAsimi = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, red) => setTimeout(() => red(Object.assign(new Error('timeout'), { code: 'timeout' })), ms))]);

const odemeIkonu = (m: string) => (m === ODEME.kart ? 'kart' : m === ODEME.puan ? 'yildiz' : 'para');

function mesaj(ikonAd: string, baslik: string, metin: string, hata: boolean, ...eylem: Node[]) {
  return el('div', { class: `es-mesaj ${hata ? 'es-hata' : 'es-uyari'}` }, el('span', { class: 'es-mesaj-ikon' }, ikon(ikonAd, 34)), el('h3', {}, baslik), el('p', {}, metin), el('div', { class: 'es-mesaj-eylem' }, ...eylem));
}

/** Kamera ile QR (BarcodeDetector destekleyen tarayıcılarda). Okunan ham metni döner; kapatılırsa null. */
export const kameraVar = () => typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
function kameraIleOku(): Promise<string | null> {
  return new Promise((coz) => {
    let bitti = false;
    let akim: MediaStream | null = null;
    let zamanlayici = 0;
    const video = el('video', { class: 'es-kamera', playsinline: true, muted: true, autoplay: true });
    const durum = el('p', { class: 'yn-ipucu' }, 'Misafirin telefonundaki kodu okutun');
    const bitir = (sonuc: string | null) => {
      if (bitti) return;
      bitti = true;
      clearInterval(zamanlayici);
      akim?.getTracks().forEach((t) => t.stop());
      kapat();
      coz(sonuc);
    };
    const kapat = pencere('QR Kodu Okut', el('div', { class: 'es-kamera-kap' }, video, durum), [{ metin: 'Vazgeç' }], false, () => bitir(null));
    (async () => {
      try {
        akim = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (bitti) return akim.getTracks().forEach((t) => t.stop());
        video.srcObject = akim;
        await video.play().catch(() => {});
        const Algilayici = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
        const alg = new Algilayici({ formats: ['qr_code'] });
        let mesgul = false;
        zamanlayici = window.setInterval(async () => {
          if (mesgul || bitti || video.readyState < 2) return;
          mesgul = true;
          try {
            const r = await alg.detect(video);
            if (r[0]?.rawValue) bitir(r[0].rawValue);
          } catch { /* bir sonraki karede yeniden */ } finally {
            mesgul = false;
          }
        }, 250);
      } catch (e) {
        durum.textContent = `Kamera açılamadı. Kamera iznini kontrol edin.\n(${(e as Error)?.name ?? 'hata'})`;
        durum.classList.add('yn-hata-metin');
      }
    })();
  });
}

export function yeniIslem(kok: HTMLElement, b: Baglam, git: Git) {
  let ticker = 0;
  let kapandi = false;
  const durdur = () => {
    clearInterval(ticker);
    ticker = 0;
  };

  let ekran: 'okut' | 'diger' = 'okut';

  // ---------------------------------------------------------------- 1) kod okutma
  const okutEkrani = () => {
    durdur();
    ekran = 'okut';
    const d = b.depo.dukkan;
    if (!b.depo.dukkanHazir) return doldur(kok, el('div', { class: 'yn-bos' }, el('span', { class: 'yn-donen' }), 'Yükleniyor…'));
    if (!d) return doldur(kok, mesaj('paket', 'Dükkan bulunamadı', 'Hesabınıza bağlı bir dükkan yok. Lütfen acentenizle iletişime geçin.', false));
    const girdi = el('input', {
      type: 'text', class: 'es-kod-girdi', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Misafirin kodu',
      placeholder: 'UMRE1:…', disabled: !d.isActive,
    });
    const hata = el('p', { class: 'yn-hata-metin', hidden: true });
    const gonder = () => {
      const ham = girdi.value.trim();
      if (!ham) return;
      void kodYukle(ham);
    };
    girdi.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        gonder();
      }
    });
    doldur(kok,
      el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Yeni işlem'))),
      !d.isActive ? el('div', { class: 'es-serit es-uyari' }, ikon('uyari', 20), el('span', {}, 'Dükkanınız şu an pasif. İşlem yapılamaz; acentenizle görüşün.')) : null,
      el('section', { class: `es-qr es-qr-buyuk${d.isActive ? '' : ' es-soluk'}` }, ikon('qr', 56),
        el('div', { class: 'es-qr-govde' },
          el('strong', {}, 'QR Okut'),
          el('p', {}, 'Misafirin telefonundaki kodu okutun'),
          el('div', { class: 'es-kod-satir' }, girdi, dugme('Devam', gonder, 'ana')),
          hata,
          el('small', {}, 'Kasadaki barkod okuyucuyla bu alana okutun ya da kodu yapıştırıp Enter’a basın.'),
          kameraVar() && d.isActive ? dugme('Kamerayla okut', async () => {
            const ham = await kameraIleOku();
            if (ham && !kapandi) void kodYukle(ham);
          }, 'ikincil', 'qr') : null)));
    if (d.isActive) setTimeout(() => girdi.focus(), 0);
  };

  // ---------------------------------------------------------------- 2) kodu getir ve denetle
  const kodYukle = async (ham: string) => {
    const d = b.depo.dukkan!;
    const id = qrCoz(ham);
    ekran = 'diger';
    if (!id) return sorunEkrani('notOurs', null);
    doldur(kok, el('div', { class: 'yn-bos' }, el('span', { class: 'yn-donen' }), 'Yükleniyor…'));
    let k: Kod | null;
    try {
      k = await zamanAsimi(b.veri.kodGetir(id), 15_000);
    } catch (e) {
      if (kapandi) return;
      return sorunEkrani(hataKodu(e) === 'permission-denied' ? 'notFound' : 'loadFailed', null);
    }
    if (kapandi) return;
    const p = kodDenetle(k, d, new Date());
    if (p) return sorunEkrani(p, k);
    form(k!, d);
  };

  const sorunEkrani = (p: KodSorunu, k: Kod | null) => {
    durdur();
    const [baslik, metin] = KOD_SORUN_METNI[p];
    const ikonAd = p === 'notOurs' ? 'qr' : p === 'loadFailed' ? 'uyari' : p === 'otherAgency' ? 'kullanici' : 'uyari';
    doldur(kok, mesaj(ikonAd, baslik, p === 'used' ? kullanildiMetni(k) : metin, p === 'loadFailed',
      dugme('Tekrar okut', okutEkrani, 'ana', 'qr'), dugme('Ana sayfa', () => git('anasayfa'), 'sade')));
  };

  // ---------------------------------------------------------------- 3) işlem formu
  const form = (k: Kod, d: Dukkan) => {
    let tur: string = ODEME.nakit;
    let kupon: Kupon | null = null;
    let kuponYukleniyor = k.couponId !== '';
    let kuponYok = false;
    let kaydediliyor = false;

    const tutar = el('input', { type: 'text', inputmode: 'decimal', class: 'es-tutar', placeholder: '0.00', 'aria-label': 'Tutar (SAR)', autocomplete: 'off' });
    let onceki = '';
    tutar.addEventListener('input', () => {
      // AmountInputFormatter: geçersiz düzenleme geri alınır.
      if (!TUTAR_DESENI.test(tutar.value)) tutar.value = onceki;
      onceki = tutar.value;
      ciz();
    });
    const not = el('input', { type: 'text', maxlength: '120', 'aria-label': 'Not (isteğe bağlı)', placeholder: 'Not (isteğe bağlı)' });

    const misafirKart = el('section', { class: 'es-misafir' });
    const kuponKart = el('section', { class: 'es-kupon' });
    const sureSerit = el('div');
    const tutarHata = el('p', { class: 'yn-hata-metin', hidden: true });
    const turler = el('div', { class: 'es-turler', role: 'radiogroup', 'aria-label': 'Ödeme türü' });
    const puanSerit = el('div');
    const hesapKart = el('section', { class: 'es-hesap' });
    const kaydet = el('button', { type: 'button', class: 'yn-dugme yn-ana es-kaydet' }, ikon('onay', 20), 'İşlemi kaydet');

    const brutDeger = () => tutarCoz(tutar.value);
    const gecerli = () => tutarGecerli(brutDeger());
    const kuponDurumu = (): KuponSorunu | null => {
      if (!k.couponId || kuponYukleniyor) return null;
      if (!kupon || kuponYok) return 'notFound';
      const brut = gecerli() ? brutDeger()! : null;
      const sonra = brut === null ? null : brut - (brut * d.discountPercent) / 100;
      return kuponDenetle(kupon, new Date(), d.id, k.agencyId, brut, sonra);
    };
    const uygulanan = () => (kuponDurumu() === 'ok' ? kupon : null);
    const hesap = (m: string) => hesapla(gecerli() ? brutDeger()! : 0, d.discountPercent, m, uygulanan());
    const sureDoldu = () => kalanSure(k, new Date()) === 0;
    const kuponEngel = () => (k.couponId === '' ? false : kuponYukleniyor ? true : kuponDurumu() !== 'ok');
    const puanYeter = () => {
      if (k.pointsAvailable <= 0) return false;
      if (!gecerli()) return true;
      return hesap(ODEME.puan).pointsSpent <= k.pointsAvailable;
    };
    const kaydedilebilir = () => !kaydediliyor && gecerli() && !sureDoldu() && !kuponEngel() && (tur !== ODEME.puan || puanYeter());

    const misafirCiz = () => {
      const kalan = kalanSure(k, new Date());
      const kv = (a: string, v: string) => el('div', {}, el('small', {}, a), el('b', {}, v));
      doldur(misafirKart,
        el('div', { class: 'es-misafir-ust' },
          el('span', { class: 'es-misafir-avatar' }, ikon('kullanici', 26)),
          el('div', { class: 'es-misafir-ad' }, el('strong', {}, k.guestName || '—'), k.agencyName ? el('span', {}, k.agencyName) : null),
          kalan !== null ? el('span', { class: `es-sayac${kalan <= 30_000 ? ' es-az' : ''}`, 'aria-label': 'Kodun kalan süresi', dir: 'ltr' }, ikon('saat', 16), sureYaz(kalan)) : null),
        el('div', { class: 'es-misafir-alt' }, kv('Sefer', k.tripName || '—'), kv('Puan bakiyesi', tamSayi(k.pointsAvailable))));
    };

    const kuponCiz = () => {
      if (!k.couponId) return doldur(kuponKart);
      const s = kuponDurumu();
      const kotu = !kuponYukleniyor && s !== null && s !== 'ok';
      const r = hesap(tur);
      kuponKart.className = `es-kupon${kotu ? ' es-kotu' : ''}`;
      const altLimit = kupon ? kuponAltLimitMetni(kupon) : '';
      doldur(kuponKart,
        el('div', { class: 'es-kupon-bas' }, ikon('etiket', 20),
          el('b', {}, kupon && kupon.title ? `Kupon: ${k.couponId} — ${kupon.title}` : `Kupon: ${k.couponId}`),
          kuponYukleniyor ? el('span', { class: 'yn-donen' }) : null),
        kupon ? el('p', { class: 'es-kupon-deger' }, [kuponDegerMetni(kupon), altLimit].filter(Boolean).join(' · ')) : null,
        kuponYukleniyor ? el('p', { class: 'es-soluk-yazi' }, 'Kupon kontrol ediliyor…')
          : kotu ? [el('p', { class: 'es-kupon-hata' }, kuponSorunMetni(s!, kupon)), el('p', {}, 'Bu kodla işlem kaydedilemez. Misafirden kuponsuz yeni bir kod üretmesini isteyin.')]
          : r.couponDiscount > 0 ? el('p', { class: 'es-kupon-tamam' }, `Uygulanan kupon indirimi: ${sar(r.couponDiscount)}`)
          : el('p', { class: 'es-soluk-yazi' }, 'Tutarı girince kupon indirimi hesaplanır.'));
    };

    const ciz = () => {
      misafirCiz();
      kuponCiz();
      doldur(sureSerit, sureDoldu() ? el('div', { class: 'es-serit es-hata' }, ikon('saat', 20), el('span', {}, 'Kodun süresi doldu. Misafirden yeni kod isteyip tekrar okutun.')) : null);
      // tutar hatası
      const metin = tutar.value.trim();
      const a = brutDeger();
      let th = '';
      if (metin) {
        if (a === null || a <= 0) th = 'Geçerli bir tutar girin.';
        else if (a > AZAMI_TUTAR) th = `Tek işlemde en fazla ${sar(AZAMI_TUTAR)} girilebilir.`;
      }
      tutarHata.textContent = th;
      tutarHata.hidden = !th;
      tutar.setAttribute('aria-invalid', String(!!th));
      // ödeme türleri
      const yeter = puanYeter();
      doldur(turler, ODEME_TURLERI.map((m) => {
        const acik = m !== ODEME.puan || yeter;
        const secili = tur === m && acik;
        return el('button', {
          type: 'button', role: 'radio', 'aria-checked': String(secili), class: `es-tur${secili ? ' secili' : ''}`, disabled: !acik,
          onclick: () => {
            tur = m;
            ciz();
          },
        }, ikon(odemeIkonu(m), 28), el('span', {}, odemeAdi(m)));
      }));
      doldur(puanSerit, !yeter ? el('div', { class: `es-serit ${tur === ODEME.puan ? 'es-hata' : 'es-bilgi'}` }, ikon('bilgi', 20), el('span', {},
        k.pointsAvailable <= 0 ? 'Misafirin puan bakiyesi yok; puanla ödeme yapılamaz.'
          : `Puan yetersiz: ${tamSayi(hesap(ODEME.puan).pointsSpent)} puan gerekli, bakiye ${tamSayi(k.pointsAvailable)}.`)) : null);
      // hesap kartı
      const r = hesap(tur);
      const satir = (a: string, v: string, sinif = '') => el('div', { class: `es-hesap-satir ${sinif}` }, el('span', {}, a), el('b', {}, v));
      doldur(hesapKart,
        satir('Brüt tutar', sar(gecerli() ? a! : 0)),
        satir(`İndirim (%${d.discountPercent})`, `- ${sar(r.discount)}`, 'es-yesil'),
        k.couponId ? satir(`Kupon ${k.couponId}`, `- ${sar(r.couponDiscount)}`, 'es-yesil') : null,
        el('hr'),
        satir('Ödenecek', sar(r.payable), 'es-buyuk'),
        tur === ODEME.puan
          ? [satir('Gereken puan', tamSayi(r.pointsSpent), r.pointsSpent > k.pointsAvailable ? 'es-kirmizi-yazi' : ''), satir('Misafirin bakiyesi', tamSayi(k.pointsAvailable))]
          : r.pointsEarned > 0 ? satir('Kazanılan puan', `+${tamSayi(r.pointsEarned)}`, 'es-yesil') : null);
      kaydet.disabled = !kaydedilebilir();
    };

    kaydet.onclick = async () => {
      if (!kaydedilebilir()) return;
      const brut = brutDeger()!;
      const r = hesap(tur);
      const kayit = islemKaydi(k, d, b.veri.uid, brut, tur, r, not.value.trim());
      kaydediliyor = true;
      doldur(kaydet, el('span', { class: 'yn-donen' }), 'İşlemi kaydet');
      kaydet.disabled = true;
      try {
        await zamanAsimi(b.veri.islemKaydet(kayit, k.couponId ? kupon : null), 20_000);
        durdur();
        basari({ kod: k, tur, brut, h: r, zaman: new Date(), indirimYuzde: d.discountPercent });
      } catch (e) {
        kaydediliyor = false;
        doldur(kaydet, ikon('onay', 20), 'İşlemi kaydet');
        if (kapandi) return;
        const c = hataKodu(e);
        const m = (c === 'permission-denied' || c === 'already-exists') && k.couponId
          ? 'Kupon kullanılamadı: misafir bu kuponu daha önce kullanmış ya da kupon az önce tükenmiş olabilir. Misafirden kuponsuz yeni bir kod üretmesini isteyin.'
          : c === 'permission-denied' || c === 'already-exists' || c === 'not-found' ? 'Bu kod geçersiz, süresi dolmuş ya da daha önce kullanılmış.'
          : c === 'unavailable' || c === 'timeout' ? 'Bağlantı sorunu. İnternetinizi kontrol edip tekrar deneyin.'
          : 'Kaydedilemedi. Lütfen tekrar deneyin.';
        pencere('İşlem kaydedilemedi', el('div', { class: 'es-hata-pencere' }, el('span', { class: 'es-mesaj-ikon' }, ikon('uyari', 30)), el('p', {}, m)), [{ metin: 'Tamam', tur: 'ana' }]);
        ciz();
      }
    };

    doldur(kok,
      el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Yeni işlem')), el('div', { class: 'yn-bas-sag' }, dugme('Vazgeç', okutEkrani, 'sade'))),
      el('div', { class: 'es-islem-form' },
        misafirKart, kuponKart, sureSerit,
        el('label', { class: 'es-etiket-bas' }, 'Tutar (SAR)'),
        el('div', { class: 'es-tutar-kap' }, tutar, el('span', {}, 'SAR')),
        tutarHata,
        el('div', { class: 'es-etiket-bas' }, 'Ödeme türü'),
        turler, puanSerit, hesapKart,
        el('label', { class: 'yn-alan' }, el('span', {}, 'Not (isteğe bağlı)'), not),
        kaydet,
        el('p', { class: 'es-dipnot' }, 'Uygulama ödeme almaz; yalnızca kaydı tutar.')));
    ciz();
    setTimeout(() => tutar.focus(), 0);
    ticker = window.setInterval(() => {
      if (kaydediliyor) return;
      misafirCiz();
      const dolduMu = sureDoldu();
      if (dolduMu !== !!sureSerit.firstChild) ciz();
      else kaydet.disabled = !kaydedilebilir();
    }, 1000);

    if (k.couponId) {
      void (async () => {
        try {
          kupon = await zamanAsimi(b.veri.kuponGetir(k.couponId), 15_000);
          kuponYok = kupon === null;
        } catch {
          kuponYok = true;
        }
        kuponYukleniyor = false;
        if (!kapandi) ciz();
      })();
    }
  };

  // ---------------------------------------------------------------- 4) başarı
  const basari = (s: Kayitli) => {
    const satir = (a: string, v: string, buyuk = false) => el('div', { class: `es-hesap-satir${buyuk ? ' es-buyuk' : ''}` }, el('span', {}, a), el('b', {}, v));
    doldur(kok, el('div', { class: 'es-basari' },
      el('span', { class: 'es-basari-ikon' }, ikon('onay', 60)),
      el('h2', {}, 'İşlem kaydedildi'),
      el('p', {}, 'Ödemeyi kendi kasanızda ya da POS cihazınızda alın.'),
      el('section', { class: 'es-hesap' },
        satir('Misafir', s.kod.guestName),
        satir('Ödeme türü', odemeAdi(s.tur)),
        satir('Brüt tutar', sar(s.brut)),
        satir(`İndirim (%${s.indirimYuzde})`, `- ${sar(s.h.discount)}`),
        s.kod.couponId ? satir(`Kupon ${s.kod.couponId}`, `- ${sar(s.kod.couponId ? s.h.couponDiscount : 0)}`) : null,
        satir('Ödenecek', sar(s.h.payable), true),
        s.tur === ODEME.puan ? satir('Harcanan puan', tamSayi(s.h.pointsSpent)) : s.h.pointsEarned > 0 ? satir('Kazanılan puan', `+${tamSayi(s.h.pointsEarned)}`) : null,
        satir('Zaman', tarihSaat(s.zaman))),
      el('div', { class: 'es-mesaj-eylem' }, dugme('Yeni işlem', okutEkrani, 'ana', 'qr'), dugme('Ana sayfa', () => git('anasayfa'), 'sade'))));
  };

  // Okutma ekranındayken dükkan durumu değişirse (yüklendi, pasife alındı) yeniden çizilir; formdaki işlem bozulmaz.
  const imza = () => `${b.depo.dukkanHazir}|${b.depo.dukkan?.id ?? ''}|${b.depo.dukkan?.isActive ?? ''}`;
  let sonImza = imza();
  const birak = b.depo.abone(() => {
    const yeni = imza();
    if (yeni === sonImza) return;
    sonImza = yeni;
    if (ekran === 'okut') okutEkrani();
  });
  okutEkrani();
  return () => {
    kapandi = true;
    durdur();
    birak();
  };
}
