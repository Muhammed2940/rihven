// Panel adresleri, roller ve giriş hatası tipi. Firebase'e BAĞLI DEĞİL: API modundaki paneller (api-oturum.ts)
// Firebase paketini hiç yüklemeden bunları kullanır. oturum.ts geriye uyumluluk için hepsini yeniden dışa verir.

export const KOK_ID = '1000146';

export type PanelTuru = 'yonetim' | 'acente' | 'esnaf';
/** Panel adresleri (site köküne göre). */
export const PANEL_YOLU: Record<PanelTuru, string> = { yonetim: 'yonetim/', acente: 'acente-paneli/', esnaf: 'esnaf-paneli/' };
export const PANEL_AD: Record<PanelTuru, string> = { yonetim: 'Yönetim paneli', acente: 'Acente paneli', esnaf: 'Esnaf paneli' };
/** Hangi rol hangi panele girer. Rehberin ekranları mobil uygulamadadır. */
export const PANEL_ROLLERI: Record<PanelTuru, string[]> = {
  yonetim: ['super_admin', 'yonetici', 'destek', 'muhasebe'],
  acente: ['acente_admin'],
  esnaf: ['esnaf'],
};

/** Giriş ekranında gösterilen hata; yanlış panele girildiyse doğru panelin bağlantısı. */
export type GirisHatasi = { mesaj: string; bag?: { metin: string; href: string } };

export function panelAdresi(p: PanelTuru) {
  // Paneller site kökünün bir alt klasöründe (/<base>/yonetim/, /<base>/acente-paneli/).
  return new URL(`../${PANEL_YOLU[p]}`, document.baseURI).pathname;
}

/** Rol bu panele girebilir mi? Giremiyorsa giriş ekranında gösterilecek hata (oturum.ts kisiCoz ile aynı metinler). */
export function panelRolHatasi(panel: PanelTuru, rol: string): GirisHatasi | null {
  if (PANEL_ROLLERI[panel].includes(rol)) return null;
  const dogru = (Object.keys(PANEL_ROLLERI) as PanelTuru[]).find((p) => PANEL_ROLLERI[p].includes(rol));
  if (dogru) return { mesaj: `Bu hesap ${PANEL_AD[dogru].toLocaleLowerCase('tr')} hesabı.`, bag: { metin: `${PANEL_AD[dogru]}ne git`, href: panelAdresi(dogru) } };
  if (rol === 'rehber') return { mesaj: 'Rehber ekranları mobil uygulamada. Rıhven uygulamasına aynı ID ve şifreyle girin.' };
  return { mesaj: `Bu hesabın ${PANEL_AD[panel].toLocaleLowerCase('tr')} yetkisi yok.` };
}
