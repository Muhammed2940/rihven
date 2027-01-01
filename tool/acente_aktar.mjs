// Yalnız aktif, gerçek acentelerin herkese açık bilgilerini derlemede aktarır.
// ARKA_UC 'firebase': Firebase CLI girişi gerekir; Firestore'a yazmaz. 'api': GET /v1/public/acenteler (girişsiz;
// yalnız aktif ve demo olmayan acenteler, ALANLAR; uç sunucu isteği docs/gecis/ISTEKLER.md). Hatalarda mevcut kopya korunur.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { API_MODU, apiGet } from './arka_uc.mjs';

const hedef = fileURLToPath(new URL('../site/src/data/acenteler.json', import.meta.url));
const ALANLAR = ['name', 'description', 'address', 'phone', 'email'];

export function acenteleriSec(kayitlar) {
  return kayitlar
    .filter((b) => b.is_active === true && b.demo_seed !== true)
    .map((b) => ({
      id: b.id,
      ...Object.fromEntries(ALANLAR.map((alan) => [alan, typeof b[alan] === 'string' ? b[alan].trim() : ''])),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

async function apiAcenteleri() {
  const j = await apiGet('/v1/public/acenteler');
  if (j === null) throw new Error('uç yok');
  // Sunucu yalnız aktif ve gerçek acenteleri verir; süzgeç yine de uygulanır (is_active yoksa aktif sayılır).
  return (Array.isArray(j.items) ? j.items : []).map((b) => ({ ...b, is_active: b.is_active !== false, demo_seed: b.demo_seed === true }));
}

async function main() {
  if (process.env.UZAK_CEKME === '0') return console.log('[acente_aktar] UZAK_CEKME=0, atlandı');
  try {
    const kayitlar = API_MODU ? await apiAcenteleri() : await (await import('./firebase_oku.mjs')).belgeler('agencies', { alanlar: [...ALANLAR, 'is_active', 'demo_seed'] });
    const liste = acenteleriSec(kayitlar);
    const yeni = JSON.stringify(liste, null, 2) + '\n';
    const eski = await readFile(hedef, 'utf8').catch(() => '');
    if (yeni !== eski) {
      // Yarım yazılmış bir dosya bırakmamak için başarılı aktarımı atomik değiştir.
      await writeFile(`${hedef}.tmp`, yeni, 'utf8');
      await rename(`${hedef}.tmp`, hedef);
    }
    console.log(`[acente_aktar] ${liste.length} aktif, gerçek acente`);
  } catch {
    // Kimlik sağlayıcısının hata gövdesi gizli değer içerebilir; günlüğe aktarma.
    console.warn('[acente_aktar] Okunamadı (ağ/Firebase CLI girişi/dosya erişimi); mevcut acenteler.json korunuyor.');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
