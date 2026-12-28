# HendeseLab EDA — Geliştirici Rehberi ve Teknik Dokümantasyon

Bu belge, **HendeseLab EDA** projesinin kapsamını, klasör yapısını, kullanılan teknolojileri, mimari değişmezlerini (invariants) ve geliştirme iş akışını özetler. Projeye yeni katılan bir geliştiricinin veya AI kodlama aracının kısa sürede üretime geçebilmesi için hazırlanmıştır.

> Mimari karar kayıtları (ADR) ve fizik denklemlerinin ayrıntıları için [`ARCHITECTURE.md`](./ARCHITECTURE.md), proje kuralları için [`AGENTS.md`](./AGENTS.md) dosyasına da bakabilirsiniz.

---

## 1. Programın İçeriği ve Yetenekleri

**HendeseLab EDA**, yerel-öncelikli (local-first) çalışan, tarayıcı ve Windows masaüstü (`.exe`) ortamlarında aynı deterministik mühendislik çekirdeğini paylaşan bütünleşik bir Elektronik Tasarım Otomasyonu (EDA) platformudur:

1. **Çoklu Sayfalı Şematik Tasarım (`SchematicStudio.tsx`)**
   - ISO 5457 çizim paftaları (`A4`, `A3`, `A2`, `A1`, dikey/yatay) ve antet bloğu (`Rev / Sayfa`).
   - Sayfaya özel geometrik bağlantı algılama, küresel ağ etiketleri (`GND`, `VCC`, `+3V3`, `+5V`, `VIN`, `VOUT`) ile sayfalar arası otomatik bağlantı.
   - Rubber-band (bağlı) sürükleme (`Ctrl+Sürükle` ile ayırma), otomatik referans numaralandırma (Annotate), bul & değiştir, `physical` vs `simulation-only` rol ayrımı.
   - ERC (`ERC-001`..`ERC-018`) elektrik kuralları denetimi ve BS-1852 inline değer ayrıştırıcı (`4k7`, `4n7`, `2R2` vb.).

2. **Çok Katmanlı PCB Tasarımı ve 3B Görünüm (`PcbStudio.tsx`, `Pcb3DViewer.tsx`)**
   - 2, 4, 6 ve 8 katmanlı PCB stackup desteği (`F.Cu`, `In1.Cu`..`In6.Cu`, `B.Cu`).
   - Tüm PCB geometrisi kayan nokta kaymasını önlemek için tam sayı nanometre (`xNm`, `yNm`, `widthNm`; `1 mm = 1_000_000 nm`) cinsinden tutulur.
   - 45°/90°/serbest yol çizimi, diferansiyel çift yönlendirici, A* çok katmanlı otomatik yönlendirici (`autoRouteProject`), bıçakla yol bölme (knife split), meander boy eşitleme, hizalama/dağıtma, tasarım blokları, GND bakır dolgu (copper pour) ve termal röle (thermal relief) kontrolü.
   - ASCII DXF kart dış sınırı / kesim (cutout) içe & dışa aktarımı + ikili DWG sürüm uyarısı.
   - IPC-7351 parametrik footprint sihirbazı ve keepout bölgeleri.
   - Kapsamlı DRC (`DRC-001`..`DRC-018`) ve kapsama alanı kuralları (`board < layer < netclass < net`).
   - **Etkileşimli 3B WebGL PBR PCB Görünümü (`Pcb3DViewer.tsx`):** Three.js tabanlı gerçek zamanlı döndürme/yakınlaştırma, katman ayrımı (exploded view `0–100%`), 5 lehim maskesi rengi (`green`, `black`, `blue`, `red`, `white`), `ENIG`/`HASL` yüzey kaplama, tıklayarak bileşen seçimi, kamera önayarları (`Iso`, `Top`, `Bottom`, `Side`) ve **glTF (`.glb`), binary STL (`.stl`), Wavefront OBJ (`.obj`), VRML97 (`.wrl`) ve PNG** 3B dışa aktarım.

3. **SPICE Simülasyon ve RF Stüdyosu (`SimulationStudio.tsx`, `RfStudio.tsx`)**
   - 501 noktalı karmaşık MNA AC Bode analizi (genlik dB & faz), otomatik frekans aralığı ölçekleme ve Geri-Euler Transient basamak yanıtı.
   - Parametrik tarama, canlı SPICE `.cir` netlist önizleme.
   - Smith Abağı (Smith Chart), Touchstone 1.x (`.s1p`/`.s2p`) yükleyici/analizörü, Rollett `K / |Δ| / μ` kararlılık ve eşlenik uyumluluk (VSWR, Return Loss).
   - Microstrip, IPC-2141 Stripline ve Diferansiyel Çift (`50 Ω`, `75 Ω`, `90 Ω USB`, `100 Ω ETH`) empedans & yol genişliği sentezleyici.

