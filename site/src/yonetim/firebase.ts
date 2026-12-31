// Canlı veri katmanı: Firebase Auth + Firestore (rol kurallarıyla korunur), e-posta/yayın/dosya için umre-api.
// Sözleşme: docs/YONETIM_SOZLESME.md. Uygulamadaki giriş: lib/core/utils/auth_utils.dart (loginIdToAuthEmail).
import { MuhasebeVerisi } from './muhasebe-verisi';
import { UygulamaVerisi } from './uygulama-verisi';
import { SahaVerisi } from './saha-verisi';
import { RehberVerisi } from './rehber-verisi';
import { BildirimVerisi } from './bildirim-verisi';
import { cikisYap, firebaseKur, girisEpostasi, girisYap, oturumDinle, type GirisHatasi } from '../panel-ortak/oturum';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  where,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { API_HAZIR, API_URL } from '../config';
import { EMAILJS_ARALIK, emailjsGonder } from './eposta-servisi';
import { epostaServisiHazir } from './tipler';
import type {
  Eposta,
  EpostaBaglanti,
  EpostaServisi,
  EpostaTaslak,
  GonderimSonucu,
  Hak,
  HakEdis,
  IcerikBelgesi,
  Kullanici,
  Lead,
  Olay,
  Paket,
  Rol,
  SatinAlma,
  SilmeTalebi,
  UygulamaAyarlari,
  Veri,
  YayinDurumu,
} from './tipler';

export { girisEpostasi };

const tarih = (v: unknown): Date | null => (v instanceof Timestamp ? v.toDate() : null);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const sayi = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const ucDil = (v: unknown) => {
  const o = (v ?? {}) as Record<string, unknown>;
  return { tr: str(o.tr), en: str(o.en), ar: str(o.ar) };
};

function leadCoz(id: string, d: DocumentData): Lead {
  return {
    id,
    tur: d.tur,
    durum: d.durum ?? 'yeni',
    ad: str(d.ad),
    eposta: str(d.eposta),
    telefon: str(d.telefon),
    firma: str(d.firma),
    sehir: str(d.sehir),
    mesaj: str(d.mesaj),
    alanlar: (d.alanlar ?? {}) as Record<string, string>,
    dil: d.dil ?? 'tr',
    belge: d.belge ?? null,
    okundu: d.okundu === true,
    atanan_uid: str(d.atanan_uid),
    atanan_ad: str(d.atanan_ad),
    son_islem: str(d.son_islem),
    created_at: tarih(d.created_at),
    updated_at: tarih(d.updated_at),
  };
}

/** Gelir sorgularında tek seferde okunan en çok belge (Spark okuma kotası). */
export const SATIR_SINIRI = 2000;

export class FirebaseVeri implements Veri {
  private fb = firebaseKur('yonetim');
  private app = this.fb.app;
  private auth = this.fb.auth;
  private db = this.fb.db;
  readonly muhasebe = new MuhasebeVerisi(this.db, () => this.k);
  readonly uygulama = new UygulamaVerisi(this.db, this.app, girisEpostasi);
  readonly saha = new SahaVerisi(this.db, this.app, () => this.k);
  readonly rehber = new RehberVerisi(this.db, () => this.k);
  readonly bildirim = new BildirimVerisi(this.db, () => this.k);
  private ben: Kullanici | null = null;

  oturum(cb: (k: Kullanici | null, hata?: GirisHatasi) => void) {
    oturumDinle(this.auth, this.db, 'yonetim', (k, hata) => {
      this.ben = k ? { uid: k.uid, ad: k.ad, rol: k.rol as Rol, loginId: k.loginId } : null;
      cb(this.ben, hata);
    });
  }

  girisYap(loginId: string, sifre: string) {
    return girisYap(this.auth, loginId, sifre);
  }
  cikis() {
    return cikisYap(this.auth);
  }
  private get k() {
    if (!this.ben) throw new Error('Oturum yok');
    return this.ben;
  }

