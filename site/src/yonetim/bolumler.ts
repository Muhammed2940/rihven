// Panelin diğer bölümleri. Her bölüm (kök, bağlam) alır, temizleme fonksiyonu döndürür.
import paketlerJson from '../data/paketler.json';
import { YAYIN_ELLE_URL } from '../config';
import { SUNUCU_UCLARI } from './arka-uc';
import { BAKIM_HAZIR, BAKIM_SAYFALARI } from '../lib/bakim';
import { fiyatMetni, PAKET_IDLER, PAKET_ONEK, PAKET_VARSAYILAN, type PaketId, type UcDil } from '../lib/paket';
import type { Baglam, BolumId } from './baglam';
import { DURUM_SINIF, GECERLI_EPOSTA, epostaPenceresi, kisiKaydi, uzerimeAl } from './basvurular';
import { DURUM_AD, LEAD_TUR_KISA, epostaServisiHazir, yayinBekliyor, type Eposta, type EpostaServisi, type Hak, type HakEdis, type Lead, type Paket, type SatinAlma } from './tipler';
import { alan, bildir, bos, boyutla, csvIndir, doldur, dugme, el, hataGoster, hataKutu, ikon, iskelet, kart, onayla, onceYaz, para, pencere, rozet, sayiYaz, tarihKisa, tarihSaat, yukleniyor } from '../panel-ortak/ui';

type Git = (b: BolumId, ek?: string) => void;
const DILLER = ['tr', 'en', 'ar'] as const;
const DIL_ETIKET = { tr: 'Türkçe', en: 'English', ar: 'العربية' };
const bolumBas = (baslik: string, aciklama: string, ...sag: (Node | null)[]) =>
  el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, baslik), el('p', {}, aciklama)), el('div', { class: 'yn-bas-sag' }, ...sag));
const kpi = (etiket: string, deger: string, alt?: string, tik?: () => void) =>
  el(tik ? 'button' : 'div', { class: `yn-kpi${tik ? ' yn-tiklanir' : ''}`, onclick: tik, type: tik ? 'button' : undefined }, el('span', { class: 'yn-kpi-etiket' }, etiket), el('strong', {}, deger), alt ? el('span', { class: 'yn-kpi-alt' }, alt) : null);

// =====================================================================================
// GENEL BAKIŞ
// =====================================================================================
export function genel(kok: HTMLElement, b: Baglam, git: Git) {
  const akis = el('div', { class: 'yn-akis' });
  const sol = el('div', { class: 'yn-sutun' });
  const sag = el('div', { class: 'yn-sutun' });
  const alt = el('p', {});
  const hizli = [
    b.yetkili('eposta') ? dugme('Yeni e-posta', () => git('eposta'), 'ana', 'posta') : null,
    b.yetkili('yayin') ? dugme('Siteyi yayınla', () => git('yayin'), 'sade', 'yayin') : null,
    b.yetkili('paketler') ? dugme('Paket düzenle', () => git('paketler'), 'sade', 'paket') : null,
    b.yetkili('icerik') ? dugme('Site metni düzenle', () => git('icerik'), 'sade', 'metin') : null,
  ];
  // Açık SOS (yalnız saha yetkisi): her şeyin üstünde, Konum ve SOS bölümüne götürür.
  const sosSerit = el('div');
  const sosCiz = () => doldur(sosSerit, b.sos.length ? el('section', { class: 'yn-sos', role: 'alert' },
    el('h3', {}, ikon('uyari', 20), `${b.sos.length} açık SOS uyarısı`),
    el('ul', {}, b.sos.slice(0, 3).map((s) => el('li', {}, el('div', {}, el('strong', {}, s.ad || 'Hacı'),
      el('div', { class: 'yn-ipucu' }, [onceYaz(s.zaman), s.seferAd, s.gordu ? `gördü: ${s.gordu}` : 'henüz kimse görmedi'].filter(Boolean).join(' · ')))))),
    el('div', { class: 'yn-kart-alt' }, dugme('Konum ve SOS', () => git('saha'), 'ana', 'konum'))) : null);
  doldur(kok,
    el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Genel bakış'), alt), el('div', { class: 'yn-bas-sag' }, ...hizli)),
    b.yetkili('saha') ? sosSerit : null,
    b.yetkili('basvurular') ? akis : null,
    el('div', { class: 'yn-iki-sutun' }, sol, sag),
  );
  const isiKarti = el('section', { class: 'yn-kart yn-kart-sifir' });
  const durumSerit = el('div', { class: 'yn-site-serit' }, iskelet(1));
  const gelirGovde = el('div', {}, el('div', { class: 'yn-kart-sifir' }, iskelet(2)));
  const satisKarti = el(
    'section',
    { class: 'yn-kart yn-kart-sifir' },
    el('h3', { class: 'yn-kart-bas' }, b.yetkili('gelir') ? 'Bu ay satışlar' : 'Site durumu', b.yetkili('gelir') ? el('button', { type: 'button', class: 'yn-bag', onclick: () => git('gelir') }, 'Gelir', ikon('ileri', 16)) : null),
    b.yetkili('gelir') ? gelirGovde : null,
    durumSerit,
  );

  const ciz = () => {
    sosCiz();
    if (!b.yetkili('basvurular')) {
      doldur(alt, `Hoş geldiniz, ${b.ben.ad}.`);
      doldur(sol, kart('Rolünüz', el('p', {}, 'Muhasebe rolüyle gelir, muhasebe ve hak ediş bölümlerini görebilirsiniz.'), el('div', { class: 'yn-kart-alt' }, dugme('Gelir ve ödemeler', () => git('gelir'), 'ana'))));
      doldur(sag, satisKarti);
      return;
    }
    const hazir = b.leadsHazir && !b.leadsHata;
    const say = (f: (l: Lead) => boolean) => (hazir ? sayiYaz(b.leads.filter(f).length) : b.leadsHata ? '—' : '…');
    const yeniN = b.leads.filter((l) => l.durum === 'yeni').length;
    doldur(alt, `Hoş geldiniz, ${b.ben.ad}.${hazir ? (yeniN ? ` ${yeniN} başvuru ilk bakışı bekliyor.` : ' Bekleyen yeni başvuru yok.') : ''}`);
    const acik = (l: Lead) => !['olumsuz', 'kapandi'].includes(l.durum);
    const asama = (d: Lead['durum'], alt: string) =>
      el(
        'button',
        { type: 'button', class: `yn-kpi yn-asama ${d}`, onclick: () => git('basvurular', `hepsi/${d}`), 'aria-label': `${DURUM_AD[d]}: ${say((l) => l.durum === d)} başvuru, listele` },
        el('span', { class: 'yn-kpi-etiket' }, DURUM_AD[d]),
        el('span', { class: 'yn-asama-alt' }, el('strong', {}, say((l) => l.durum === d)), el('span', { class: 'yn-kpi-alt' }, alt)),
      );
    doldur(akis,
      asama('yeni', 'henüz bakılmadı'),
      asama('inceleniyor', 'açık'),
      asama('iletisimde', 'açık'),
      asama('olumlu', 'kapatılacak'),
      el(
        'div',
        { class: 'yn-ozet' },
        el('div', {}, el('span', {}, 'Son 7 gün'), el('b', {}, say((l) => !!l.created_at && Date.now() - l.created_at.getTime() < 7 * 86400000))),
        el('div', {}, el('span', {}, 'Açık başvuru'), el('b', {}, say(acik))),
        el('div', {}, el('span', {}, 'Üzerimdekiler'), el('b', {}, say((l) => acik(l) && l.atanan_uid === b.ben.uid))),
      ),
    );

    // Bekleyen başvurular: önce yeni olanlar (eskiden yeniye değil, en yeni üstte), sonra incelenenler.
    const sira = (l: Lead) => (l.durum === 'yeni' ? 0 : 1);
    const bekleyen = b.leads.filter((l) => l.durum === 'yeni' || l.durum === 'inceleniyor').sort((a, c) => sira(a) - sira(c) || (c.created_at?.getTime() ?? 0) - (a.created_at?.getTime() ?? 0));
    const kuyrukIcerik = b.leadsHata
      ? hataKutu(new Error(b.leadsHata), () => b.yenidenDene())
      : !b.leadsHazir
        ? iskelet(5)
        : bekleyen.length
          ? el(
              'ul',
              { class: 'yn-kuyruk' },
              bekleyen.slice(0, 7).map((l) =>
                el(
                  'li',
                  { class: l.okundu ? '' : 'okunmadi' },
                  el('time', { datetime: l.created_at?.toISOString() ?? '', title: tarihSaat(l.created_at) }, onceYaz(l.created_at)),
                  el(
                    'div',
                    { style: { minWidth: '0' } },
                    el('button', { type: 'button', class: 'yn-kuyruk-ad', onclick: () => git('basvurular', `kayit/${l.id}`) }, el('bdi', {}, l.ad || l.eposta || '(adsız)')),
                    el('span', { class: 'yn-alt' }, el('bdi', {}, [LEAD_TUR_KISA[l.tur], l.firma || l.alanlar?.konu || l.alanlar?.bolge, l.telefon].filter(Boolean).join(' · '))),
                  ),
                  el('span', {}, rozet(DURUM_AD[l.durum], DURUM_SINIF[l.durum])),
                  el(
                    'div',
                    { class: 'yn-kuyruk-ey' },
                    l.atanan_uid !== b.ben.uid
                      ? (() => {
                          const d = dugme('Üzerime al', async () => {
                            await uzerimeAl(b, l);
                            bildir(`${l.ad || 'Başvuru'} üzerinize alındı.`);
                          }, 'sade', 'kullanici');
                          d.classList.add('yn-kucuk-d');
                          return d;
                        })()
                      : el('span', { class: 'yn-alt' }, 'Sizde'),
                    (() => {
                      const d = dugme('Aç', () => git('basvurular', `kayit/${l.id}`), 'ana');
                      d.classList.add('yn-kucuk-d');
                      d.setAttribute('aria-label', `${l.ad || 'Başvuruyu'} aç`);
                      return d;
                    })(),
                  ),
                ),
              ),
            )
          : el('div', { class: 'yn-kuyruk-bos' }, bos('Bekleyen başvuru yok. Hepsine bakılmış.'));
    // Son işlemler: her başvurunun son_islem özeti (ortak olay akışı için dizin/kural değişikliği gerekir; sözleşmeye bakın).
    const islemler = b.leads
      .filter((l) => l.son_islem && l.updated_at)
      .sort((a, c) => (c.updated_at?.getTime() ?? 0) - (a.updated_at?.getTime() ?? 0))
      .slice(0, 6);
    const islemIkon = (m: string) => (/Durum:/.test(m) ? 'onay' : /e-posta/i.test(m) ? 'posta' : 'not');
    doldur(sol,
      el(
        'section',
        { class: 'yn-kart yn-kart-sifir' },
        el('h3', { class: 'yn-kart-bas' }, 'Bekleyen başvurular', el('small', {}, 'önce yeni olanlar'), el('button', { type: 'button', class: 'yn-bag', onclick: () => git('basvurular') }, 'Tüm başvurular', ikon('ileri', 16))),
        kuyrukIcerik,
      ),
      el(
        'section',
        { class: 'yn-kart yn-kart-sifir' },
        el('h3', { class: 'yn-kart-bas' }, 'Son işlemler'),
        !hazir
          ? b.leadsHata ? null : iskelet(4)
          : islemler.length
            ? el(
                'ul',
                { class: 'yn-islemler' },
                islemler.map((l) =>
                  el(
                    'li',
                    {},
                    el('span', { class: 'yn-islem-ikon' }, ikon(islemIkon(l.son_islem), 16)),
                    el('button', { type: 'button', class: 'yn-islem-metin', title: l.son_islem, onclick: () => git('basvurular', `kayit/${l.id}`) }, el('strong', {}, l.son_islem), el('span', {}, ' · ', el('bdi', {}, l.ad || l.eposta), ` · ${LEAD_TUR_KISA[l.tur]}`)),
                    el('time', { title: tarihSaat(l.updated_at) }, onceYaz(l.updated_at)),
                  ),
                ),
              )
            : el('div', { class: 'yn-kuyruk-bos' }, bos('Henüz işlem yok.')),
      ),
    );

    // Tür × durum ısı tablosu (açık durumlar + toplam açık)
    const sutunlar: Lead['durum'][] = ['yeni', 'inceleniyor', 'iletisimde', 'olumlu'];
    const turler = Object.keys(LEAD_TUR_KISA) as Lead['tur'][];
    const n = (t: Lead['tur'] | null, d: Lead['durum'] | null) => b.leads.filter((l) => (!t || l.tur === t) && (d ? l.durum === d : acik(l))).length;
    const enCok = Math.max(1, ...turler.flatMap((t) => sutunlar.map((d) => n(t, d))));
    const hucre = (v: number) => el('td', {}, el('span', { class: v ? `h${Math.min(4, Math.ceil((v / enCok) * 4))}` : 'h0' }, String(v)));
    doldur(isiKarti,
      el('h3', { class: 'yn-kart-bas' }, 'Türe göre açık başvurular'),
      !hazir
        ? b.leadsHata ? null : iskelet(6)
        : el(
            'table',
            { class: 'yn-isi' },
            el('caption', { class: 'yn-gorunmez' }, 'Başvuru türü ve durumuna göre sayılar'),
            el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Tür'), el('th', { scope: 'col', title: 'Yeni' }, 'Yeni'), el('th', { scope: 'col', title: 'İnceleniyor' }, 'İncele.'), el('th', { scope: 'col', title: 'İletişimde' }, 'İletişim'), el('th', { scope: 'col' }, 'Olumlu'), el('th', { scope: 'col', title: 'Açık başvuru toplamı' }, 'Toplam'))),
            el('tbody', {}, turler.map((t) => el('tr', {}, el('td', {}, el('button', { type: 'button', onclick: () => git('basvurular', t) }, LEAD_TUR_KISA[t])), ...sutunlar.map((d) => hucre(n(t, d))), el('td', {}, el('b', {}, String(n(t, null))))))),
            el('tfoot', {}, el('tr', {}, el('td', {}, 'Toplam'), ...sutunlar.map((d) => el('td', {}, String(n(null, d)))), el('td', {}, String(n(null, null))))),
          ),
    );
    doldur(sag, isiKarti, satisKarti);
  };
  ciz();
  // site durumu (bakım, yayın)
  Promise.all([b.veri.ayarlar().catch(() => null), b.yetkili('yayin') ? b.veri.yayinDurumu().catch(() => null) : null]).then(([a, y]) => {
    const bekleyen = yayinBekliyor(y);
    doldur(durumSerit,
      a ? (a.web_bakim ? rozet('Bakımda', 'yn-r-kotu') : a.web_bakim_sayfalar.length ? rozet(`${a.web_bakim_sayfalar.length} sayfa bakımda`, 'yn-r-kotu') : rozet('Site yayında', 'yn-r-iyi')) : rozet('Durum okunamadı', 'yn-r-sonuk'),
      y ? (bekleyen ? rozet('Yayın bekliyor', 'yn-r-yeni') : rozet('Güncel', 'yn-r-iyi')) : null,
      el('span', {}, bekleyen ? `değişiklik ${onceYaz(y!.son_icerik_at)}, yayın bekliyor` : y?.yayinlandi_at ? `son yayın ${onceYaz(y.yayinlandi_at)}` : ''),
      b.yetkili('yayin') ? el('button', { type: 'button', class: 'yn-bag yn-sag', onclick: () => git('yayin') }, 'Yayın', ikon('ileri', 16)) : null,
      (a?.web_bakim || a?.web_bakim_sayfalar.length) && b.yetkili('iletisim') ? el('button', { type: 'button', class: 'yn-bag yn-sag', onclick: () => git('iletisim') }, 'Bakım ayarı', ikon('ileri', 16)) : null,
    );
  });
  const gelirYukle = () => {
    doldur(gelirGovde, el('div', { class: 'yn-kart-sifir' }, iskelet(2)));
    // Kota için yalnız bu ayın satışları ve onay bekleyen Full Umre hakları okunur; fiyat panelden.
    Promise.all([b.veri.satinAlmalar(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), b.veri.haklar(true), b.veri.paketler().catch(() => [])]).then(
      ([buAy, h, pk]) => {
        for (const p of pk) FIYATLAR[p.id] = p.fiyat;
        const bekleyen = h.filter((x) => x.paket === 'full' && x.status === 'pending_approval').length;
        doldur(gelirGovde,
          el('div', { class: 'yn-satis' },
            el('div', {}, el('span', {}, 'Mağaza satışı'), el('b', {}, sayiYaz(buAy.length))),
            el('div', {}, el('span', {}, 'Tahmini brüt'), el('b', {}, para(buAy.reduce((t, x) => t + listeFiyati(x.paket), 0)))),
            el('div', {}, el('span', {}, 'Full Umre onayı'), el('b', {}, sayiYaz(bekleyen))),
          ),
        );
      },
      (e) => doldur(gelirGovde, el('div', { class: 'yn-kart-sifir' }, hataKutu(e, gelirYukle))),
    );
  };
  if (b.yetkili('gelir')) gelirYukle();
  return b.dinle(ciz);
}