4. **Üretim Çıktıları ve DFM Doğrulayıcı (`ManufacturingStudio.tsx`, `GerberCamViewer.tsx`)**
   - **DFM Fab-House Validator:** JLCPCB Standard/Precision, PCBWay ve Eurocircuits kurallarına göre 9 maddelik üretilebilirlik puanı ve Markdown DFM raporu.
   - **Üretim Çıkış Kapısı (Release Gate):** Aktif (waive edilmemiş) ERC veya DRC hatası varken Gerber, NC Drill, Manifest ve üretim ZIP indirmesini kilitler.
   - **Görsel Gerber & NC Drill CAM Görüntüleyici:** Katman katman görsel inceleme.
   - **Çıktılar:** RS-274X Gerber (`F.Cu`, `In*.Cu`, `B.Cu`, `F.Mask`, `B.Mask`, `F.Paste`, `B.Paste`, `F.SilkS`, `B.SilkS`, `Edge.Cuts`), Excellon NC Drill (`.drl`), DNP uyumlu BOM (`.csv`), Pick & Place CPL (`.csv`), KiCad 8 (`.kicad_pcb`), FIPS 180-4 SHA-256 doğrulamalı `manifest.json` + tam ZIP arşivi (`.zip`) ve 3B CAD modelleri (`.glb`, `.stl`, `.obj`, `.wrl`).

5. **Kütüphane, Tedarikçi Arama ve Hazır Prototipler (`LibraryProjectStudio.tsx`, `SupplierHubTab.tsx`, `PrototypeGalleryModal.tsx`)**
   - 105+ yerleşik bileşen ve 65+ IPC footprint, ayrıca 24 hazır devre.
   - KiCad `.kicad_mod` / `.kicad_sym`, Ultra Librarian Eagle `.lbr`, EasyEDA/LCSC JSON, tedarikçi CSV (`DigiKey`, `Mouser`, `Ozdisan`, `JLCPCB`) ve yerel `.hldlib.json` kütüphane paketlerini içe/dışa aktarma.
   - Canlı JLCPCB / EasyEDA LCSC ve Mouser arama proxy rotaları.

6. **Çoklu LLM AI Komut Stüdyosu (`AiCommandStudio.tsx`)**
   - Google Gemini (`gemini-4-hydrogen`), Anthropic Claude (`claude-sonnet-4-20250514`) ve OpenAI ChatGPT (`gpt-4o-mini`) entegrasyonu (API anahtarları **yalnızca sunucu tarafı ortam değişkenlerinde** tutulur).
   - Yerel çevrimdışı `/slash` komutları (`/add`, `/stackup`, `/board`, `/eco`, `/autodesign` vb.) ve kullanıcının kontrol izni vermesi halinde otonom ECO + yerleşim + A* yönlendirme + GND pour + DFM boru hattı.

7. **Tema Özelleştirme, 6 Dil Desteği ve Kullanıcı Kılavuzu (`ThemeCustomizerModal.tsx`, `UserGuideStudio.tsx`)**
   - Dark, Light ve özelleştirilebilir vurgu renkleri/parlaklık presetleri.
   - Türkçe (`tr`), İngilizce (`en`), Almanca (`de`), Fransızca (`fr`), İspanyolca (`es`) ve İtalyanca (`it`) arayüz ve kapsayıcı Kullanıcı Kılavuzu (+ Markdown dışa aktarım).

---

## 2. Kullanılan Teknolojiler ve Paketler

