// Gelen kutusu: sunucudaki kurumsal posta kutusunu (info@rihven.com) panelde okuma, yanıtlama ve gönderme.
// Veri PHP API'den gelir (/v1/admin/posta/*, sunucu: server/umre-api/src/Modules/Posta). Postalar sunucuda kalır;
// panel yalnız gösterir. Giden posta sunucu → Brevo üzerinden çıkar (SPF/DKIM/DMARC geçer).
import { API_URL } from '../config';
import type { Baglam } from './baglam';
import { GECERLI_EPOSTA } from './basvurular';
import { LEAD_TUR_KISA } from './tipler';
import { alan, bildir, bos, boyutla, cekmece, doldur, dugme, el, hataGoster, hataKutu, ikon, kart, onayla, onceYaz, pencere, rozet, tarihSaat, yukleniyor } from '../panel-ortak/ui';

type Klasor = 'INBOX' | 'Sent' | 'Drafts' | 'Junk' | 'Trash';
type KlasorBilgi = { ad: Klasor; toplam: number; okunmamis: number };
type Kutu = { adres: string; ad: string; klasorler: KlasorBilgi[]; gonderenler?: Adres[] };
type Ozet = { uid: number; kimden: string; kime: string; konu: string; tarih: string | null; boyut: number; okundu: boolean; yildiz: boolean; yanitlandi: boolean };
type Adres = { ad: string; adres: string };
type Ileti = {
  uid: number;
  kimden: Adres[];
  kime: Adres[];
  cc: Adres[];
  yanit_adresi: Adres[];
  konu: string;
  tarih: string | null;
  message_id: string;
  metin: string;
  html: string;
  ekler: { parca: string; ad: string; tur: string; boyut: number }[];
  dogrulama: Partial<Record<'spf' | 'dkim' | 'dmarc', string>>;
};

const KLASOR_AD: Record<Klasor, string> = { INBOX: 'Gelen', Sent: 'Gönderilen', Drafts: 'Taslaklar', Junk: 'Gereksiz', Trash: 'Çöp' };
const GORUNEN: Klasor[] = ['INBOX', 'Sent', 'Junk', 'Trash'];
const YENILEME_SN = 60;

const tarih = (s: string | null) => (s ? new Date(s) : null);
const adresYaz = (a: Adres) => (a.ad ? `${a.ad} <${a.adres}>` : a.adres);
const kisaAd = (ham: string) => ham.replace(/\s*<[^>]+>\s*$/, '').replace(/^"|"$/g, '') || ham;
const boyutYaz = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

