# Umre Rehberim – web sitesi

Kullanıcıyla her zaman **Türkçe** konuş.

## Bağlam
- "Umre Rehberim" bir Flutter umre rehberi uygulaması. **Mobil uygulama ayrı depoda:** `C:\dev\umrerehberim`.
  Bu depo **yalnız web**; uygulama deposuna web kodu yazma (şişmesin).
- Mimari: `docs/MIMARI.md`. İş listesi: `docs/YAPILACAKLAR.md` (biten maddeyi `[x]` yap).
- Yönetim paneli: `site/src/yonetim/`, sözleşme `docs/YONETIM_SOZLESME.md` (veri, kurallar, PHP uçları).
- Alan adı `rihven.com` (2026-12-31; `rıhven.com` = `xn--rhven-n4a.com` de alındı, www.rihven.com'a yönlenir). Kanonik
  adres `https://www.rihven.com`. Tek ayar: `site/src/data/ayarlar.json` `ALAN` → `site/src/config.ts`.
- Firebase projesi `umrerehberim-cc99e` (Spark plan, Cloud Functions yok). Sunucu tarafı işler
  PHP servisi `umre-api` ile (uygulama deposunda `server/umre-api`, kendi VPS'imize nginx ile: `docs/VPS_KURULUM.md`).

## Uygulama deposundan okunacaklar (salt okunur kaynak)
- Paket adları/fiyatları: `C:\dev\umrerehberim\lib\l10n\parts\paketler.json`
- Gezilecek yerler, Harem kapıları: `C:\dev\umrerehberim\lib\features\info_screen\data\*.dart`
- Firestore kuralları: `C:\dev\umrerehberim\firestore.rules` (yeni koleksiyon gerekirse orada değişir,
  `tool/rules-test` ile testlenir; bunu uygulama oturumuna bildir)
- PHP servis: `C:\dev\umrerehberim\server\umre-api` (yeni web uç noktaları buraya eklenir)

## Teknoloji
- Astro (statik) + Tailwind, `site/` klasöründe. WordPress yok.
- Diller: TR (varsayılan), EN, AR (sağdan sola).
- Tasarım uygulamayla aynı: emerald `#235347`, `#163832`, `#0B2B26`, sage `#8EB69B`, mint `#DAF1DE`,
  zemin `#F3F8F4`; yuvarlak köşeli kartlar. Yeni marka dili icat etme.
- Yayın: web dalına push → GitHub Actions derler → gh-pages (önizleme) + kendi sunucumuz (nginx, rsync/SSH).
  Sunucu kurulumu ve nginx: `sunucu/SITE_KURULUM.md`, `sunucu/nginx/rihven-site.conf` (`.htaccess` ile eşdeğer tutulur).

## Kurallar
- Gizli bilgi (servis hesabı, PayTR anahtar/tuz, SMTP şifresi) bu depoya, siteye ve sohbete GİRMEZ.
- Herkese açık site Firestore'a doğrudan yazmaz; formlar `api.ALAN` üzerinden. İstisna: yönetim paneli
  (`/yonetim/`) giriş yapmış yetkili personel adına doğrudan yazar, Firestore kuralları korur (sahip kararı
  2026-12-11; sözleşme `docs/YONETIM_SOZLESME.md`).
- Kişisel veri URL'ye konmaz. Google Analytics yok, çerezsiz analitik.
- Metinler Türkçe ve uygulamadaki metinlerle tutarlı. Yasal metinler avukat onayından önce "taslak".
- Commit yalnız istenince (yedek commit serbest).
