// Esnaf paneli (/esnaf-paneli/): anlaşmalı dükkân hesabı kendi dükkânını izler. Kabuk ortak (panel-ortak/kabuk.ts).
// Giriş uygulamadaki gibi esnaf kodu + PIN (panel-ortak/oturum.ts esnafGirisYap). Ekranlar: ekranlar.ts.
import { API_MODU } from '../config';
import { kabukKur, panelBaslat, type Bolum } from '../panel-ortak/kabuk';
import { panelAdresi } from '../panel-ortak/panel-yollari';
import type { OturumKisi } from '../panel-ortak/oturum';
import { anasayfa, Depo, degerlendirmeler, dukkan, islemler, type Baglam, type BolumId } from './ekranlar';
import { yeniIslem } from './yeni-islem';
import type { EsnafVeri } from './veri';

const ALT_YAZI = 'Esnaf paneli';
/** oturum.ts ESNAF_KOD_DESENI ile aynı (buradan içe aktarılmaz: API modunda Firebase yüklenmesin). */
const ESNAF_KOD_DESENI = /^[A-Z2-9]{6}$/;
const kok = document.getElementById('esnaf')!;

const BOLUMLER: Bolum<BolumId, Baglam>[] = [
  { id: 'anasayfa', ad: 'Ana sayfa', ikon: 'pano', grup: '', ciz: (k, b, git) => anasayfa(k, b, git) },
  { id: 'yeni', ad: 'Yeni işlem', ikon: 'qr', grup: '', ciz: (k, b, git) => yeniIslem(k, b, git) },
  { id: 'islemler', ad: 'İşlem geçmişi', ikon: 'dosya', grup: 'Dükkânım', ciz: (k, b) => islemler(k, b) },
  { id: 'degerlendirmeler', ad: 'Değerlendirmeler', ikon: 'yildiz', grup: 'Dükkânım', ciz: (k, b) => degerlendirmeler(k, b) },
  { id: 'dukkan', ad: 'Dükkan bilgilerim', ikon: 'paket', grup: 'Dükkânım', ciz: (k, b) => dukkan(k, b) },
];

async function veriKatmani(): Promise<EsnafVeri> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) {
    const { DemoEsnafVeri } = await import('./demo-veri');
    return new DemoEsnafVeri();
  }
  // Arka uç bayrağı (config.ts ARKA_UC): API modunda Firebase paketi hiç yüklenmez.
  if (API_MODU) {
    const { ApiEsnafVeri } = await import('./api-veri');
    return new ApiEsnafVeri();
  }
  const { FirebaseEsnafVeri } = await import('./veri');
  return new FirebaseEsnafVeri();
}

void panelBaslat<EsnafVeri, OturumKisi>({
  kok,
  altYazi: ALT_YAZI,
  ipucu: 'Kod ve PIN size acenteniz tarafından verilir. Uygulamadaki esnaf girişiyle aynıdır.',
  tanitim: {
    etiket: 'Esnaf paneli',
    baslik: ['Dükkânınızın satışları', 'tek ekranda.'],
    maddeler: ['QR ile yeni işlem, kupon ve puan', 'İşlem geçmişi, iptal, gün sonu raporu ve CSV', 'Değerlendirmeler, dükkan bilgileri ve logo'],
  },
  alanlar: {
    idEtiket: 'Esnaf kodu',
    idYer: '6 karakter (ör. K7P2QX)',
    idMaks: 6,
    idKlavye: 'text',
    idBuyuk: true,
    sifreEtiket: 'PIN',
    sifreYer: '6 haneli PIN',
    sifreKlavye: 'numeric',
    // login.dart: kod ^[A-Z2-9]{6}$, PIN 6 hane.
    denetle: (kod, pin) => (!ESNAF_KOD_DESENI.test(kod.trim().toUpperCase()) ? 'Esnaf kodu 6 karakter olmalı (A-Z, 2-9).' : !/^\d{6}$/.test(pin.trim()) ? 'PIN 6 haneli olmalı.' : ''),
  },
  digerPanel: { metin: 'Acente paneli girişi', href: panelAdresi('acente') },
  veriKatmani,
  kabuk: (veri, ben) => {
    const depo = new Depo(veri, ben);
    const kapat = kabukKur(kok, {
      altYazi: ALT_YAZI,
      sekmeAd: 'Esnaf paneli',
      bolumler: BOLUMLER,
      baglam: { veri, ben, depo },
      ben: { ad: ben.ad, rolAd: 'Esnaf', loginId: ben.loginId },
      cikis: () => veri.cikis(),
      dinle: (cb) => void depo.abone(cb),
    });
    return () => {
      kapat();
      depo.durdur();
    };
  },
});
