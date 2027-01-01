# Geçiş: web deposu (yönetim paneli hariç) + Worker — Firebase kapsamı

Hedef: Firebase'de hiçbir veri kalmasın (FCM yalnız postacı, push'u sunucu gönderir). Sunucu: `https://api.rihven.com`
(umre-api, PHP + PostgreSQL; sözleşme uygulama deposu `server/umre-api/API_SOZLESME.md`).

## Bayrak (tek yer)

`site/src/config.ts`:

```ts
export const ARKA_UC = 'firebase' as 'firebase' | 'api';   // varsayılan 'firebase' (canlı)
export const PANEL_ARKA_UC = ARKA_UC;                          // yönetim paneli için takma ad (aynı bayrak)
export const API_MODU = ARKA_UC === 'api';
export const TAKIP_KAYNAK = ARKA_UC;                           // Aile Takibi bayrağı artık buna bağlı
```

- Derleme araçları (`tool/*.mjs`) aynı satırı `tool/arka_uc.mjs` ile okur; `ARKA_UC=api` ortam değişkeni ezer
  (kesme provası). API kökü `https://api.<ALAN>` (`data/ayarlar.json`), `API_URL` ortam değişkeni ezer.
- Worker: `wrangler.toml [vars] ARKA_UC = "firebase" | "api"` (ayrı bayrak; Worker ayrı yayınlanır).
- API modunda paneller Firebase paketini **hiç yüklemez** (veri katmanı `import()` ile seçilir).

## Kapsam tablosu

Durum: **H** = API karşılığı kodda hazır (bayrakla seçilir), **S** = sunucuda uç eksik (istek açıldı: uygulama deposu
`docs/gecis/ISTEKLER.md`, W-numaraları), **K** = kesmeden sonra silinecek Firebase kodu.

### Paneller (tarayıcı)