| Kategori | Teknoloji / Kütüphane | Sürüm | Kullanım Amacı |
|---|---|---|---|
| **UI Çatısı** | `react`, `react-dom` | `19.0.1` | Bileşen tabanlı CAD arayüzü ve durum yönetimi |
| **Dil** | `typescript` | `7.0.2` (`tsc --noEmit`) | Katı tip güvenliği ve çekirdek/arayüz sözleşmeleri |
| **Derleyici (Bundler)** | `vite`, `@vitejs/plugin-react` | `8.3.0` / `6.1.1` | Hızlı SPA geliştirme ve üretim paketi (`dist/`) |
| **Stil** | `tailwindcss`, `@tailwindcss/vite` | `4.3.3` | Utility-first tasarım ve CSS tema değişkenleri |
| **3B WebGL Motoru** | `three`, `@types/three` | `0.187.0` | PBR WebGL PCB görüntüleyici, `OrbitControls`, `RoomEnvironment`, raycasting |
| **İkonlar & Hareket** | `lucide-react`, `motion` | `0.546.0` / `12.23.24` | CAD araç çubuğu ikonları ve arayüz geçişleri |
| **Sunucu & API Proxy** | `express`, `dotenv`, `tsx` | `4.21.2` / `17.2.3` / `4.21.0` | Port 3000 geliştirme/üretim sunucusu, AI ve tedarikçi API proxy'si |
| **AI SDK** | `@google/genai` | `3.9.0` | Sunucu tarafı Gemini yapılandırılmış JSON komut üretimi |
| **Masaüstü Kabuğu** | `electron`, `electron-builder` | `33` / `25` | Tek dosyalık Windows x64 kurulum `.exe`'si |
| **Test & CLI** | Node `node:test` + `tsx` | Node 22+ | Bağımlılıksız birim testleri (`npm test`) ve headless CLI |

---

## 3. Klasör ve Modül Haritası

```text
/
├── server.ts                    # Express sunucusu: Vite middleware + /api/suppliers/* + /api/ai/*
├── vite.config.ts               # Vite ayarları (ELECTRON_BUILD=true iken base: './')
├── package.json                 # npm komutları ve bağımlılıklar
├── tsconfig.json                # TypeScript derleyici yapılandırması
├── .env.example                 # Sunucu ortam değişkeni şablonu (API anahtarları)
├── electron/
│   ├── main.cjs                 # Electron pencere yaşam döngüsü (sandbox + contextIsolation)
│   ├── projectFiles.cjs         # Kayıt klasörü, dosya okuma/yazma
│   └── preload.cjs              # Güvenli contextBridge tanımı
├── electron-builder.yml         # Tek dosyalık Windows kurulumunun ayarları
├── scripts/                     # Windows kurulumunu derleme ve deneme
├── cli/
│   └── hendeselab-cli.ts        # Headless CLI (validate, inspect, export)
├── .github/workflows/
│   ├── checks.yml               # Her PR'da test, tip denetimi, derleme ve kart doğrulaması
│   └── build-windows-exe.yml    # Kurulum .exe'sini derler, Windows'ta kurup dener
└── src/
    ├── App.tsx                  # Kök çalışma alanı kabuğu, ProjectGraph state, Undo/Redo, kısayollar
    ├── main.tsx                 # React 19 giriş noktası
    ├── index.css                # Tailwind v4 ve tema CSS değişkenleri
    ├── core/                    # SAF HEADLESS ÇEKİRDEK (React/DOM/window yasağı!)
    ├── platform/                # Kayıt klasörü (masaüstü / tarayıcı klasörü / indirme)
    ├── hooks/                   # useProjectFiles: hangi proje nereye kaydedildi, değişti mi
    └── components/              # REACT ARAYÜZ STÜDYOLARI VE MODALLAR
```

### 3.1 `src/core/` — Saf Mühendislik Çekirdeği

> **Kritik Kural:** `src/core/` içindeki hiçbir dosya `react`, `window`, `document`, `localStorage` veya `three` içe aktaramaz. Her şey Node.js (`npm test`) ve `cli/hendeselab-cli.ts` tarafından doğrudan çalıştırılabilir olmalıdır.