// =====================================================================================
// HESAP SİLME
// =====================================================================================
export function silme(kok: HTMLElement, b: Baglam, git: Git) {
  const uyg = el('div', {}, yukleniyor());
  const web = el('div', {});
  doldur(kok, 
    bolumBas('Hesap silme talepleri', 'Uygulamadan ve web sitesinden gelen silme talepleri. Hesabın kendisi uygulamadaki Kontrol Merkezi > Silme Talepleri\'nden silinir (Auth hesabı ve bağlı veriler).'),
    kart('Uygulamadan gelen talepler', uyg),
    kart('Web formundan gelen talepler', web),
  );
  b.veri.silmeTalepleri().then(
    (l) =>
      doldur(uyg, 
        l.length
          ? el(
              'table',
              { class: 'yn-tablo' },
              el('thead', {}, el('tr', {}, ['Kişi', 'Kullanıcı ID', 'Rol', 'Acente', 'Talep'].map((h) => el('th', {}, h)))),
              el('tbody', {}, l.map((t) => el('tr', {}, el('td', {}, t.user_name || '—'), el('td', {}, t.login_id || '—'), el('td', {}, t.user_type), el('td', {}, t.agency_id || '—'), el('td', {}, tarihSaat(t.created_at))))),
            )
          : bos('Bekleyen talep yok.'),
      ),
    (e) => doldur(uyg, hataKutu(e)),
  );
  const ciz = () => {
    const l = b.leads.filter((x) => x.tur === 'silme' && x.durum !== 'kapandi');
    doldur(web, 
      l.length
        ? el('ul', { class: 'yn-liste' }, l.map((x) => el('li', {}, el('button', { class: 'yn-liste-satir', type: 'button', onclick: () => git('basvurular', `kayit/${x.id}`) }, el('span', { class: 'yn-ad' }, el('bdi', {}, x.ad || x.eposta)), el('span', { class: 'yn-alt-metin' }, x.eposta), rozet(DURUM_AD[x.durum], DURUM_SINIF[x.durum]), el('span', { class: 'yn-alt-metin yn-sag' }, onceYaz(x.created_at))))))
        : bos('Açık web talebi yok.'),
    );
  };
  ciz();
  return b.dinle(ciz);
}

