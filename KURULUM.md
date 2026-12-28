# HendeseLab EDA — Kurulum

## 1. Windows'a kurma

Tek dosya yeterlidir. Node.js, Git veya başka bir program kurmanız gerekmez; kurulum sırasında internetten bir şey indirilmez.

1. **[HendeseLab-EDA-Setup.exe](../../releases/latest/download/HendeseLab-EDA-Setup.exe)** dosyasını indirin.
2. Çift tıklayın. Kurulum soru sormadan tamamlanır ve uygulama açılır. Yönetici izni istemez.

Masaüstünde ve Başlat menüsünde **HendeseLab EDA** kısayolu oluşur. Windows 10 veya 11 (64 bit) gerekir.

- **Güncelleme:** Yeni `HendeseLab-EDA-Setup.exe` dosyasını çalıştırın, eskisinin üzerine kurulur.
- **Kaldırma:** Windows Ayarlar → Uygulamalar → HendeseLab EDA → Kaldır. `Belgeler\HendeseLab EDA` klasöründeki projeleriniz silinmez.
- **"Windows kişisel bilgisayarınızı korudu" uyarısı:** Dosya dijital imzalı olmadığı için çıkar. **Ek bilgi → Yine de çalıştır** seçeneğini kullanın. Bunu yalnızca bu sayfadaki bağlantıdan indirdiğiniz dosya için yapın.

Tasarım, ERC/DRC, simülasyon ve üretim çıktıları internetsiz çalışır. AI komutları, Mouser ve çevrimiçi tedarikçi araması sunucu gerektirir, bu sürümde çalışmaz; onlar için 2. bölüme bakın.

---

Aşağıdaki bölümler kaynak kodla çalışmak isteyenler içindir.

| Bölüm | Gerekenler |
|---|---|
| 2. Tarayıcıda çalıştırma (macOS ve Linux dahil) | Git, Node.js 22.12+ |
| 3. Kurulum dosyasını kendiniz derleme | Windows 10/11, Git, Node.js 22.12+ |

## 2. Tarayıcıda çalıştırma

[Git](https://git-scm.com/downloads) ve [Node.js](https://nodejs.org) (22.12 veya üstü) kurulu olmalıdır. Sürümü `node -v` ile görebilirsiniz.

```bash
git clone <depo-adresi> hendeselab-eda
cd hendeselab-eda
npm install
npm run dev
```

Terminalde `HendeseLab EDA server running` yazınca tarayıcıda <http://localhost:3000> adresini açın. Durdurmak için terminalde `Ctrl+C` tuşlarına basın.

Sunucuya yalnızca kendi bilgisayarınızdan erişilir. Ağdaki başka cihazlardan da açmak isterseniz `.env` dosyasına `HOST=0.0.0.0` yazın; bu durumda aynı ağdaki herkes, tanımladığınız AI anahtarlarını kullanabilir.

### İsteğe bağlı: AI ve Mouser anahtarları

Tasarım, ERC/DRC, simülasyon ve üretim çıktıları anahtar olmadan çalışır. Doğal dille AI komutu veya Mouser araması için `.env.example` dosyasını `.env` adıyla kopyalayın, kullanacağınız anahtarı yazın ve sunucuyu yeniden başlatın:

| Değişken | Kullanım |
|---|---|
| `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | AI Komut ekranı (biri yeterli) |
| `MOUSER_API_KEY` | Mouser parça araması |

`.env` dosyası Git'e eklenmez. Anahtarlarınızı başka bir dosyaya yazmayın.

Bu iki özellik ve çevrimiçi tedarikçi araması sunucu gerektirir; Windows masaüstü sürümünde çalışmaz.

## 3. Kurulum dosyasını kendiniz derleme

Depoyu 2. bölümdeki gibi Windows bilgisayarınıza indirin, sonra:

```powershell
npm install
npm run dist:win
```

Sonuç tek dosyadır: `installation\HendeseLab-EDA-Setup.exe`. Node.js yalnızca derlemek için gerekir, bu dosyayı kuracak bilgisayarda gerekmez.

`main` dalı her güncellendiğinde GitHub aynı dosyayı derleyip Windows'ta kurarak dener. Yayınlanmamış son halini, GitHub'da oturum açıp Actions sayfasındaki çalışmanın **Artifacts** bölümünden indirebilirsiniz (30 gün saklanır).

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

**Önce projelerinizi yedekleyin.** Projeleriniz kayıt klasöründeki `.hleda.json` dosyalarıdır (Windows uygulamasında `Belgeler/HendeseLab EDA`). Güncellemeden önce açık projeleri `Ctrl+S` ile kaydedin ve bu klasörü kopyalayın. Kaydedilmemiş projeler yalnızca tarayıcının veya uygulamanın yerel deposunda durur; tarayıcı verileri silinirse kaybolur.

- Windows kurulumu: yeni `HendeseLab-EDA-Setup.exe` dosyasını çalıştırın.
- Kaynak kod:

  ```bash
  git pull
  npm install
  npm run dev
  ```

Eski sürümlerle kaydedilmiş proje dosyaları da **Dosya → Proje Aç** ile açılır.

Bu sürümde bazı parçaların pin ve pad bilgileri düzeltildi. Eski projelerinizde yeni ERC/DRC bulguları çıkabilir; üretimden önce inceleyin.

## Sık karşılaşılan sorunlar

| Belirti | Çözüm |
|---|---|
| `node` veya `npm` bulunamadı | Node.js 22.12+ kurun, terminali kapatıp yeniden açın. |
| `EADDRINUSE` / 3000 numaralı kapı dolu | `.env` dosyasına `PORT=3001` yazın ve <http://localhost:3001> adresini açın. |
| PowerShell `npm.ps1` çalıştırılamıyor diyor | Komutları Komut İstemi'nde (`cmd`) çalıştırın veya `npm` yerine `npm.cmd` yazın. |
| Kurulum açılmıyor, Windows 11 "Akıllı Uygulama Denetimi" engelliyor | Denetim imzasız uygulamaları tümüyle engeller. Tarayıcı sürümünü kullanın (2. bölüm). |
| Kurulum "uygulama çalışıyor" diyor | Açık HendeseLab EDA pencerelerini kapatıp yeniden deneyin. |