| Dosya | Sorumluluk |
|---|---|
| `types.ts` | Kanonik `ProjectGraph v1` şeması, şematik/PCB/stackup/kural/varyant/denetim modelleri |
| `library.ts` | Temel sembol/footprint kütüphanesi, 2/4/6/8 katman stackup presetleri, `mmToNm`/`nmToMm`, referans kartlar |
| `libraryCatalog.ts` | Genişletilmiş yerleşik sembol ve footprint kataloğu (MCU, USB-C, Buck, sensör vb.) |
| `librarySupplierCatalog.ts` | Tedarikçi parça kodları (`LCSC`, `DigiKey`, `Mouser`, `Ozdisan`) |
| `libraryRegistry.ts` | Çalışma zamanı kütüphane birleştirici, `.kicad_mod`, `.kicad_sym`, `.hldlib.json` ayrıştırıcılar |
| `supplierImporter.ts` | Ultra Librarian `.lbr`, EasyEDA/LCSC JSON ve tedarikçi CSV içe aktarıcıları |
| `math.ts` | Netlist çıkarıcı (`extractNets`), BS-1852 değer okuyucu, MNA AC/Transient SPICE, RF Smith/Touchstone, Microstrip & IPC-2141 Stripline |
| `edaRules.ts` | ERC/DRC motoru, ECO fark/uygulama, 45°/90° routing, RS-274X Gerber, Excellon Drill, BOM/CPL, `.kicad_pcb` |
| `pcbCadTools.ts` | Bıçakla yol bölme, meander boy ayarı, diferansiyel çift yönlendirici, A* otorouter, IPC-7351 footprint sihirbazı, hizalama |
| `dxfImporter.ts` | ASCII DXF kart çerçevesi/kesim içe & dışa aktarıcı + ikili DWG sürüm tespitçisi |
| `export3d.ts` | 3B montaj spesifikasyonu (`buildPcb3DAssemblySpec`), kulak-kesme üçgenleyici ve binary `.glb`, `.stl`, `.obj`, `.wrl` üreteci |
| `dfmEngine.ts` | Üretici profilleri (JLCPCB, PCBWay, Eurocircuits) ve 9 maddelik DFM puanlama motoru |
| `archive.ts` | Sıfır dış bağımlılıklı ikili PKZIP üreticisi (tam üretim paketi `.zip`) |
| `sha256.ts` | Deterministik FIPS 180-4 SHA-256 özet hesaplayıcı (manifest bütünlüğü için) |
| `services.ts` | `CommandBus` (100 adımlı undo/redo), kapsamlı kural motoru, waiver parmak izi, proje göçü, güvenlik sınırları |
| `circuitPrototypes.ts`, `exampleBoards.ts`, `referenceBoard.ts` | 24 hazır devre ve onları parça tablosundan kuran üretici |
| `newProject.ts`, `projectFiles.ts` | Boş proje, dosya adı, kaydedildi / değişti durumu |
| `schematicBlocks.ts` | Blokların boyutlandırılması, serbest çevre çizimi |
| `polylineEdit.ts`, `trackEditing.ts`, `zoneEditing.ts` | Yol, via, kablo ve bölge sınırını çekerek düzenleme; bağlı noktalar yerinde kalır |
| `viaStitching.ts` | Bölge içine via dikişi, yolun yanına via dizisi |
| `packageBodies.ts` | Parçaların 3B gövdeleri; yeni footprint'in şekli buraya eklenir |
| `connectivity.ts`, `copperPour.ts`, `drcGeometry.ts`, `erc.ts` | Bakır bağlantısı, dolgu, geometrik DRC, pin tipi matrisli ERC |
| `gerber.ts`, `gerberParser.ts`, `camVerify.ts` | Gerber X2 yazma, geri okuma ve şematikle karşılaştırma |
| `aiCommandEngine.ts` | Yerel `/slash` komut ayrıştırıcısı, şema doğrulayıcısı ve otonom kart tasarım boru hattı |
| `themes.ts` | Koyu/açık tema presetleri ve kullanıcı özel vurgu rengi çözümleyici |
| `i18n.ts` | 6 dil (`tr`, `en`, `de`, `fr`, `es`, `it`) çeviri sözlüğü ve `localizeText` yardımcısı |
| `userGuideContent.ts` | 6 dilde yapılandırılmış kullanıcı kılavuzu ve Markdown dışa aktarıcısı |
| `*.test.ts` | Testler (`node:test`); `npm test`, `edaEngine.test.ts` üzerinden hepsini çalıştırır |

### 3.2 `src/components/` — Arayüz Stüdyoları

- **Ana Kabuk ve Gezinme:** `HomeWorkspace.tsx`, `DesignStudioHub.tsx`, `AnalysisStudioHub.tsx`, `CommandPalette.tsx` (`Ctrl+K`), `InspectorPanel.tsx`, `BottomDock.tsx`, `ErrorBoundary.tsx`, `HendeseLogo.tsx`.
- **Şematik CAD:** `SchematicStudio.tsx`, `SchematicMenuBar.tsx`, `SchematicDialogs.tsx`.
- **PCB CAD & 3B:** `PcbStudio.tsx`, `PcbCadModals.tsx` (DXF, IPC-7351 sihirbaz, meander/tasarım blokları, grid), `Pcb3DViewer.tsx` (Three.js PBR WebGL).
- **Simülasyon & RF:** `SimulationStudio.tsx`, `RfStudio.tsx`.
- **Üretim & CAM:** `ManufacturingStudio.tsx`, `GerberCamViewer.tsx`.
- **Kütüphane & Tedarikçiler:** `LibraryProjectStudio.tsx`, `LibraryBuilderModal.tsx`, `LibrarySvgPreview.tsx`, `SupplierHubTab.tsx`, `PrototypeGalleryModal.tsx`.
- **AI, Tema & Kılavuz:** `AiCommandStudio.tsx`, `ThemeCustomizerModal.tsx`, `UserGuideStudio.tsx`.

