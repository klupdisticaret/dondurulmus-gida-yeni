# Dondurulmuş Gıda — Lead Paneli + Admin Paneli

Meta (Facebook) reklamından gelen müşteriyi karşılayan **ön teklif funnel'ı** + sana özel
**admin/CRM paneli**. Sunucu gerektirmez (saf HTML/CSS/JS), **GitHub Pages** ile yayınlanır.

> Bu proje, "Dondurulmuş Meyve" panelinin birebir aynısıdır; farkı: **ayrı bir GitHub Pages
> reposu** ve **ayrı bir Supabase projesi** kullanır. Leadler eski panelle karışmaz.

Kapsam: **dondurulmuş meyve · sebze · deniz ürünleri · bakliyat**.

## Parçalar

| Dosya | Ne yapar |
|---|---|
| `index.html` | **Lead formu (funnel).** Adım adım: ürün grubu → ürün → tonaj → bütçe → zaman → tecrübe → firma/iletişim. Otomatik puanlama (A/B/C/D → Düşük/Takip/Sıcak/VIP), sonuç mesajı, WhatsApp'a gönder / PDF indir / Google Takvim / ön teklif aralığı. |
| `admin.html` | **Admin paneli.** Supabase girişiyle: leadler, istatistik, müşteri kartı (CRM), süreç takibi (Teklif → Toplantı → Sipariş → Kalite Kontrol → Sevkiyat → Teslimat), CSV içe aktarma, ziyaretçi düşüş raporu. |
| `tedarik.html` | Tedarik / RFQ modülü (admin tarafı — opsiyonel). |

## Ayarlar — `js/config.js`

Sadece bu dosya düzenlenir:
- `WHATSAPP`, `EMAIL`, `BRAND` — iletişim / marka
- `SUPABASE_URL`, `SUPABASE_KEY` — bu panelin kendi Supabase projesi (publishable key)
- `META_PIXEL_ID` — bu panele **ayrı** bir pixel; hazır olunca yaz (şimdilik boş = takip kapalı)
- `MEETING_SLOTS`, `PRICE_TIERS`, `SCORE_THRESHOLDS`

## Supabase kurulumu

1. Yeni Supabase projesi (bu panele özel).
2. **SQL Editor** → `sql/kurulum.sql` içeriğinin tamamını yapıştır → **Run**.
   (Tablolar + izinler + görüşme rezervasyon fonksiyonları. Tekrar çalıştırılabilir.)
3. **Authentication → Users → Add user** → kendine e-posta + şifre (Auto Confirm açık).
   Bu bilgi = `admin.html` girişin.
4. `js/config.js` içindeki `SUPABASE_URL` / `SUPABASE_KEY` bu projenin değerleri olmalı.

## GitHub Pages ile yayınlama

1. GitHub'da yeni repo (ör. `dondurulmus-gida`).
2. Bu klasördeki tüm dosyaları repoya yükle (`index.html` kök dizinde).
3. Repo → **Settings → Pages** → Source: **GitHub Actions** (repoda `.github/workflows/pages.yml` hazır)
   veya **Deploy from a branch → main / (root)**.
4. Yayın adresi: `https://KULLANICIADIN.github.io/dondurulmus-gida/`
   Admin: aynı adresin sonuna `admin.html`.
5. Meta reklamındaki butonu bu adrese yönlendir.

## Sunucusuz sınırlar

- WhatsApp/e-posta otomatik gönderilmez; müşterinin uygulaması ön-doldurulmuş mesajla açılır.
- Google Meet otomatik oluşmaz; "Google Takvime Ekle" linki verilir.
- Lead verileri Supabase'e düşer; admin paneli yalnız senin girişinle okur (RLS açık).

## Ön fiyat uyarısı

Tüm tekliflerde: *Bu teklif ön değerlendirme niteliğindedir. Nihai fiyat; ürün kalitesi,
sezon, stok, ambalaj, miktar ve teslim şekline göre netleşir.*
