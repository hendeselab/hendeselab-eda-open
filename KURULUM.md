# Devre EDA — Kurulum

Üç yol var. Yalnızca kullanmak istiyorsanız **1. yolu** seçin.

| Yol | Kime uygun | Gerekenler |
|---|---|---|
| 1. Hazır Windows kurulumu | Kullanıcı | Windows 10/11 (64 bit), GitHub hesabı |
| 2. Tarayıcıda çalıştırma | Geliştirici, macOS / Linux | Git, Node.js 22.12+ |
| 3. `.exe` dosyasını kendiniz derleme | Geliştirici | Windows 10/11, Git, Node.js 22.12+ |

## 1. Hazır Windows kurulumu

`main` dalı her güncellendiğinde GitHub kurulum dosyalarını kendisi derler.

1. GitHub'da oturum açın ve [Build Windows Desktop Installer](../../actions/workflows/build-windows-exe.yml) sayfasına gidin.
2. En üstteki yeşil onay işaretli çalışmayı açın.
3. Sayfanın altındaki **Artifacts** bölümünden `Devre-EDA-Windows-x64-Installers` paketini indirin (yaklaşık 160 MB).
4. Zip dosyasını bir klasöre çıkarın ve birini çalıştırın:
   - `Devre-EDA-1.0.0-x64-Setup.exe`: kurulum sihirbazı. Klasörü seçebilirsiniz; masaüstü ve Başlat menüsü kısayolu oluşturur.
   - `Devre-EDA-1.0.0-Portable-x64.exe`: kurulum gerektirmez, doğrudan açılır.

Bilmeniz gerekenler:

- Paketler 30 gün saklanır. Süresi dolduysa 3. yoldaki gibi kendiniz derleyin veya depoyu çatallayıp (fork) kendi kopyanızda **Run workflow** ile derletin.
- Dosyalar dijital imzalı değildir, bu yüzden Windows SmartScreen uyarı gösterebilir. Yalnızca bu deponun Actions sayfasından indirdiğiniz dosyada **Ek bilgi → Yine de çalıştır** seçeneğini kullanın.

## 2. Tarayıcıda çalıştırma

[Git](https://git-scm.com/downloads) ve [Node.js](https://nodejs.org) (22.12 veya üstü) kurulu olmalıdır. Sürümü `node -v` ile görebilirsiniz.

```bash
git clone <depo-adresi> devre-eda
cd devre-eda
npm install
npm run dev
```

Terminalde `Devre EDA server running` yazınca tarayıcıda <http://localhost:3000> adresini açın. Durdurmak için terminalde `Ctrl+C` tuşlarına basın.

Sunucuya yalnızca kendi bilgisayarınızdan erişilir. Ağdaki başka cihazlardan da açmak isterseniz `.env` dosyasına `HOST=0.0.0.0` yazın; bu durumda aynı ağdaki herkes, tanımladığınız AI anahtarlarını kullanabilir.

### İsteğe bağlı: AI ve Mouser anahtarları

Tasarım, ERC/DRC, simülasyon ve üretim çıktıları anahtar olmadan çalışır. Doğal dille AI komutu veya Mouser araması için `.env.example` dosyasını `.env` adıyla kopyalayın, kullanacağınız anahtarı yazın ve sunucuyu yeniden başlatın:

| Değişken | Kullanım |
|---|---|
| `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | AI Komut ekranı (biri yeterli) |
| `MOUSER_API_KEY` | Mouser parça araması |

`.env` dosyası Git'e eklenmez. Anahtarlarınızı başka bir dosyaya yazmayın.

Bu iki özellik ve çevrimiçi tedarikçi araması sunucu gerektirir; Windows masaüstü sürümünde çalışmaz.

## 3. `.exe` dosyasını kendiniz derleme

Depoyu 2. yoldaki gibi Windows bilgisayarınıza indirin, sonra:

```powershell
npm install
npm run dist:win
```

Bunun yerine `installation\Kurulum_Exe_Olustur.bat` dosyasına çift tıklayabilirsiniz. Kurulum ve taşınabilir `.exe` dosyaları `installation` klasöründe oluşur.

## Kurulumu deneme

1. Ana ekranda örnek proje galerisini açın.
2. **USB-C RS-485 Sensör Düğümü** kartının PCB'sini açın.
3. Alttaki **ERC / DRC Bulguları** sekmesinde `0 hata · 0 uyarı` görünmelidir.

Kaynak koddan çalıştırıyorsanız terminalden de doğrulayabilirsiniz:

```bash
npm test
npm run cli -- validate preset:usb485
```

## Güncelleme

**Önce projelerinizi yedekleyin.** Projeleriniz kayıt klasöründeki `.devre.json` dosyalarıdır (Windows uygulamasında `Belgeler/Devre EDA`). Güncellemeden önce açık projeleri `Ctrl+S` ile kaydedin ve bu klasörü kopyalayın. Kaydedilmemiş projeler yalnızca tarayıcının veya uygulamanın yerel deposunda durur; tarayıcı verileri silinirse kaybolur.

- Windows kurulumu: 1. yoldaki yeni `Setup.exe` dosyasını çalıştırın.
- Kaynak kod:

  ```bash
  git pull
  npm install
  npm run dev
  ```

Başka bir uygulama adı veya sürümüyle kaydedilmiş eski proje dosyaları da **Dosya → Proje Aç** ile açılır. Eski masaüstü uygulamasında açık duran projeleri yeni uygulama göremez; önce eskisinde `Ctrl+S` ile dosyaya kaydedin.

Bu sürümde bazı parçaların pin ve pad bilgileri düzeltildi. Eski projelerinizde yeni ERC/DRC bulguları çıkabilir; üretimden önce inceleyin.

## Sık karşılaşılan sorunlar

| Belirti | Çözüm |
|---|---|
| `node` veya `npm` bulunamadı | Node.js 22.12+ kurun, terminali kapatıp yeniden açın. |
| `EADDRINUSE` / 3000 numaralı kapı dolu | `.env` dosyasına `PORT=3001` yazın ve <http://localhost:3001> adresini açın. |
| PowerShell `npm.ps1` çalıştırılamıyor diyor | Komutları Komut İstemi'nde (`cmd`) çalıştırın veya `npm` yerine `npm.cmd` yazın. |
| Actions sayfasında paket görünmüyor | GitHub'da oturum açın; süresi dolduysa 3. yoldaki gibi kendiniz derleyin. |