// =====================================================================================
// PAKETLER
// =====================================================================================
const pj = paketlerJson as Record<string, { tr: string; en: string; ar: string }>;
const ucDil = (k: string): UcDil => ({ tr: pj[k]?.tr ?? '', en: pj[k]?.en ?? '', ar: pj[k]?.ar ?? '' });
const BOS: UcDil = { tr: '', en: '', ar: '' };
/** paketler.json'daki metinlerden Firestore biçiminde varsayılan paket (Firestore'da belge yokken). */
export function varsayilanPaket(id: PaketId): Paket {
  const o = PAKET_ONEK[id];
  const v = PAKET_VARSAYILAN[id];
  const fiyatTr = pj[`paketler${o}Price`]?.tr ?? '0';
  const usd = fiyatTr.includes('$');
  const fiyat = Number(fiyatTr.replace(/[^\d,]/g, '').replace(',', '.')) || 0;
  return {
    id,
    sira: PAKET_IDLER.indexOf(id),
    aktif: true,
    ad: ucDil(`paketler${o}Name`),
    rozet: v.rozet ? ucDil(v.rozet) : { ...BOS },
    sure_metni: ucDil(v.sure),
    fiyat,
    para: usd ? 'USD' : 'TRY',
    sure_gun: id === 'full' ? 10 : id === 'ucretsiz' ? 0 : 30,
    kisi: id === 'aile' ? 6 : 1,
    maddeler: Array.from({ length: v.madde }, (_, i) => ucDil(`paketler${o}F${i + 1}`)),
    magaza_urun: { android: id === 'umre' ? 'umre_paketi_30g' : id === 'aile' ? 'aile_paketi_30g' : '', ios: id === 'umre' ? 'umre_paketi_30g' : id === 'aile' ? 'aile_paketi_30g' : '' },
    updated_at: null,
    updated_by_ad: '',
    varsayilan: true,
  };
}
let FIYATLAR: Record<string, number> = { umre: varsayilanPaket('umre').fiyat, aile: varsayilanPaket('aile').fiyat };
const listeFiyati = (paket: string) => FIYATLAR[paket] ?? 0;
/** Güncel paket fiyatlarıyla liste fiyatı (Genel muhasebe de kullanır). */
export async function paketFiyatlari(b: Baglam) {
  for (const p of await b.veri.paketler().catch(() => [])) FIYATLAR[p.id] = p.fiyat;
  return listeFiyati;
}

export function paketler(kok: HTMLElement, b: Baglam) {
  const izgara = el('div', { class: 'yn-paket-izgara' }, yukleniyor());
  doldur(kok, 
    bolumBas('Paketler', 'Paket adları, fiyatları, süreleri ve maddeleri. Kaydedilen değişiklik site yeniden derlenince sitede, uygulama güncellemesiyle uygulamada görünür.'),
    el('div', { class: 'yn-bilgi yn-uyari-kutu' }, ikon('bakim', 18), el('div', {}, el('strong', {}, 'Mağaza fiyatı burada değişmez. '), 'Umre ve Aile paketleri Google Play / App Store\'da uygulama içi ürün olarak satılır; oradaki fiyatı Play Console ve App Store Connect\'ten değiştirin, sonra buradaki fiyatı aynı yapın. Full Umre fiyatı yalnız burada (ödeme PayTR ile).')),
    izgara,
  );
  const yukle = async () => {
    const uzak = await b.veri.paketler();
    const liste = PAKET_IDLER.map((id) => uzak.find((p) => p.id === id) ?? varsayilanPaket(id)).sort((a, c) => a.sira - c.sira);
    FIYATLAR = Object.fromEntries(liste.map((p) => [p.id, p.fiyat]));
    doldur(izgara, 
      uzak.length === 0 ? bos('Henüz paket kaydı yok. Aşağıdaki bilgiler uygulama deposundan gelir; Firestore’a henüz kaydedilmedi.') : null,
      ...liste.map((p) =>
        el(
          'article',
          { class: `yn-paket ${p.aktif ? '' : 'yn-pasif'}` },
          el('div', { class: 'yn-paket-bas' }, el('h3', {}, p.ad.tr), p.varsayilan ? rozet('Uygulama kaynağı', 'yn-r-sonuk') : p.aktif ? rozet('Yayında', 'yn-r-iyi') : rozet('Gizli', 'yn-r-sonuk')),
          el('div', { class: 'yn-paket-fiyat' }, fiyatMetni('tr', p.fiyat, p.para)),
          el('div', { class: 'yn-alt-metin' }, p.sure_metni.tr),
          p.rozet.tr ? rozet(p.rozet.tr, 'yn-r-altin') : null,
          el('ul', { class: 'yn-maddeler' }, p.maddeler.map((m) => el('li', {}, m.tr))),
          el('div', { class: 'yn-paket-alt' }, el('span', { class: 'yn-alt-metin' }, p.varsayilan ? 'Uygulama metinlerinden (henüz düzenlenmedi)' : `${p.updated_by_ad} · ${onceYaz(p.updated_at)}`), dugme('Düzenle', () => paketDuzenle(b, p, yukle), 'ana')),
        ),
      ),
    );
  };
  const dene = (): Promise<unknown> => yukle().catch((e) => doldur(izgara, hataKutu(e, () => (doldur(izgara, iskelet(3, 'kart')), dene()))));
  void dene();
  return () => {};
}

function ucDilAlan(etiket: string, deger: UcDil, cok = false) {
  const girdiler = DILLER.map((d) => {
    const g = cok ? el('textarea', { rows: '2', dir: d === 'ar' ? 'rtl' : 'ltr', lang: d }) : el('input', { type: 'text', dir: d === 'ar' ? 'rtl' : 'ltr', lang: d });
    g.value = deger[d];
    return g;
  });
  return {
    dugum: el('fieldset', { class: 'yn-uc-dil' }, el('legend', {}, etiket), girdiler.map((g, i) => el('label', {}, el('span', {}, DIL_ETIKET[DILLER[i]]), g))),
    al: (): UcDil => ({ tr: girdiler[0].value.trim(), en: girdiler[1].value.trim(), ar: girdiler[2].value.trim() }),
    koy: (u: UcDil) => girdiler.forEach((g, i) => (g.value = u[DILLER[i]])),
  };
}

function paketDuzenle(b: Baglam, p0: Paket, yenile: () => void) {
  const p = structuredClone(p0);
  const ad = ucDilAlan('Paket adı', p.ad);
  const sure = ucDilAlan(p.id === 'ucretsiz' ? 'Alt satır (ör. "Herkese açık")' : 'Süre / kişi satırı', p.sure_metni);
  const rozetA = ucDilAlan('Rozet (boş = yok)', p.rozet);
  const fiyat = el('input', { type: 'number', min: '0', step: '0.01', value: String(p.fiyat) });
  const paraSec = el('select', {}, el('option', { value: 'TRY' }, 'TL'), el('option', { value: 'USD' }, 'ABD doları'));
  paraSec.value = p.para;
  const gun = el('input', { type: 'number', min: '0', step: '1', value: String(p.sure_gun) });
  const kisi = el('input', { type: 'number', min: '0', step: '1', value: String(p.kisi) });
  const sira = el('input', { type: 'number', min: '0', step: '1', value: String(p.sira) });
  const aktif = el('input', { type: 'checkbox', checked: p.aktif });
  const android = el('input', { type: 'text', value: p.magaza_urun.android, placeholder: 'ör. umre_paketi_30g' });
  const ios = el('input', { type: 'text', value: p.magaza_urun.ios });
  const onizle = el('div', { class: 'yn-fiyat-onizle' });
  const fiyatGuncelle = () => {
    const n = Number(fiyat.value) || 0;
    const pb = paraSec.value as 'TRY' | 'USD';
    onizle.textContent = `Sitede: ${fiyatMetni('tr', n, pb)} · ${fiyatMetni('en', n, pb)} · ${fiyatMetni('ar', n, pb)}`;
  };
  fiyat.oninput = fiyatGuncelle;
  paraSec.onchange = fiyatGuncelle;
  fiyatGuncelle();

  const maddeKap = el('div', { class: 'yn-madde-liste' });
  let maddeler = p.maddeler.map((m) => ({ ...m }));
  const maddeCiz = () => {
    doldur(maddeKap, 
      ...maddeler.map((m, i) => {
        const g = DILLER.map((d) => {
          const x = el('input', { type: 'text', dir: d === 'ar' ? 'rtl' : 'ltr', lang: d, placeholder: DIL_ETIKET[d], 'aria-label': `Madde ${i + 1} ${DIL_ETIKET[d]}` });
          x.value = m[d];
          x.oninput = () => (m[d] = x.value);
          return x;
        });
        return el(
          'div',
          { class: 'yn-madde' },
          el('span', { class: 'yn-madde-no' }, String(i + 1)),
          ...g,
          el('div', { class: 'yn-madde-arac' },
            el('button', { type: 'button', class: 'yn-ikon-dugme', 'aria-label': 'Yukarı', disabled: i === 0, onclick: () => (([maddeler[i - 1], maddeler[i]] = [maddeler[i], maddeler[i - 1]]), maddeCiz()) }, ikon('yukari', 16)),
            el('button', { type: 'button', class: 'yn-ikon-dugme', 'aria-label': 'Aşağı', disabled: i === maddeler.length - 1, onclick: () => (([maddeler[i + 1], maddeler[i]] = [maddeler[i], maddeler[i + 1]]), maddeCiz()) }, ikon('asagi', 16)),
            el('button', { type: 'button', class: 'yn-ikon-dugme', 'aria-label': 'Sil', onclick: () => ((maddeler = maddeler.filter((_, j) => j !== i)), maddeCiz()) }, ikon('kapat', 16)),
          ),
        );
      }),
      maddeler.length < 12 ? dugme('Madde ekle', () => (maddeler.push({ tr: '', en: '', ar: '' }), maddeCiz()), 'sade', 'arti') : el('p', { class: 'yn-ipucu' }, 'En çok 12 madde.'),
    );
  };
  maddeCiz();

  const form = el(
    'div',
    { class: 'yn-form' },
    el('div', { class: 'yn-dortlu' }, alan('Fiyat', fiyat), alan('Para birimi', paraSec), alan('Süre (gün)', gun), alan('Kişi', kisi)),
    onizle,
    p.para === 'TRY' && p.id !== 'ucretsiz' ? el('p', { class: 'yn-uyari' }, 'Mağaza fiyatını da aynı yapmayı unutmayın (Play Console / App Store Connect).') : null,
    ad.dugum,
    sure.dugum,
    p.id !== 'ucretsiz' ? rozetA.dugum : null,
    el('fieldset', { class: 'yn-uc-dil' }, el('legend', {}, 'Maddeler (sitede kartta listelenir)'), maddeKap),
    el('div', { class: 'yn-dortlu' }, alan('Sıra', sira), el('label', { class: 'yn-onay' }, aktif, 'Sitede göster'), alan('Play ürün kimliği', android), alan('App Store ürün kimliği', ios)),
  );
  pencere(
    `${p.ad.tr} paketini düzenle`,
    form,
    [
      { metin: 'Vazgeç' },
      {
        metin: 'Kaydet',
        tur: 'ana',
        tik: async () => {
          const y: Paket = {
            ...p,
            ad: ad.al(),
            sure_metni: sure.al(),
            rozet: p.id === 'ucretsiz' ? { ...BOS } : rozetA.al(),
            fiyat: Math.round((Number(fiyat.value) || 0) * 100) / 100,
            para: paraSec.value as 'TRY' | 'USD',
            sure_gun: Math.max(0, Math.round(Number(gun.value) || 0)),
            kisi: Math.max(0, Math.round(Number(kisi.value) || 0)),
            sira: Math.max(0, Math.round(Number(sira.value) || 0)),
            aktif: aktif.checked,
            maddeler: maddeler.map((m) => ({ tr: m.tr.trim(), en: m.en.trim(), ar: m.ar.trim() })).filter((m) => m.tr),
            magaza_urun: { android: android.value.trim(), ios: ios.value.trim() },
          };
          if (!y.ad.tr) throw new Error('Türkçe paket adı boş olamaz');
          if (!y.maddeler.length) throw new Error('En az bir madde (Türkçe) gerekli');
          if (y.fiyat !== p0.fiyat && !(await onayla(`Fiyat ${fiyatMetni('tr', p0.fiyat, p0.para)} → ${fiyatMetni('tr', y.fiyat, y.para)} olacak. Emin misiniz?`, 'Fiyatı değiştir'))) return false;
          await b.veri.paketKaydet(y);
          bildir(`Paket kaydedildi. Siteye almak için menüden Siteyi yayınla'ya basın.`);
          yenile();
        },
      },
    ],
    true,
  );
}

