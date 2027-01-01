// Başvurular: acente demo talepleri, esnaf, rehber, destek, Full Umre, web hesap silme (leads koleksiyonu).
import type { Baglam } from './baglam';
import { DURUM_AD, DURUMLAR, LEAD_TUR_AD, LEAD_TUR_KISA, epostaServisiHazir, type Lead, type LeadDurum, type LeadTur } from './tipler';
import { SABLONLAR, SABLON_GRUPLARI, bosAlanlar, type Sablon } from './eposta-sablonlari';
import { alan, bildir, bos, boyutla, csvIndir, doldur, dugme, el, hataGoster, hataKutu, iskelet, ikon, kimlik, odakTuzagi, onayla, onceYaz, pencere, rozet, tarihSaat } from '../panel-ortak/ui';

export const DURUM_SINIF: Record<LeadDurum, string> = {
  yeni: 'yn-r-yeni',
  inceleniyor: 'yn-r-bilgi',
  iletisimde: 'yn-r-ilet',
  olumlu: 'yn-r-iyi',
  olumsuz: 'yn-r-kotu',
  kapandi: 'yn-r-sonuk',
};
const ALAN_AD: Record<string, string> = {
  yillikHaci: 'Yıllık hacı sayısı',
  isletmeTuru: 'İşletme türü',
  bolge: 'Bölge',
  diller: 'Diller',
  konu: 'Konu',
  kisi: 'Kişi sayısı',
  ay: 'Tercih edilen ay',
};
const DIL_AD = { tr: 'Türkçe', en: 'İngilizce', ar: 'Arapça' };

// ---------- e-posta gönderme penceresi (şablonlar: eposta-sablonlari.ts) ----------
// Değiştirme işlevle yapılır: addaki $& / $$ gibi diziler özel anlam taşımasın.
const yerTut = (s: string, l: Lead) => s.replace(/\{ad\}/g, () => l.ad.split(' ')[0] || l.ad).replace(/\{firma\}/g, () => l.firma || (l.dil === 'tr' ? 'işletmeniz' : 'your company'));
export const GECERLI_EPOSTA = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Panelde e-posta yalnız bir kişi/kayıt için açılırken kullanılan boş başvuru kaydı. */
export const kisiKaydi = (o: { ad: string; eposta: string; firma?: string; tur?: LeadTur; dil?: Lead['dil'] }): Lead => ({
  id: '', tur: o.tur ?? 'destek', durum: 'yeni', ad: o.ad || o.eposta, eposta: o.eposta, telefon: '', firma: o.firma ?? '', sehir: '', mesaj: '',
  alanlar: {}, dil: o.dil ?? 'tr', okundu: true, atanan_uid: '', atanan_ad: '', son_islem: '', created_at: null, updated_at: null,
});

/** Tek ya da çok alıcıya e-posta: servis bağlıysa hemen gönderir, değilse kuyruğa alır. Her gönderim E-posta > Geçmiş'te kalır. */
export function epostaPenceresi(b: Baglam, leads: Lead[], bitince?: () => void) {
  const alicilar = leads.filter((l) => GECERLI_EPOSTA.test(l.eposta));
  if (!alicilar.length) return bildir('Seçilenlerde geçerli e-posta adresi yok.', 'hata');
  b.veri.epostaServisi().catch(() => null).then((servis) => epostaPenceresiAc(b, leads, alicilar, epostaServisiHazir(servis), bitince));
}

