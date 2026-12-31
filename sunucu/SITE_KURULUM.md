# www.rihven.com — sitenin kendi sunucumuzda yayını (nginx)

Kanonik adres **https://www.rihven.com**. `rihven.com`, `rıhven.com` (`xn--rhven-n4a.com`) ve `www.rıhven.com`
oraya kalıcı (301) yönlenir. API (`api.rihven.com`) aynı sunucuda, ayrı nginx dosyasıyla kurulur: uygulama deposu
`docs/VPS_KURULUM.md`. Bu belge yalnız siteyi anlatır.

> Şifre, özel anahtar ve sunucu parolası bu belgeye, depoya ya da sohbete yazılmaz. Komutları sunucuda kendiniz
> çalıştırın.

## 0. Bugünkü durum (31 Aralık 2026 denetimi)

| Kontrol | Sonuç |
|---|---|
| DNS (ad sunucuları `dns1/dns2.ovadns.com`) | `rihven.com`, `www`, `api`, `xn--rhven-n4a.com`, `www.xn--rhven-n4a.com` → `45.195.75.82` ✔ |
| Sunucu | nginx 1.20.1 (RHEL ailesi olabilir: Alma/Rocky; Ubuntu ise yollar §7'de) |
| `http://rihven.com`, `http://www` | geçici 302 → `muhammed2940.github.io/rihven` (bu belgeyle kaldırılacak) |
| `http://rıhven.com` | 301 → `https://rihven.com` ✔ (yeni yapılandırma bunu doğrudan www'ye götürür) |
| HTTPS | **yok**: 443'te bu adlara ait sertifika yok (tarayıcı "güvenli değil" der). §2'de alınır |
| E-posta (MX, SPF, DMARC) | **yok**: `info@rihven.com` şu an ileti alamaz (uygulama deposu `docs/ALAN_ADI_KURULUM.md` §5) |

## 1. Dizinler ve yayın kullanıcısı

```bash
sudo useradd --system --create-home --shell /bin/bash rihven-yayin     # yalnız GitHub yayını için
sudo mkdir -p /var/www/rihven/site /var/www/rihven/nginx /var/www/certbot
sudo chown -R rihven-yayin:rihven-yayin /var/www/rihven
sudo chmod 755 /var/www/rihven /var/www/rihven/site /var/www/rihven/nginx
command -v rsync || sudo dnf -y install rsync        # Ubuntu: sudo apt -y install rsync
```

İlk yayın gelene kadar sayfa boş kalmasın:

```bash
echo '<!doctype html><meta charset="utf-8"><title>Rıhven</title><p>Rıhven yakında.</p>' | sudo -u rihven-yayin tee /var/www/rihven/site/index.html >/dev/null
echo '<!doctype html><meta charset="utf-8"><title>Bulunamadı</title><p>Sayfa bulunamadı.</p>' | sudo -u rihven-yayin tee /var/www/rihven/site/404.html >/dev/null
```

Panel adresleri dosyası (her yayında GitHub iş akışı yenisini yazar; yoksa nginx açılmaz). Depodaki
`sunucu/nginx/paneller.ornek.conf` içeriği:

```bash
sudo -u rihven-yayin tee /var/www/rihven/nginx/paneller.conf >/dev/null <<'EOF'
map $uri $rihven_panel {
    default 0;
    ~^/(yonetim|acente-paneli|esnaf-paneli)/ 1;
}
EOF
```

**SELinux (RHEL ailesi):** nginx'in bu dizini okuyabilmesi için:

```bash
sudo semanage fcontext -a -t httpd_sys_content_t "/var/www/rihven(/.*)?"
sudo semanage fcontext -a -t httpd_sys_content_t "/var/www/certbot(/.*)?"
sudo restorecon -R /var/www/rihven /var/www/certbot
```

## 2. Sertifika (Let's Encrypt, tek sertifika dört ad)

1. Şu anki **geçici GitHub yönlendirmesini** kaldırın (rihven.com için yazılmış eski server bloğu; ör.
   `grep -rl "muhammed2940.github.io" /etc/nginx/`). `api.rihven.com` dosyasına dokunmayın.
2. Sertifika alınana kadar yalnız 80 portu: geçici dosya `/etc/nginx/conf.d/rihven-acme.conf`:

   ```nginx
   server {
       listen 80;
       listen [::]:80;
       server_name rihven.com www.rihven.com xn--rhven-n4a.com www.xn--rhven-n4a.com;
       location ^~ /.well-known/acme-challenge/ { root /var/www/certbot; }
       location / { return 302 https://muhammed2940.github.io/rihven$request_uri; }
   }
   ```

3. ```bash
   sudo nginx -t && sudo systemctl reload nginx
   sudo dnf -y install certbot            # Ubuntu: sudo apt -y install certbot
   sudo certbot certonly --webroot -w /var/www/certbot \
     -d rihven.com -d www.rihven.com -d xn--rhven-n4a.com -d www.xn--rhven-n4a.com \
     --cert-name rihven.com --agree-tos -m <ETKIN_E_POSTA> --no-eff-email
   ```

   (`<ETKIN_E_POSTA>`: süre uyarıları için çalışan bir adres; `info@rihven.com` e-posta kurulana dek çalışmaz.)

4. Yenileme otomatik (certbot zamanlayıcısı). Yenilenince nginx yeni sertifikayı alsın:

   ```bash
   echo -e '#!/bin/sh\nsystemctl reload nginx' | sudo tee /etc/letsencrypt/renewal-hooks/deploy/nginx.sh >/dev/null
   sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/nginx.sh
   sudo certbot renew --dry-run
   ```

## 3. Site yapılandırması

Depodaki `sunucu/nginx/rihven-site.conf` dosyasını sunucuya koyun, geçici dosyayı kaldırın:

```bash
sudo cp rihven-site.conf /etc/nginx/conf.d/rihven-site.conf     # Ubuntu: §7
sudo rm /etc/nginx/conf.d/rihven-acme.conf
sudo nginx -t && sudo systemctl reload nginx
```

`nginx -t` hata verirse yeniden yüklemeyin; çıktıyı geliştiriciye iletin. Dosya `.htaccess` kurallarının
(`site/src/htaccess.tpl`) karşılığıdır: https ve www yönlendirmesi, güvenlik başlıkları ve CSP, paneller ile
`/t/` için noindex/no-store ve kamera izni (esnaf paneli QR), önbellek süreleri, gzip, 404 sayfası, nokta
dosyaların gizlenmesi.

## 4. GitHub'dan otomatik yayın

Kendi bilgisayarınızda yalnız bu iş için bir anahtar üretin (parolasız; başka yerde kullanmayın):

```powershell
ssh-keygen -t ed25519 -C "rihven-github-yayin" -N '""' -f $HOME\.ssh\rihven-yayin
```

Açık anahtarı sunucuya ekleyin (`rihven-yayin.pub` içeriği):

```bash
sudo -u rihven-yayin mkdir -p -m 700 /home/rihven-yayin/.ssh
sudo -u rihven-yayin tee -a /home/rihven-yayin/.ssh/authorized_keys >/dev/null <<'EOF'
<rihven-yayin.pub İÇERİĞİ>
EOF
sudo chmod 600 /home/rihven-yayin/.ssh/authorized_keys
sudo restorecon -R /home/rihven-yayin/.ssh 2>/dev/null || true
```

Sunucu kimliği (bilgisayarınızda; çıktının tamamı bir gizli değer olur):

```powershell
ssh-keyscan -p 4383 -t ed25519 45.195.75.82     # SSH portu 4383
```

GitHub > `Muhammed2940/rihven` > Settings > Secrets and variables > Actions > **New repository secret**:

| Ad | Değer |
|---|---|
| `SUNUCU_HOST` | `45.195.75.82` |
| `SUNUCU_KULLANICI` | `rihven-yayin` |
| `SUNUCU_SSH_ANAHTARI` | `rihven-yayin` (özel anahtar) dosyasının tamamı |
| `SUNUCU_BILINEN` | `ssh-keyscan` çıktısı |
| `SUNUCU_PORT` | `4383` (sunucunun SSH portu) |

Gizli değerler tanımlanınca her yayın (web dalına push, 10 dakikalık zamanlı kontrol, "Run workflow") siteyi
sunucuya da yükler; gh-pages kopyası "noindex" önizlemeye döner. Zamanlı yayında gizli değerlerin geçmesi için
**main** dalındaki `.github/workflows/site-zamanli.yml`'de `secrets: inherit` satırı olmalı (kaynağı: web dalı
`tool/main-dali/site-zamanli.yml`).

## 5. Panel adresi değişince nginx'in yenilenmesi

Acenteye özel giriş adresi eklenince `paneller.conf` değişir; nginx'in yeniden yüklenmesi gerekir. Yayın
kullanıcısına yalnız bu iki komut için izin:

```bash
echo 'rihven-yayin ALL=(root) NOPASSWD: /usr/sbin/nginx -t -q, /usr/bin/systemctl reload nginx' | sudo tee /etc/sudoers.d/rihven-yayin
sudo chmod 440 /etc/sudoers.d/rihven-yayin && sudo visudo -c
```

İzin verilmezse yayın yine olur; iş akışı uyarı yazar, yeni panel adresinin başlıkları nginx elle
yenilenene dek genel başlıklarla gelir (sayfalar zaten `noindex` meta etiketi taşır).

## 6. Doğrulama

```bash
curl -sI http://rihven.com/          | grep -i location   # https://www.rihven.com/
curl -sI https://rihven.com/         | grep -i location   # https://www.rihven.com/
curl -sI https://xn--rhven-n4a.com/  | grep -i location   # https://www.rihven.com/
curl -sI https://www.rihven.com/     | grep -iE "^HTTP|strict|content-security|cache-control"
curl -sI https://www.rihven.com/destek | grep -i location # /destek/
curl -sI https://www.rihven.com/yonetim/ | grep -iE "x-robots|cache-control|permissions"
curl -s  https://www.rihven.com/robots.txt
curl -sI https://www.rihven.com/.htaccess | head -1       # 404
```

Tarayıcıda: ana sayfa, `/en/`, `/ar/`, bir yasal sayfa, `/yonetim/` girişi, `/esnaf-paneli/` (kamera izni),
bir Aile Takibi bağlantısı (`/t/#...`).

## 7. Ubuntu ise

Yapılandırma `conf.d` yerine: `sudo cp rihven-site.conf /etc/nginx/sites-available/rihven-site` ve
`sudo ln -s /etc/nginx/sites-available/rihven-site /etc/nginx/sites-enabled/`. Paket yöneticisi `apt`;
SELinux adımı yok. nginx 1.25'ten yeniyse `listen 443 ssl http2;` uyarı verir (çalışır); istenirse
`listen 443 ssl;` + `http2 on;` yazılır.

## 8. Yayından sonra (sahip)

- **Firebase** > Authentication > Settings > Authorized domains: `www.rihven.com` ve `rihven.com` (paneller
  `www` adresinden giriş yapar). Web API anahtarı yönlendiren ile kısıtlıysa iki adres de eklenir.
- **Google Search Console:** "Alan adı" mülkü `rihven.com` (DNS TXT doğrulaması, DNS panelinden), ardından
  Site haritaları > `https://www.rihven.com/sitemap.xml`. Bing Webmaster Tools'ta Search Console'dan içe aktarın.
- **Uygulama** (uygulama deposu `lib/core/config/site_config.dart`): `SITE_URL` varsayılanı şu an
  `muhammed2940.github.io/rihven`; HTTPS çalışınca `https://www.rihven.com` yapılır (yasal metinler, takip
  bağlantısı, harita manifesti). Mağaza girişlerindeki adresler: `docs/ALAN_ADI_KURULUM.md` §6.
- **E-posta:** MX/SPF/DMARC kayıtları kurulana dek `info@rihven.com` ileti almaz; sitede ve KVKK metninde bu adres
  görünüyor.
