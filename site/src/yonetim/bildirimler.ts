// Bildirimler: uygulamalara bildirim gönder (tüm uygulamalar · acenteler · gruplar/seferler) ve gönderilenler.
// Veri: bildirim-verisi.ts (genel_bildirimler, notifications). Yetki: süper admin ve yönetici (baglam.ts YETKI.bildirimler);
// "Tüm uygulamalar" yalnız süper admin (kural genel_bildirimler create: isSuper()).
import { bildir, csvIndir, doldur, dugme, el, hataGoster, ikon, kart, onayla, onceYaz, rozet, sayiYaz, tarihKisa, tarihSaat } from '../panel-ortak/ui';
import type { Baglam } from './baglam';
import { BASLIK_SINIR, GENEL_TUR_AD, MESAJ_SINIR, type GecmisKaydi, type GenelTur, type Sefer } from './bildirim-tipler';
import type { Acente } from './uygulama-tipler';

const LOGO = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}img/rihven-simge.png`;
type Hedef = 'genel' | 'acente' | 'grup';
const HEDEF_AD: Record<Hedef, string> = { genel: 'Tüm uygulamalar', acente: 'Acenteler', grup: 'Gruplar (seferler)' };
const normal = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Sık kullanılan bildirimler; köşeli parantezli yerler doldurulur. */
const HAZIR: { ad: string; hedef?: Hedef; tur?: GenelTur; baslik: string; mesaj: string }[] = [
  { ad: 'Yeni sürüm', hedef: 'genel', tur: 'guncelleme', baslik: 'Rıhven güncellendi', mesaj: 'Yeni sürüm mağazada. [Yenilikleri yazın]. Uygulamanızı güncellemeyi unutmayın.' },
  { ad: 'Planlı bakım', hedef: 'genel', tur: 'bakim', baslik: 'Planlı bakım', mesaj: '[Tarih] [saat] ile [saat] arasında kısa bir bakım yapacağız. Bu sürede bazı özellikler çalışmayabilir.' },
  { ad: 'Değişiklik duyurusu', hedef: 'genel', tur: 'degisiklik', baslik: 'Önemli değişiklik', mesaj: '[Değişikliği yazın].' },
  { ad: 'Otobüs / transfer saati', baslik: 'Transfer saati', mesaj: 'Otobüsümüz [yer] önünden saat [saat]\'te kalkacaktır. Lütfen 15 dakika önce hazır olun.' },
  { ad: 'Toplantı / bilgilendirme', baslik: 'Bilgilendirme toplantısı', mesaj: 'Bugün saat [saat]\'te [yer]\'de bilgilendirme toplantımız var. Katılımınız önemlidir.' },
  { ad: 'Ziyaret programı', baslik: 'Ziyaret programı', mesaj: '[Gün] günü [yer] ziyareti yapılacaktır. Kalkış [saat], otel önünden.' },
  { ad: 'Acentelere duyuru', hedef: 'acente', baslik: 'Rıhven\'den acentelerimize', mesaj: '[Duyuruyu yazın]. Sorularınız için destek hattımıza ulaşabilirsiniz.' },
];

export function bildirimler(kok: HTMLElement, b: Baglam) {
  const v = b.veri.bildirim;
  const sup = b.superMi;
  let hedef: Hedef = sup ? 'genel' : 'acente';
  let acenteler: Acente[] = [];
  let acenteHata = '';
  const seciliAcenteler = new Set<string>();
  const seferOnbellek = new Map<string, Promise<Sefer[]>>();
  let grupAcente = '';
  let seferler: Sefer[] = [];
  let seferHata = '';
  let seferYukleniyor = false;
  const seciliSeferler = new Set<string>();
  let gecmis: GecmisKaydi[] = [];
  let gecmisHazir = false;
  const gecmisHata = new Map<string, string>();

  const seferleriGetir = (acenteId: string) => {
    let p = seferOnbellek.get(acenteId);
    if (!p) {
      p = v.seferler(acenteId);
      p.catch(() => seferOnbellek.delete(acenteId));
      seferOnbellek.set(acenteId, p);
    }
    return p;
  };
  const acenteAd = (id: string) => acenteler.find((a) => a.id === id)?.name || (id ? 'Bilinmeyen acente' : '—');

  // ------------------------------------------------------------------ form
  const sekmeler = el('div', { class: 'yn-sekmeler', role: 'tablist', 'aria-label': 'Kime gönderilecek' });
  const hedefKutu = el('div', { class: 'yn-bd-hedef' });
  const baslik = el('input', { type: 'text', maxlength: String(BASLIK_SINIR), placeholder: 'Ör. Otobüs saati değişti', autocomplete: 'off' });
  const mesaj = el('textarea', { rows: '5', maxlength: String(MESAJ_SINIR), placeholder: 'Telefonun bildiriminde görünecek metin' });
  const baslikSay = el('small', { class: 'yn-bd-say' });
  const mesajSay = el('small', { class: 'yn-bd-say' });
  const tur = el('select', { 'aria-label': 'Bildirim türü' },
    (Object.keys(GENEL_TUR_AD) as GenelTur[]).map((t) => el('option', { value: t }, GENEL_TUR_AD[t])));
  const hazir = el('select', { 'aria-label': 'Hazır metin' }, el('option', { value: '' }, 'Hazır metin seçin…'),
    HAZIR.map((h, i) => el('option', { value: String(i) }, h.ad)));
  const ozet = el('p', { class: 'yn-ipucu', 'aria-live': 'polite' });
  const gonder = el('button', { class: 'yn-dugme yn-ana', type: 'button' }, ikon('zil', 18), 'Gönder');
  const onizleme = el('div', { class: 'yn-bd-telefon', 'aria-label': 'Telefonda görünüm' });

  hazir.onchange = () => {
    const h = HAZIR[Number(hazir.value)];
    hazir.value = '';
    if (!h) return;
    if ((baslik.value.trim() || mesaj.value.trim()) && (baslik.value !== h.baslik || mesaj.value !== h.mesaj)) {
      // Yazılmış metnin üstüne sessizce yazma.
      void onayla('Yazdığınız metin hazır metinle değiştirilecek.', 'Değiştir').then((e) => e && uygula());
    } else uygula();
    function uygula() {
      baslik.value = h.baslik;
      mesaj.value = h.mesaj;
      if (h.tur) tur.value = h.tur;
      if (h.hedef && (h.hedef !== 'genel' || sup) && h.hedef !== hedef) hedefSec(h.hedef);
      guncelle();
      mesaj.focus();
      const k = mesaj.value.indexOf('[');
      if (k >= 0) mesaj.setSelectionRange(k, mesaj.value.indexOf(']', k) + 1 || k);
    }
  };
  baslik.oninput = mesaj.oninput = () => guncelle();

  const sekmeCiz = () => doldur(sekmeler, (Object.keys(HEDEF_AD) as Hedef[]).map((h) => {
    const kilitli = h === 'genel' && !sup;
    return el('button', {
      type: 'button', role: 'tab', class: h === hedef ? 'secili' : '', 'aria-selected': String(h === hedef),
      disabled: kilitli, title: kilitli ? 'Tüm uygulamalara yalnız süper admin gönderebilir.' : undefined,
      onclick: () => hedefSec(h),
    }, ikon(h === 'genel' ? 'yayin' : h === 'acente' ? 'paket' : 'takvim', 15), HEDEF_AD[h]);
  }));

  function hedefSec(h: Hedef) {
    hedef = h;
    sekmeCiz();
    hedefCiz();
    guncelle();
  }

  // --- hedef: tüm uygulamalar
  const genelCiz = () => doldur(hedefKutu,
    el('div', { class: 'yn-bilgi' }, ikon('yayin', 18), el('span', {},
      'Rıhven uygulaması yüklü herkese gider: girişsiz, bireysel ve acente kullanıcıları. Uygulamada "Bildirimler" sayfasında ',
      el('strong', {}, 'Rıhven'), ' etiketiyle görünür.')),
    el('label', { class: 'yn-alan' }, el('span', {}, 'Tür'), tur, el('small', {}, 'Uygulamada bildirimin yanında etiket olarak görünür.')));

  // --- hedef: acenteler
  const acenteArama = el('input', { type: 'search', placeholder: 'Acente ara', 'aria-label': 'Acente ara' });
  const pasifGoster = el('input', { type: 'checkbox' });
  const acenteListe = el('div', { class: 'yn-secim-liste', role: 'group', 'aria-label': 'Acenteler' });
  const gorunurAcenteler = () => {
    const q = normal(acenteArama.value.trim());
    return acenteler.filter((a) => (pasifGoster.checked || a.is_active) && (!q || normal(a.name).includes(q)));
  };
  const acenteListeCiz = () => {
    if (acenteHata) return doldur(acenteListe, el('p', { class: 'yn-hata' }, ikon('uyari', 18), acenteHata));
    if (!acenteler.length) return doldur(acenteListe, el('p', { class: 'yn-ipucu' }, 'Acenteler yükleniyor…'));
    const l = gorunurAcenteler();
    if (!l.length) return doldur(acenteListe, el('p', { class: 'yn-ipucu' }, 'Eşleşen acente yok.'));
    doldur(acenteListe, l.map((a) => {
      const k = el('input', { type: 'checkbox', checked: seciliAcenteler.has(a.id) });
      k.onchange = () => {
        if (k.checked) seciliAcenteler.add(a.id);
        else seciliAcenteler.delete(a.id);
        guncelle();
      };
      return el('label', { class: 'yn-secim' }, k, el('span', {}, a.name || 'Adsız acente'),
        !a.is_active ? el('small', {}, 'pasif') : null, a.demo ? el('small', {}, 'demo') : null);
    }));
  };
  acenteArama.oninput = pasifGoster.onchange = () => acenteListeCiz();
  const acenteCiz = () => {
    doldur(hedefKutu,
      el('div', { class: 'yn-bilgi' }, ikon('paket', 18), el('span', {},
        'Seçilen acentelerin uygulamadaki tüm kullanıcılarına gider: acente yetkilileri, rehberler ve hacılar.')),
      el('div', { class: 'yn-suzgec-satir' }, acenteArama,
        dugme('Görünenleri seç', () => {
          gorunurAcenteler().forEach((a) => seciliAcenteler.add(a.id));
          acenteListeCiz();
          guncelle();
        }, 'sade'),
        dugme('Seçimi temizle', () => {
          seciliAcenteler.clear();
          acenteListeCiz();
          guncelle();
        }, 'sade'),
        el('label', { class: 'yn-bd-kutu' }, pasifGoster, 'Pasif acenteleri de göster')),
      acenteListe);
    acenteListeCiz();
  };

  // --- hedef: gruplar (seferler)
  const grupAcenteSec = el('select', { 'aria-label': 'Acente' });
  const seferListe = el('div', { class: 'yn-secim-liste', role: 'group', 'aria-label': 'Seferler' });
  const seferDurum = (s: Sefer) => {
    const simdi = Date.now();
    if (s.baslangic && s.bitis && s.baslangic.getTime() <= simdi && simdi <= s.bitis.getTime() + 864e5) return rozet('Devam ediyor', 'yn-r-iyi');
    if (s.baslangic && s.baslangic.getTime() > simdi) return rozet('Yaklaşan', 'yn-r-bilgi');
    if (s.bitis && s.bitis.getTime() + 864e5 < simdi) return rozet('Bitti', 'yn-r-sonuk');
    return null;
  };
  const seferListeCiz = () => {
    if (!grupAcente) return doldur(seferListe, el('p', { class: 'yn-ipucu' }, 'Önce acente seçin.'));
    if (seferYukleniyor) return doldur(seferListe, el('p', { class: 'yn-ipucu' }, 'Seferler yükleniyor…'));
    if (seferHata) return doldur(seferListe, el('p', { class: 'yn-hata' }, ikon('uyari', 18), seferHata));
    if (!seferler.length) return doldur(seferListe, el('p', { class: 'yn-ipucu' }, 'Bu acentenin seferi yok.'));
    doldur(seferListe, seferler.map((s) => {
      const k = el('input', { type: 'checkbox', checked: seciliSeferler.has(s.id) });
      k.onchange = () => {
        if (k.checked) seciliSeferler.add(s.id);
        else seciliSeferler.delete(s.id);
        guncelle();
      };
      const tarih = s.baslangic || s.bitis ? `${tarihKisa(s.baslangic)} – ${tarihKisa(s.bitis)}` : '';
      return el('label', { class: 'yn-secim' }, k, el('span', {}, s.ad), el('small', {}, [s.yer, tarih].filter(Boolean).join(' · ')), seferDurum(s));
    }));
  };
  const grupAcenteDoldur = () => doldur(grupAcenteSec, el('option', { value: '' }, 'Acente seçin…'),
    acenteler.filter((a) => a.is_active || a.id === grupAcente).map((a) => el('option', { value: a.id }, a.name || 'Adsız acente')));
  grupAcenteSec.onchange = async () => {
    grupAcente = grupAcenteSec.value;
    seciliSeferler.clear();
    seferler = [];
    seferHata = '';
    guncelle();
    if (!grupAcente) return seferListeCiz();
    const istenen = grupAcente;
    seferYukleniyor = true;
    seferListeCiz();
    try {
      const l = await seferleriGetir(istenen);
      if (istenen !== grupAcente) return;
      seferler = l;
      // Devam eden ve yaklaşan seferler kendiliğinden seçili gelmez; personel bilerek seçer.
    } catch (e) {
      if (istenen !== grupAcente) return;
      seferHata = /permission|insufficient/i.test((e as Error).message) ? 'Seferleri okuma yetkiniz yok.' : `Seferler okunamadı: ${(e as Error).message}`;
    } finally {
      if (istenen === grupAcente) {
        seferYukleniyor = false;
        seferListeCiz();
      }
    }
  };
  const grupCiz = () => {
    grupAcenteDoldur();
    grupAcenteSec.value = grupAcente;
    doldur(hedefKutu,
      el('div', { class: 'yn-bilgi' }, ikon('takvim', 18), el('span', {},
        'Seçilen seferdeki hacılara (Mekke ya da Medine seferi atanmış olanlar), seferin rehberlerine ve acente yetkililerine gider.')),
      el('label', { class: 'yn-alan' }, el('span', {}, 'Acente'), grupAcenteSec),
      el('div', { class: 'yn-suzgec-satir' },
        dugme('Tümünü seç', () => {
          seferler.forEach((s) => seciliSeferler.add(s.id));
          seferListeCiz();
          guncelle();
        }, 'sade'),
        dugme('Devam eden ve yaklaşanlar', () => {
          seciliSeferler.clear();
          const simdi = Date.now();
          seferler.filter((s) => !s.bitis || s.bitis.getTime() + 864e5 >= simdi).forEach((s) => seciliSeferler.add(s.id));
          seferListeCiz();
          guncelle();
        }, 'sade'),
        dugme('Seçimi temizle', () => {
          seciliSeferler.clear();
          seferListeCiz();
          guncelle();
        }, 'sade')),
      seferListe);
    seferListeCiz();
  };

  const hedefCiz = () => (hedef === 'genel' ? genelCiz() : hedef === 'acente' ? acenteCiz() : grupCiz());

  // --- özet, sayaç, önizleme
  const aliciMetni = () => {
    if (hedef === 'genel') return 'tüm uygulamalara';
    if (hedef === 'acente') return seciliAcenteler.size === 1 ? `${acenteAd([...seciliAcenteler][0])} acentesine` : `${sayiYaz(seciliAcenteler.size)} acenteye`;
    const ad = acenteAd(grupAcente);
    if (seciliSeferler.size === 1) return `${ad} · ${seferler.find((s) => s.id === [...seciliSeferler][0])?.ad ?? 'sefer'} grubuna`;
    return `${ad} acentesinin ${sayiYaz(seciliSeferler.size)} seferine`;
  };
  const hedefSayisi = () => (hedef === 'genel' ? 1 : hedef === 'acente' ? seciliAcenteler.size : seciliSeferler.size);
  function guncelle() {
    const bu = baslik.value.trim().length;
    const mu = mesaj.value.trim().length;
    baslikSay.textContent = `${bu}/${BASLIK_SINIR}`;
    mesajSay.textContent = `${mu}/${MESAJ_SINIR}`;
    baslikSay.classList.toggle('yn-bd-sinir', bu > BASLIK_SINIR * 0.9);
    mesajSay.classList.toggle('yn-bd-sinir', mu > MESAJ_SINIR * 0.9);
    const n = hedefSayisi();
    const yerTutucu = /\[[^\]\n]{1,40}\]/.test(`${baslik.value} ${mesaj.value}`);
    const eksik = !bu ? 'Başlık yazın.' : !mu ? 'Mesaj yazın.' : yerTutucu ? 'Köşeli parantezli yerleri ([saat], [yer] …) doldurun.' : !n ? (hedef === 'grup' ? 'En az bir sefer seçin.' : 'En az bir acente seçin.') : '';
    gonder.disabled = Boolean(eksik) || (hedef === 'genel' && !sup);
    ozet.textContent = eksik || `Bildirim ${aliciMetni()} gönderilecek.`;
    doldur(onizleme,
      el('div', { class: 'yn-bd-bildirim' },
        el('div', { class: 'yn-bd-bildirim-bas' }, el('img', { class: 'yn-bd-uyg', src: LOGO, alt: '', width: '18', height: '18' }), el('span', {}, 'Rıhven'), el('span', {}, '· şimdi')),
        el('strong', {}, baslik.value.trim() || 'Başlık'),
        el('p', {}, mesaj.value.trim() || 'Mesaj metni burada görünür.')));
  }

  gonder.onclick = async () => {
    const n = hedefSayisi();
    if (!n) return;
    const metin = hedef === 'genel'
      ? 'Bildirim Rıhven uygulaması yüklü herkese gönderilecek. Gönderildikten sonra geri alınamaz; yalnız uygulamadaki listeden kaldırılabilir.'
      : `Bildirim ${aliciMetni()} gönderilecek. Gönderildikten sonra geri alınamaz; yalnız uygulamadaki listeden kaldırılabilir.`;
    if (!(await onayla(metin, 'Gönder'))) return;
    gonder.disabled = true;
    try {
      if (hedef === 'genel') {
        await v.genelGonder(baslik.value, mesaj.value, tur.value as GenelTur);
        bildir('Bildirim tüm uygulamalara gönderildi.');
      } else if (hedef === 'acente') {
        const say = await v.duyuruGonder([...seciliAcenteler].map((acenteId) => ({ acenteId })), baslik.value, mesaj.value);
        bildir(`Bildirim ${sayiYaz(say)} acenteye gönderildi.`);
      } else {
        const say = await v.duyuruGonder([...seciliSeferler].map((seferId) => ({ acenteId: grupAcente, seferId })), baslik.value, mesaj.value);
        bildir(`Bildirim ${sayiYaz(say)} sefere gönderildi.`);
      }
      baslik.value = '';
      mesaj.value = '';
    } catch (e) {
      hataGoster(/permission|insufficient/i.test((e as Error).message) ? new Error('Bu bildirimi göndermeye yetkiniz yok ya da Firestore kuralları güncel değil.') : e);
    } finally {
      guncelle();
    }
  };

  // ------------------------------------------------------------------ geçmiş
  type Suzgec = 'hepsi' | 'genel' | 'acente' | 'grup';
  let suzgec: Suzgec = 'hepsi';
  const gecmisArama = el('input', { type: 'search', placeholder: 'Başlık, mesaj ya da acente ara', 'aria-label': 'Gönderilenlerde ara' });
  const gecmisSekme = el('div', { class: 'yn-sekmeler', role: 'tablist', 'aria-label': 'Gönderilenleri süz' });
  const gecmisKutu = el('div');
  const seferAdlari = new Map<string, string>();
  const istenenAcenteler = new Set<string>();
  const kayitTuru = (k: GecmisKaydi): Exclude<Suzgec, 'hepsi'> => (k.tur === 'genel' ? 'genel' : k.seferId ? 'grup' : 'acente');
  const hedefYazi = (k: GecmisKaydi) => {
    if (k.tur === 'genel') return 'Tüm uygulamalar';
    const a = acenteAd(k.acenteId);
    if (!k.seferId) return k.kisiye ? `${a} · tek kişi` : a;
    return `${a} · ${seferAdlari.get(k.seferId) ?? 'sefer'}`;
  };
  const seferAdlariniYukle = () => {
    // Geçmişte görünen seferlerin adları (acente başına bir sorgu, önbellekli).
    for (const k of gecmis) {
      if (!k.seferId || !k.acenteId || istenenAcenteler.has(k.acenteId) || istenenAcenteler.size >= 30) continue;
      istenenAcenteler.add(k.acenteId);
      seferleriGetir(k.acenteId).then((l) => {
        l.forEach((s) => seferAdlari.set(s.id, s.ad));
        gecmisCiz();
      }, () => {});
    }
  };
  const suzulmus = () => {
    const q = normal(gecmisArama.value.trim());
    return gecmis.filter((k) => (suzgec === 'hepsi' || kayitTuru(k) === suzgec)
      && (!q || normal(`${k.baslik} ${k.mesaj} ${hedefYazi(k)} ${k.gonderenAd}`).includes(q)));
  };
  const gecmisSekmeCiz = () => {
    const say: Record<Suzgec, number> = { hepsi: gecmis.length, genel: 0, acente: 0, grup: 0 };
    gecmis.forEach((k) => say[kayitTuru(k)]++);
    const ad: Record<Suzgec, string> = { hepsi: 'Tümü', genel: 'Tüm uygulamalar', acente: 'Acente', grup: 'Sefer' };
    doldur(gecmisSekme, (Object.keys(ad) as Suzgec[]).map((s) => el('button', {
      type: 'button', role: 'tab', class: s === suzgec ? 'secili' : '', 'aria-selected': String(s === suzgec),
      onclick: () => {
        suzgec = s;
        gecmisSekmeCiz();
        gecmisCiz();
      },
    }, ad[s], el('span', { class: 'yn-sayac' }, sayiYaz(say[s])))));
  };
  const silinebilir = (k: GecmisKaydi) => (k.tur === 'genel' ? sup : true);
  function gecmisCiz() {
    const hatalar = [...gecmisHata.values()].map((h) => el('p', { class: 'yn-hata' }, ikon('uyari', 18), h));
    if (!gecmisHazir) return doldur(gecmisKutu, hatalar, el('p', { class: 'yn-ipucu' }, 'Yükleniyor…'));
    const l = suzulmus();
    if (!l.length) return doldur(gecmisKutu, hatalar, el('div', { class: 'yn-bos' }, gecmis.length ? 'Eşleşen bildirim yok.' : 'Henüz bildirim gönderilmemiş.'));
    doldur(gecmisKutu, hatalar, el('div', { class: 'yn-tablo-kap' }, el('table', { class: 'yn-tablo' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Zaman'), el('th', {}, 'Kime'), el('th', {}, 'Bildirim'), el('th', {}, 'Gönderen'), el('th', {}, ''))),
      el('tbody', {}, l.slice(0, 200).map((k) => el('tr', {},
        el('td', { title: tarihSaat(k.zaman) }, onceYaz(k.zaman)),
        el('td', {}, el('div', {}, hedefYazi(k)),
          k.tur === 'genel' ? rozet(GENEL_TUR_AD[k.genelTur as GenelTur] ?? 'Genel', 'yn-r-bilgi') : rozet(k.seferId ? 'Sefer' : 'Acente', 'yn-r-sonuk')),
        el('td', { class: 'yn-bd-metin' }, el('strong', {}, k.baslik || '(başlıksız)'), el('div', { class: 'yn-alt-metin' }, k.mesaj)),
        el('td', {}, k.tur === 'genel' ? 'Rıhven' : k.gonderenAd || (k.kaynak === 'yonetim' ? 'Yönetim' : 'Uygulama')),
        el('td', { class: 'yn-sag' }, silinebilir(k) ? el('button', {
          class: 'yn-ikon-dugme', type: 'button', 'aria-label': 'Listeden kaldır', title: 'Uygulamadaki listeden kaldır',
          onclick: async () => {
            if (!(await onayla(`"${k.baslik}" bildirimi uygulamadaki Bildirimler listesinden kaldırılacak. Telefonlara düşmüş bildirim geri alınamaz.`, 'Kaldır', true))) return;
            await v.sil(k).then(() => bildir('Bildirim kaldırıldı.'), hataGoster);
          },
        }, ikon('silme', 18)) : null))))),
    ), l.length > 200 ? el('p', { class: 'yn-ipucu' }, `İlk 200 kayıt gösteriliyor (${sayiYaz(l.length)}).`) : null);
  }
  gecmisArama.oninput = () => gecmisCiz();
  const csv = dugme('CSV indir', () => csvIndir('bildirimler', ['Zaman', 'Tür', 'Kime', 'Başlık', 'Mesaj', 'Gönderen'],
    suzulmus().map((k) => [tarihSaat(k.zaman), k.tur === 'genel' ? GENEL_TUR_AD[k.genelTur as GenelTur] ?? 'Genel' : k.seferId ? 'Sefer' : 'Acente', hedefYazi(k), k.baslik, k.mesaj, k.tur === 'genel' ? 'Rıhven' : k.gonderenAd])), 'sade', 'dosya');

  // ------------------------------------------------------------------ yerleşim
  doldur(kok,
    el('header', { class: 'yn-bolum-bas' }, el('div', {}, el('h2', {}, 'Bildirimler'),
      el('p', {}, 'Uygulamalara bildirim gönderin: Rıhven kullanıcılarının tümüne, seçtiğiniz acentelere ya da acentelerin gruplarına (seferlerine).'))),
    el('div', { class: 'yn-iki-sutun' },
      kart('Yeni bildirim',
        sekmeler,
        hedefKutu,
        el('div', { class: 'yn-form' },
          el('label', { class: 'yn-alan' }, el('span', {}, 'Hazır metin'), hazir),
          el('label', { class: 'yn-alan' }, el('span', { class: 'yn-bd-etiket' }, 'Başlık', baslikSay), baslik),
          el('label', { class: 'yn-alan' }, el('span', { class: 'yn-bd-etiket' }, 'Mesaj', mesajSay), mesaj)),
        ozet,
        el('div', { class: 'yn-kart-alt' }, gonder)),
      el('div', {},
        kart('Telefonda görünüm', onizleme),
        kart('Bildirim nasıl ulaşır?',
          el('ul', { class: 'yn-bd-liste' },
            el('li', {}, 'Uygulama açıkken ya da arka planda çalışırken bildirim telefona hemen düşer.'),
            el('li', {}, 'Uygulama tamamen kapalıysa kişi uygulamayı açınca "Bildirimler" sayfasında görür.'),
            el('li', {}, 'Gruplara giden bildirimi yalnız o sefere atanmış hacılar görür; acente yetkilileri ve rehberler acentenin tüm bildirimlerini görür.'),
            el('li', {}, 'Bildirimler Türkçe yazdığınız gibi gider; çeviri yapılmaz.'))))),
    kart('Gönderilenler',
      el('div', { class: 'yn-suzgec-satir' }, gecmisArama, csv),
      gecmisSekme,
      gecmisKutu),
  );

  sekmeCiz();
  hedefCiz();
  guncelle();
  gecmisSekmeCiz();
  gecmisCiz();

  const acenteKapat = b.veri.uygulama.acenteleriDinle((l) => {
    acenteler = l;
    acenteHata = '';
    for (const id of seciliAcenteler) if (!l.some((a) => a.id === id)) seciliAcenteler.delete(id);
    if (hedef === 'acente') acenteListeCiz();
    if (hedef === 'grup') {
      grupAcenteDoldur();
      grupAcenteSec.value = grupAcente;
    }
    guncelle();
    gecmisCiz();
  }, (e) => {
    acenteHata = /permission|insufficient/i.test(e.message) ? 'Acenteleri okuma yetkiniz yok.' : `Acenteler okunamadı: ${e.message}`;
    if (hedef === 'acente') acenteListeCiz();
  });
  const gecmisKapat = v.gecmisDinle((l) => {
    gecmis = l;
    gecmisHazir = true;
    seferAdlariniYukle();
    gecmisSekmeCiz();
    gecmisCiz();
  }, (kaynak, e) => {
    gecmisHazir = true;
    gecmisHata.set(kaynak, `${kaynak === 'genel' ? 'Genel bildirimler' : 'Acente bildirimleri'} okunamadı: ${/permission|insufficient/i.test(e.message) ? 'yetki yok.' : e.message}`);
    gecmisCiz();
  });

  return () => {
    acenteKapat();
    gecmisKapat();
  };
}