function epostaPenceresiAc(b: Baglam, leads: Lead[], alicilar: Lead[], bagli: boolean, bitince?: () => void) {
  const turler = new Set(alicilar.filter((l) => l.id).map((l) => l.tur));
  const onerilen = SABLONLAR.filter((s) => s.onerilen?.some((t) => turler.has(t)));
  const secenek = (s: Sablon) => el('option', { value: s.id }, s.ad);
  const sablonSec = el(
    'select',
    {},
    onerilen.length ? el('optgroup', { label: 'Önerilen' }, onerilen.map(secenek)) : null,
    SABLON_GRUPLARI.map((g) => el('optgroup', { label: g }, SABLONLAR.filter((s) => s.grup === g).map(secenek))),
  );
  sablonSec.value = onerilen[0]?.id ?? 'talep-alindi';
  const ornek = alicilar[0];
  const dilSec = el('select', {}, el('option', { value: 'tr' }, 'Türkçe'), el('option', { value: 'en' }, 'English'));
  dilSec.value = ornek.dil !== 'tr' ? 'en' : 'tr';
  const konu = el('input', { type: 'text', maxlength: '200' });
  const govde = el('textarea', { rows: '12', maxlength: '20000' });
  const uyari = el('p', { class: 'yn-uyari', hidden: true });
  const bosGoster = () => {
    const eksik = bosAlanlar(`${konu.value}\n${govde.value}`);
    uyari.hidden = !eksik.length;
    uyari.textContent = eksik.length ? `Doldurmanız gereken alanlar: ${eksik.join(', ')}` : '';
  };
  const uygula = () => {
    const s = SABLONLAR.find((x) => x.id === sablonSec.value) ?? SABLONLAR[0];
    [konu.value, govde.value] = s[dilSec.value as 'tr' | 'en'];
    boyutla(govde);
    bosGoster();
  };
  sablonSec.onchange = uygula;
  dilSec.onchange = uygula;
  const durum = el('p', { class: 'yn-ipucu', 'aria-live': 'polite' });
  const icerik = el(
    'div',
    { class: 'yn-form' },
    el('div', { class: 'yn-alici' }, ikon('kullanici', 16), alicilar.length === 1 ? el('bdi', {}, `${ornek.ad} <${ornek.eposta}>`) : `${alicilar.length} alıcı (her birine ayrı e-posta, {ad} ve {firma} kişiye göre dolar)`),
    leads.length > alicilar.length ? el('p', { class: 'yn-uyari' }, `${leads.length - alicilar.length} kayıtta geçerli e-posta yok, atlandı.`) : null,
    el('div', { class: 'yn-ikili' }, alan('Hazır şablon', sablonSec), alan('Dil', dilSec)),
    alan('Konu', konu),
    alan('İleti', govde, '{ad} alıcının adına, {firma} firma adına dönüşür. Köşeli parantezli yerleri ([tarih] gibi) doldurun.'),
    uyari,
    bagli
      ? el('p', { class: 'yn-ipucu' }, 'E-posta servisi bağlı: "Gönder" dediğinizde e-posta hemen gider ve E-posta > Geçmiş\'e kaydedilir.')
      : el('p', { class: 'yn-uyari' }, 'E-posta servisi henüz bağlı değil: e-posta kuyruğa alınır, servis bağlanınca E-posta > "Kuyruktakileri gönder" ile gider.'),
    durum,
  );
  uygula();
  govde.oninput = () => (boyutla(govde), bosGoster());
  konu.oninput = bosGoster;
  const tekSatir = (x: string) => x.replace(/[\r\n\u2028\u2029]+/g, ' ').trim();
  const kisisel = (l: Lead) => ({ kime: tekSatir(l.eposta), kime_ad: tekSatir(l.ad), konu: tekSatir(yerTut(konu.value.trim(), l)), govde: yerTut(govde.value, l), lead_id: l.id });
  const dugmeler: Parameters<typeof pencere>[2] = [{ metin: 'Vazgeç' }];
  if (!bagli && alicilar.length === 1) {
    dugmeler.push({
      metin: 'E-posta uygulamasında aç',
      tik: async () => {
        const e = kisisel(ornek);
        if (!e.konu) throw new Error('Konu boş olamaz');
        location.href = `mailto:${encodeURIComponent(e.kime)}?subject=${encodeURIComponent(e.konu)}&body=${encodeURIComponent(e.govde)}`;
        if (ornek.id) await b.veri.leadGuncelle(ornek.id, ornek.durum === 'yeni' ? { durum: 'iletisimde', okundu: true } : {}, { tip: 'eposta', metin: `E-posta uygulamasıyla yazıldı: ${e.konu}` });
        bitince?.();
      },
    });
  }
  const n = alicilar.length;
  dugmeler.push({
    metin: bagli ? (n === 1 ? 'Gönder' : `${n} kişiye gönder`) : n === 1 ? 'Kuyruğa al' : `${n} e-postayı kuyruğa al`,
    tur: 'ana',
    tik: async () => {
      if (!konu.value.trim() || !govde.value.trim()) throw new Error('Konu ve ileti boş olamaz');
      const bos = bosAlanlar(`${konu.value}\n${govde.value}`);
      if (bos.length && !(await onayla(`Doldurulmamış alanlar var: ${bos.join(', ')}. Yine de gönderilsin mi?`, 'Yine de gönder'))) return false;
      if (n > 1 && !(await onayla(`${n} kişiye ayrı ayrı e-posta ${bagli ? 'gönderilecek' : 'kuyruğa alınacak'}. Devam edilsin mi?`, bagli ? 'Gönder' : 'Kuyruğa al'))) return false;
      durum.textContent = bagli ? `Gönderiliyor… 0/${n}` : 'Kuyruğa alınıyor…';
      const r = await b.veri.epostaGonder(alicilar.map(kisisel), (i, t) => (durum.textContent = `Gönderiliyor… ${i}/${t}`));
      if (r.kuyrukta && r.ilkHata) bildir(`${r.gonderildi} gönderildi, ${r.kuyrukta} kuyrukta kaldı${r.hata ? `, ${r.hata} gönderilemedi` : ''}. ${r.ilkHata}`, 'hata');
      else if (r.kuyrukta) bildir(b.veri.sunucuPostasi ? `${r.kuyrukta} e-posta kuyruğa alındı; sunucu birkaç dakika içinde gönderir.` : `${r.kuyrukta} e-posta kuyruğa alındı. Servis bağlanınca gönderilir.`, 'bilgi');
      else if (!r.hata) bildir(n === 1 ? `E-posta gönderildi: ${ornek.eposta}` : `${r.gonderildi} e-posta gönderildi.`);
      else bildir(`${r.gonderildi} gönderildi, ${r.hata} gönderilemedi. ${r.ilkHata} (E-posta > Geçmiş'ten yeniden deneyebilirsiniz.)`, 'hata');
      bitince?.();
    },
  });
  pencere(n === 1 ? 'E-posta gönder' : 'Toplu e-posta', icerik, dugmeler, true);
}


