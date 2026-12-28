# HendeseLab EDA

[English](./README.md)

Şematikten üretim dosyalarına kadar elektronik kart tasarımı için açık kaynaklı uygulama. Tarayıcıda ve Windows masaüstünde çalışır; projeleriniz kendi bilgisayarınızda kalır.

> **Durum:** Etkin geliştirme aşamasında. Hazır devreler ve çıktılar yazılım testlerinden geçer, ama üretilmiş kartlarla doğrulanmadı. Üretime göndermeden önce şemayı, footprint'leri ve Gerber dosyalarını kendiniz inceleyin.

## Özellikler

- **Çoklu Sayfalı Şematik Editörü (ISO 5457):** A4 / A3 / A2 / A1 yatay & dikey çizim paftaları, bölge ızgarası, antet bloğu (`Rev / Sayfa 1/N`), çoklu şematik sayfaları ve küresel ağ etiketleri (`VOUT`, `GND`, `VCC`) ile sayfalar arası otomatik elektriksel bağlantı, varsayılan bağlı (rubber-band) sürükleme & `Ctrl+Sürükle` ile yoldan ayırma.
- **Çok Katmanlı PCB Tasarımı & Kontrollü Empedans (2 / 4 / 6 Katman):** KiCad 45°/90°/serbest etkileşimli yol çizici, akıllı pad mıknatıslama, `V` ile çok katmanlı via + katman geçişi, `F` ile ön/arka yüzey çevirme, GND bakır dolgu bölgesi, 2D/3D kart görünümü ve Microstrip / Stripline / Diferansiyel Çift (`50 Ω`, `75 Ω`, `90 Ω USB`, `100 Ω ETH`) genişlik sentezleyici + kesit diyagramı.
- **Kart Konturu, Katmanlar ve Çizim:** Kart ölçüsü sayı girerek, köşelerden çekerek veya Edge.Cuts katmanında elle çizilerek belirlenir; iç kesimler aynı katmandadır. Bakır, macun, maske, serigrafi, montaj, courtyard, Margin ve kullanıcı katmanlarının tümüne çizgi, yay, şekil, metin, tablo ve ölçü eklenir; çizimler Gerber ve KiCad çıktısına girer. Görünüm panelinde katman, nesne ve ağ görünürlüğü, ön ayarlar, kayıtlı görünümler ve seçim filtresi bulunur.
- **Yerleştirilebilir Paneller:** Projeler, Gezgin, Özellikler, Görünüm ve Mesajlar panelleri sabitlenir, kenara gizlenir, kapatılır, sürüklenerek taşınır ve boyutlandırılır. Hazır düzenler ve adla kaydedilen kendi düzenleriniz vardır; F4 panelleri, F11 çizim dışındaki her şeyi gizler.
- **Ağ Adları:** Adlar şematikte hatların, PCB'de ped ve yolların üzerinde yazar. Hatta çift tıklayarak ya da Gezgin, Özellikler ve Ağlar listesinden değiştirilir; şematik, bakır, ağ sınıfları ve kurallar birlikte güncellenir.
- **24 Hazır Devre:** ESP32-S3 kartı, USB-UART, LiPo şarj ve güç yolu, 12 V → 5 V / 3 A buck, INA226 güç ölçer, 4 kanal 0–10 V ADC, 4–20 mA alıcı, CAN, izoleli röle, çift motor sürücü, PWM kısıcı, BME688 sensör, 10 dB RF zayıflatıcı ve diğerleri. Değer hesapları şemanın üzerindedir; ERC, DRC ve Gerber geri doğrulaması bulgusuz geçer. Kartlar gerçek donanım olarak üretilip ölçülmedi.
- **Bloklar:** Devrenin bölümleri dikdörtgen veya serbest biçimli bloklarla çerçevelenir. Blok seçilince boyutu, köşeleri, başlığı, açıklaması, rengi ve kenarı değiştirilir; istenirse içindekilerle birlikte taşınır.
- **Projeler ve Kayıt:** Yeni proje penceresi, varsayılan kayıt klasörü, kaydet / farklı kaydet / aç ve kapatırken kaydetme sorusu.
- **Yol ve Bölge Düzenleme:** Yollar, vialar ve şematik kablolar tutulup çekilerek gride oturan yeni yerine alınır, bağlantılar korunur. Bakır bölgeler köşe köşe çizilir; köşeleri, kenarları, boşlukları, dolgu biçimi ve pad bağlantısı sonradan değiştirilir. Via dikişi, RF hatları için via dizisi ve sağ tık menüleri vardır.
- **3B Görünüm:** Kütüphanedeki parçaların gövdeleri gerçek ölçüleriyle çizilir; kart GLB, STL, OBJ ve WRL olarak dışa aktarılır.
- **Fareyle Düzenleme:** Şematikte ve PCB'de sol tuşla sürükleyerek kutu seçimi ve grup taşıma, basılı tutup sürükleyerek yol çizme, tekerlekle imlece yakınlaşma, orta tuşla kaydırma, yan tuşlarla geri/ileri alma. PCB gridi 0,001 mm'den 100 mm'ye kadar ayarlanır; footprint, yol, via, çizim ve metin için ayrı grid verilebilir.
- **SPICE Simülasyon & RF Studio:** 501 noktalı MNA AC Bode analizi, Geri-Euler Transient basamak yanıtı, parametrik tarama, Smith Chart, Touchstone 1.x (`.s1p`/`.s2p`), Rollett K/Δ/μ kararlılık ve mikroşerit analizörü.
- **Üretim Çıkışı (Manufacturing Release Gate):** Yalnızca fiziksel bileşenleri içeren BOM (`.csv`), Pick & Place (`.csv`), tüm aktif bakır katmanları için RS-274X Gerber (`.gbr`), Excellon NC Drill (`.drl`), KiCad 8 S-Expression (`.kicad_pcb`) ve SHA-256 doğrulama manifesti.
- **Dosyadan Doğrulama (CAM):** Yazılan Gerber ve delik dosyaları geri okunur, bakır bağlantıları şematikle ağ ağ karşılaştırılır; uyuşmazlık varsa üretim kapısı kapanır. Dolgular Gerber'e gerçek poligon olarak yazılır, PTH ve NPTH delikler ayrı dosyadadır.
- **Kural Tabanlı Oto-Yönlendirici:** Net sınıfı genişliklerine ve boşluklara uyar, sık pinlerde yolu inceltir, gerekirse eski yolu söküp yeniden dener.

## Kurulum

**Windows:** [HendeseLab-EDA-Setup.exe](../../releases/latest/download/HendeseLab-EDA-Setup.exe) dosyasını indirip çift tıklayın. Başka bir program gerekmez.

Tarayıcıda çalıştırma, kendiniz derleme ve sorun giderme: [`KURULUM.md`](./KURULUM.md)

```bash
npm install
npm run dev      # http://localhost:3000
```

## Katkıda bulunma

Hata bildirimi, yeni parça, yeni hazır devre ve kod katkılarına açıktır. Başlangıç noktası: [`CONTRIBUTING.md`](./CONTRIBUTING.md) (İngilizce ve Türkçe katkı kabul edilir).

- Klasörler, modüller ve teknolojiler: [`DEVELOPER_GUIDE.md`](./DEVELOPER_GUIDE.md)
- Mimari ve denklemler: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Değişmez kurallar ve kontrol komutları: [`AGENTS.md`](./AGENTS.md)
- Güvenlik açığı bildirimi: [`SECURITY.md`](./SECURITY.md)

## Lisans

[MIT](./LICENSE). Kodu serbestçe kullanabilir, değiştirebilir ve dağıtabilirsiniz; telif ve lisans notunu korumanız yeterlidir.