// =====================================================================================
// GELİR VE ÖDEMELER
// =====================================================================================
export function gelir(kok: HTMLElement, b: Baglam) {
  const govde = el('div', {}, yukleniyor());
  doldur(kok, 
    bolumBas('Gelir ve ödemeler', 'Mağaza satışları (Google Play / App Store), paket hakları, Full Umre talepleri ve esnaf hak edişleri.'),
    govde,
  );
  Promise.all([b.veri.satinAlmalar(), b.veri.haklar(), b.veri.hakEdisler(), b.veri.paketler().catch(() => [])])
    .then(([s, h, he, pk]) => {
      for (const p of pk) FIYATLAR[p.id] = p.fiyat;
      const sinirda = s.length >= 2000 || h.length >= 2000;
      doldur(govde, sinirda ? el('div', { class: 'yn-bilgi yn-uyari-kutu' }, ikon('bakim', 18), el('div', {}, 'Kayıt sayısı okuma sınırına (2000) ulaştı; toplamlar eksik olabilir. Kesin rakam için mağaza raporlarına bakın.')) : null, defterGovde, ...gelirCiz(s, h, he));
    })
    .catch((e) => doldur(govde, hataKutu(e, () => gelir(kok, b))));
  // Genel muhasebe defteri özeti (elle girilen gelir/gider/borç) → iki ekran aynı tabloyu görür.
  const defterGovde = el('div');
  const kapatDefter = b.veri.muhasebe.hareketleriDinle((liste) => {
    let gelirT = 0, giderT = 0, borcT = 0;
    for (const x of liste) {
      if (x.tur === 'gelir' || x.tur === 'acente_tahsilati') gelirT += x.tutar;
      if (x.tur === 'gider') giderT += x.tutar;
      if (x.tur === 'borc') { giderT += x.odenen; borcT += x.tutar - x.odenen; }
    }
    const tl = (k: number) => para(k / 100);
    doldur(defterGovde, kart('Genel muhasebe defteri',
      el('p', { class: 'yn-ipucu' }, `Genel muhasebe ekranına elle girilen ${liste.length} kayıttan. Kayıt eklemek/silmek için Genel muhasebe'ye gidin.`),
      el('div', { class: 'yn-kpi-satir yn-kucuk' }, kpi('Gerçekleşen gelir', tl(gelirT)), kpi('Gerçekleşen gider', tl(giderT)), kpi('Kasa bakiyesi', tl(gelirT - giderT)), kpi('Açık borçlar', tl(borcT))),
      el('div', { class: 'yn-kart-alt' }, el('a', { class: 'yn-dugme yn-sade', href: '#/muhasebe' }, 'Genel muhasebe'))));
  }, () => doldur(defterGovde));
  return kapatDefter;
}

function aylikGrafik(s: SatinAlma[]) {
  // Son 12 ay, tek seri (adet). Tek renk, legend yok; değer çubuk üstünde değil, ipucunda ve tabloda.
  const aylar: { ad: string; anahtar: string; n: number; tutar: number }[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 11; i >= 0; i--) {
    const t = new Date(d.getFullYear(), d.getMonth() - i, 1);
    aylar.push({ ad: t.toLocaleDateString('tr-TR', { month: 'short' }), anahtar: `${t.getFullYear()}-${t.getMonth()}`, n: 0, tutar: 0 });
  }
  for (const x of s) {
    if (!x.created_at) continue;
    const a = aylar.find((y) => y.anahtar === `${x.created_at!.getFullYear()}-${x.created_at!.getMonth()}`);
    if (a) {
      a.n++;
      a.tutar += listeFiyati(x.paket);
    }
  }
  const enCok = Math.max(1, ...aylar.map((a) => a.n));
  const ipucu = el('div', { class: 'yn-ipucu-kutu', role: 'status', hidden: true });
  const tablo = el(
    'table',
    { class: 'yn-tablo yn-kucuk-tablo', hidden: true },
    el('thead', {}, el('tr', {}, el('th', {}, 'Ay'), el('th', {}, 'Satış'), el('th', {}, 'Tahmini brüt'))),
    el('tbody', {}, aylar.map((a) => el('tr', {}, el('td', {}, a.ad), el('td', {}, sayiYaz(a.n)), el('td', {}, para(a.tutar))))),
  );
  const grafik = el(
    'div',
    { class: 'yn-grafik', role: 'img', 'aria-label': `Son 12 ayda aylık mağaza satışı; en yüksek ${enCok} adet` },
    el('div', { class: 'yn-grafik-eksen' }, el('span', {}, sayiYaz(enCok)), el('span', {}, sayiYaz(Math.round(enCok / 2))), el('span', {}, '0')),
    el(
      'div',
      { class: 'yn-grafik-alan' },
      aylar.map((a) => {
        const sutun = el(
          'div',
          { class: 'yn-sutun-kap', tabindex: '0', 'aria-label': `${a.ad}: ${a.n} satış, tahmini ${para(a.tutar)}` },
          el('div', { class: 'yn-cubuk', style: { height: `${(a.n / enCok) * 100}%` } }),
          el('span', { class: 'yn-cubuk-ad' }, a.ad),
        );
        const goster = () => {
          ipucu.hidden = false;
          doldur(ipucu, el('strong', {}, a.ad), ` ${sayiYaz(a.n)} satış · ${para(a.tutar)}`);
        };
        sutun.onmouseenter = goster;
        sutun.onfocus = goster;
        sutun.onmouseleave = () => (ipucu.hidden = true);
        sutun.onblur = () => (ipucu.hidden = true);
        return sutun;
      }),
    ),
  );
  const gecis = dugme('Tablo görünümü', (bt) => {
    const t = tablo.hidden;
    tablo.hidden = !t;
    grafik.hidden = t;
    bt.lastChild!.textContent = t ? 'Grafik görünümü' : 'Tablo görünümü';
  }, 'sade');
  return kart('Aylık mağaza satışı (adet, son 12 ay)', el('div', { class: 'yn-grafik-ust' }, ipucu, gecis), grafik, tablo, el('p', { class: 'yn-ipucu' }, 'Tutarlar paketin liste fiyatıyla tahmindir; mağaza komisyonu ve vergiler düşülmemiştir. Kesin rakam için Play Console / App Store Connect raporlarına bakın.'));
}

