# Yönetim paneli: Firebase → kendi sunucumuz (PHP API) kapsamı

Bayrak: `site/src/config.ts` `ARKA_UC` (`PANEL_ARKA_UC` takma adı). `'firebase'` (varsayılan): `yonetim/firebase.ts`.
`'api'`: `yonetim/api-veri.ts` + `yonetim/api-alt.ts`, Firebase paketi yüklenmez (derlemede ayrı parça, yalnız dinamik içe aktarma).
Geliştirmede: `/yonetim/?arka=api` ya da `?arka=firebase` (yalnız `astro dev`; `yonetim/arka-uc.ts`).

Oturum: `panel-ortak/api-oturum.ts`. `POST /v1/auth/login {login_id, secret, device}` ile JWT alınır, yenileme tek uçuşlu
(`/v1/auth/refresh`), 401 `token_expired|invalid_token|token_revoked` gelirse bir kez yenilenip yeniden denenir. Yenileme
jetonu sekmeye bağlıdır: yeniden yüklemede oturum sürer, sekme kapanınca biter. Rol `GET /v1/me` `role` alanından okunur.
Canlı dinleme (onSnapshot) yerine aralıklı yenileme kullanılır (`yokla`): başvurular 20 sn, SOS/konum 15 sn, listeler 30 sn,
mobil listeler 60 sn. Sekme gizliyken beklenir. Her yazma işleminden sonra açık listeler hemen yenilenir.

## Eşleme