/** Üzerime al: kaydı oturumdaki personele ata (genel bakış kuyruğu da kullanır). */
export const uzerimeAl = (b: Baglam, l: Lead) =>
  b.veri.leadGuncelle(l.id, { atanan_uid: b.ben.uid, atanan_ad: b.ben.ad, ...(l.durum === 'yeni' ? { durum: 'inceleniyor' as const } : {}), okundu: true }, { tip: 'not', metin: 'Başvuruyu üzerine aldı' });

const ACIK = (l: Lead) => !['olumsuz', 'kapandi'].includes(l.durum);
const SAYFA = 25;
type Siralama = 'gelis' | 'ad' | 'tur' | 'durum';
type DurumSuz = LeadDurum | 'acik' | 'hepsi';

// ---------- ayrıntı paneli (geniş ekranda sabit sağ sütun, dar ekranda katman) ----------
function ayrintiPaneli(b: Baglam, l: Lead, ops: { kapat: () => void; onceki?: () => void; sonraki?: () => void; notAlan: HTMLTextAreaElement }) {
  const baslikId = kimlik('yn-basvuru');
  const zaman = el('ol', { class: 'yn-zaman' }, el('li', {}, iskelet(2)));
  b.veri.olaylar(l.id).then(
    (o) =>
      doldur(zaman,
        ...(o.length
          ? o.map((x) => el('li', { class: `yn-olay-${x.tip}` }, el('div', { class: 'yn-olay-bas' }, el('strong', {}, x.yazan_ad || 'Sistem'), el('span', {}, onceYaz(x.zaman))), el('p', { dir: 'auto' }, x.metin)))
          : [el('li', {}, 'Henüz kayıt yok.')]),
      ),
    (e) => doldur(zaman, el('li', {}, hataKutu(e))),
  );
  const bilgi = el(
    'dl',
    { class: 'yn-dl' },
    [
      ['E-posta', l.eposta ? el('a', { href: `mailto:${encodeURIComponent(l.eposta)}`, dir: 'ltr' }, l.eposta) : '—'],
      ['Telefon', l.telefon ? el('a', { href: `tel:${l.telefon.replace(/[^\d+]/g, '')}`, dir: 'ltr' }, l.telefon) : '—'],
      l.firma ? ['Firma / işletme', el('bdi', {}, l.firma)] : null,
      l.sehir ? ['Şehir', el('bdi', {}, l.sehir)] : null,
      ...Object.entries(l.alanlar ?? {})
        .filter(([, v]) => v)
        .map(([k, v]) => [ALAN_AD[k] ?? k, el('bdi', {}, v)] as [string, Node]),
      ['Site dili', DIL_AD[l.dil] ?? l.dil],
      ['Sorumlu', l.atanan_ad || '—'],
    ]
      .filter(Boolean)
      .map((s) => [el('dt', {}, (s as [string, unknown])[0]), el('dd', {}, (s as [string, Node | string])[1])]),
  );
  const durumlar = el(
    'div',
    { class: 'yn-durumlar', role: 'group', 'aria-label': 'Durum' },
    DURUMLAR.map((d) =>
      el(
        'button',
        {
          type: 'button',
          class: `yn-durum-dugme ${l.durum === d ? 'secili' : ''}`,
          'aria-pressed': String(l.durum === d),
          onclick: async () => {
            if (l.durum === d) return;
            try {
              await b.veri.leadGuncelle(l.id, { durum: d, okundu: true }, { tip: 'durum', metin: `Durum: ${DURUM_AD[l.durum]} → ${DURUM_AD[d]}` });
              bildir(`Durum: ${DURUM_AD[d]}`);
            } catch (e) {
              hataGoster(e);
            }
          },
        },
        DURUM_AD[d],
      ),
    ),
  );
  const notAlan = ops.notAlan;
  notAlan.oninput = () => boyutla(notAlan);
  const gez = (ad: string, ikonAd: string, f?: () => void) =>
    el('button', { type: 'button', class: 'yn-ikon-dugme', 'aria-label': ad, title: ad, disabled: !f, onclick: f }, ikon(ikonAd, 18));
  return el(
    'aside',
    { class: 'yn-panel yn-ayrinti', role: 'region', 'aria-labelledby': baslikId, tabindex: '-1', 'data-id': l.id },
    el(
      'div',
      { class: 'yn-panel-bas' },
      el(
        'div',
        {},
        el('h3', { id: baslikId, tabindex: '-1' }, el('bdi', {}, l.ad || '(adsız)')),
        el('div', { class: 'yn-satir-alt' }, rozet(LEAD_TUR_AD[l.tur], 'yn-r-tur'), rozet(DURUM_AD[l.durum], DURUM_SINIF[l.durum]), el('span', {}, tarihSaat(l.created_at))),
      ),
      el('div', { class: 'yn-panel-gez' }, gez('Önceki başvuru', 'yukari', ops.onceki), gez('Sonraki başvuru', 'asagi', ops.sonraki), gez('Kapat', 'kapat', ops.kapat)),
    ),
    el(
      'div',
      { class: 'yn-arac' },
      dugme('E-posta gönder', () => epostaPenceresi(b, [l]), 'ana', 'posta'),
      l.atanan_uid !== b.ben.uid ? dugme('Üzerime al', () => uzerimeAl(b, l), 'ikincil', 'kullanici') : null,
      l.belge ? dugme(`Belgeyi indir (${Math.round(l.belge.boyut / 1024)} KB)`, () => b.veri.leadDosyasi(l), 'ikincil', 'dosya') : null,
      b.superMi
        ? dugme(
            'Sil',
            async () => {
              if (!(await onayla('Bu başvuru ve tüm notları kalıcı olarak silinecek. KVKK silme talebi değilse "Kapandı" durumu yeterlidir.', 'Sil', true))) return;
              await b.veri.leadSil(l.id);
              ops.kapat();
              bildir('Başvuru silindi.');
            },
            'tehlike',
          )
        : null,
    ),
    el('h4', {}, 'Durum'),
    durumlar,
    el('h4', {}, 'Bilgiler'),
    bilgi,
    l.mesaj ? el('div', {}, el('h4', {}, 'Mesaj'), el('p', { class: 'yn-mesaj', dir: 'auto' }, l.mesaj)) : null,
    el('h4', {}, 'Not ve geçmiş'),
    el(
      'div',
      { class: 'yn-not-ekle' },
      notAlan,
      dugme('Notu kaydet', async () => {
        const m = notAlan.value.trim();
        if (!m) return;
        await b.veri.notEkle(l.id, m);
        notAlan.value = '';
        bildir('Not eklendi.');
      }, 'ana'),
    ),
    zaman,
  );
}