/** HTML gövdeyi okunur düz metne çevirir (yanıt alıntısı ve HTML'siz görünüm için). */
function htmlMetin(html: string): string {
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('script,style,head,title').forEach((x) => x.remove());
  d.querySelectorAll('br').forEach((x) => x.replaceWith('\n'));
  d.querySelectorAll('p,div,tr,li,h1,h2,h3,h4,h5,h6').forEach((x) => x.append('\n'));
  return (d.body?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

type GonderVeri = { gonderen: string; kime: string[]; cc: string[]; konu: string; metin: string; imza_ad: string; imza_unvan: string; yanit?: { klasor: Klasor; uid: number } };

class PostaApi {
  constructor(private b: Baglam) {}
  private async istek(yol: string, govde?: unknown): Promise<Response> {
    const jeton = await this.b.veri.apiJetonu();
    let r: Response;
    try {
      r = await fetch(API_URL + yol, {
        method: govde === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${jeton}`, ...(govde === undefined || govde instanceof FormData ? {} : { 'content-type': 'application/json' }) },
        body: govde === undefined ? undefined : govde instanceof FormData ? govde : JSON.stringify(govde),
      });
    } catch {
      throw new Error('Posta sunucusuna ulaşılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.');
    }
    if (!r.ok) {
      let m = `Sunucu hatası (${r.status})`;
      try {
        const j = await r.json();
        if (j?.message) m = j.message;
      } catch {
        /* JSON değil */
      }
      throw new Error(m);
    }
    return r;
  }
  private async json<T>(yol: string, govde?: unknown): Promise<T> {
    return (await this.istek(yol, govde)).json() as Promise<T>;
  }
  kutular() {
    return this.json<{ kutular: Kutu[] }>('/v1/admin/posta/kutular').then((r) => r.kutular);
  }
  iletiler(kutu: string, klasor: Klasor, sayfa: number, ara: string) {
    const q = new URLSearchParams({ kutu, klasor, sayfa: String(sayfa), ara });
    return this.json<{ iletiler: Ozet[]; toplam: number; sayfa: number; sayfa_boyu: number }>(`/v1/admin/posta/iletiler?${q}`);
  }
  ileti(kutu: string, klasor: Klasor, uid: number) {
    const q = new URLSearchParams({ kutu, klasor, uid: String(uid) });
    return this.json<{ ileti: Ileti }>(`/v1/admin/posta/ileti?${q}`).then((r) => r.ileti);
  }
  async ekIndir(kutu: string, klasor: Klasor, uid: number, parca: string, ad: string) {
    const q = new URLSearchParams({ kutu, klasor, uid: String(uid), parca });
    const blob = await (await this.istek(`/v1/admin/posta/ek?${q}`)).blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ad;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  isaretle(kutu: string, klasor: Klasor, uidler: number[], alanlar: { okundu?: boolean; yildiz?: boolean }) {
    return this.json('/v1/admin/posta/isaretle', { kutu, klasor, uidler, ...alanlar });
  }
  tasi(kutu: string, klasor: Klasor, uidler: number[], hedef: Klasor | 'sil') {
    return this.json('/v1/admin/posta/tasi', { kutu, klasor, uidler, hedef });
  }
  gonder(kutu: string, v: GonderVeri, ekler: File[]) {
    const f = new FormData();
    f.append('veri', JSON.stringify({ kutu, ...v }));
    ekler.forEach((d, n) => f.append(`ek${n}`, d, d.name));
    return this.json<{ ok: boolean }>('/v1/admin/posta/gonder', f);
  }
  onizleme(kutu: string, v: { gonderen: string; metin: string; imza_ad: string; imza_unvan: string }) {
    return this.json<{ html: string }>('/v1/admin/posta/onizleme', { kutu, ...v }).then((r) => r.html);
  }

}

/** Bölüm çizici (main.ts: ciz(kok, b)). */
export function gelenKutusu(kok: HTMLElement, b: Baglam) {
  const api = new PostaApi(b);
  let kutular: Kutu[] = [];
  let kutu = '';
  let klasor: Klasor = 'INBOX';
  let sayfa = 1;
  let toplam = 0;
  let boy = 30;
  let liste: Ozet[] = [];
  let yukleniyorMu = false;
  const secili = new Set<number>();

  const ustBilgi = el('div', {});
  const sekmeler = el('div', { class: 'yn-sekmeler', role: 'group', 'aria-label': 'Klasörler' });
  const ara = el('input', { type: 'search', class: 'yn-ara', placeholder: 'Kimden, konu veya metinde ara…', 'aria-label': 'E-postalarda ara' });
  const arac = el('div', { class: 'yn-arac' });
  const tbody = el('tbody', {}, el('tr', {}, el('td', { colspan: '4' }, yukleniyor())));
  const altBilgi = el('div', { class: 'yn-arac', style: { marginTop: '8px', justifyContent: 'space-between' } });

  const kutuBilgi = () => kutular.find((k) => k.adres === kutu);

  const sekmeCiz = () => {
    const k = kutuBilgi();
    doldur(
      sekmeler,
      ...GORUNEN.map((ad) => {
        const kb = k?.klasorler.find((x) => x.ad === ad);
        const sayi = ad === 'INBOX' || ad === 'Junk' ? kb?.okunmamis ?? 0 : kb?.toplam ?? 0;
        return el(
          'button',
          { type: 'button', class: klasor === ad ? 'secili' : '', 'aria-pressed': String(klasor === ad), onclick: () => ((klasor = ad), (sayfa = 1), secili.clear(), yukle()) },
          KLASOR_AD[ad],
          ' ',
          el('span', { class: 'yn-sayac', title: ad === 'INBOX' || ad === 'Junk' ? 'Okunmamış' : 'Toplam' }, String(sayi)),
        );
      }),
    );
  };

  const aracCiz = () => {
    const s = [...secili];
    doldur(
      arac,
      dugme('Yenile', () => kutulariYukle(true), 'sade', 'yenile'),
      s.length
        ? el(
            'span',
            { class: 'yn-arac' },
            el('strong', {}, `${s.length} seçili`),
            dugme('Okundu', () => topluIsaret(s, { okundu: true }), 'sade', 'onay'),
            dugme('Okunmadı', () => topluIsaret(s, { okundu: false }), 'sade', 'posta'),
            klasor !== 'Trash' ? dugme('Çöpe taşı', () => topluTasi(s, 'sil'), 'sade', 'silme') : dugme('Kalıcı sil', () => topluTasi(s, 'sil'), 'tehlike', 'silme'),
            klasor === 'Junk' || klasor === 'Trash' ? dugme('Gelen kutusuna taşı', () => topluTasi(s, 'INBOX'), 'sade', 'gelen') : null,
            klasor === 'INBOX' ? dugme('Gereksiz', () => topluTasi(s, 'Junk'), 'sade', 'uyari') : null,
          )
        : null,
    );
  };

  const tabloCiz = () => {
    const gonderilen = klasor === 'Sent' || klasor === 'Drafts';
    doldur(
      tbody,
      ...(liste.length
        ? liste.map((m) => {
            const kutucuk = el('input', {
              type: 'checkbox',
              'aria-label': 'Seç',
              checked: secili.has(m.uid),
              onclick: (e: Event) => e.stopPropagation(),
              onchange: (e: Event) => ((e.target as HTMLInputElement).checked ? secili.add(m.uid) : secili.delete(m.uid), aracCiz()),
            });
            const kalin = !m.okundu && !gonderilen ? { fontWeight: '700' } : {};
            return el(
              'tr',
              { tabindex: '0', onclick: () => ac(m), onkeydown: (ev: KeyboardEvent) => ev.key === 'Enter' && ac(m) },
              el('td', { style: { width: '36px' } }, kutucuk),
              el(
                'td',
                {},
                el('div', { class: 'yn-ad', style: kalin }, el('bdi', {}, kisaAd(gonderilen ? m.kime : m.kimden))),
                el('div', { class: 'yn-alt', dir: 'ltr' }, (gonderilen ? m.kime : m.kimden).match(/<([^>]+)>/)?.[1] ?? ''),
              ),
              el(
                'td',
                {},
                el('div', { style: kalin }, m.konu || '(konusuz)'),
                m.yanitlandi ? rozet('Yanıtlandı', 'yn-r-iyi') : null,
                m.yildiz ? rozet('Yıldızlı', 'yn-r-bilgi') : null,
              ),
              el('td', { class: 'yn-alt-metin', title: tarihSaat(tarih(m.tarih)) }, onceYaz(tarih(m.tarih))),
            );
          })
        : [el('tr', {}, el('td', { colspan: '4' }, bos(ara.value.trim() ? 'Aramaya uyan e-posta yok.' : `${KLASOR_AD[klasor]} klasörü boş.`)))]),
    );
    const son = Math.max(1, Math.ceil(toplam / boy));
    doldur(
      altBilgi,
      el('span', { class: 'yn-alt-metin' }, toplam ? `${(sayfa - 1) * boy + 1}–${Math.min(sayfa * boy, toplam)} / ${toplam}` : ''),
      el(
        'span',
        { class: 'yn-arac' },
        sayfa > 1 ? dugme('Önceki', () => ((sayfa -= 1), yukle()), 'sade', 'geri') : null,
        sayfa < son ? dugme('Sonraki', () => ((sayfa += 1), yukle()), 'sade', 'ileri') : null,
      ),
    );
    aracCiz();
  };

  const yukle = async () => {
    if (!kutu || yukleniyorMu) return;
    yukleniyorMu = true;
    sekmeCiz();
    try {
      const r = await api.iletiler(kutu, klasor, sayfa, ara.value.trim());
      liste = r.iletiler;
      toplam = r.toplam;
      boy = r.sayfa_boyu;
      for (const u of [...secili]) if (!liste.some((m) => m.uid === u)) secili.delete(u);
      tabloCiz();
    } catch (e) {
      doldur(tbody, el('tr', {}, el('td', { colspan: '4' }, hataKutu(e, yukle))));
    } finally {
      yukleniyorMu = false;
    }
  };

  const kutulariYukle = async (sessiz = false) => {
    try {
      kutular = await api.kutular();
      if (!kutular.length) throw new Error('Sunucuda tanımlı posta kutusu yok.');
      if (!kutular.some((k) => k.adres === kutu)) kutu = kutular[0].adres;
      ustCiz();
      await yukle();
    } catch (e) {
      if (sessiz) return hataGoster(e);
      doldur(ustBilgi, hataKutu(e, () => kutulariYukle()));
      doldur(tbody, el('tr', {}, el('td', { colspan: '4' }, bos('Posta kutusu açılamadı.'))));
    }
  };

  const ustCiz = () => {
    const k = kutuBilgi()!;
    const okunmamis = k.klasorler.find((x) => x.ad === 'INBOX')?.okunmamis ?? 0;
    doldur(
      ustBilgi,
      kart(
        null,
        el(
          'div',
          { class: 'yn-alici' },
          ikon('posta', 18),
          el(
            'div',
            { style: { flex: '1' } },
            kutular.length > 1
              ? el(
                  'select',
                  { 'aria-label': 'Posta kutusu', onchange: (e: Event) => ((kutu = (e.target as HTMLSelectElement).value), (sayfa = 1), secili.clear(), ustCiz(), yukle()) },
                  ...kutular.map((x) => el('option', { value: x.adres, selected: x.adres === kutu }, `${x.ad} <${x.adres}>`)),
                )
              : el('strong', {}, `${k.ad} <${k.adres}>`),
            el('div', { class: 'yn-alt-metin' }, okunmamis ? `${okunmamis} okunmamış e-posta` : 'Okunmamış e-posta yok', ' · Gönderilen e-postalar sunucumuzdan Brevo üzerinden çıkar.'),
          ),
        ),
      ),
    );
    sekmeCiz();
  };

  const topluIsaret = async (uidler: number[], a: { okundu?: boolean; yildiz?: boolean }) => {
    try {
      await api.isaretle(kutu, klasor, uidler, a);
      secili.clear();
      await kutulariYukle(true);
    } catch (e) {
      hataGoster(e);
    }
  };
  const topluTasi = async (uidler: number[], hedef: Klasor | 'sil') => {
    if (hedef === 'sil' && klasor === 'Trash' && !(await onayla(`${uidler.length} e-posta kalıcı olarak silinecek. Bu işlem geri alınamaz.`, 'Kalıcı sil', true))) return;
    try {
      await api.tasi(kutu, klasor, uidler, hedef);
      bildir(hedef === 'sil' ? (klasor === 'Trash' ? 'Kalıcı olarak silindi.' : 'Çöpe taşındı.') : `${KLASOR_AD[hedef]} klasörüne taşındı.`);
      secili.clear();
      await kutulariYukle(true);
    } catch (e) {
      hataGoster(e);
    }
  };

  // ---------- okuma ----------
  const ac = async (m: Ozet) => {
    const govde = el('div', { class: 'yn-form' }, yukleniyor());
    const kapat = cekmece(el('h3', {}, m.konu || '(konusuz)'), govde);
    try {
      const i = await api.ileti(kutu, klasor, m.uid);
      if (!m.okundu) {
        m.okundu = true;
        tabloCiz();
        void api.kutular().then((k) => ((kutular = k), ustCiz()), () => undefined);
      }
      const dg = i.dogrulama;
      const supheli = (dg.dkim && dg.dkim !== 'pass') || (dg.spf && !['pass', 'none', 'neutral'].includes(dg.spf));
      const metin = i.metin.trim() ? i.metin : i.html ? htmlMetin(i.html) : '';
      let htmlGoster = false;
      const icerik = el('div', {});
      const icerikCiz = () => {
        if (htmlGoster && i.html) {
          // Korumalı çerçeve: betik yok, aynı köken yok; dış görseller panel CSP'si gereği yüklenmez (izleme pikseli engellenir).
          const f = el('iframe', { sandbox: '', title: 'E-posta içeriği', style: { width: '100%', minHeight: '420px', border: '1px solid var(--cizgi, #ddd)', borderRadius: '8px', background: '#fff' } }) as HTMLIFrameElement;
          f.srcdoc = i.html;
          doldur(icerik, f);
        } else {
          doldur(icerik, el('pre', { class: 'yn-eposta-govde', dir: 'auto' }, metin || '(boş ileti)'));
        }
      };
      icerikCiz();
      doldur(
        govde,
        el('div', { class: 'yn-alici' }, ikon('kullanici', 16), el('bdi', {}, i.kimden.map(adresYaz).join(', ') || '—')),
        el(
          'p',
          { class: 'yn-alt-metin' },
          `Kime: ${i.kime.map(adresYaz).join(', ') || '—'}`,
          i.cc.length ? ` · Bilgi: ${i.cc.map(adresYaz).join(', ')}` : '',
          ` · ${tarihSaat(tarih(i.tarih))}`,
        ),
        Object.keys(dg).length
          ? el('p', { class: supheli ? 'yn-uyari' : 'yn-alt-metin' }, supheli ? 'Dikkat: bu e-postanın gönderen doğrulaması başarısız. Bağlantılara tıklamayın, ekleri açmayın. ' : '', `Doğrulama: ${Object.entries(dg).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' · ')}`)
          : null,
        i.html && i.metin.trim()
          ? el('div', { class: 'yn-arac' }, dugme('Biçimli görünüm', (d) => ((htmlGoster = !htmlGoster), (d.textContent = htmlGoster ? 'Düz metin' : 'Biçimli görünüm'), icerikCiz()), 'sade', 'goz'))
          : i.html
            ? el('div', { class: 'yn-arac' }, dugme('Biçimli görünüm', (d) => ((htmlGoster = !htmlGoster), (d.textContent = htmlGoster ? 'Düz metin' : 'Biçimli görünüm'), icerikCiz()), 'sade', 'goz'))
            : null,
        icerik,
        i.ekler.length
          ? kart(
              `Ekler (${i.ekler.length})`,
              el(
                'div',
                { class: 'yn-arac', style: { flexWrap: 'wrap' } },
                ...i.ekler.map((e) => dugme(`${e.ad} (${boyutYaz(e.boyut)})`, () => api.ekIndir(kutu, klasor, i.uid, e.parca, e.ad).catch(hataGoster), 'sade', 'indir')),
              ),
              el('p', { class: 'yn-alt-metin' }, 'Tanımadığınız kişilerden gelen ekleri açmayın.'),
            )
          : null,
        el(
          'div',
          { class: 'yn-arac', style: { flexWrap: 'wrap', marginTop: '12px' } },
          klasor !== 'Sent' ? dugme('Yanıtla', () => (kapat(), yaz(api, b, kutuBilgi(), yenile, { tur: 'yanit', ileti: i, klasor, metin })), 'ana', 'geri') : null,
          i.kime.length + i.cc.length > 1 && klasor !== 'Sent' ? dugme('Tümünü yanıtla', () => (kapat(), yaz(api, b, kutuBilgi(), yenile, { tur: 'tumu', ileti: i, klasor, metin })), 'sade', 'geri') : null,
          dugme('İlet', () => (kapat(), yaz(api, b, kutuBilgi(), yenile, { tur: 'ilet', ileti: i, klasor, metin })), 'sade', 'ileri'),
          dugme('Okunmadı yap', () => (kapat(), topluIsaret([i.uid], { okundu: false })), 'sade', 'posta'),
          klasor === 'INBOX' ? dugme('Gereksiz', () => (kapat(), topluTasi([i.uid], 'Junk')), 'sade', 'uyari') : null,
          klasor === 'Junk' || klasor === 'Trash' ? dugme('Gelen kutusuna taşı', () => (kapat(), topluTasi([i.uid], 'INBOX')), 'sade', 'gelen') : null,
          dugme(klasor === 'Trash' ? 'Kalıcı sil' : 'Çöpe taşı', () => (kapat(), topluTasi([i.uid], 'sil')), klasor === 'Trash' ? 'tehlike' : 'sade', 'silme'),
        ),
      );
    } catch (e) {
      doldur(govde, hataKutu(e));
    }
  };

  const yenile = () => kutulariYukle(true);
  let araZaman = 0;
  ara.oninput = () => {
    clearTimeout(araZaman);
    araZaman = window.setTimeout(() => ((sayfa = 1), yukle()), 400);
  };

  doldur(
    kok,
    el(
      'header',
      { class: 'yn-bolum-bas' },
      el('div', {}, el('h2', {}, 'Gelen kutusu'), el('p', {}, 'Kurumsal e-posta kutumuz. E-postalar kendi sunucumuzda durur; buradan okuyup yanıtlayabilir, yeni e-posta gönderebilirsiniz.')),
      el('div', { class: 'yn-bas-sag' }, dugme('Yeni e-posta', () => yaz(api, b, kutuBilgi(), yenile, { tur: 'yeni' }), 'ana', 'arti')),
    ),
    ustBilgi,
    kart(
      null,
      sekmeler,
      el('div', { class: 'yn-suzgec' }, ara, arac),
      el('div', { class: 'yn-tablo-kap' }, el('table', { class: 'yn-tablo yn-tiklanir' }, el('thead', {}, el('tr', {}, ['', 'Kişi', 'Konu', 'Zaman'].map((x) => el('th', {}, x)))), tbody)),
      altBilgi,
    ),
  );
  void kutulariYukle();
  // Açıkken dakikada bir yeni posta kontrolü (sekme görünürse).
  const zamanlayici = window.setInterval(() => {
    if (!kok.isConnected) return window.clearInterval(zamanlayici);
    if (document.visibilityState === 'visible' && !document.querySelector('.yn-arka, .yn-cekmece-arka')) void kutulariYukle(true);
  }, YENILEME_SN * 1000);
  return () => window.clearInterval(zamanlayici);
}

// ---------- yazma penceresi ----------
const MAKS_EK = 10 * 1024 * 1024;
const YASAK_EK = /\.(exe|bat|cmd|com|scr|pif|msi|vbs|vbe|js|jse|wsf|wsh|ps1|jar|lnk|hta|cpl|reg)$/i;
/** İmzadaki ad/unvan tarayıcıda hatırlanır (gönderen adresine göre). */
const imzaAnahtar = (g: string) => `rihven-imza:${g}`;
const imzaOku = (g: string): { ad: string; unvan: string } => {
  try {
    return { ad: '', unvan: '', ...JSON.parse(localStorage.getItem(imzaAnahtar(g)) || '{}') };
  } catch {
    return { ad: '', unvan: '' };
  }
};

type Yazim = { tur: 'yeni' } | { tur: 'yanit' | 'tumu' | 'ilet'; ileti: Ileti; klasor: Klasor; metin: string };

/** Alıcı seçici: acenteler ve başvurulardan arayıp çoklu seçim; seçilenler "Kime" alanına eklenir. */
function aliciSec(b: Baglam, mevcut: string[], bitti: (adresler: string[]) => void) {
  type Aday = { adres: string; ad: string; alt: string; tur: 'acente' | 'basvuru' };
  let suz: 'hepsi' | 'acente' | 'basvuru' = 'hepsi';
  let acenteler: Aday[] = [];
  const secili = new Set(mevcut.map((x) => x.toLowerCase()));
  const adaylar = (): Aday[] => {
    const gorulen = new Set<string>();
    const out: Aday[] = [];
    const ekle = (a: Aday) => {
      const k = a.adres.toLowerCase();
      if (!a.adres || gorulen.has(k) || !GECERLI_EPOSTA.test(a.adres)) return;
      gorulen.add(k);
      out.push({ ...a, adres: k });
    };
    acenteler.forEach(ekle);
    for (const l of b.leads) if (l.eposta) ekle({ adres: l.eposta, ad: l.ad || l.eposta, alt: `${LEAD_TUR_KISA[l.tur]} başvurusu${l.firma ? ` · ${l.firma}` : ''}`, tur: 'basvuru' });
    return out;
  };
  const ara = el('input', { type: 'search', class: 'yn-ara', placeholder: 'Ad, firma ya da e-posta…', 'aria-label': 'Alıcı ara' }) as HTMLInputElement;
  const sekmeler = el('div', { class: 'yn-sekmeler', role: 'group', 'aria-label': 'Alıcı türü' });
  const sonuc = el('div', { class: 'yn-secim-liste' });
  const sayac = el('p', { class: 'yn-alt-metin' });
  const ciz = () => {
    const hepsi = adaylar();
    doldur(
      sekmeler,
      ...([['hepsi', 'Tümü'], ['acente', 'Acenteler'], ['basvuru', 'Başvurular']] as const).map(([k, ad]) =>
        el('button', { type: 'button', class: suz === k ? 'secili' : '', 'aria-pressed': String(suz === k), onclick: () => ((suz = k), ciz()) }, ad, ' ', el('span', { class: 'yn-sayac' }, String(k === 'hepsi' ? hepsi.length : hepsi.filter((a) => a.tur === k).length))),
      ),
    );
    const q = ara.value.trim().toLocaleLowerCase('tr');
    const l = hepsi.filter((a) => (suz === 'hepsi' || a.tur === suz) && (!q || [a.ad, a.adres, a.alt].join(' ').toLocaleLowerCase('tr').includes(q)));
    doldur(
      sonuc,
      ...(l.length
        ? l.slice(0, 200).map((a) => {
            const k = el('input', { type: 'checkbox', checked: secili.has(a.adres) }) as HTMLInputElement;
            k.onchange = () => (k.checked ? secili.add(a.adres) : secili.delete(a.adres), (sayac.textContent = `${secili.size} alıcı seçili`));
            return el('label', { class: 'yn-secim' }, k, el('span', {}, el('bdi', {}, a.ad)), el('small', { dir: 'ltr' }, a.adres), el('small', {}, a.alt));
          })
        : [bos(q ? 'Eşleşen kişi yok.' : 'Kayıtlı e-posta adresi yok.')]),
    );
    sayac.textContent = `${secili.size} alıcı seçili`;
  };
  ara.oninput = ciz;
  const kapatAcente = b.veri.uygulama.acenteleriDinle(
    (l) => {
      acenteler = l.filter((a) => !a.demo && a.email).map((a) => ({ adres: a.email, ad: a.name, alt: 'Acente', tur: 'acente' as const }));
      ciz();
    },
    () => {},
  );
  ciz();
  pencere(
    'Alıcı seç',
    el('div', { class: 'yn-form' }, sekmeler, ara, sonuc, sayac),
    [
      { metin: 'Vazgeç' },
      { metin: 'Seçilenleri ekle', tur: 'ana', tik: () => bitti([...secili]) },
    ],
    true,
    kapatAcente,
  );
  setTimeout(() => ara.focus(), 0);
}

function yaz(api: PostaApi, b: Baglam, k: Kutu | undefined, sonra: () => unknown, y: Yazim) {
  if (!k) return bildir('Posta kutusu henüz yüklenmedi.', 'hata');
  const kutu = k.adres;
  const gonderenler: Adres[] = k.gonderenler?.length ? k.gonderenler : [{ adres: kutu, ad: k.ad }];
  const bizim = new Set(gonderenler.map((g) => g.adres.toLowerCase()));
  bizim.add(kutu.toLowerCase());
  // Yanıtta varsayılan gönderen: özgün e-postanın gönderildiği bizim adresimiz (ör. destek@'e geldiyse destek@'ten yanıt).
  let gonderen = kutu;
  if (y.tur !== 'yeni') {
    const hedefimiz = [...y.ileti.kime, ...y.ileti.cc].map((a) => a.adres.toLowerCase()).find((a) => bizim.has(a));
    if (hedefimiz) gonderen = hedefimiz;
  }
  let kime: string[] = [];
  let cc: string[] = [];
  let konu = '';
  let metin = 'Sayın ,\n\n';
  if (y.tur !== 'yeni') {
    const i = y.ileti;
    const once = i.konu.replace(/^\s*((re|fw|fwd|ynt|ilt)\s*:\s*)+/i, '');
    const alinti = `\n\n${tarihSaat(tarih(i.tarih))} tarihinde ${i.kimden.map(adresYaz).join(', ')} şunu yazdı:\n` + y.metin.split('\n').map((x) => `> ${x}`).join('\n');
    if (y.tur === 'ilet') {
      konu = `İlt: ${once}`;
      metin = `\n\n---------- İletilen e-posta ----------\nKimden: ${i.kimden.map(adresYaz).join(', ')}\nTarih: ${tarihSaat(tarih(i.tarih))}\nKonu: ${i.konu}\nKime: ${i.kime.map(adresYaz).join(', ')}\n\n${y.metin}`;
    } else {
      konu = `Ynt: ${once}`;
      metin = alinti;
      const hedef = (i.yanit_adresi.length ? i.yanit_adresi : i.kimden).map((a) => a.adres);
      kime = hedef.filter((a) => !bizim.has(a));
      if (!kime.length) kime = i.kime.map((a) => a.adres).filter((a) => !bizim.has(a));
      if (y.tur === 'tumu') cc = [...i.kime, ...i.cc].map((a) => a.adres).filter((a) => !bizim.has(a) && !kime.includes(a));
    }
  }
  const gonderenG = el(
    'select',
    { 'aria-label': 'Gönderen adres' },
    ...gonderenler.map((g) => el('option', { value: g.adres, selected: g.adres === gonderen }, `${g.ad} <${g.adres}>`)),
  ) as HTMLSelectElement;
  const kimeG = el('input', { type: 'text', value: kime.join(', '), placeholder: 'ornek@alan.com, ikinci@alan.com', dir: 'ltr', autocomplete: 'off' }) as HTMLInputElement;
  const ccG = el('input', { type: 'text', value: cc.join(', '), placeholder: 'İsteğe bağlı', dir: 'ltr', autocomplete: 'off' }) as HTMLInputElement;
  const konuG = el('input', { type: 'text', value: konu, maxlength: '300' }) as HTMLInputElement;
  const metinG = el('textarea', { rows: '12', dir: 'auto' }) as HTMLTextAreaElement;
  metinG.value = metin;
  metinG.oninput = () => boyutla(metinG);
  // İmza: kurumsal HTML imza sunucuda eklenir; ad/unvan isteğe bağlı (boşsa bölüm adı kullanılır).
  const imzaAdG = el('input', { type: 'text', maxlength: '80', placeholder: 'Ör. Ahmet Yılmaz (boşsa: Rıhven Destek)' }) as HTMLInputElement;
  const imzaUnvanG = el('input', { type: 'text', maxlength: '80', placeholder: 'Ör. Müşteri Temsilcisi' }) as HTMLInputElement;
  const imzaYukle = () => {
    const x = imzaOku(gonderen);
    imzaAdG.value = x.ad;
    imzaUnvanG.value = x.unvan;
  };
  imzaYukle();
  gonderenG.onchange = () => ((gonderen = gonderenG.value), imzaYukle());
  // Ekler
  const ekler: File[] = [];
  const ekSec = el('input', { type: 'file', multiple: true, hidden: true }) as HTMLInputElement;
  const ekListe = el('div', { class: 'yn-arac', style: { flexWrap: 'wrap', gap: '6px' } });
  const ekCiz = () => {
    const top = ekler.reduce((a, f) => a + f.size, 0);
    doldur(
      ekListe,
      ...ekler.map((f, n) =>
        el('span', { class: 'yn-rozet', style: { display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 8px' } }, ikon('belge'), el('bdi', {}, f.name), el('small', {}, boyutYaz(f.size)),
          el('button', { type: 'button', class: 'yn-dugme yn-sade', style: { padding: '0 6px', minHeight: '0' }, title: 'Eki kaldır', 'aria-label': `${f.name} ekini kaldır`, onclick: () => (ekler.splice(n, 1), ekCiz()) }, '×')),
      ),
      dugme('Dosya ekle', () => ekSec.click(), 'sade', 'arti'),
      el('small', { class: 'yn-alt-metin' }, ekler.length ? `${ekler.length} dosya · ${boyutYaz(top)} / 10 MB` : 'En fazla 10 dosya, toplam 10 MB'),
    );
  };
  const ekEkle = (l: FileList | File[]) => {
    for (const f of Array.from(l)) {
      if (YASAK_EK.test(f.name)) { bildir(`Bu dosya türü güvenlik nedeniyle gönderilemez: ${f.name}`, 'hata'); continue; }
      if (ekler.length >= 10) { bildir('En fazla 10 dosya eklenebilir.', 'hata'); break; }
      if (ekler.reduce((a, x) => a + x.size, 0) + f.size > MAKS_EK) { bildir(`Eklerin toplamı 10 MB'ı geçemez: ${f.name}`, 'hata'); continue; }
      ekler.push(f);
    }
    ekCiz();
  };
  ekSec.onchange = () => (ekSec.files && ekEkle(ekSec.files), (ekSec.value = ''));
  metinG.addEventListener('dragover', (e) => e.preventDefault());
  metinG.addEventListener('drop', (e) => {
    if (e.dataTransfer?.files.length) (e.preventDefault(), ekEkle(e.dataTransfer.files));
  });
  ekCiz();
  const onizle = async () => {
    const html = await api.onizleme(kutu, { gonderen, metin: metinG.value, imza_ad: imzaAdG.value.trim(), imza_unvan: imzaUnvanG.value.trim() });
    const f = el('iframe', { sandbox: '', title: 'E-posta önizlemesi', style: { width: '100%', height: '70vh', border: '0', borderRadius: '8px', background: '#f4f6f5' } }) as HTMLIFrameElement;
    f.srcdoc = html;
    pencere('Alıcının göreceği görünüm', el('div', {}, el('p', { class: 'yn-alt-metin' }, `Kimden: ${gonderenG.selectedOptions[0]?.textContent ?? gonderen} · Konu: ${konuG.value || '(konu yok)'}${ekler.length ? ` · ${ekler.length} ek` : ''}`), f), [{ metin: 'Kapat' }], true);
  };
  const bol = (x: string) => x.split(/[,;\s]+/).map((t) => t.trim()).filter(Boolean);
  const ekleAlan = (g: HTMLInputElement) => () =>
    aliciSec(b, bol(g.value), (l) => {
      const birlesik = [...new Set([...bol(g.value).map((x) => x.toLowerCase()), ...l])];
      g.value = birlesik.join(', ');
    });
  const satir = (g: HTMLInputElement) => el('div', { class: 'yn-arac', style: { gap: '8px', alignItems: 'stretch' } }, el('div', { style: { flex: '1' } }, g), dugme('Listeden seç', ekleAlan(g), 'sade', 'kullanici'));
  const baslik = y.tur === 'yeni' ? 'Yeni e-posta' : y.tur === 'ilet' ? 'E-postayı ilet' : 'Yanıtla';
  pencere(
    baslik,
    el(
      'div',
      { class: 'yn-form' },
      alan('Gönderen', gonderenG, 'Yanıtlar hangi adresi seçerseniz seçin bu gelen kutusuna düşer.'),
      alan('Kime', satir(kimeG), 'Acente ve başvurulardan seçebilir ya da adresleri virgülle ayırarak yazabilirsiniz.'),
      alan('Bilgi (CC)', satir(ccG)),
      alan('Konu', konuG),
      alan('İleti', metinG, 'Kurumsal imza, logo ve gizlilik notu gönderirken otomatik eklenir. Dosyaları buraya sürükleyip bırakabilirsiniz.'),
      alan('Ekler', el('div', {}, ekListe, ekSec)),
      el('details', {}, el('summary', {}, 'İmza bilgileri (isteğe bağlı)'), el('div', { class: 'yn-ikili', style: { marginTop: '8px' } }, alan('Ad Soyad', imzaAdG), alan('Unvan', imzaUnvanG))),
    ),
    [
      { metin: 'Vazgeç' },
      { metin: 'Önizle', tik: async () => { await onizle(); return false; } },
      {
        metin: 'Gönder',
        tur: 'ana',
        tik: async () => {
          const kk = bol(kimeG.value);
          const c = bol(ccG.value);
          const hatali = [...kk, ...c].find((a) => !GECERLI_EPOSTA.test(a));
          if (!kk.length) throw new Error('En az bir alıcı yazın ya da listeden seçin.');
          if (hatali) throw new Error(`Geçersiz adres: ${hatali}`);
          if (kk.length + c.length > 20) throw new Error('Bir e-posta en fazla 20 alıcıya gönderilebilir. Daha fazlası için E-posta bölümündeki toplu gönderimi kullanın.');
          if (!konuG.value.trim()) throw new Error('Konu yazın.');
          if (!metinG.value.trim()) throw new Error('İleti metni boş olamaz.');
          localStorage.setItem(imzaAnahtar(gonderen), JSON.stringify({ ad: imzaAdG.value.trim(), unvan: imzaUnvanG.value.trim() }));
          await api.gonder(kutu, {
            gonderen,
            imza_ad: imzaAdG.value.trim(),
            imza_unvan: imzaUnvanG.value.trim(),
            kime: kk,
            cc: c,
            konu: konuG.value.trim(),
            metin: metinG.value,
            yanit: y.tur === 'yanit' || y.tur === 'tumu' ? { klasor: y.klasor, uid: y.ileti.uid } : undefined,
          }, ekler);
          bildir(`E-posta gönderildi (${gonderen}): ${kk.join(', ')}${ekler.length ? ` · ${ekler.length} ek` : ''}`);
          void sonra();
        },
      },
    ],
    true,
  );
  setTimeout(() => (y.tur === 'yeni' || y.tur === 'ilet' ? kimeG : metinG).focus(), 0);
  setTimeout(() => (y.tur === 'yeni' ? metinG.setSelectionRange(6, 6) : metinG.setSelectionRange(0, 0)), 0);
}