| Dosya | Firebase kullanımı | API karşılığı | Durum |
|---|---|---|---|
| `panel-ortak/oturum.ts` | Auth e-posta/şifre (`id<ID>@umrerehberim.app`), `users/{uid}` rol okuma | `panel-ortak/api-oturum.ts` (panel ajanı: JWT çifti, tek uçuş yenileme) + `panel-ortak/api-kisi.ts` (`apiKisiCoz`, `ApiPanelOturumu`: aynı rol/acente denetimi `/v1/me` `role` ile) | H (CORS: W1) |
| `panel-ortak/oturum.ts` `esnafGirisYap` | Auth `esnaf_<kod>@…` / `esnaf-<pin>` | `POST /v1/auth/merchant` | S (U1) |
| `panel-ortak/hesap.ts` `idHesabiAc` | İkincil FirebaseApp ile Auth hesabı + `login_ids` | `POST /v1/admin/accounts` (sunucu tek işlemde açar; acente panelinde `acente/api-veri.ts`) | H |
| `panel-ortak/kabuk.ts` destek kutusu | Firestore REST `platform_settings/app` | `lib/app-ayar.ts` → `GET /v1/public/settings/app` | H (CORS: W2) |
| `acente/veri.ts` oturum | bkz. oturum.ts | `acente/api-veri.ts` `ApiAcenteVeri` | H |
| `acente/veri.ts` `acente()` | `agencies/{A}` (ad, logo_base64, demo_seed) | `GET /v1/agencies/{A}` | H; logo yok (W6) |
| `acente/veri.ts` `ozet()` | `getCountFromServer` users/trips/hotels | liste uzunluğu (`/v1/users?type=misafir`, `/v1/trips`, `/v1/hotels`) | H |
| `acente/veri.ts` `dinle()` users | `onSnapshot users where agency_id` | `GET /v1/users?agency_id=&limit=5000` | H |
| trips / hotels / rooms | `onSnapshot` | `GET /v1/trips`, `/v1/hotels`, `/v1/rooms?agency_id=` | H |
| events | `onSnapshot events` | `GET /v1/events?agency_id=&limit=1000` | H |
| sos_alerts (açık) | `onSnapshot where status==active` | `GET /v1/sos?agency_id=&status=active` | H |
| agency_link_requests | `onSnapshot` | `GET /v1/agencies/{A}/link-requests` | H |
| trip_managers | `onSnapshot` | `GET /v1/trip-managers?agency_id=` | H |
| agency_codes | `onSnapshot` | `GET /v1/agencies/{A}/codes` | H |
| acente_ucretleri/{A} | `onSnapshot` | `GET /v1/muhasebe/acente-ucretleri/{A}` | H |
| muhasebe_hareketleri | `onSnapshot where acente_id, tur in` | `GET /v1/muhasebe/hareketler?acente_id=` (sunucu acente adminine türü kendisi süzer) | H |
| (canlılık) | onSnapshot | `GET /v1/rt/poll?k=agency:<A>,sos:<A>` 10 sn + tam yenileme 60 sn + yazma sonrası hemen | H |
| `kisiEkle` | Auth hesap + `users` + `ilk_sifreler` + RTDB `roles` + `guide_assignments` | `POST /v1/admin/accounts` (+ konaklama için `PATCH /v1/users/{uid}`; başarısızsa `DELETE`) | H |
| `kisiGuncelle`, `odayaYerlestir` | `updateDoc users` + RTDB `guide_assignments` | `PATCH /v1/users/{id}` (rehber yetkisini sunucu `trip_managers` / `rehber_uid`'den çözer) | H |
| `kisiSil` | `deleteDoc users`, `login_ids`, `ilk_sifreler`, RTDB `roles`, `guide_assignments`, `trip_managers` | bireysel: `POST /v1/users/{id}/unlink`; diğer: `DELETE /v1/trip-managers/…`, `PATCH rehber_uid:null`, `DELETE /v1/users/{id}` | H |
| `yeniGiris` | hesabı yeniden aç, eskisini sil, atamaları taşı | `POST /v1/admin/reset-secret {uid}` (aynı hesap) | H |
| `ilkSifreler` | `ilk_sifreler where agency_id` | `GET /v1/ilk-sifreler?agency_id=` | H |
| `konumlariDinle` | RTDB `locations/{A}` `onValue` | `GET /v1/locations?agency_id=` 15 sn | H |
| sefer/otel/oda/etkinlik yazma | `addDoc/updateDoc/deleteDoc/writeBatch` | `POST/PATCH/DELETE /v1/{trips,hotels,rooms,events}` (silmede bağlılar sunucuda) | H |
| `rehberAta` | `trip_managers` + RTDB | `POST /v1/trip-managers`, `DELETE /v1/trip-managers/{t}/{u}` | H |
| `sosGordum` / `sosCozuldu` | `updateDoc sos_alerts` | `POST /v1/sos/{id}/ack`, `/resolve {resolution:'resolved'}` | H |
| `talepOnayla` / `talepReddet` | batch users + link request, RTDB roles | `POST /v1/link-requests/{uid}/approve`, `DELETE /v1/link-requests/{uid}` | H |
| `kodUret` / `kodSil` | `runTransaction agency_codes` | `POST /v1/agencies/{A}/codes {ttl_seconds, note}`, `DELETE …/codes/{kod}` | H |
| `esnaf/veri.ts` dükkan | `onSnapshot shops/{id}` | `esnaf/api-veri.ts`: `GET /v1/shops/{id}` 60 sn | H |
| işlemler | `shop_transactions where shop_id [created_at>=] orderBy limit` | `GET /v1/shop-transactions?shop_id=&from=&limit=` 10 sn | H |
| değerlendirmeler | `shop_reviews where shop_id` | `GET /v1/shop-reviews?shop_id=` (anahtar `tx_id`) | H |
| iptal | `updateDoc status:iptal` | `POST /v1/shop-transactions/{id}/cancel {reason}` | H |
| kod / işlem / kupon okuma | `shop_tokens`, `shop_transactions`, `coupons` | `GET /v1/shop-tokens/{id}`, `/v1/shop-transactions/{id}`, `/v1/coupons/{code}` | H |
| işlem kaydı | tek batch (işlem + kupon kullanımı + sayaç + kod) | `POST /v1/shop-transactions {token_id, amount_gross, payment_method, note}` (hesap sunucuda) | H |
| dükkan bilgisi | `updateDoc shops` | `PATCH /v1/shops/{id}` | H; logo >16 KB yüklenemez (W7) |

### Site (tarayıcı, herkese açık)

| Dosya | Firebase kullanımı | API karşılığı | Durum |
|---|---|---|---|
| `components/BakimKontrol.astro` | Firestore REST `platform_settings/app` (web_bakim*) | `lib/app-ayar.ts` → `GET /v1/public/settings/app`; okunamazsa `bakim.json` | H (CORS: W2) |
| `pages/[...dil]/destek.astro` | Firestore REST destek alanları | `lib/app-ayar.ts` | H (CORS: W2) |
| `components/KurGuncelle.astro` | Firebase SDK `onSnapshot paketler` | `GET /v1/public/paketler` (bir kez; SDK yalnız firebase modunda dinamik yüklenir) | H (CORS: W2) |
| `lib/form.ts` destek formu | Firestore REST `:commit` → `leads` + `site_sayac` | `POST /v1/web/lead` (diğer formlar zaten buraya) | H; sunucu Firestore'a yazıyor (W3) |
| `pages/[...dil]/hesap-silme.astro` | — (zaten `POST /v1/web/deletion-request`) | aynı | sunucu Firestore'a yazıyor (W3) |
| `lib/takip.ts` + `pages/[...dil]/t.astro` | RTDB REST `tracking_public/{hash}` | `POST /v1/track` (kod zaten vardı; `TAKIP_KAYNAK = ARKA_UC`) | H |

### Derleme anı (Node, `tool/`)

| Dosya | Firebase kullanımı | API karşılığı | Durum |
|---|---|---|---|
| `lib/destek.ts` | Firestore REST `platform_settings/app` | `lib/app-ayar.ts` (aynı işlev) | H |
| `tool/firestore_aktar.mjs` site_icerik | Firestore REST liste | `GET /v1/public/site-icerik` | H |
| 〃 paketler | 〃 | `GET /v1/public/paketler` | H |
| 〃 acente_girisleri | 〃 (+ `logo_base64`) | `GET /v1/public/acente-girisleri` + `GET /v1/files/{logo_file_id}` | S (W4) |
| 〃 rehber_mekanlar + rehber_gorseller | 〃 (görsel base64) | `GET /v1/public/rehber-mekanlar`, `/v1/public/rehber-gorseller`, `/v1/files/{id}` | H |
| 〃 bakım + mağaza | Firestore REST `platform_settings/app` | `GET /v1/public/settings/app` | H |
| `tool/acente_aktar.mjs` | Firebase CLI girişiyle `agencies` | `GET /v1/public/acenteler` | S (W5) |
| `tool/rehber_ai/isle.mjs` (+ `.github/workflows/rehber-ai.yml`) | firebase-admin (hizmet hesabı): `rehber_ai_istekleri`, `rehber_mekanlar`, `rehber_gorseller`, `rehber_notlari` | `/v1/admin/rehber-ai-istekleri`, `/v1/files`, `/v1/admin/rehber-gorseller`, `/v1/admin/rehber-mekanlar/{id}`, `/v1/admin/rehber-notlari/{id}`; giriş `RIHVEN_API_ID`/`RIHVEN_API_SIFRE` (GitHub Secrets, yönetici rolünde hizmet hesabı) | S (W8: sahiplenme + durum yazma) |
| `tool/firebase_oku.mjs` | Firebase CLI ile salt okuma (envanter) | — (yalnız firebase modunda, kesmeden sonra silinir) | K |

### Worker (`umrerehberim/server/telsiz-token-worker`)

| Uç | Firebase kullanımı | Sunucu karşılığı | Worker'da (ARKA_UC=api) |
|---|---|---|---|
| `POST /token` | ID token + Firestore users/telsiz/trip_managers | `POST /v1/telsiz/token` (var) | 410 moved |
| `POST /purchase` | ID token + `entitlements`, `purchases` yazımı | `POST /v1/purchases/verify` (var) | 410 moved |
| `POST /push/genel` | Firestore `genel_bildirimler` + FCM | `POST /v1/genel-bildirimler` → push_outbox (var) | 410 moved |
| `POST /push/sos` | Firestore `sos_alerts` + FCM | `POST /v1/sos` → push_outbox (var) | 410 moved |
| `POST /push/duyuru` | Firestore `notifications` + FCM | `POST /v1/notifications` → push_outbox (var) | 410 moved |
| `POST /account/delete` | Auth + Firestore + RTDB silme | `DELETE /v1/users/{id}` (var) | 410 moved |
| `POST /ceviri` | yalnız ID token doğrulama | — (Workers AI Worker'da kalır) | umre-api jetonu `UMRE_API_JWKS` (genel anahtar) ile |
| `GET /veri` | yok | — | aynen kalır |

Plan: kesmeden sonra Worker = yalnız `/veri` + `/ceviri`. LiveKit gizli anahtarı sunucuya (`livekit_api_key/secret`, config.php)
taşınır; Worker'daki `LIVEKIT_*`, `FIREBASE_SA_JSON`, `PLAY_SA_JSON`, `ASC_*` gizlileri silinir (`wrangler secret delete`).
İleride `/ceviri` de sunucuya alınırsa (Workers AI REST API + hesap jetonu) Worker tamamen kapanabilir; şimdilik gerek yok.

## Kesme sırası (web + Worker)

1. Sunucu: W1–W8 ve U1 uçları yayında; `panel_origins` / `web_origins` listesinde `https://www.rihven.com` (ve kullanılan
   diğer site kökenleri).
2. Sunucu `auth_mode = 'pg'`, veri göçü tamam (veri ajanı).
3. Web: `config.ts` `ARKA_UC = 'api'` → derle → yayınla (`site-zamanli.yml` de bunu kullanır). Derleme öncesi
   `ARKA_UC=api node tool/firestore_aktar.mjs` ile prova: çıktı dosyaları (uzak.json, acente-girisleri.json, rehber-panel.json,
   bakim.json, magaza.json) firebase moduyla aynı olmalı.
4. GitHub Secrets: `RIHVEN_API_ID`, `RIHVEN_API_SIFRE` (rehber-ai). `FIREBASE_SERVICE_ACCOUNT` sonra silinir.
5. Worker: `wrangler.toml` `ARKA_UC = "api"`, `UMRE_API_JWKS` = sunucunun genel anahtarı → `npx wrangler deploy`.
6. Kesmeden sonra temizlik (K): `acente/veri.ts`, `esnaf/veri.ts`, `panel-ortak/oturum.ts` Firebase kısmı, `panel-ortak/hesap.ts`
   `idHesabiAc`, `KurGuncelle` firebase dalı, `lib/form.ts` `destekFirestore`, `lib/takip.ts` `istekFirebase`, `config.ts`
   `FIREBASE_WEB`/`FIREBASE_PROJE`/`RTDB_URL`, `tool/firebase_oku.mjs`, `package.json` `firebase` bağımlılığı,
   `htaccess.tpl` CSP'den `firestore.googleapis.com`, `identitytoolkit`, `securetoken`, `*.firebaseio.com`.

## Bilinen farklar ve açık işler

- Canlılık: Firestore anlık dinleme yerine yoklama (10–60 sn). SOS için `sos:<acente>` kanalı 10 sn'de bir yoklanır.
- Acente paneli misafir hesabı: Firebase'de 8 karakter şifre, API'de 6 haneli PIN (sunucu kuralı; uygulamayla aynı).
- Esnaf işlem kaydı: indirim/puan/komisyon sunucuda hesaplanır; panel kendi hesabını yalnız ekranda gösterir.
- Logo: acente DTO'sunda logo yok (W6); dükkân logosu 16 KB gövde sınırına takılır (W7).
- Uçtan uca deneme YAPILMADI (sunucu CORS'u ve pg modu canlı değil). Yapılan: `tsc` (yeni dosyalar hatasız), `astro build`
  (firebase ve api bayrağıyla ikisi de), Worker `npm test`.
