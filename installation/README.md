# HendeseLab EDA — Windows Kurulum Klasörü (`installation/`)

Bu klasör, **HendeseLab EDA — Circuit Studio** uygulamasının Windows masaüstü kurulum (`.exe`) dosyaları ve tek tıkla derleme aracı için ayrılmıştır.

## Çıktı Dosyaları

- **`HendeseLab-EDA-1.0.0-x64-Setup.exe`** — Standart Windows NSIS Kurulum Sihirbazı (Masaüstü ve Başlat Menüsü kısayolu oluşturur, kurulum dizini seçilebilir).
- **`HendeseLab-EDA-1.0.0-Portable-x64.exe`** — Kurulum gerektirmeyen taşınabilir (Portable) Windows uygulaması.

## Windows'ta Tek Tıkla `.exe` Oluşturma

1. Bilgisayarınızda **Node.js 20+** kurulu olduğundan emin olun.
2. Bu klasördeki **`Kurulum_Exe_Olustur.bat`** dosyasına çift tıklayın (veya proje kök dizininde `npm run dist:win` komutunu çalıştırın).
3. İşlem tamamlandığında kurulum `.exe` dosyaları doğrudan bu `installation/` klasöründe oluşturulacaktır.

## GitHub Actions ile Otomatik `.exe` Oluşturma

Projeyi GitHub'a yüklediğinizde `.github/workflows/build-windows-exe.yml` iş akışı `windows-latest` sunucusunda otomatik çalışır ve kurulum `.exe` dosyalarını **Actions → Artifacts** (ve `v*` etiketi attığınızda **Releases**) bölümünde hazırlar.
