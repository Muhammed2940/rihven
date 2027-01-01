// Derleme araçları için arka uç seçimi: site/src/config.ts'deki TEK bayrak (ARKA_UC) okunur; ARKA_UC ortam
// değişkeni verilirse o geçerli (ör. kesme provası: ARKA_UC=api node tool/firestore_aktar.mjs).
// API kökü config.ts ile aynı: https://api.<ALAN> (ALAN: site/src/data/ayarlar.json); API_URL ortam değişkeniyle ezilebilir.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function configBayragi() {
  try {
    const metin = readFileSync(fileURLToPath(new URL('../site/src/config.ts', import.meta.url)), 'utf8');
    const m = metin.match(/export const ARKA_UC\b[^=]*=\s*'(firebase|api)'/);
    return m ? m[1] : 'firebase';
  } catch {
    return 'firebase';
  }
}

function alan() {
  try {
    return JSON.parse(readFileSync(fileURLToPath(new URL('../site/src/data/ayarlar.json', import.meta.url)), 'utf8')).ALAN || '';
  } catch {
    return '';
  }
}

const ortam = process.env.ARKA_UC;
export const ARKA_UC = ortam === 'api' || ortam === 'firebase' ? ortam : configBayragi();
export const API_MODU = ARKA_UC === 'api';
export const API_URL = (process.env.API_URL || `https://api.${alan()}`).replace(/\/+$/, '');

/** GET <API_URL><yol> → JSON. 404 → null. Kimlik yok (yalnız /v1/public/* ve herkese açık dosyalar). */
export async function apiGet(yol, { zamanAsimi = 10000 } = {}) {
  const r = await fetch(API_URL + yol, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(zamanAsimi) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${yol}: HTTP ${r.status}`);
  return r.json();
}

/** GET <API_URL><yol> → ham bayt (Buffer). */
export async function apiBayt(yol, { zamanAsimi = 20000 } = {}) {
  const r = await fetch(API_URL + yol, { signal: AbortSignal.timeout(zamanAsimi) });
  if (!r.ok) throw new Error(`${yol}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