function gelirCiz(s: SatinAlma[], h: Hak[], he: HakEdis[]): Node[] {
  const simdi = new Date();
  const buAy = s.filter((x) => x.created_at && x.created_at.getMonth() === simdi.getMonth() && x.created_at.getFullYear() === simdi.getFullYear());
  const aktif = h.filter((x) => x.status === 'active' && x.paid_until && x.paid_until > simdi);
  const fullBekleyen = h.filter((x) => x.paket === 'full' && x.status === 'pending_approval');
  const heBekleyen = he.filter((x) => x.status !== 'odendi');
  const heOdenen = he.filter((x) => x.status === 'odendi');
  const toplam = (l: HakEdis[], k: keyof HakEdis) => l.reduce((t, x) => t + (Number(x[k]) || 0), 0);
  const satisTablo = el(
    'table',
    { class: 'yn-tablo' },
    el('thead', {}, el('tr', {}, ['Tarih', 'Paket', 'Platform', 'Ürün', 'Geçerlilik', 'Tahmini'].map((x) => el('th', {}, x)))),
    el('tbody', {}, s.slice(0, 100).map((x) => el('tr', {}, el('td', {}, tarihSaat(x.created_at)), el('td', {}, x.paket), el('td', {}, x.platform === 'ios' ? 'App Store' : 'Google Play'), el('td', { class: 'yn-alt-metin' }, x.product), el('td', {}, tarihKisa(x.paid_until)), el('td', {}, para(listeFiyati(x.paket)))))),
  );
  return [
    el(
      'div',
      { class: 'yn-kpi-satir' },
      kpi('Bu ay satış', sayiYaz(buAy.length), `${buAy.filter((x) => x.paket === 'umre').length} Umre · ${buAy.filter((x) => x.paket === 'aile').length} Aile`),
      kpi('Bu ay tahmini brüt', para(buAy.reduce((t, x) => t + listeFiyati(x.paket), 0)), 'liste fiyatıyla'),
      kpi('Aktif paket', sayiYaz(aktif.length), 'süresi dolmamış'),
      kpi('Full Umre onayı', sayiYaz(fullBekleyen.length), 'bekleyen talep'),
      kpi('Esnafa ödenecek', para(toplam(heBekleyen, 'net')), `${heBekleyen.length} hak ediş bekliyor`),
    ),
    el('div', { class: 'yn-iki-sutun' }, aylikGrafik(s), kart(
      'Full Umre talepleri (onay bekleyen)',
      fullBekleyen.length
        ? el('ul', { class: 'yn-liste' }, fullBekleyen.map((x) => el('li', { class: 'yn-liste-satir' }, el('span', { class: 'yn-alt-metin' }, `Kullanıcı ${x.uid.slice(0, 8)}…`), el('span', { class: 'yn-sag yn-alt-metin' }, onceYaz(x.updated_at)))))
        : bos('Bekleyen Full Umre talebi yok.'),
      el('p', { class: 'yn-ipucu' }, 'Onay (tarih ve otel girişiyle) uygulamadaki Kontrol Merkezi > Paket Onayları\'ndan yapılır. Web başvuruları Başvurular > Full Umre sekmesinde.'),
    )),
    kart(
      'Mağaza satışları',
      s.length ? el('div', { class: 'yn-tablo-kap' }, satisTablo) : bos('Henüz satış yok.'),
      s.length > 100 ? el('p', { class: 'yn-ipucu' }, `Son 100 satış gösteriliyor (toplam ${s.length}). Tümü için CSV indirin.`) : null,
      el('div', { class: 'yn-kart-alt' }, dugme('CSV indir', () => csvIndir(`satislar-${new Date().toISOString().slice(0, 10)}.csv`, ['Tarih', 'Paket', 'Platform', 'Ürün', 'Mağaza işlem no', 'Geçerlilik', 'Tahmini TL'], s.map((x) => [tarihSaat(x.created_at), x.paket, x.platform, x.product, x.id, tarihKisa(x.paid_until), listeFiyati(x.paket)])), 'sade', 'asagi')),
    ),
    kart(
      'Esnaf hak edişleri (verilen ücretler)',
      el('div', { class: 'yn-kpi-satir yn-kucuk' }, kpi('Ödenecek', para(toplam(heBekleyen, 'net'))), kpi('Ödenen', para(toplam(heOdenen, 'net'))), kpi('Platform payı', para(toplam(he, 'platform_share'))), kpi('Acente payı', para(toplam(he, 'agency_share')))),
      he.length
        ? el(
            'div',
            { class: 'yn-tablo-kap' },
            el(
              'table',
              { class: 'yn-tablo' },
              el('thead', {}, el('tr', {}, ['Dönem', 'Dükkan', 'İşlem', 'Brüt', 'Komisyon', 'Net (esnafa)', 'Durum'].map((x) => el('th', {}, x)))),
              el('tbody', {}, he.map((x) => el('tr', {}, el('td', {}, x.period), el('td', {}, x.shop_name), el('td', {}, sayiYaz(x.tx_count)), el('td', {}, para(x.gross)), el('td', {}, para(x.commission_total)), el('td', {}, para(x.net)), el('td', {}, x.status === 'odendi' ? rozet(`Ödendi ${tarihKisa(x.paid_at)}`, 'yn-r-iyi') : rozet('Bekliyor', 'yn-r-yeni'))))),
            ),
          )
        : bos('Hak ediş kaydı yok.'),
      el('p', { class: 'yn-ipucu' }, 'Hak ediş ödendi işaretleme uygulamadaki Kontrol Merkezi > Finans\'tan yapılır.'),
      he.length ? el('div', { class: 'yn-kart-alt' }, dugme('CSV indir', () => csvIndir(`hak-edisler.csv`, ['Dönem', 'Dükkan', 'İşlem', 'Brüt', 'Komisyon', 'Platform payı', 'Acente payı', 'Net', 'Durum'], he.map((x) => [x.period, x.shop_name, x.tx_count, x.gross, x.commission_total, x.platform_share, x.agency_share, x.net, x.status])), 'sade', 'asagi')) : null,
    ),
  ];
}

// =====================================================================================
// İLETİŞİM VE BAKIM
// =====================================================================================
export function iletisim(kok: HTMLElement, b: Baglam) {
  const govde = el('div', {}, yukleniyor());
  doldur(kok, bolumBas('Destek, iletişim ve bakım', 'Destek telefon ve e-postaları uygulamada da kullanılır (platform_settings/app). Bakım modu yalnız web sitesini etkiler.'), govde);
  b.veri.ayarlar().then((a) => {
    const g = (k: keyof typeof a, tip = 'text') => {
      const i = el('input', { type: tip, value: String(a[k] ?? '') });
      return i;
    };
    const t1 = g('support_phone_1', 'tel');
    const t2 = g('support_phone_2', 'tel');
    const wa = g('support_whatsapp', 'tel');
    // type=email değil: tarayıcı Türkçe harfli alan adını sessizce "xn--…" biçimine çeviriyordu.
    const e1 = g('support_email_1');
    const e2 = g('support_email_2');
    for (const e of [e1, e2]) { e.inputMode = 'email'; e.autocomplete = 'off'; e.spellcheck = false; }
    const play = el('input', { type: 'url', value: a.store_url_android, placeholder: 'https://play.google.com/store/apps/details?id=…', autocomplete: 'off' });
    const ios = el('input', { type: 'url', value: a.store_url_ios, placeholder: 'https://apps.apple.com/…/id…', autocomplete: 'off' });
    const bakim = el('input', { type: 'checkbox', checked: a.web_bakim, role: 'switch' });
    const sayfaKutulari = BAKIM_SAYFALARI.map((p) => ({ p, k: el('input', { type: 'checkbox', checked: a.web_bakim_sayfalar.includes(p.id) }) }));
    const sayfaListesi = el('fieldset', { class: 'yn-bakim-sayfalar' }, el('legend', {}, 'Ya da yalnız şu sayfaları bakıma al'),
      sayfaKutulari.map(({ p, k }) => el('label', {}, k, el('span', {}, p.ad), el('small', {}, p.yol))));
    const sayfaKilit = () => {
      sayfaListesi.disabled = bakim.checked;
      sayfaListesi.title = bakim.checked ? 'Tüm site bakımdayken sayfa seçimi gerekmez.' : '';
    };
    bakim.onchange = sayfaKilit;
    sayfaKilit();
    const baslik = ucDilAlan('Ekrandaki başlık (boş: "Kısa bir bakımdayız" / tek sayfada "Bu sayfa bakımda")', a.web_bakim_baslik);
    const mesaj = ucDilAlan('Ekrandaki metin (boş: hazır varsayılan metin)', a.web_bakim_mesaj, true);
    const hazir = el('select', { 'aria-label': 'Hazır cümle' }, el('option', { value: '' }, 'Hazır cümle seçin…'),
      BAKIM_HAZIR.map((h, i) => el('option', { value: String(i) }, h.ad)));
    hazir.onchange = () => {
      const h = BAKIM_HAZIR[Number(hazir.value)];
      if (!hazir.value || !h) return;
      baslik.koy(h.baslik);
      mesaj.koy(h.mesaj);
      bildir('Hazır cümle alanlara yazıldı; dilediğiniz gibi değiştirip kaydedin.', 'bilgi');
      hazir.value = '';
    };
    const temizle = dugme('Metni temizle', () => {
      const bosU = { tr: '', en: '', ar: '' };
      baslik.koy(bosU);
      mesaj.koy(bosU);
    }, 'sade');
    const bakimdaki = BAKIM_SAYFALARI.filter((p) => a.web_bakim_sayfalar.includes(p.id));
    const durumYazi = a.web_bakim ? `Tüm site bakımda · ${onceYaz(a.web_bakim_updated_at)}`
      : bakimdaki.length ? `${bakimdaki.length} sayfa bakımda (${bakimdaki.map((p) => p.ad).join(', ')}) · ${onceYaz(a.web_bakim_updated_at)}`
      : 'Kapalı: site herkese açık.';
    doldur(govde, 
      el(
        'div',
        { class: 'yn-iki-sutun' },
        kart(
          'Destek iletişim bilgileri',
          el('div', { class: 'yn-form' }, el('div', { class: 'yn-ikili' }, alan('Telefon 1', t1), alan('Telefon 2', t2)), alan('WhatsApp', wa, 'Uluslararası biçim önerilir: +90 555 …'), el('div', { class: 'yn-ikili' }, alan('E-posta 1', e1), alan('E-posta 2', e2))),
          el('p', { class: 'yn-ipucu' }, `Uygulama hemen görür; sitedeki Destek sayfası Siteyi yayınla ile güncellenir.`),
          el('div', { class: 'yn-kart-alt' }, dugme('Kaydet', async () => {
            for (const e of [e1, e2]) {
              const v = e.value.trim();
              if (!v) continue;
              if (/[^\x21-\x7e]/.test(v)) throw new Error(`E-postada Türkçe harf (ı, ş, ğ, ü, ö, ç, İ) veya boşluk olamaz: ${v}`);
              if (/xn--/i.test(v)) throw new Error(`E-posta "xn--" biçiminde görünüyor, adresi düz yazın: ${v}`);
              if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new Error(`Geçersiz e-posta: ${v}`);
            }
            await b.veri.ayarlarKaydet({ support_phone_1: t1.value.trim(), support_phone_2: t2.value.trim(), support_whatsapp: wa.value.trim(), support_email_1: e1.value.trim(), support_email_2: e2.value.trim() });
            bildir('İletişim bilgileri kaydedildi.');
          }, 'ana')),
        ),
        kart(
          'Uygulama mağaza bağlantıları',
          el('div', { class: 'yn-form' },
            alan('Google Play (Android)', play, 'Uygulamanın Play Store sayfası.'),
            alan('App Store (iOS)', ios, 'Uygulamanın App Store sayfası.')),
          el('p', { class: 'yn-ipucu' }, `Sitedeki "Google Play" / "App Store" düğmeleri Siteyi yayınla'dan sonra bu bağlantılara gider. Boş bırakılan mağaza sitede "Yakında" görünür.`),
          el('div', { class: 'yn-kart-alt' }, dugme('Kaydet', async () => {
            const kontrol = (i: HTMLInputElement, alanAd: string, desen: RegExp) => {
              const v = i.value.trim();
              if (v && !desen.test(v)) throw new Error(`${alanAd} bağlantısı geçersiz: ${v}`);
              return v;
            };
            await b.veri.ayarlarKaydet({
              store_url_android: kontrol(play, 'Google Play', /^https:\/\/play\.google\.com\/\S+$/),
              store_url_ios: kontrol(ios, 'App Store', /^https:\/\/(apps|itunes)\.apple\.com\/\S+$/),
            });
            bildir('Mağaza bağlantıları kaydedildi.');
          }, 'ana')),
        ),
        kart(
          'Bakım modu',
          el('div', { class: `yn-bakim ${a.web_bakim || bakimdaki.length ? 'acik' : ''}` }, el('label', { class: 'yn-anahtar-dugme' }, bakim, el('span', {}, 'Tüm siteyi bakım moduna al')), el('p', {}, durumYazi)),
          sayfaListesi,
          el('div', { class: 'yn-bakim-hazir' }, hazir, temizle),
          baslik.dugum,
          mesaj.dugum,
          el('p', { class: 'yn-ipucu' }, 'Başlık ve metin hem tüm site hem tek sayfa bakımında gösterilir. İngilizce/Arapça boşsa Türkçe metin gösterilir. Kaydedince bakım ekranı ziyaretçilerde en geç 2 dakika içinde açılır/kapanır. Siz panele giriş yaptığınız için siteyi görmeye devam edersiniz; sitenin üstünde kırmızı "bakım modunda" şeridi görünür. Aile Takibi (/t/) ve paneller etkilenmez. Uygulamanın bakım modu ayrıdır (Kontrol Merkezi > Platform Ayarları).'),
          el('div', { class: 'yn-kart-alt' }, dugme('Kaydet', async () => {
            const sayfalar = sayfaKutulari.filter(({ k }) => k.checked).map(({ p }) => p.id);
            const onceki = new Set(a.web_bakim_sayfalar);
            const yeniKapanan = sayfalar.filter((x) => !onceki.has(x));
            if (bakim.checked !== a.web_bakim && !(await onayla(bakim.checked ? 'Tüm site bakım moduna alınacak; ziyaretçiler içeriği göremeyecek. Devam edilsin mi?' : 'Tüm site bakım modu kapatılacak, site yeniden açılacak.', bakim.checked ? 'Bakıma al' : 'Siteyi aç', bakim.checked))) return;
            if (!bakim.checked && yeniKapanan.length && !(await onayla(`${yeniKapanan.length} sayfa bakıma alınacak: ${BAKIM_SAYFALARI.filter((p) => yeniKapanan.includes(p.id)).map((p) => p.ad).join(', ')}. Devam edilsin mi?`, 'Bakıma al', true))) return;
            await b.veri.ayarlarKaydet({ web_bakim: bakim.checked, web_bakim_sayfalar: sayfalar, web_bakim_baslik: baslik.al(), web_bakim_mesaj: mesaj.al() });
            a.web_bakim = bakim.checked;
            // Site bayrağı doğrudan Firestore'dan okur (BakimKontrol.astro): yeniden derleme gerekmez.
            sessionStorage.removeItem('bakim-durum');
            bildir(bakim.checked ? 'Kaydedildi. Site en geç 2 dakika içinde ziyaretçilere bakım ekranı gösterecek.'
              : sayfalar.length ? `Kaydedildi. Seçilen ${sayfalar.length} sayfa en geç 2 dakika içinde bakım ekranı gösterecek.`
              : 'Kaydedildi. Site en geç 2 dakika içinde ziyaretçilere açık olacak.');
            iletisim(kok, b);
          }, 'ana')),
        ),
      ),
    );
  }, (e) => doldur(govde, hataKutu(e, () => iletisim(kok, b))));
  return () => {};
}