// ---------- liste ----------
/** ek: "<tür>[/<durum>]" (ör. "acente", "hepsi/yeni") ya da "kayit/<id>" (kaydı doğrudan aç). */
/** `sabit`: yalnız bu türün kayıtları (ör. Destek talepleri bölümü); tür sekmeleri gizlenir. */
export function basvurular(kok: HTMLElement, b: Baglam, ek?: string, sabit?: LeadTur) {
  const [e1, e2] = (ek ?? '').split('/');
  let acikId: string | null = e1 === 'kayit' && e2 ? e2 : null;
  let tur: LeadTur | 'hepsi' = sabit ?? (e1 && Object.hasOwn(LEAD_TUR_AD, e1) ? (e1 as LeadTur) : 'hepsi');
  let durumSuz: DurumSuz = acikId ? 'hepsi' : e2 === 'hepsi' || e2 === 'acik' || (DURUMLAR as string[]).includes(e2) ? (e2 as DurumSuz) : 'acik';
  let sirala: { alan: Siralama; yon: 1 | -1 } = { alan: 'gelis', yon: -1 };
  let sayfa = 0;
  let derinBag = !!acikId; // adresle gelen kayıt: ilk yüklemede bir kez açılır
  const secili = new Set<string>();
  const notlar = new Map<string, HTMLTextAreaElement>(); // yazılan not, yeniden çizimde ve kayıtlar arası gezerken kaybolmasın
  let panelHal = '';
  let iadeOdak: string | null = null;

  const ara = el('input', { type: 'search', class: 'yn-ara', placeholder: 'Ad, e-posta, telefon, firma, mesaj…', 'aria-label': 'Başvurularda ara' });
  const boru = el('div', { class: 'yn-boru', role: 'group', 'aria-label': 'Durum süzgeci' });
  const sekmeler = el('div', { class: 'yn-sekmeler', role: 'group', 'aria-label': 'Tür süzgeci' });
  const tablo = el('tbody');
  const basliklar = el('tr');
  const sayfalama = el('div', { class: 'yn-sayfalama' });
  const ust = el('div', { class: 'yn-toplu' });
  const hepsiKutu = el('input', { type: 'checkbox', 'aria-label': 'Bu sayfadakilerin tümünü seç' });
  const panelYer = el('div', { class: 'yn-panel-yer' });
  const bolunmus = el('div', { class: 'yn-bolunmus' });

  const uyar = (l: Lead, q: string) => !q || [l.ad, l.eposta, l.telefon, l.firma, l.sehir, l.mesaj, ...Object.values(l.alanlar ?? {})].join(' ').toLocaleLowerCase('tr').includes(q);
  const durumUyar = (l: Lead, d: DurumSuz) => d === 'hepsi' || (d === 'acik' ? ACIK(l) : l.durum === d);
  const suzulmus = () => {
    const q = ara.value.trim().toLocaleLowerCase('tr');
    const l = b.leads.filter((x) => (tur === 'hepsi' || x.tur === tur) && durumUyar(x, durumSuz) && uyar(x, q));
    const k = (x: Lead): string | number =>
      sirala.alan === 'ad' ? (x.ad || '').toLocaleLowerCase('tr') : sirala.alan === 'tur' ? LEAD_TUR_KISA[x.tur] : sirala.alan === 'durum' ? DURUMLAR.indexOf(x.durum) : x.created_at?.getTime() ?? 0;
    return l.sort((a, c) => {
      const [x, y] = [k(a), k(c)];
      return (typeof x === 'string' ? x.localeCompare(String(y), 'tr') : x - (y as number)) * sirala.yon;
    });
  };

  const ac = (id: string, odakla = true) => {
    acikId = id;
    iadeOdak = id;
    panelHal = '';
    panelCiz(odakla);
    isaretle();
  };
  const kapat = () => {
    acikId = null;
    panelHal = '';
    doldur(panelYer);
    bolunmus.classList.remove('panel-acik');
    isaretle();
    const satir = iadeOdak ? tablo.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(iadeOdak)}"]`) : null;
    (satir ?? ara).focus();
  };
  const komsu = (yon: 1 | -1) => {
    const l = suzulmus();
    const i = l.findIndex((x) => x.id === acikId);
    const h = l[i + yon];
    return i < 0 || !h ? undefined : () => {
      // Hedef başka sayfadaysa o sayfaya geç.
      const s = Math.floor(l.indexOf(h) / SAYFA);
      if (s !== sayfa) {
        sayfa = s;
        ciz();
      }
      ac(h.id);
    };
  };
  const panelCiz = (odakla = false) => {
    const l = acikId ? b.leads.find((x) => x.id === acikId) : undefined;
    if (!l) {
      if (acikId && b.leadsHazir) {
        acikId = null;
        doldur(panelYer);
        bolunmus.classList.remove('panel-acik');
      }
      return;
    }
    const hal = JSON.stringify(l);
    if (hal === panelHal && !odakla) return;
    panelHal = hal;
    if (!l.okundu) b.veri.leadGuncelle(l.id, { okundu: true }).catch(() => {});
    let notAlan = notlar.get(l.id);
    if (!notAlan) {
      notAlan = el('textarea', { rows: '3', placeholder: 'Not ekle (ör. "Telefonla arandı, fiyat teklifi istendi")', maxlength: '4000', 'aria-label': 'Not' });
      notlar.set(l.id, notAlan);
    }
    const kaydirma = panelYer.querySelector('.yn-panel')?.scrollTop ?? 0;
    doldur(panelYer, el('div', { class: 'yn-panel-arka', onclick: kapat }), ayrintiPaneli(b, l, { kapat, onceki: komsu(-1), sonraki: komsu(1), notAlan }));
    bolunmus.classList.add('panel-acik');
    const panel = panelYer.querySelector<HTMLElement>('.yn-panel')!;
    if (odakla) panel.querySelector<HTMLElement>('h3')?.focus();
    else panel.scrollTop = kaydirma;
  };
  const isaretle = () =>
    tablo.querySelectorAll<HTMLElement>('tr[data-id]').forEach((tr) => {
      const s = tr.dataset.id === acikId;
      tr.classList.toggle('secili', s);
      if (s) tr.setAttribute('aria-current', 'true');
      else tr.removeAttribute('aria-current');
    });

  const baslikCiz = () => {
    const sutun = (ad: string, alan?: Siralama, sinif = '') => {
      if (!alan) return el('th', { class: sinif }, ad);
      const aktif = sirala.alan === alan;
      return el(
        'th',
        { class: sinif, 'aria-sort': aktif ? (sirala.yon === 1 ? 'ascending' : 'descending') : undefined },
        el(
          'button',
          {
            type: 'button',
            class: `yn-sirala${aktif ? ' aktif' : ''}`,
            onclick: () => {
              sirala = aktif ? { alan, yon: (sirala.yon * -1) as 1 | -1 } : { alan, yon: alan === 'gelis' ? -1 : 1 };
              sayfa = 0;
              ciz();
            },
          },
          ad,
          aktif ? el('span', { 'aria-hidden': 'true' }, sirala.yon === 1 ? '↑' : '↓') : null,
        ),
      );
    };
    doldur(basliklar,
      el('th', { class: 'yn-kutu' }, hepsiKutu),
      sutun('Başvuran', 'ad'),
      sutun('Tür', 'tur', 'yn-gizle-xs'),
      sutun('Firma / konu', undefined, 'yn-gizle-md'),
      sutun('Telefon', undefined, 'yn-gizle-sm yn-panelde-gizle'),
      sutun('Durum', 'durum'),
      sutun('Sorumlu', undefined, 'yn-gizle-md yn-panelde-gizle'),
      sutun('Geliş', 'gelis', 'yn-gizle-xs'),
    );
  };

  const ciz = () => {
    if (b.leadsHata) {
      doldur(tablo, el('tr', {}, el('td', { colspan: '8' }, hataKutu(new Error(b.leadsHata), () => b.yenidenDene()))));
      doldur(sayfalama);
      return;
    }
    if (!b.leadsHazir) {
      doldur(tablo, el('tr', {}, el('td', { colspan: '8' }, iskelet(6))));
      return;
    }
    if (derinBag) {
      derinBag = false;
      if (acikId) {
        const i = suzulmus().findIndex((x) => x.id === acikId);
        if (i >= 0) sayfa = Math.floor(i / SAYFA);
        else bildir('Başvuru bulunamadı (silinmiş olabilir).', 'hata');
      }
    }
    // durum şeridi (seçili türe göre sayılar)
    const turdeki = b.leads.filter((l) => tur === 'hepsi' || l.tur === tur);
    const seritler: [DurumSuz, string][] = [['acik', 'Açık olanlar'], ...DURUMLAR.map((d) => [d, DURUM_AD[d]] as [DurumSuz, string]), ['hepsi', 'Tümü']];
    doldur(boru,
      ...seritler.map(([d, ad]) =>
        el(
          'button',
          { type: 'button', class: durumSuz === d ? 'secili' : '', 'aria-pressed': String(durumSuz === d), onclick: () => ((durumSuz = d), (sayfa = 0), secili.clear(), ciz()) },
          el('span', {}, ad),
          el('b', {}, String(turdeki.filter((l) => durumUyar(l, d)).length)),
        ),
      ),
    );
    const yeniSay = (t: LeadTur | 'hepsi') => b.leads.filter((l) => (t === 'hepsi' || l.tur === t) && l.durum === 'yeni').length;
    doldur(sekmeler,
      ...(['hepsi', ...Object.keys(LEAD_TUR_AD)] as (LeadTur | 'hepsi')[]).map((t) => {
        const n = yeniSay(t);
        return el(
          'button',
          { type: 'button', 'aria-pressed': String(tur === t), class: tur === t ? 'secili' : '', onclick: () => ((tur = t), (sayfa = 0), secili.clear(), ciz()) },
          t === 'hepsi' ? 'Tümü' : LEAD_TUR_KISA[t],
          n ? el('span', { class: 'yn-sayac', title: `${n} yeni` }, String(n)) : null,
        );
      }),
    );
    baslikCiz();
    const liste = suzulmus();
    const sayfaSay = Math.max(1, Math.ceil(liste.length / SAYFA));
    sayfa = Math.min(sayfa, sayfaSay - 1);
    const gorunen = liste.slice(sayfa * SAYFA, (sayfa + 1) * SAYFA);
    for (const id of [...secili]) if (!liste.some((l) => l.id === id)) secili.delete(id);
    hepsiKutu.checked = gorunen.length > 0 && gorunen.every((l) => secili.has(l.id));
    const odakId = (document.activeElement as HTMLElement | null)?.closest?.('tr[data-id]')?.getAttribute('data-id');
    doldur(tablo,
      ...(gorunen.length
        ? gorunen.map((l, i) => {
            const kutu = el('input', { type: 'checkbox', 'aria-label': `${l.ad || l.eposta} seç`, checked: secili.has(l.id) });
            kutu.onclick = (e) => e.stopPropagation();
            kutu.onchange = () => (kutu.checked ? secili.add(l.id) : secili.delete(l.id), topluCiz(), (hepsiKutu.checked = gorunen.every((x) => secili.has(x.id))));
            const tus = (e: KeyboardEvent) => {
              if (e.target !== e.currentTarget) return;
              const git = (n: number) => {
                const h = gorunen[i + n];
                if (!h) return;
                e.preventDefault();
                tablo.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(h.id)}"]`)?.focus();
                if (acikId) ac(h.id, false);
              };
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                ac(l.id);
              } else if (e.key === 'ArrowDown') git(1);
              else if (e.key === 'ArrowUp') git(-1);
              else if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                epostaPenceresi(b, [l]);
              } else if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                ac(l.id, false);
                notlar.get(l.id)?.focus();
              }
            };
            const konu = l.firma || l.alanlar?.konu || l.alanlar?.bolge || (l.alanlar?.kisi ? `${l.alanlar.kisi} kişi` : '');
            return el(
              'tr',
              { class: `${l.okundu ? '' : 'yn-okunmadi'}${l.id === acikId ? ' secili' : ''}`, tabindex: '0', 'data-id': l.id, 'aria-current': l.id === acikId ? 'true' : undefined, onclick: () => ac(l.id), onkeydown: tus },
              el('td', { class: 'yn-kutu' }, kutu),
              el('td', {}, el('div', { class: 'yn-ad' }, el('bdi', {}, l.ad || '(adsız)')), el('div', { class: 'yn-alt yn-kisalt', dir: 'ltr' }, l.eposta)),
              el('td', { class: 'yn-gizle-xs' }, rozet(LEAD_TUR_KISA[l.tur], 'yn-r-tur')),
              el('td', { class: 'yn-gizle-md' }, el('div', { class: 'yn-kisalt' }, el('bdi', {}, konu || '—')), l.son_islem ? el('div', { class: 'yn-alt yn-kisalt', title: l.son_islem }, l.son_islem) : null),
              el('td', { class: 'yn-alt-metin yn-gizle-sm yn-panelde-gizle yn-tek-satir', dir: 'ltr' }, l.telefon || '—'),
              el('td', {}, rozet(DURUM_AD[l.durum], DURUM_SINIF[l.durum])),
              el('td', { class: 'yn-alt-metin yn-gizle-md yn-panelde-gizle' }, l.atanan_ad || '—'),
              el('td', { class: 'yn-alt-metin yn-gizle-xs yn-tek-satir', title: tarihSaat(l.created_at) }, onceYaz(l.created_at)),
            );
          })
        : [el('tr', {}, el('td', { colspan: '8' }, bos(b.leads.length ? 'Süzgece uyan başvuru yok.' : 'Henüz başvuru yok. Site formlarından gelen başvurular buraya anında düşer.')))]),
    );
    if (odakId) tablo.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(odakId)}"]`)?.focus({ preventScroll: true });
    const bas = liste.length ? sayfa * SAYFA + 1 : 0;
    doldur(sayfalama,
      el('span', { 'aria-live': 'polite' }, `${bas}–${sayfa * SAYFA + gorunen.length} / ${liste.length} başvuru`),
      el(
        'div',
        {},
        el('span', { class: 'yn-kisayol' }, el('kbd', {}, '↑'), el('kbd', {}, '↓'), ' gez ', el('kbd', {}, 'E'), ' e-posta ', el('kbd', {}, 'N'), ' not'),
        sayfaSay > 1 ? dugme('Önceki', () => ((sayfa = Math.max(0, sayfa - 1)), ciz()), 'sade') : null,
        sayfaSay > 1 ? el('span', {}, `${sayfa + 1} / ${sayfaSay}`) : null,
        sayfaSay > 1 ? dugme('Sonraki', () => ((sayfa = Math.min(sayfaSay - 1, sayfa + 1)), ciz()), 'sade') : null,
      ),
    );
    (sayfalama.querySelectorAll('button')[0] as HTMLButtonElement | undefined)?.toggleAttribute('disabled', sayfa === 0);
    (sayfalama.querySelectorAll('button')[1] as HTMLButtonElement | undefined)?.toggleAttribute('disabled', sayfa >= sayfaSay - 1);
    topluCiz();
    panelCiz(!!acikId && !panelYer.firstChild);
  };
  const topluCiz = () => {
    const sec = b.leads.filter((l) => secili.has(l.id));
    const durumDegis = el('select', { 'aria-label': 'Seçilenlerin durumu' }, el('option', { value: '' }, 'Durumu değiştir…'), DURUMLAR.map((d) => el('option', { value: d }, DURUM_AD[d])));
    durumDegis.onchange = async () => {
      const d = durumDegis.value as LeadDurum;
      if (!d) return;
      try {
        for (const l of sec) await b.veri.leadGuncelle(l.id, { durum: d, okundu: true }, { tip: 'durum', metin: `Durum: ${DURUM_AD[l.durum]} → ${DURUM_AD[d]}` });
        bildir(`${sec.length} başvuru: ${DURUM_AD[d]}`);
        secili.clear();
        ciz();
      } catch (e) {
        hataGoster(e);
      }
    };
    const liste = suzulmus();
    doldur(ust,
      sec.length
        ? el('div', { class: 'yn-toplu-ic' }, el('strong', {}, `${sec.length} seçili`), dugme('E-posta gönder', () => epostaPenceresi(b, sec, () => (secili.clear(), ciz())), 'ana', 'posta'), durumDegis, dugme('Seçimi kaldır', () => (secili.clear(), ciz()), 'sade'))
        : el(
            'div',
            { class: 'yn-toplu-ic' },
            dugme('CSV indir', () =>
              csvIndir(
                `basvurular-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Tarih', 'Tür', 'Durum', 'Ad', 'E-posta', 'Telefon', 'Firma', 'Şehir', 'Mesaj', 'Ek alanlar', 'Sorumlu', 'Son işlem'],
                liste.map((l) => [tarihSaat(l.created_at), LEAD_TUR_KISA[l.tur], DURUM_AD[l.durum], l.ad, l.eposta, l.telefon, l.firma, l.sehir, l.mesaj, Object.entries(l.alanlar ?? {}).map(([k, v]) => `${ALAN_AD[k] ?? k}: ${v}`).join(' | '), l.atanan_ad, l.son_islem]),
              ),
            'sade', 'asagi'),
          ),
    );
  };
  hepsiKutu.onchange = () => {
    const l = suzulmus().slice(sayfa * SAYFA, (sayfa + 1) * SAYFA);
    l.forEach((x) => (hepsiKutu.checked ? secili.add(x.id) : secili.delete(x.id)));
    ciz();
  };
  ara.oninput = () => ((sayfa = 0), ciz());

  const katmanMi = matchMedia('(max-width: 1279px)');
  // Esc: açık paneli kapatır (üstte pencere yoksa).
  const iptal = new AbortController();
  document.addEventListener(
    'keydown',
    (e) => {
      if (!acikId || document.querySelector('.yn-arka') || document.body.classList.contains('yn-menu-acik')) return;
      const panel = panelYer.querySelector<HTMLElement>('.yn-panel');
      if (e.key === 'Escape') kapat();
      // Dar ekranda panel listenin üstünde katman: odak içinde kalsın.
      else if (panel && katmanMi.matches && panel.contains(document.activeElement)) odakTuzagi(panel, e);
    },
    { signal: iptal.signal },
  );

  doldur(bolunmus,
    el('div', { class: 'yn-liste-kap' },
      el('div', { class: 'yn-tablo-kap' }, el('table', { class: 'yn-tablo yn-tiklanir yn-kartlasir' }, el('caption', { class: 'yn-gorunmez' }, 'Başvurular'), el('thead', {}, basliklar), tablo), sayfalama),
    ),
    panelYer,
  );
  doldur(kok,
    sabit === 'destek'
      ? el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Destek talepleri'), el('p', {}, 'Sitedeki Destek sayfasındaki formdan gelen talepler; anında buraya düşer. Durumunu izleyip e-postayla yanıtlayabilirsiniz. (Taleplerin ayrıca destek e-posta adresine iletilmesi PHP servisi kurulunca başlar.)')))
      : el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Başvurular'), el('p', {}, 'Siteden gelen demo talepleri, esnaf ve rehber başvuruları, destek ve Full Umre talepleri. Yeni başvurular anında düşer.'))),
    boru,
    el('div', { class: 'yn-suzgec' }, ara, ust),
    sabit ? null : sekmeler,
    bolunmus,
  );
  ciz();
  const dur = b.dinle(ciz);
  return () => {
    dur();
    iptal.abort();
  };
}