  // ---------- başvurular ----------
  leadleriDinle(cb: (l: Lead[]) => void, hata: (e: Error) => void) {
    const q = query(collection(this.db, 'leads'), orderBy('created_at', 'desc'), limit(1000));
    return onSnapshot(q, (s) => cb(s.docs.filter((d) => d.data().demo_seed !== true).map((d) => leadCoz(d.id, d.data()))), hata);
  }

  async leadGuncelle(id: string, alanlar: Partial<Pick<Lead, 'durum' | 'okundu' | 'atanan_uid' | 'atanan_ad'>>, olay?: { tip: 'not' | 'durum' | 'eposta'; metin: string }) {
    const b = writeBatch(this.db);
    const ozet = olay ? `${this.k.ad}: ${olay.metin}`.slice(0, 200) : undefined;
    b.set(
      doc(this.db, 'leads', id),
      { ...alanlar, ...(ozet ? { son_islem: ozet } : {}), updated_at: serverTimestamp() },
      { merge: true },
    );
    if (olay) b.set(doc(collection(this.db, 'leads', id, 'olaylar')), this.olayVerisi(olay.tip, olay.metin));
    await b.commit();
  }
  private olayVerisi(tip: string, metin: string) {
    return { tip, metin: metin.slice(0, 4000), yazan_uid: this.k.uid, yazan_ad: this.k.ad.slice(0, 120), zaman: serverTimestamp() };
  }
  async olaylar(leadId: string): Promise<Olay[]> {
    const s = await getDocs(query(collection(this.db, 'leads', leadId, 'olaylar'), orderBy('zaman', 'desc'), limit(200)));
    return s.docs.filter((d) => d.data().demo_seed !== true).map((d) => ({ id: d.id, tip: d.data().tip, metin: str(d.data().metin), yazan_ad: str(d.data().yazan_ad), zaman: tarih(d.data().zaman) }));
  }
  notEkle(leadId: string, metin: string) {
    return this.leadGuncelle(leadId, {}, { tip: 'not', metin });
  }
  leadSil(id: string) {
    return deleteDoc(doc(this.db, 'leads', id));
  }
  apiJetonu() {
    return this.auth.currentUser!.getIdToken();
  }
  async leadDosyasi(lead: Lead) {
    if (!API_HAZIR) throw new Error('Dosya indirme PHP servisi (api) kurulunca çalışır.');
    const token = await this.auth.currentUser!.getIdToken();
    const r = await fetch(`${API_URL}/v1/admin/lead-file?id=${encodeURIComponent(lead.id)}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`Dosya alınamadı (${r.status})`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = lead.belge?.ad || 'belge';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------- e-posta ----------
  /** email_outbox'a 'bekliyor' kayıtları yazar, kimlikleri döndürür. olayYaz: başvuruya "kuyruğa alındı" olayı. */
  private async kuyrugaYaz(liste: EpostaTaslak[], olayYaz: boolean) {
    const idler: string[] = [];
    // Firestore toplu yazma sınırı 500; her e-posta için kuyruk + (lead varsa) olay + lead güncellemesi = 3 yazma
    for (let i = 0; i < liste.length; i += 150) {
      const b = writeBatch(this.db);
      for (const e of liste.slice(i, i + 150)) {
        const ref = doc(collection(this.db, 'email_outbox'));
        idler.push(ref.id);
        b.set(ref, {
          kime: e.kime.trim(),
          kime_ad: e.kime_ad.slice(0, 120),
          konu: e.konu.slice(0, 200),
          govde: e.govde.slice(0, 20000),
          lead_id: e.lead_id,
          durum: 'bekliyor',
          hata: '',
          olusturan_uid: this.k.uid,
          olusturan_ad: this.k.ad.slice(0, 120),
          created_at: serverTimestamp(),
        });
        if (e.lead_id && olayYaz) this.leadOlayi(b, e.lead_id, `E-posta kuyruğa alındı: ${e.konu}`);
      }
      await b.commit();
    }
    return idler;
  }
  private leadOlayi(b: ReturnType<typeof writeBatch>, leadId: string, metin: string) {
    b.set(doc(collection(this.db, 'leads', leadId, 'olaylar')), this.olayVerisi('eposta', metin));
    b.set(doc(this.db, 'leads', leadId), { son_islem: `${this.k.ad}: ${metin}`.slice(0, 200), updated_at: serverTimestamp() }, { merge: true });
  }
  async epostaKuyruga(liste: EpostaTaslak[]) {
    return (await this.kuyrugaYaz(liste, true)).length;
  }

  private servisOnbellek: Promise<EpostaServisi | null> | null = null;
  epostaServisi(): Promise<EpostaServisi | null> {
    this.servisOnbellek ??= getDoc(doc(this.db, 'platform_settings', 'eposta')).then(
      (s) => {
        if (!s.exists()) return null;
        const x = s.data();
        return { saglayici: 'emailjs', service_id: str(x.service_id), template_id: str(x.template_id), public_key: str(x.public_key), access_token: str(x.access_token), gonderen_ad: str(x.gonderen_ad), yanit_adresi: str(x.yanit_adresi), updated_at: tarih(x.updated_at), updated_by_ad: str(x.updated_by_ad) };
      },
      (e) => {
        this.servisOnbellek = null;
        throw e;
      },
    );
    return this.servisOnbellek;
  }
  async epostaServisiKaydet(s: EpostaBaglanti) {
    const t = (v: string, n: number) => v.trim().slice(0, n);
    await setDoc(doc(this.db, 'platform_settings', 'eposta'), {
      saglayici: 'emailjs',
      service_id: t(s.service_id, 100),
      template_id: t(s.template_id, 100),
      public_key: t(s.public_key, 100),
      access_token: t(s.access_token, 200),
      gonderen_ad: t(s.gonderen_ad, 120),
      yanit_adresi: t(s.yanit_adresi, 254),
      updated_at: serverTimestamp(),
      updated_by_ad: this.k.ad.slice(0, 120),
    });
    this.servisOnbellek = null;
  }
  epostaDene(s: EpostaBaglanti, kime: string) {
    return emailjsGonder(s, { kime, kime_ad: this.k.ad, konu: 'Rıhven e-posta servisi denemesi', govde: `Merhaba,\n\nBu ileti Rıhven yönetim panelinden e-posta servisi bağlantısını denemek için gönderildi. Ulaştıysa bağlantı çalışıyor.\n\nGönderen: ${this.k.ad}` });
  }

  async epostaGonder(liste: EpostaTaslak[], ilerleme?: (yapilan: number, toplam: number) => void): Promise<GonderimSonucu> {
    const s = await this.epostaServisi();
    if (!epostaServisiHazir(s)) {
      await this.kuyrugaYaz(liste, true);
      return { gonderildi: 0, hata: 0, kuyrukta: liste.length, ilkHata: '' };
    }
    const idler = await this.kuyrugaYaz(liste, false);
    return this.gonder(s, idler.map((id, i) => ({ id, e: liste[i] })), ilerleme);
  }

  async epostaYenidenGonder(idler: string[], ilerleme?: (yapilan: number, toplam: number) => void): Promise<GonderimSonucu> {
    const s = await this.epostaServisi();
    if (!epostaServisiHazir(s)) throw new Error('E-posta servisi bağlı değil: E-posta > Servis bağlantısı.');
    const kayitlar: { id: string; e: EpostaTaslak }[] = [];
    for (const id of idler) {
      const d = await getDoc(doc(this.db, 'email_outbox', id));
      if (!d.exists()) continue;
      const x = d.data();
      if (x.durum === 'gonderildi') continue;
      // Yarım kalan gönderim (sekme kapandı vb.): önce hataya çek, sonra yeniden al (kural geçişi böyle).
      if (x.durum === 'gonderiliyor') await updateDoc(d.ref, { durum: 'hata', hata: 'Gönderim yarım kaldı', gonderen_uid: this.k.uid });
      kayitlar.push({ id, e: { kime: str(x.kime), kime_ad: str(x.kime_ad), konu: str(x.konu), govde: str(x.govde), lead_id: str(x.lead_id) } });
    }
    return this.gonder(s, kayitlar, ilerleme);
  }

  /** Her kayıt önce işlemle 'gonderiliyor' yapılır (başka sekme/personel aynı anda alırsa atlanır), sonra gönderilir. */
  private async gonder(s: EpostaServisi, kayitlar: { id: string; e: EpostaTaslak }[], ilerleme?: (yapilan: number, toplam: number) => void) {
    const sonuc: GonderimSonucu = { gonderildi: 0, hata: 0, kuyrukta: 0, ilkHata: '' };
    for (let i = 0; i < kayitlar.length; i++) {
      const { id, e } = kayitlar[i];
      const ref = doc(this.db, 'email_outbox', id);
      let alindi = false;
      try {
        alindi = await runTransaction(this.db, async (t) => {
          const d = await t.get(ref);
          if (!d.exists() || !['bekliyor', 'hata'].includes(d.data().durum)) return false;
          t.update(ref, { durum: 'gonderiliyor', hata: '', gonderen_uid: this.k.uid });
          return true;
        });
      } catch (err) {
        // Kayıt gönderime alınamadı (ör. Firestore kuralı yayında değil): e-posta kuyrukta kalır.
        sonuc.kuyrukta++;
        sonuc.ilkHata ||= `Gönderime alınamadı, kuyrukta bekliyor: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
      }
      if (alindi) {
        try {
          await emailjsGonder(s, e);
          await updateDoc(ref, { durum: 'gonderildi', gonderildi_at: serverTimestamp() });
          sonuc.gonderildi++;
          if (e.lead_id) await this.leadOlayiYaz(e.lead_id, `E-posta gönderildi: ${e.konu}`);
        } catch (err) {
          const m = (err instanceof Error ? err.message : String(err)).slice(0, 500) || 'Gönderilemedi';
          await updateDoc(ref, { durum: 'hata', hata: m }).catch(() => {});
          sonuc.hata++;
          sonuc.ilkHata ||= m;
          if (e.lead_id) await this.leadOlayiYaz(e.lead_id, `E-posta gönderilemedi: ${e.konu}`);
        }
      }
      ilerleme?.(i + 1, kayitlar.length);
      if (alindi && i < kayitlar.length - 1) await new Promise((r) => setTimeout(r, EMAILJS_ARALIK));
    }
    return sonuc;
  }
  private async leadOlayiYaz(leadId: string, metin: string) {
    const b = writeBatch(this.db);
    this.leadOlayi(b, leadId, metin);
    await b.commit().catch(() => {}); // e-posta gitti; olay yazılamazsa gönderimi hata saymayalım
  }
  epostalariDinle(cb: (e: Eposta[]) => void, hata: (e: Error) => void) {
    const q = query(collection(this.db, 'email_outbox'), orderBy('created_at', 'desc'), limit(300));
    return onSnapshot(
      q,
      (s) =>
        cb(
          s.docs.filter((d) => d.data().demo_seed !== true).map((d) => {
            const x = d.data();
            return {
              id: d.id,
              kime: str(x.kime),
              kime_ad: str(x.kime_ad),
              konu: str(x.konu),
              govde: str(x.govde),
              lead_id: str(x.lead_id),
              durum: x.durum,
              hata: str(x.hata),
              olusturan_ad: str(x.olusturan_ad),
              created_at: tarih(x.created_at),
              gonderildi_at: tarih(x.gonderildi_at),
            };
          }),
        ),
      hata,
    );
  }

  async silmeTalepleri(): Promise<SilmeTalebi[]> {
    const s = await getDocs(query(collection(this.db, 'deletion_requests'), limit(500)));
    return s.docs.filter((d) => d.data().demo_seed !== true)
      .map((d) => ({
        uid: d.id,
        user_name: str(d.data().user_name),
        user_type: str(d.data().user_type),
        agency_id: str(d.data().agency_id),
        login_id: str(d.data().login_id),
        created_at: tarih(d.data().created_at),
      }))
      .sort((a, b) => (b.created_at?.getTime() ?? 0) - (a.created_at?.getTime() ?? 0));
  }

  // ---------- paketler ----------
  async paketler(): Promise<Paket[]> {
    const s = await getDocs(collection(this.db, 'paketler'));
    return s.docs.filter((d) => d.data().demo_seed !== true).map((d) => {
      const x = d.data();
      return {
        id: d.id as Paket['id'],
        sira: sayi(x.sira),
        aktif: x.aktif !== false,
        ad: ucDil(x.ad),
        rozet: ucDil(x.rozet),
        sure_metni: ucDil(x.sure_metni),
        fiyat: sayi(x.fiyat),
        para: x.para === 'USD' ? 'USD' : 'TRY',
        sure_gun: sayi(x.sure_gun),
        kisi: sayi(x.kisi),
        maddeler: Array.isArray(x.maddeler) ? x.maddeler.map(ucDil) : [],
        magaza_urun: { android: str(x.magaza_urun?.android), ios: str(x.magaza_urun?.ios) },
        updated_at: tarih(x.updated_at),
        updated_by_ad: str(x.updated_by_ad),
      };
    });
  }
  async paketKaydet(p: Paket) {
    await setDoc(doc(this.db, 'paketler', p.id), {
      sira: Math.round(p.sira),
      aktif: p.aktif,
      ad: p.ad,
      rozet: p.rozet,
      sure_metni: p.sure_metni,
      fiyat: p.fiyat,
      para: p.para,
      sure_gun: Math.round(p.sure_gun),
      kisi: Math.round(p.kisi),
      maddeler: p.maddeler.filter((m) => m.tr.trim()),
      magaza_urun: p.magaza_urun,
      updated_at: serverTimestamp(),
      updated_by_uid: this.k.uid,
      updated_by_ad: this.k.ad.slice(0, 120),
    });
  }

  // ---------- site içeriği ----------
  async icerik(sayfa: string): Promise<IcerikBelgesi | null> {
    const s = await getDoc(doc(this.db, 'site_icerik', sayfa));
    if (!s.exists() || s.data().demo_seed === true) return null;
    const x = s.data();
    return { tr: x.tr ?? {}, en: x.en ?? {}, ar: x.ar ?? {}, updated_at: tarih(x.updated_at), updated_by_ad: str(x.updated_by_ad) };
  }
  async icerikKaydet(sayfa: string, d: { tr: Record<string, unknown>; en: Record<string, unknown>; ar: Record<string, unknown> }) {
    await setDoc(doc(this.db, 'site_icerik', sayfa), {
      ...d,
      updated_at: serverTimestamp(),
      updated_by_uid: this.k.uid,
      updated_by_ad: this.k.ad.slice(0, 120),
    });
  }
  async yayinDurumu(): Promise<YayinDurumu> {
    const s = await getDocs(collection(this.db, 'site_icerik'));
    let son: Date | null = null;
    let y: DocumentData = {};
    for (const d of s.docs) {
      if (d.data().demo_seed === true) continue;
      if (d.id === '_yayin') y = d.data();
      else {
        const t = tarih(d.data().updated_at);
        if (t && (!son || t > son)) son = t;
      }
    }
    for (const p of await this.paketler().catch(() => [])) if (p.updated_at && (!son || p.updated_at > son)) son = p.updated_at;
    // Yayındaki sitenin derlenme zamanı: aynı sunucudaki yayin.json (panel /yonetim/ altında, site kökte).
    let yayinlandi: Date | null = null;
    try {
      const r = await fetch(new URL('../yayin.json', document.baseURI), { cache: 'no-store', credentials: 'omit' });
      if (r.ok) {
        const z = new Date(String((await r.json()).zaman ?? ''));
        if (!Number.isNaN(z.getTime())) yayinlandi = z;
      }
    } catch {}
    return { istendi_at: tarih(y.istendi_at), istendi_by_ad: str(y.istendi_by_ad), not: str(y.not), son_icerik_at: son, yayinlandi_at: yayinlandi };
  }
  async yayinIste(not: string): Promise<'api' | 'elle'> {
    // Elle yolda (PHP yok) kayıt yazılmaz: derleme gerçekten tetiklenene kadar "Yayın bekliyor" kalsın.
    if (!API_HAZIR) return 'elle';
    const token = await this.auth.currentUser!.getIdToken();
    const r = await fetch(`${API_URL}/v1/admin/site/publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ not }),
    });
    if (r.status === 429) throw new Error('Az önce yayın istendi; bir dakika sonra tekrar deneyin.');
    if (!r.ok) throw new Error(`Yayın tetiklenemedi (${r.status})`);
    // Derleme tetiklendikten SONRA kayıt (başarısız istek "Güncel" göstermesin).
    await setDoc(doc(this.db, 'site_icerik', '_yayin'), {
      istendi_at: serverTimestamp(),
      istendi_by_ad: this.k.ad.slice(0, 120),
      updated_by_uid: this.k.uid,
      not: not.slice(0, 1000),
    });
    return 'api';
  }

  // ---------- ayarlar ----------
  async ayarlar(): Promise<UygulamaAyarlari> {
    const s = await getDoc(doc(this.db, 'platform_settings', 'app'));
    const x = s.exists() ? s.data() : {};
    return {
      support_phone_1: str(x.support_phone_1),
      support_phone_2: str(x.support_phone_2),
      support_whatsapp: str(x.support_whatsapp),
      support_email_1: str(x.support_email_1),
      support_email_2: str(x.support_email_2),
      store_url_android: str(x.store_url_android),
      store_url_ios: str(x.store_url_ios),
      web_bakim: x.web_bakim === true,
      web_bakim_sayfalar: Array.isArray(x.web_bakim_sayfalar) ? x.web_bakim_sayfalar.filter((v: unknown): v is string => typeof v === 'string') : [],
      web_bakim_baslik: ucDil(x.web_bakim_baslik),
      web_bakim_mesaj: ucDil(x.web_bakim_mesaj),
      web_bakim_updated_at: tarih(x.web_bakim_updated_at),
    };
  }
  async ayarlarKaydet(a: Partial<UygulamaAyarlari>) {
    const { web_bakim_updated_at: _, ...kalan } = a;
    const veri: Record<string, unknown> = { ...kalan };
    if ('web_bakim' in a || 'web_bakim_sayfalar' in a) veri.web_bakim_updated_at = serverTimestamp();
    await setDoc(doc(this.db, 'platform_settings', 'app'), veri, { merge: true }); // uygulamanın alanlarına dokunmaz
  }

  // ---------- gelir ----------
  async satinAlmalar(baslangic?: Date): Promise<SatinAlma[]> {
    const kosul = baslangic ? [where('created_at', '>=', Timestamp.fromDate(baslangic))] : [];
    const s = await getDocs(query(collection(this.db, 'purchases'), ...kosul, orderBy('created_at', 'desc'), limit(SATIR_SINIRI)));
    return s.docs.filter((d) => d.data().demo_seed !== true).map((d) => {
      const x = d.data();
      return { id: d.id, uid: str(x.uid), platform: str(x.platform), product: str(x.product), paket: str(x.paket), paid_until: tarih(x.paid_until), created_at: tarih(x.created_at) };
    });
  }
  async haklar(yalnizFullBekleyen = false): Promise<Hak[]> {
    const kosul = yalnizFullBekleyen ? [where('paket', '==', 'full'), where('status', '==', 'pending_approval')] : [];
    const s = await getDocs(query(collection(this.db, 'entitlements'), ...kosul, limit(SATIR_SINIRI)));
    return s.docs.filter((d) => d.data().demo_seed !== true).map((d) => {
      const x = d.data();
      return { uid: d.id, paket: str(x.paket), status: str(x.status), source: str(x.source), paid_until: tarih(x.paid_until), updated_at: tarih(x.updated_at) };
    });
  }
  async hakEdisler(): Promise<HakEdis[]> {
    const s = await getDocs(query(collection(this.db, 'settlements'), limit(1000)));
    return s.docs.filter((d) => d.data().demo_seed !== true)
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          shop_name: str(x.shop_name),
          period: str(x.period),
          tx_count: sayi(x.tx_count),
          gross: sayi(x.gross),
          net: sayi(x.net),
          commission_total: sayi(x.commission_total),
          platform_share: sayi(x.platform_share),
          agency_share: sayi(x.agency_share),
          status: str(x.status),
          paid_at: tarih(x.paid_at),
        };
      })
      .sort((a, b) => b.period.localeCompare(a.period));
  }
}