// =====================================================================================
// E-POSTA KUYRUĞU
// =====================================================================================
const EPOSTA_DURUM: Record<Eposta['durum'], [string, string]> = {
  bekliyor: ['Kuyrukta', 'yn-r-yeni'],
  gonderiliyor: ['Gönderiliyor', 'yn-r-bilgi'],
  gonderildi: ['Gönderildi', 'yn-r-iyi'],
  hata: ['Gönderilemedi', 'yn-r-kotu'],
};
/** Bu kadar dakikadır "gönderiliyor"da kalan kayıt yarım kalmış sayılır (sekme kapandı vb.). */
const YARIM_DK = 10;
const yarimMi = (e: Eposta) => e.durum === 'gonderiliyor' && !!e.created_at && Date.now() - e.created_at.getTime() > YARIM_DK * 60000;
const yenidenGonderilir = (e: Eposta) => e.durum === 'bekliyor' || e.durum === 'hata' || yarimMi(e);
type EpostaSuz = 'hepsi' | 'gonderildi' | 'bekliyor' | 'hata';
const EPOSTA_SUZ: [EpostaSuz, string][] = [['hepsi', 'Tümü'], ['gonderildi', 'Gönderilen'], ['bekliyor', 'Kuyrukta'], ['hata', 'Gönderilemeyen']];