| Panel işlemi | Firestore / RTDB | API | Durum |
|---|---|---|---|
| Giriş, oturum, rol | Auth + `users/{uid}` | `/v1/auth/login`, `/refresh`, `/logout`, `/v1/me` | hazır |
| Başvurular listesi | `leads` onSnapshot | `GET /v1/admin/leads?limit=1000` (20 sn) | hazır |
| Başvuru güncelle / olay / not | `leads` + `olaylar` batch | `PATCH /v1/admin/leads/{id}` + `POST …/olaylar` | hazır |
| Başvuru olayları | `leads/{id}/olaylar` | `GET /v1/admin/leads/{id}` (`olaylar`) | hazır |
| Başvuru sil | deleteDoc | `DELETE /v1/admin/leads/{id}` (süper admin) | hazır |
| Başvuru belgesi | PHP | `GET /v1/admin/lead-file?id=` | hazır |
| E-posta kuyruğu / geçmiş | `email_outbox` + EmailJS | `POST/GET /v1/admin/email-outbox` (sunucu SMTP ile gönderir) | hazır (gövde + `POST …/{id}/retry`) |
| E-posta servisi (EmailJS) | `platform_settings/eposta` | kullanılmıyor (sunucu gönderir) | bilerek kaldırıldı |
| Hesap silme talepleri | `deletion_requests` | `GET /v1/admin/deletion-requests` | hazır |
| Paketler | `paketler` | `GET /v1/public/paketler`, `PUT /v1/admin/paketler/{id}` | hazır |
| Site içeriği | `site_icerik/{sayfa}` | `GET /v1/public/site-icerik/{sayfa}`, `PUT /v1/admin/site-icerik/{sayfa}` | hazır |
| Yayın durumu / iste | `site_icerik/_yayin` + PHP | `GET /v1/public/site-icerik`, `POST /v1/admin/site/publish`, `PUT …/site-icerik/_yayin {istendi}` | hazır |
| Destek/bakım ayarları | `platform_settings/app` | `GET /v1/settings/app`, `PUT /v1/admin/settings/app {data, merge:true}` | hazır (yazma son 15 dk giriş ister) |
| Satın almalar | `purchases` | `GET /v1/admin/purchases?from=&limit=2000` | hazır |
| Paket hakları | `entitlements` | `GET /v1/admin/entitlements` | hazır |
| Hak edişler | `settlements` | `GET /v1/settlements` | hazır |
| Acenteler listesi | `agencies` onSnapshot | `GET /v1/agencies` | hazır |
| Acente ekle/düzenle/durum/sil | `agencies`, `acente_girisleri` | `POST/PATCH/DELETE /v1/agencies[/{id}]`, `PUT/DELETE /v1/agencies/{id}/giris` | hazır; logo: `POST /v1/files (agency_logo)` + `PATCH /v1/agencies/{id} {logo_file_id}` (süper admin) |
| Kişiler | `users` onSnapshot | `GET /v1/users?agency_id=&limit=5000` | hazır |
| Kişi ekle | ikincil Firebase app + `login_ids` + RTDB `roles` | `POST /v1/admin/accounts` | hazır |
| Giriş bilgisi yenile | yeni hesap (Firebase) | `POST /v1/admin/reset-secret` (aynı ID, yeni şifre) | hazır |
| İlk şifre | `ilk_sifreler` | `GET /v1/ilk-sifreler/{uid}` | hazır |
| Acenteye ata | transaction + RTDB `roles` | `PATCH /v1/users/{id} {agency_id}`; bireysel: `POST /v1/link-requests/{uid}/approve`, `POST /v1/users/{id}/unlink` | hazır |
| Kişi kaldır | deleteDoc + temizlik | `DELETE /v1/users/{id}` | hazır |
| Kişinin konumu | RTDB `locations/{a}/{uid}` | `GET /v1/locations/{uid}` (15 sn) | hazır |
| Paket ata/kaldır/izle | `entitlements` + `audit_logs` | `PUT/DELETE/GET /v1/admin/entitlements/{uid}` | hazır |
| Mobil listeler | `trips, hotels, rooms, events, notifications, currencies, shops, *_prayer_times` | `/v1/trips`, `/v1/hotels`, `/v1/rooms`, `/v1/events`, `/v1/notifications`, `/v1/currencies`, `/v1/shops`, `/v1/public/prayer-times` | hazır (vakitler: yalnız elle düzeltilen günler) |
| SOS listesi / gördüm / çözüldü | `sos_alerts` | `GET /v1/sos?status=active`, `POST /v1/sos/{id}/ack`, `POST …/resolve` | hazır |
| Saha konumları | RTDB `locations/{a}` | `GET /v1/locations?agency_id=` (acente başına) | hazır |
| Acente/sefer duyurusu | `notifications` | `POST /v1/notifications`, `GET /v1/notifications`, `DELETE /v1/notifications/{id}` | hazır (gönderen adı listede yok) |
| Genel bildirim (tüm uygulamalar) | `genel_bildirimler` | `GET/POST/DELETE /v1/admin/genel-bildirimler` | hazır |
| Seferler (duyuru hedefi) | `trips` | `GET /v1/trips?agency_id=` | hazır |
| Gezilecek yerler | `rehber_mekanlar` | `GET /v1/public/rehber-mekanlar`, `PUT/DELETE /v1/admin/rehber-mekanlar/{id}` | hazır |
| Rehber görseli | `rehber_gorseller` (base64) | `POST /v1/files (kind=rehber_gorsel)`, `POST/DELETE /v1/admin/rehber-gorseller`, `GET /v1/files/{id}` | hazır |
| Rehber notu | `rehber_notlari` | `GET/PUT/DELETE /v1/admin/rehber-notlari[/{id}]` | hazır |
| Yapay zekâ istekleri | `rehber_ai_istekleri` | `GET/POST/DELETE /v1/admin/rehber-ai-istekleri` | hazır |
| Muhasebe hareketleri | `muhasebe_hareketleri` | `GET/POST/PATCH/DELETE /v1/muhasebe/hareketler` | hazır |
| Acente ücret sözleşmesi | `acente_ucretleri` | `GET/PUT /v1/muhasebe/acente-ucretleri/{id}` | hazır |
| Hacı sayısı | count(users) | `GET /v1/users?agency_id=&type=misafir` | hazır |
| Gelen kutusu | API | `/v1/admin/posta/*` (aynı, `apiJetonu()` artık kendi JWT) | hazır |

## Kesme öncesi gerekenler
1. Sunucu uçları İ1–İ5 canlıda (91b875a). Girişli bölümler personel hesabıyla henüz denenmedi.
2. Rehber görselleri taşımada aktarılmamış (`rehber_gorseller` boş; sunucu ajanına bildirildi).
3. Site derlemesi (`tool/firestore_aktar.mjs` vb.) içerik, paket ve rehber verisini hâlâ Firestore'dan okuyor; panel API'ye
   yazınca site derlemesinin de API'den okuması gerekir (web genel: webdiger ajanı).
4. CSP: `connect-src` `https://api.ALAN` içeriyor (yeterli). Rehber görseli data: URL'ye çevrilerek gösterilir.

## API modunda kalan Firebase kullanımı
Yok. Panelin API yolu `firebase/*` içe aktarmaz (derleme çıktısında doğrulandı: `api-veri`, `api-oturum`, `panel-yollari`
parçalarında Firebase yok). `firebase.ts` ve `*-verisi.ts` dosyaları yalnız `'firebase'` modunda dinamik yüklenir; kesme
sonrası silinebilir.