---

## 4. Kurulum, Çalıştırma ve Doğrulama Komutları

### Gereksinimler
- **Node.js 22+** ve **npm**

### Geliştirme Ortamını Başlatma
```bash
npm install
npm run dev      # Express + Vite SPA (http://localhost:3000)
```

### Ortam Değişkenleri (`.env.example`)
Canlı AI Komut Stüdyosu ve Mouser araması kullanılacaksa sunucu ortamına (`.env` veya gizli anahtar ayarlarına) eklenir; tarayıcıya asla sızdırılmaz:
- `GEMINI_API_KEY` — Google Gemini (`gemini-4-hydrogen`)
- `ANTHROPIC_API_KEY` — Anthropic Claude (`claude-sonnet-4-20250514`)
- `OPENAI_API_KEY` — OpenAI ChatGPT (`gpt-4o-mini`)
- `MOUSER_API_KEY` — İsteğe bağlı Mouser canlı parça arama anahtarı

### Zorunlu Doğrulama Komutları (Değişiklik Sonrası)
Herhangi bir kod değişikliğinden sonra aşağıdaki dört kontrolün tamamı hatasız geçmelidir:

```bash
# 1. Çekirdek birim & regresyon testleri 
npm test

# 2. TypeScript katı tip denetimi
npm run lint

# 3. Üretim paketi derlemesi
npm run build

# 4. Headless CLI ile referans kart doğrulaması
npm run cli -- validate preset:mcu
npm run cli -- validate preset:usb485
```

### Windows Masaüstü (`.exe`) Derleme
```bash
npm run dist:win    # installation/HendeseLab-EDA-Setup.exe (Windows üzerinde)
```

- `scripts/build-windows.mjs` derler, `scripts/make-icon.mjs` simgeyi logo bileşeninden çizer, `scripts/brand-exe.cjs` simge ve sürümü programa yazar.
- `scripts/test-installer.mjs` GitHub'ın Windows makinesinde kurulumu Node.js ve internet olmadan dener: kurar, açar, proje kaydeder, üzerine yeniden kurar, kaldırır.
- Yayın: `package.json` sürümünü yükseltin, `v1.0.1` gibi bir etiket gönderin. İş akışı exe'yi **Releases** sayfasına koyar.
- Uygulama kurulumdan sonra internetten bir şey indirmemelidir; yeni yazı tipi veya kütüphane eklerken CDN adresi kullanmayın.

---

## 5. Yeni Geliştiriciler İçin Altın Kurallar

1. **Tek Hakikat Kaynağı (`ProjectGraph`):** Elektrik veya PCB verisini asla sadece bileşen state'inde kopyalamayın; tüm mutasyonları `src/App.tsx` içindeki `commitProject` akışından geçirin. Yeni şema alanlarını geriye dönük uyumluluk için daima opsiyonel (`field?: T`) tanımlayın.
2. **Önce Çekirdek, Sonra Arayüz:** Yeni bir CAD algoritması, dosya ihracatçısı veya kural eklerken önce `src/core/` içinde saf TypeScript fonksiyonu yazıp `src/core/edaEngine.test.ts` dosyasına deterministik test ekleyin, ardından `src/components/` içine bağlayın.
3. **Nanometre Hassasiyeti:** PCB tarafında tüm konum, yol genişliği ve delik ölçülerini `mmToNm()` / `nmToMm()` dönüşümleriyle tam sayı nanometrede tutun.
4. **Sunucu Güvenliği:** Harici ağ isteklerini (`JLCPCB`, `EasyEDA`, `Mouser`, `Gemini`, `Claude`, `OpenAI`) doğrudan tarayıcıdan değil `server.ts` üzerinden doğrulamalı proxy rotalarıyla yapın.
5. **3B Performans & WebGL Kuralı:** `Pcb3DViewer.tsx` içinde WebGL kanvası izole bir `ref` kabında tutulur; yazılım WebGL (`SwiftShader`/`llvmpipe`) tespitinde `isSoftwareGl` yalnız piksel oranı, gölge ve `afterDraw()` kare zamanlamasını ayarlar, sahne içeriğini değiştirmez. Kanvas üzerinde CSS `backdrop-blur` kullanmayın.
6. **Sürüm ve Etkileşim Kuralları:** `window.alert`, `window.confirm` veya `window.open` kullanmayın; bildirimleri `App.tsx` durum çubuğu (`notify`) veya özel modal bileşenleriyle yönetin.