export function eposta(kok: HTMLElement, b: Baglam, git: Git) {
  let liste: Eposta[] = [];
  let servis: EpostaServisi | null = null;
  let suz: EpostaSuz = 'hepsi';
  let gosterilen = 50;
  const tbody = el('tbody', {}, el('tr', {}, el('td', { colspan: '5' }, yukleniyor())));
  const servisKutu = el('div', {}, iskelet(1));
  const ara = el('input', { type: 'search', class: 'yn-ara', placeholder: 'Alıcı, e-posta, konu, gönderen…', 'aria-label': 'E-posta geçmişinde ara' });
  const sekmeler = el('div', { class: 'yn-sekmeler', role: 'group', 'aria-label': 'Durum süzgeci' });
  const toplu = el('div', { class: 'yn-arac' });
  const dahaFazla = el('div', {});

  const yeniden = async (idler: string[], dugmeMetni?: HTMLButtonElement) => {
    if (dugmeMetni) dugmeMetni.disabled = true;
    try {
      const r = await b.veri.epostaYenidenGonder(idler, (i, n) => dugmeMetni && (dugmeMetni.textContent = `Gönderiliyor… ${i}/${n}`));
      if (b.veri.sunucuPostasi) bildir(`${r.kuyrukta} e-posta yeniden kuyruğa alındı; sunucu birkaç dakika içinde gönderir.${r.hata ? ` ${r.hata} kayıt alınamadı: ${r.ilkHata}` : ''}`, r.hata ? 'hata' : 'bilgi');
      else if (!r.hata && !r.ilkHata) bildir(`${r.gonderildi} e-posta gönderildi.`);
      else bildir(`${r.gonderildi} gönderildi${r.hata ? `, ${r.hata} gönderilemedi` : ''}${r.kuyrukta ? `, ${r.kuyrukta} kuyrukta kaldı` : ''}. ${r.ilkHata}`, 'hata');
    } finally {
      if (dugmeMetni) dugmeMetni.disabled = false;
      cizTablo();
    }
  };

  const servisCiz = () => {
    // API modu: e-postayı sunucu gönderir (kuyruk + SMTP); EmailJS bağlantısı yok.
    if (b.veri.sunucuPostasi) {
      doldur(servisKutu, kart(null, el('div', { class: 'yn-alici' }, ikon('onay', 18), el('div', { style: { flex: '1' } }, el('strong', {}, 'E-postalar sunucudan gönderilir'), el('div', { class: 'yn-alt-metin' }, 'Kuyruğa alınan e-postaları sunucu birkaç dakika içinde gönderir; durum aşağıdaki geçmişte güncellenir.')))));
      return;
    }
    const bagli = epostaServisiHazir(servis);
    doldur(
      servisKutu,
      kart(
        null,
        el(
          'div',
          { class: 'yn-alici' },
          ikon(bagli ? 'onay' : 'posta', 18),
          el(
            'div',
            { style: { flex: '1' } },
            el('strong', {}, bagli ? 'E-posta servisi bağlı (EmailJS)' : 'E-posta servisi bağlı değil'),
            el(
              'div',
              { class: 'yn-alt-metin' },
              bagli
                ? `Gönderen: ${servis!.gonderen_ad || 'Rıhven'}${servis!.yanit_adresi ? ` <${servis!.yanit_adresi}>` : ''} · Son değişiklik: ${servis!.updated_by_ad || '—'}${servis!.updated_at ? `, ${tarihSaat(servis!.updated_at)}` : ''}`
                : b.superMi
                  ? 'Alan adınızı alıp destek e-postasını oluşturunca "Servisi bağla" ile bilgileri girin. O zamana kadar e-postalar kuyrukta bekler.'
                  : 'Süper admin servisi bağlayana kadar e-postalar kuyrukta bekler.',
            ),
          ),
          b.superMi ? dugme(bagli ? 'Bağlantı ayarları' : 'Servisi bağla', () => servisPenceresi(b, servis, (s) => ((servis = s), servisCiz(), cizTablo())), bagli ? 'sade' : 'ana', 'anahtar') : null,
        ),
      ),
    );
  };

  const sayac = (k: EpostaSuz) => (k === 'hepsi' ? liste.length : liste.filter((e) => (k === 'hata' ? e.durum === 'hata' || yarimMi(e) : e.durum === k)).length);
  const suzulmus = () => {
    const q = ara.value.trim().toLocaleLowerCase('tr');
    return liste.filter(
      (e) =>
        (suz === 'hepsi' || (suz === 'hata' ? e.durum === 'hata' || yarimMi(e) : e.durum === suz)) &&
        (!q || [e.kime_ad, e.kime, e.konu, e.olusturan_ad].join(' ').toLocaleLowerCase('tr').includes(q)),
    );
  };
  const ayrinti = (e: Eposta) => {
    const dugmeler: Parameters<typeof pencere>[2] = [];
    if (e.lead_id) dugmeler.push({ metin: 'Başvuruya git', tik: () => git('basvurular', `kayit/${e.lead_id}`) });
    dugmeler.push({ metin: 'Bu kişiye yeni e-posta', tik: () => void setTimeout(() => epostaPenceresi(b, [b.leads.find((l) => l.id === e.lead_id) ?? kisiKaydi({ ad: e.kime_ad, eposta: e.kime })]), 0) });
    if (b.veri.sunucuPostasi && (e.durum === 'hata' || yarimMi(e))) dugmeler.push({ metin: 'Yeniden kuyruğa al', tur: 'ana', tik: () => yeniden([e.id]) });
    else if (yenidenGonderilir(e) && epostaServisiHazir(servis)) dugmeler.push({ metin: e.durum === 'bekliyor' ? 'Şimdi gönder' : 'Yeniden gönder', tur: 'ana', tik: () => yeniden([e.id]) });
    else dugmeler.push({ metin: 'Kapat', tur: 'ana' });
    const onceki = liste.filter((x) => x.kime.toLowerCase() === e.kime.toLowerCase() && x.id !== e.id).length;
    pencere(
      e.konu,
      el(
        'div',
        { class: 'yn-form' },
        el('div', { class: 'yn-alici' }, ikon('kullanici', 16), el('bdi', {}, `${e.kime_ad} <${e.kime}>`), rozet(...(EPOSTA_DURUM[e.durum] ?? [e.durum, '']))),
        el(
          'p',
          { class: 'yn-alt-metin' },
          `Oluşturan: ${e.olusturan_ad || '—'} · ${tarihSaat(e.created_at)}`,
          e.gonderildi_at ? ` · Gönderildi: ${tarihSaat(e.gonderildi_at)}` : '',
          onceki ? ` · Bu kişiye ${onceki} e-posta daha gönderilmiş` : '',
        ),
        e.hata || yarimMi(e) ? el('p', { class: 'yn-uyari' }, e.hata || 'Gönderim yarım kalmış görünüyor.') : null,
        el('pre', { class: 'yn-eposta-govde', dir: 'auto' }, e.govde),
      ),
      dugmeler,
      true,
    );
  };
  const cizTablo = () => {
    doldur(sekmeler, ...EPOSTA_SUZ.map(([k, ad]) => el('button', { type: 'button', class: suz === k ? 'secili' : '', 'aria-pressed': String(suz === k), onclick: () => ((suz = k), (gosterilen = 50), cizTablo()) }, ad, ' ', el('span', { class: 'yn-sayac' }, String(sayac(k))))));
    const bagli = epostaServisiHazir(servis);
    const bekleyen = liste.filter((e) => e.durum === 'bekliyor');
    const hatali = liste.filter((e) => e.durum === 'hata' || yarimMi(e));
    doldur(
      toplu,
      bagli && bekleyen.length ? dugme(`Kuyruktakileri gönder (${bekleyen.length})`, (d) => yeniden(bekleyen.map((e) => e.id), d), 'ana', 'posta') : null,
      (bagli || b.veri.sunucuPostasi) && hatali.length ? dugme(`Gönderilemeyenleri yeniden dene (${hatali.length})`, (d) => yeniden(hatali.map((e) => e.id), d), 'sade', 'yenile') : null,
    );
    const l = suzulmus();
    doldur(
      tbody,
      ...(l.length
        ? l.slice(0, gosterilen).map((e) =>
            el(
              'tr',
              { tabindex: '0', onclick: () => ayrinti(e), onkeydown: (ev: KeyboardEvent) => ev.key === 'Enter' && ayrinti(e) },
              el('td', {}, el('div', { class: 'yn-ad' }, el('bdi', {}, e.kime_ad || e.kime)), el('div', { class: 'yn-alt', dir: 'ltr' }, e.kime)),
              el('td', {}, el('div', {}, e.konu), e.hata ? el('div', { class: 'yn-alt yn-kisalt', title: e.hata }, e.hata) : null),
              el('td', {}, rozet(...(yarimMi(e) ? ['Yarım kaldı', 'yn-r-kotu'] as [string, string] : EPOSTA_DURUM[e.durum] ?? [e.durum, '']))),
              el('td', { class: 'yn-alt-metin' }, e.olusturan_ad),
              el('td', { class: 'yn-alt-metin', title: tarihSaat(e.gonderildi_at ?? e.created_at) }, onceYaz(e.gonderildi_at ?? e.created_at)),
            ),
          )
        : [el('tr', {}, el('td', { colspan: '5' }, bos(liste.length ? 'Aramaya uyan e-posta yok.' : 'Henüz e-posta gönderilmedi.')))]),
    );
    doldur(dahaFazla, l.length > gosterilen ? dugme(`Daha fazla göster (${l.length - gosterilen})`, () => ((gosterilen += 50), cizTablo()), 'sade') : null);
  };
  ara.oninput = () => ((gosterilen = 50), cizTablo());

  doldur(
    kok,
    bolumBas('E-posta', 'Hazır şablonlarla kişilere e-posta gönderin; gönderilen her e-posta aşağıdaki geçmişte kalır.', dugme('Yeni e-posta', () => kisiSecPenceresi(b), 'ana', 'arti')),
    servisKutu,
    kart(
      'Geçmiş',
      el('div', { class: 'yn-suzgec' }, ara, toplu),
      sekmeler,
      el('div', { class: 'yn-tablo-kap' }, el('table', { class: 'yn-tablo yn-tiklanir' }, el('thead', {}, el('tr', {}, ['Alıcı', 'Konu', 'Durum', 'Gönderen', 'Zaman'].map((x) => el('th', {}, x)))), tbody)),
      dahaFazla,
      el('div', { class: 'yn-arac', style: { marginTop: '8px' } }, dugme('CSV indir', () => csvIndir(`eposta-gecmisi-${new Date().toISOString().slice(0, 10)}.csv`, ['Zaman', 'Alıcı', 'E-posta', 'Konu', 'Durum', 'Hata', 'Oluşturan'], suzulmus().map((e) => [tarihSaat(e.gonderildi_at ?? e.created_at), e.kime_ad, e.kime, e.konu, EPOSTA_DURUM[e.durum]?.[0] ?? e.durum, e.hata, e.olusturan_ad])), 'sade', 'dosya')),
    ),
  );
  servisCiz();
  b.veri.epostaServisi().then(
    (s) => ((servis = s), servisCiz(), cizTablo()),
    (e) => doldur(servisKutu, hataKutu(e)),
  );
  return b.veri.epostalariDinle(
    (l) => ((liste = l), cizTablo()),
    (e) => doldur(tbody, el('tr', {}, el('td', { colspan: '5' }, hataKutu(e, () => kok.isConnected && location.reload())))),
  );
}

/** Alıcı seçimi: başvurulardan ve acentelerden ara, birden çok kişi seç ya da adresi elle yaz. */
function kisiSecPenceresi(b: Baglam) {
  type Aday = { anahtar: string; kayit: Lead; alt: string };
  const secili = new Map<string, Aday>();
  let acenteler: Aday[] = [];
  const adaylar = (): Aday[] => {
    const gorulen = new Set<string>();
    const out: Aday[] = [];
    const ekle = (a: Aday) => {
      if (!a.kayit.eposta || gorulen.has(a.anahtar)) return;
      gorulen.add(a.anahtar);
      out.push(a);
    };
    for (const l of b.leads) ekle({ anahtar: l.eposta.toLowerCase(), kayit: l, alt: `${LEAD_TUR_KISA[l.tur]} başvurusu${l.firma ? ` · ${l.firma}` : ''}` });
    acenteler.forEach(ekle);
    return out;
  };
  const ara = el('input', { type: 'search', class: 'yn-ara', placeholder: 'Ad, e-posta ya da firma yazın…', 'aria-label': 'Kişi ara' });
  const sonuc = el('div', { class: 'yn-secim-liste' });
  const secimler = el('div', { class: 'yn-arac' });
  const kime = el('input', { type: 'text', inputmode: 'email', autocomplete: 'off', spellcheck: false, placeholder: 'ornek@alanadi.com', dir: 'ltr' });
  const ad = el('input', { type: 'text', maxlength: '120', placeholder: 'Alıcının adı' });
  const ciz = () => {
    const q = ara.value.trim().toLocaleLowerCase('tr');
    const l = adaylar().filter((a) => !q || [a.kayit.ad, a.kayit.eposta, a.kayit.firma, a.alt].join(' ').toLocaleLowerCase('tr').includes(q)).slice(0, 30);
    doldur(
      sonuc,
      ...(l.length
        ? l.map((a) => {
            const kutu = el('input', { type: 'checkbox', checked: secili.has(a.anahtar) });
            kutu.onchange = () => (kutu.checked ? secili.set(a.anahtar, a) : secili.delete(a.anahtar), cizSecim());
            return el('label', { class: 'yn-secim' }, kutu, el('span', {}, el('bdi', {}, a.kayit.ad || a.kayit.eposta)), el('small', { dir: 'ltr' }, a.kayit.eposta), el('small', {}, a.alt));
          })
        : [bos(q ? 'Eşleşen kişi yok; adresi aşağıya elle yazabilirsiniz.' : 'Kayıtlı kişi yok.')]),
    );
  };
  const cizSecim = () =>
    doldur(secimler, ...[...secili.values()].map((a) => el('button', { type: 'button', class: 'yn-dugme yn-sade', title: 'Seçimden çıkar', onclick: () => (secili.delete(a.anahtar), cizSecim(), ciz()) }, el('bdi', {}, a.kayit.ad || a.kayit.eposta), ' ×')));
  ara.oninput = ciz;
  const kapatAcente = b.veri.uygulama.acenteleriDinle(
    (l) => {
      acenteler = l.filter((a) => !a.demo && a.email).map((a) => ({ anahtar: a.email.toLowerCase(), kayit: kisiKaydi({ ad: a.name, eposta: a.email, firma: a.name, tur: 'acente' }), alt: 'Acente' }));
      ciz();
    },
    () => {}, // acente okunamazsa yalnız başvurular listelenir
  );
  ciz();
  pencere(
    'Yeni e-posta: alıcı seçin',
    el(
      'div',
      { class: 'yn-form' },
      alan('Kişi ara', ara, 'Başvurulardan ve acentelerden. Birden çok kişi seçebilirsiniz; her birine ayrı e-posta gider.'),
      sonuc,
      secimler,
      el('p', { class: 'yn-ipucu' }, 'Listede yoksa elle yazın:'),
      el('div', { class: 'yn-ikili' }, alan('E-posta', kime), alan('Ad', ad)),
    ),
    [
      { metin: 'Vazgeç' },
      {
        metin: 'Devam',
        tur: 'ana',
        tik: () => {
          const liste = [...secili.values()].map((a) => a.kayit);
          const k = kime.value.trim();
          if (k) {
            if (!GECERLI_EPOSTA.test(k) || /[^\x21-\x7e]/.test(k)) throw new Error('Elle yazılan e-posta geçersiz (Türkçe harf ve boşluk olamaz).');
            if (!liste.some((l) => l.eposta.toLowerCase() === k.toLowerCase())) liste.push(b.leads.find((l) => l.eposta.toLowerCase() === k.toLowerCase()) ?? kisiKaydi({ ad: ad.value.trim(), eposta: k }));
          }
          if (!liste.length) throw new Error('Listeden kişi seçin ya da e-posta adresini yazın.');
          setTimeout(() => epostaPenceresi(b, liste), 0);
        },
      },
    ],
    true,
    kapatAcente,
  );
}

