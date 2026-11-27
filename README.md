# Üniversite IT Destek Sistemi

WhatsApp grup mesajlarından otomatik destek kaydı oluşturan, Türkçe yönetim panelli IT destek sistemi.

## Mimari

| Bileşen | Teknoloji | Port |
|---------|-----------|------|
| Panel (web) | React + TypeScript (Vite) | 5173 |
| API | Node.js + TypeScript (Express) | 3001 |
| WhatsApp servisi | Node.js + `whatsapp-web.js` | 3002 |
| Veritabanı | PostgreSQL 16 | 5432 |

WhatsApp bağlantısı **ayrı, sürekli çalışan** bir Node.js servisidir. Oturum dosyaları sunucuda kalıcı saklanır.

> **Uyarı:** Bu sistem Meta’nın resmî grup API’si dışında WhatsApp Web oturumu (`whatsapp-web.js`) kullanır. Bağlantı kopması, oturum düşmesi veya hesap kısıtlaması riski vardır. Kurumsal / üretim kullanımında resmi API veya onaylı entegrasyonlar tercih edilmelidir.

## Hızlı kurulum (geliştirme)

### 1) Önkoşullar

- Node.js 20+
- Docker Desktop (PostgreSQL için)
- Chromium bağımlılıkları (WhatsApp Web için; Windows’ta Puppeteer kendi Chromium’unu indirir)

### 2) Ortam dosyası

```bash
copy .env.example .env
```

Gerekirse `.env` içindeki şifre ve gizli anahtarları değiştirin.

### 3) Bağımlılıklar

```bash
npm install
npm run install:all
```

### 4) Veritabanını başlat ve migration çalıştır

```bash
npm run db:up
npm run db:migrate
npm run db:seed
```

İlk yönetici hesabı (varsayılan):

- **E-posta:** `admin@universite.edu.tr`
- **Şifre:** `Admin123!`

### 5) Servisleri başlat

Ayrı terminallerde:

```bash
npm run dev:api
npm run dev:whatsapp
npm run dev:web
```

veya tek komutla (kök `concurrently`):

```bash
npm install
npm run dev
```

### 6) Panele girin

Tarayıcı: [http://localhost:5173](http://localhost:5173)

## WhatsApp QR bağlantısı (adım adım)

1. Yönetici hesabıyla panele giriş yapın.
2. Sol menüden **WhatsApp Bağlantısı** sayfasını açın.
3. **Bağlan** düğmesine basın.
4. Panelde gerçek WhatsApp Web QR kodu görünür (QR süresi dolunca güncel kod gelir).
5. Telefonda: **WhatsApp → Bağlı Cihazlar → Cihaz Bağla** menüsünden QR’ı okutun.
6. Durum **Bağlandı** olunca **Grupları yenile** ile hesap gruplarını yükleyin.
7. Üniversite WhatsApp grubunu **Kaynak yap** ile seçin (eşleştirme görünen ad değil, WhatsApp grup kimliğiyledir).
8. İsterseniz **IT Ekip Grubu bildirimi**ni açıp ayrı bir ekip grubu seçin.
9. Kaynak gruba `IT: test mesajı` yazın; kayıt panele `IT-0001` biçiminde düşer.

Mesaj dinleme **yalnızca kaynak grup seçildikten sonra** başlar. Eski sohbet geçmişi toplu içe aktarılmaz.

## Gerçek WhatsApp olmadan test

Yalnızca geliştirme ortamında:

```bash
npm run seed:demo
```

Bu komut:

- Yönetici ve teknisyen hesapları oluşturur
- Doğru / yanlış `IT` eşleşmelerini simüle eder
- Farklı gruptan mesajların yok sayıldığını doğrular
- Aynı mesajın tekrarında tek kayıt oluştuğunu doğrular
- Çözülen kaydın yeniden açılmasını doğrular

Demo hesaplar:

| Rol | E-posta | Şifre |
|-----|---------|-------|
| Yönetici | `admin@universite.edu.tr` | `Admin123!` |
| Teknisyen | `teknisyen@universite.edu.tr` | `Tech123!` |

Birim testleri:

```bash
npm test
```

## Docker / Coolify ile çalıştırma

Tek compose dosyasında **web + api + whatsapp + postgres** birlikte ayağa kalkar.

```bash
cp .env.example .env
# .env içinde JWT_SECRET, POSTGRES_PASSWORD, SMTP_PASS vb. değiştirin
docker compose up -d --build
```

Panel (yerel): http://localhost

### Coolify deploy (GitHub)

1. Repo: `https://github.com/mekanizma/ITSUPPORT`
2. Coolify → **New Resource** → **Docker Compose**
3. Bu GitHub deposunu bağlayın (`docker-compose.yml` kökte)
4. Environment variables olarak en az şunları girin:
   - `POSTGRES_PASSWORD`
   - `JWT_SECRET`
   - `WHATSAPP_INTERNAL_SECRET`
   - `APP_PUBLIC_URL` → panelin public URL’i (örn. `https://it.example.com`)
   - `SMTP_*` (e-posta bildirimleri için)
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` (ilk yönetici)
5. Domain’i **web** servisine bağlayın (port 80)
6. Deploy edin

Notlar:

- Frontend `/api` isteklerini nginx üzerinden API’ye proxyler; ayrı API domain’i gerekmez.
- WhatsApp oturumu `wa_session` volume’da kalır; QR panelden okutulur (headless Chromium).
- API açılışında migration + admin seed otomatik çalışır.

## Roller

- **Yönetici:** WhatsApp bağlantısı, gruplar, kullanıcılar, destek kayıtları
- **Teknisyen:** Destek kayıtlarını görme, üstlenme ve güncelleme (WhatsApp ayarlarına erişemez)

Yetki kontrolleri sunucuda uygulanır.

## Destek kaydı kuralları

- Kaynak gruptaki yeni mesajlarda `IT` ayrı bir kelime olarak (büyük/küçük harf duyarsız) aranır.
- Örnek eşleşenler: `IT: B Blok…`, `it yazıcı…`, `Lütfen IT ekibi…`
- Eşleşmeyenler: `git`, `bit`, `kritik` tek başına
- `wa_message_id` veritabanında benzersizdir; tekrarlayan mesaj ikinci kayıt/bildirim oluşturmaz
- Eşleşmeyen mesaj içerikleri ve ilgisiz sohbetler saklanmaz / loglanmaz
- QR, oturum dosyaları ve erişim bilgileri loglara yazılmaz

## Teslim notu

Gerçek bir WhatsApp hesabıyla QR bağlantısı bu ortamda test edilmemiş olabilir. Panel, API, migration, örnek veri simülasyonu ve birim testleri yerel olarak doğrulanmalıdır. QR doğrulaması için yönetici panelinden gerçek cihaz bağlayın.