/** Süper admin: EmailJS bağlantı bilgileri (platform_settings/eposta). SMTP şifresi buraya değil EmailJS'e girilir. */
function servisPenceresi(b: Baglam, s0: EpostaServisi | null, kaydedildi: (s: EpostaServisi) => void) {
  const g = (deger = '', o: Record<string, string> = {}) => {
    const i = el('input', { type: 'text', value: deger, autocomplete: 'off', spellcheck: false, dir: 'ltr', ...o });
    return i;
  };
  const service = g(s0?.service_id, { placeholder: 'service_xxxxxxx', maxlength: '100' });
  const template = g(s0?.template_id, { placeholder: 'template_xxxxxxx', maxlength: '100' });
  const publicKey = g(s0?.public_key, { placeholder: 'Account > General > Public Key', maxlength: '100' });
  const privateKey = g(s0?.access_token, { type: 'password', placeholder: 'Account > Security > Private Key', maxlength: '200' });
  const gonderen = el('input', { type: 'text', value: s0?.gonderen_ad || 'Rıhven Destek', maxlength: '120' });
  const yanit = g(s0?.yanit_adresi, { placeholder: 'destek@alanadiniz.com', inputmode: 'email', maxlength: '254' });
  const deneme = g('', { placeholder: 'Deneme e-postasının gideceği adres', inputmode: 'email' });
  const oku = () => ({ service_id: service.value.trim(), template_id: template.value.trim(), public_key: publicKey.value.trim(), access_token: privateKey.value.trim(), gonderen_ad: gonderen.value.trim(), yanit_adresi: yanit.value.trim() });
  const denetle = () => {
    const v = oku();
    if (!v.service_id || !v.template_id || !v.public_key) throw new Error('Service ID, Template ID ve Public Key zorunlu.');
    if (v.yanit_adresi && (!GECERLI_EPOSTA.test(v.yanit_adresi) || /[^\x21-\x7e]/.test(v.yanit_adresi))) throw new Error('Yanıt adresi geçersiz (Türkçe harf ve boşluk olamaz).');
    return v;
  };
  const adim = (...m: (string | Node)[]) => el('li', {}, ...m);
  const kod = (t: string) => el('code', { dir: 'ltr' }, t);
  pencere(
    'E-posta servisi bağlantısı',
    el(
      'div',
      { class: 'yn-form' },
      el(
        'details',
        { open: !epostaServisiHazir(s0) },
        el('summary', {}, el('strong', {}, 'Kurulum adımları (bir kez yapılır)')),
        el(
          'ol',
          { class: 'yn-alt-metin', style: { paddingInlineStart: '20px', lineHeight: '1.7' } },
          adim('Alan adınızda destek e-postasını oluşturun (ör. ', kod('destek@alanadiniz.com'), '; Plesk > Posta).'),
          adim('emailjs.com\'da ücretsiz hesap açın. Email Services > Add New Service > "SMTP server" seçip destek e-postasının sunucu, kullanıcı ve şifresini girin. Şifre yalnız EmailJS\'te kalır; buraya yazılmaz.'),
          adim('Email Templates > Create New Template: To Email ', kod('{{kime}}'), ', Subject ', kod('{{konu}}'), ', From Name ', kod('{{gonderen_ad}}'), ', Reply To ', kod('{{yanit_adresi}}'), ', içerik (Content) yalnız ', kod('{{{govde_html}}}'), ' (üç süslü parantez).'),
          adim('Account > Security: "Use Private Key" ve "Allowed domains" (yalnız panel adresi) açın.'),
          adim('Aşağıya Service ID, Template ID, Public Key ve Private Key\'i girip "Deneme gönder" ile sınayın, sonra kaydedin.'),
        ),
      ),
      el('div', { class: 'yn-ikili' }, alan('Service ID', service), alan('Template ID', template)),
      el('div', { class: 'yn-ikili' }, alan('Public Key', publicKey), alan('Private Key (önerilir)', privateKey, 'Yalnız panel personeli okuyabilir.')),
      el('div', { class: 'yn-ikili' }, alan('Gönderen adı', gonderen), alan('Yanıt adresi (destek e-postası)', yanit)),
      el('div', { class: 'yn-ikili' }, alan('Deneme adresi', deneme), el('div', { class: 'yn-alan', style: { alignSelf: 'end' } }, dugme('Deneme gönder', async (d) => {
        d.disabled = true;
        try {
          const v = denetle();
          const k = deneme.value.trim() || v.yanit_adresi;
          if (!GECERLI_EPOSTA.test(k)) throw new Error('Deneme için geçerli bir adres yazın.');
          await b.veri.epostaDene(v, k);
          bildir(`Deneme e-postası gönderildi: ${k}. Gelen kutusunu (ve gereksiz klasörünü) kontrol edin.`);
        } catch (e) {
          hataGoster(e);
        } finally {
          d.disabled = false;
        }
      }, 'sade', 'posta'))),
      el('p', { class: 'yn-ipucu' }, 'EmailJS ücretsiz planı ayda 200 e-posta gönderir; daha fazlası için EmailJS planını yükseltin. Bağlantıyı kaldırmak için alanları boşaltıp kaydedin.'),
    ),
    [
      { metin: 'Vazgeç' },
      {
        metin: 'Kaydet',
        tur: 'ana',
        tik: async () => {
          const v = oku();
          const bosalt = !v.service_id && !v.template_id && !v.public_key && !v.access_token;
          if (!bosalt) denetle();
          else if (!(await onayla('E-posta servisi bağlantısı kaldırılsın mı? E-postalar yeniden kuyrukta bekler.', 'Kaldır', true))) return false;
          await b.veri.epostaServisiKaydet(v);
          bildir(bosalt ? 'E-posta servisi bağlantısı kaldırıldı.' : 'E-posta servisi kaydedildi.');
          kaydedildi({ ...v, saglayici: 'emailjs', updated_at: new Date(), updated_by_ad: b.ben.ad });
        },
      },
    ],
    true,
  );
}

// =====================================================================================
// YAYIN
// =====================================================================================
export function yayin(kok: HTMLElement, b: Baglam) {
  const govde = el('div', {}, yukleniyor());
  doldur(kok, bolumBas('Yayın', `Panelde kaydedilen metin, paket, destek bilgileri ve gezilecek yerler siteye bu sayfadan yayınlanınca geçer (GitHub'ın kendiliğinden yayını düzenli çalışmıyor, ona güvenmeyin). Yayın 1–3 dakika sürer. Bakım modu yayın beklemeden, en geç 2 dakikada geçerli olur.`), govde);
  const ciz = async () => {
    const y = await b.veri.yayinDurumu();
    const bekleyen = yayinBekliyor(y);
    const not = el('input', { type: 'text', maxlength: '1000', placeholder: 'Ne değişti? (isteğe bağlı)' });
    doldur(govde,
      el(
        'div',
        { class: 'yn-iki-sutun' },
        kart(
          'Durum',
          el(
            'ul',
            { class: 'yn-durum-liste' },
            el('li', {}, bekleyen ? rozet('Yayın bekliyor', 'yn-r-yeni') : rozet('Güncel', 'yn-r-iyi'), el('span', {}, bekleyen ? 'Kaydedilen değişiklik henüz sitede değil: sağdaki düğmeyle yayınlayın.' : 'Sitedeki içerik paneldekiyle aynı.')),
            el('li', {}, el('span', { class: 'yn-alt-metin' }, 'Panelde son değişiklik'), el('span', {}, tarihSaat(y.son_icerik_at))),
            el('li', {}, el('span', { class: 'yn-alt-metin' }, 'Sitenin son yayını'), el('span', {}, y.yayinlandi_at ? `${tarihSaat(y.yayinlandi_at)} (${onceYaz(y.yayinlandi_at)})` : '—')),
            y.istendi_at ? el('li', {}, el('span', { class: 'yn-alt-metin' }, 'Son elle yayın isteği'), el('span', {}, `${tarihSaat(y.istendi_at)} · ${y.istendi_by_ad}`)) : null,
          ),
          el('div', { class: 'yn-kart-alt' }, dugme('Durumu yenile', () => ciz(), 'sade', 'yenile')),
        ),
        kart(
          'Beklemeden yayınla',
          SUNUCU_UCLARI ? el('div', { class: 'yn-form' }, alan('Not', not)) : el('p', { class: 'yn-alt-metin' }, `Aşağıdaki düğme GitHub'ı açar (GitHub hesabınızla giriş yapmış olmalısınız). Açılan sayfada sağdaki "Run workflow" düğmesine, sonra yeşil "Run workflow"a basın. Site 1–3 dakikada güncellenir; bekleyen yapay zekâ istekleri de bu sırada işlenir.`),
          el('div', { class: 'yn-kart-alt' },
            SUNUCU_UCLARI
              ? dugme('Yayınla', async () => {
                  await b.veri.yayinIste(not.value.trim());
                  bildir('Derleme başlatıldı; site birkaç dakika içinde güncellenir.');
                  await ciz();
                }, 'ana', 'yayin')
              : el('a', { href: YAYIN_ELLE_URL, target: '_blank', rel: 'noopener', class: 'yn-dugme yn-ana' }, ikon('disari', 18), 'GitHub\'da hemen yayınla'),
          ),
        ),
      ),
    );
  };
  const dene = (): Promise<unknown> => ciz().catch((e) => doldur(govde, hataKutu(e, () => (doldur(govde, iskelet(3)), dene()))));
  void dene();
  return () => {};
}
