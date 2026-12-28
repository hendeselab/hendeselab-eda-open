import type { Language } from './i18n';
import type { WorkspaceTab } from './types';

export interface GuideSection {
  heading: string;
  body: string;
  steps?: string[];
  tip?: string;
}

export interface GuideChapter {
  id: string;
  number: string;
  title: string;
  summary: string;
  targetModule?: WorkspaceTab;
  sections: GuideSection[];
}

export interface GuideShortcut {
  keys: string;
  scope: string;
  action: string;
}

export interface GuideRuleRef {
  code: string;
  domain: 'ERC' | 'DRC';
  title: string;
  description: string;
}

export interface LocalizedUserGuide {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  downloadMdLabel: string;
  openModuleLabel: string;
  chaptersHeading: string;
  shortcutsHeading: string;
  rulesHeading: string;
  formatsHeading: string;
  chapters: GuideChapter[];
  shortcuts: GuideShortcut[];
  rules: GuideRuleRef[];
  formats: Array<{ ext: string; direction: string; description: string }>;
}

const GUIDE_TR: LocalizedUserGuide = {
  title: 'HendeseLab EDA — Kapsamlı Kullanıcı Kılavuzu',
  subtitle:
    'Şematik yakalama, çok katmanlı PCB yerleşimi, SPICE & RF simülasyon, tedarikçi kütüphanesi ve üretim çıktıları için uçtan uca mühendislik rehberi.',
  searchPlaceholder: 'Kılavuzda konu, kural kodu (DRC-008) veya kısayol ara...',
  downloadMdLabel: 'Kılavuzu İndir (.md)',
  openModuleLabel: 'İlgili Modüle Git',
  chaptersHeading: 'Bölümler',
  shortcutsHeading: 'Klavye Kısayolları',
  rulesHeading: 'ERC & DRC Kural Referansı',
  formatsHeading: 'Desteklenen Dosya Biçimleri',
  chapters: [
    {
      id: 'getting-started',
      number: '01',
      title: 'Hızlı Başlangıç ve Platform Mimarisi',
      summary: 'Ana Giriş, Tasarım Merkezi, Analiz Merkezi ve çoklu proje çalışma grubunun temelleri.',
      targetModule: 'home',
      sections: [
        {
          heading: 'Modüler Çalışma Alanı Yapısı',
          body: 'HendeseLab EDA tüm donanım mühendisliği akışını tek bir UUID tabanlı proje grafiğinde birleştirir. Ana Giriş üzerinden Tasarım Merkezi (SCH + PCB), Analiz Merkezi (SPICE + RF + Stackup), Kütüphane ve Üretim modüllerine tek tıkla geçebilirsiniz.',
          steps: [
            'Ana Giriş ekranından "+ Yeni Proje" ile boş proje oluşturun veya hazır devre galerisinden (24 devre: güç, analog, RF, MCU ve IoT) birini açın. Hazır devrelerde değer hesapları şemanın üzerinde yazar.',
            'Tasarım Merkezi’ne girerek Şematik (.SchDoc) ve PCB (.PcbDoc) belgelerini ayrı sekmelerde açın ve F8 ECO senkronizasyonunu izleyin.',
            'Üst çubuktaki Tema & Renk menüsünden Koyu, Açık veya özel renk paletleri ile arayüzü kendi göz konforunuza göre kişiselleştirin.',
          ],
          tip: 'Ctrl+K Komut Paleti ile herhangi bir modüle, bileşene veya komuta farenizi bırakmadan anında ulaşabilirsiniz.',
        },
        {
          heading: 'Çoklu Proje Çalışma Grubu (.hldwrk)',
          body: 'Sol proje gezgininde aynı anda birden fazla projeyi açık tutabilir, şematik sayfaları ve kartlar arasında veri kaybetmeden geçiş yapabilirsiniz. Belge sekmeleri × ile, orta tuşla veya sağ tık menüsünden kapatılır; belge projede kalır ve Projeler panelinden yeniden açılır. Açık projeler program kapanıp açıldığında da yerinde durur.',
        },
        {
          heading: 'Yeni Proje, Kaydetme ve Kapatma',
          body: 'Dosya > Yeni Proje (Alt+N) proje adını, sayfa boyutunu, kart ölçüsünü ve katman sayısını sorar. Projeler varsayılan kayıt klasörüne .hleda.json dosyası olarak yazılır.',
          steps: [
            'Windows uygulamasında klasör baştan Belgeler/HendeseLab EDA olarak ayarlıdır. Tarayıcıda klasörü bir kez siz seçersiniz; Dosya > Varsayılan Kayıt Klasörü ile değişir. Klasör erişimi olmayan tarayıcılarda (Firefox, Safari) kaydetmek dosyayı indirir.',
            'Ctrl+S kaydeder, Ctrl+Shift+S başka adla kaydeder, Ctrl+O klasördeki projeleri listeler. Proje adının yanındaki sarı nokta kaydedilmemiş değişikliği gösterir.',
            'Projeyi kapatırken kaydedilmemiş değişiklik varsa "Kaydet ve kapat", "Kaydetmeden kapat" ve "Vazgeç" sorulur. Windows uygulamasından çıkarken de aynı soru gelir.',
          ],
        },
      ],
    },
    {
      id: 'schematic-capture',
      number: '02',
      title: 'Şematik Editörü (.SchDoc)',
      summary: 'ISO 5457 çoklu sayfa tasarımı, kablo çizimi, tekil yol silme, küresel ağ etiketleri ve ERC.',
      targetModule: 'schematic',
      sections: [
        {
          heading: 'Bileşen Yerleştirme ve Bağlantı Çizimi',
          body: 'Üst araç çubuğundan +R, +C, +L veya "+ Parça" menüsü ile 135+ yerleşik sembolden bileşen ekleyin. W tuşuyla Kablo aracına geçerek pinler arasında ızgaraya hizalı bağlantılar çizin.',
          steps: [
            'Bir bileşeni sürüklerken bağlı kablolar lastik-bant (rubber-band) mantığıyla otomatik uzar; Ctrl+Sürükle ile kablolardan ayırabilirsiniz.',
            'Sol tuşa basılı tutup boş alandan sürükleyin: sağa çekilen kutu tamamı içinde kalanları, sola çekilen kutu dokunduğu her şeyi seçer. Shift eklemeyi, Ctrl çıkarmayı sağlar; seçilen grup birlikte taşınır, R ile döner, Ctrl+C/V ile çoğalır.',
            'Araç değiştirmeden kablo çizmek için bir pinin üzerinde basıp diğer pine sürükleyin ve bırakın. Kablo aracında köşe köşe tıklayabilir, çift tık veya Enter ile bitirebilirsiniz.',
            'Fare tekerleği imlecin olduğu yere yakınlaşır, orta veya sağ tuş kaydırır, farenin yan tuşları geri ve ileri alır.',
            'Bir kabloyu seçmek için üzerine tıklayın (Shift+Tık ile çoklu seçim yapabilirsiniz). Açılan üst şeritten "Seçili Yolu Sil (Del)" veya klavyeden Delete/Backspace ile yalnızca seçili kabloyu silin.',
            'Çoklu sayfalarda ortak güç/sinyal hatlarını bağlamak için Küresel Etiket (örn. +3V3, VOUT, GND) yerleştirin.',
          ],
        },
        {
          heading: 'Kabloyu çekerek düzenleme',
          body: 'Çizilmiş bir kabloyu tutup çekin: tuttuğunuz parça gride oturarak kayar, köşeleri ve ona bağlı dallar takip eder, pinler bağlı kalır.',
          steps: [
            'Kablo seçiliyken köşesindeki kareyi çekerek köşeyi, ucundaki kareyi çekerek ucu taşıyın. Köşeye çift tıklamak onu siler.',
            'Çizim sürerken de önceki köşeleri ve parçaları tutup çekebilirsiniz; Backspace bir köşe geri alır.',
            'Taşıma iki ayrı ağı birbirine değdirirse alttaki durum çubuğu bunu bildirir.',
            'Sağ tık menüsünde kabloyu bölme, ağı vurgulama, sembolleri hizalama ve eşit dağıtma bulunur. Ctrl+D seçimi çoğaltır.',
          ],
        },
        {
          heading: 'Bloklar ve Serbest Blok',
          body: 'Blok, devrenin bir bölümünü çerçeveleyip adlandırır. Dikdörtgen blok köşeden köşeye çekilir; Serbest Blok istediğiniz biçimde çizilir.',
          steps: [
            'Serbest Blok aracında köşelere tıklayın; ilk köşeye tıklamak, çift tıklamak ya da Enter kapatır, Backspace bir köşe geri alır. Sol tuşu basılı tutup bölgenin çevresini elle de çizebilirsiniz.',
            'Bloğun kenarına veya içindeki boş yere tıklayınca seçilir. Beyaz noktalar boyutlandırır; serbest blokta kenar ortasındaki noktayı çekmek köşe ekler, köşeye çift tıklamak onu siler.',
            'Özellikler panelinde başlık, açıklama, renk, kenar çizgisi, başlık boyutu, dolgu, yer ve ölçü değişir. "Taşırken içindekileri de götür" açıkken blok içindeki parça ve kablolarla birlikte taşınır.',
          ],
        },
        {
          heading: 'Fiziksel vs. Simülasyon Elemanları',
          body: 'V1 (AC/Pulse kaynak) ve PRB1 (gerilim probu) gibi elemanlar "Sim-Only" rolündedir; SPICE analizine dahil edilir fakat PCB ayak kalıbı veya BOM listesine gereksiz kalabalık yapmaz.',
        },
      ],
    },
    {
      id: 'pcb-layout',
      number: '03',
      title: 'PCB Yerleşim, Yönlendirme ve CAD Araçları (.PcbDoc)',
      summary: '2/4/6/8 katmanlı kart tasarımı, tekil yol seçimi/silme, kesme, diferansiyel çift, DXF içe aktarma ve 3D görünüm.',
      targetModule: 'pcb',
      sections: [
        {
          heading: 'Bakır Yol Çizimi, Tekil Seçim ve Silme',
          body: 'Yol Çiz aracıyla aktif bakır katmanında (F.Cu, B.Cu, In1.Cu–In6.Cu) 45° veya 90° açılı izler çizin. Bir yolu kaldırmak için yalnızca üzerine tıklayıp Delete tuşuna basın veya E kısayoluyla tekil "Yol Sil" moduna geçip tıkladığınız yolu anında kaldırın.',
          steps: [
            'Seçim modunda bir bakır yola tıkladığınızda yol vurgulanır ve üstte ağ adı, katman, genişlik, uzunluk ile "Katman Değiştir" ve "Seçili Yolu Sil" düğmeleri görünür.',
            'Sol tuşla sürüklenen kutu yol, via, footprint, bölge ve çizimleri birlikte seçer: sağa çekince tamamı içinde kalanlar, sola çekince dokunduğu her şey. Neyin seçileceğini sağ panelin altındaki Seçim filtresi belirler.',
            'Yol aracında pad üzerinde basıp hedefe sürükleyin ve bırakın; köşe köşe tıklayarak çizmek de mümkündür.',
            'Shift+Tık ile birden fazla bakır yolu seçip toplu olarak silebilir veya katman değiştirebilirsiniz.',
            '"Tüm Yolları Temizle" düğmesi kazara silmeyi önlemek için iki aşamalı onay gerektirir.',
          ],
          tip: 'K tuşu (Kes / Knife) ile bir bakır yolu tam tıkladığınız noktadan izolasyon boşluğuyla ikiye bölebilirsiniz.',
        },
        {
          heading: 'Yolu ve viayı çekerek düzenleme',
          body: 'Yolun bir parçasını tutup çekin: parça yönünü koruyarak kayar, komşu parçalar uzar veya kısalır, padler, vialar ve dallar bağlı kalır. Hedef, yol gridine oturur.',
          steps: [
            'Seçili yolun köşelerindeki kareler köşeyi taşır; çift tık köşeyi siler. Via çekilince ona bağlı yollar uzar. Ctrl ile sürüklemek yolu ayırarak bütün olarak taşır.',
            'Çekerken boşluk kuralı çiğnenirse yer ve ölçü kırmızı gösterilir.',
            'Yol çizerken önceki köşe ve parçalar çekilebilir, Backspace bir köşe geri alır. Yol, pad dışında bir vianın veya yolun üzerinde de başlayıp bitebilir; ağ adı oradan alınır.',
            'Genişlik listesindeki Sınıf seçeneği ağ sınıfının genişliğini kullanır. Vialar da ağ sınıfının ölçüsüyle eklenir.',
            'Birden çok yol veya via seçiliyken Özellikler panelinden genişlik, katman ve çap birlikte değişir.',
          ],
        },
        {
          heading: 'Bakır bölge (poligon) çizme ve düzenleme',
          body: 'Yerleştir > Bakır Bölge ya da sağ şeritteki bölge aracıyla dikdörtgen sürükleyin veya köşe köşe tıklayın. Bölge, seçili ağa bağlanır ve diğer bakırdan kurala göre uzak durur.',
          steps: [
            'Bir bölgeyi seçmek için bakırına tıklayın (orada parça veya yol varsa önce o seçilir, Alt ile alttakine geçilir). Delete siler. Görünüm > Kurallar listesinden de seçilip silinir. Kenarından tutunca taşınır.',
            'Seçili bölgede kareler köşeyi, noktalar kenarı çeker. Noktaya çift tıklamak köşe ekler, kareye çift tıklamak siler.',
            'Özellikler panelinde ağ, katman, öncelik, boşluk, en ince bakır, pad bağlantısı, dolu veya ızgara dolgu, bağlantısız adalar ve köşe biçimi ayarlanır.',
            '"İçinden alan çıkar" bölgede boşluk açar, kenarından keser veya bölgeyi ikiye ayırır. Aynı ağdaki bölgeler sağ tıkla birleştirilir, başka katmana kopyalanır.',
            'Çizilmiş poligon, dikdörtgen ve daireler sağ tıkla bakır bölgeye veya yasak bölgeye çevrilir. Yasak bölgede yol, via ve dolgudan hangilerinin engelleneceği seçilir.',
            'Via dikişi, bölge içinde ağın ikinci katmanda da bakırı olan yerlere kurallara uygun via ekler. Yolun iki yanına via dizisi, RF hatları için yolun özelliklerindedir.',
          ],
        },
        {
          heading: 'Kart Ölçüsü ve Edge.Cuts Katmanı',
          body: 'Araç çubuğundaki ölçü düğmesi kartın genişliğini, yüksekliğini, köşe biçimini ve köşe koordinatlarını sayı olarak değiştirir. Edge.Cuts çizgilerini kartta seçip tutamaçlarından sürükleyebilir, "Konturu elle çiz" ile yeni sınırı köşe köşe belirleyebilirsiniz. Kartın içine çizilen kapalı şekiller kesim olur. Kontur açık kalırsa DRC-018 uyarır.',
        },
        {
          heading: 'Katmanlar, Görünüm Paneli ve Çizim Araçları',
          body: 'Sağdaki panelde bakır, macun, maske, serigrafi, montaj (Fab), courtyard, Margin, Edge.Cuts ve kullanıcı katmanlarının tümü bulunur; satıra tıklamak katmanı etkin yapar, göz işareti gizler. Nesneler sekmesi saydamlıkları, Ağlar sekmesi ağ renklerini ve ratsnest görünürlüğünü ayarlar. Ön ayarlar ve görünümler kaydedilebilir. Sağ araç şeridindeki çizgi, yay, dikdörtgen, daire, poligon, Bezier, metin, metin kutusu, tablo ve ölçü araçları etkin katmana çizer; çizimler Gerber ve KiCad çıktısına da girer.',
        },
        {
          heading: 'Grid Ayarları',
          body: '0,001 mm ile 10 mm ve 0,1 mil ile 1000 mil arasında hazır adımlar vardır; X ve Y için ayrı özel adım yazılabilir, grid başlangıcı karttan seçilebilir. Footprint, bakır yol, via, çizim ve metin için ayrı grid tanımlanabilir. N bir sonraki, Shift+N bir önceki adıma geçer.',
        },
        {
          heading: 'Panelleri Yerleştirme ve Düzenler',
          body: 'Projeler, Gezgin, Özellikler, Görünüm ve Mesajlar panelleri çizim alanının çevresinde durur. Raptiye düğmesi paneli kenara gizler: kenardaki sekmenin üzerine gelince çizimin üstüne açılır, fareyi çekince kapanır; sekmeye tıklarsanız açık kalır. Panelin başlığını tutup sola, sağa veya alta sürükleyebilir, aradaki çizgiyi çekerek boyutunu değiştirebilirsiniz. Paneller düğmesi her paneli ve çubuğu tek tek açıp kapatır, hazır düzenler sunar ve kendi düzeninizi adla kaydeder.',
        },
        {
          heading: 'Ağ adları',
          body: 'Şematikte her hattın adı üzerinde yazar; programın verdiği otomatik adlar italik ve soluktur. Adı değiştirmek için hatta, ada veya etikete çift tıklayın ya da Gezgin, Özellikler veya PCB Görünüm > Ağlar bölümündeki kalemi kullanın. Enter uygular, Esc vazgeçer. Ad şematikte, kartta, ağ sınıflarında ve kurallarda birlikte değişir. Aynı ağ birden çok yerde çiziliyse "Yalnız bu hat" ile tek bir yeri ayırabilirsiniz; var olan bir ad yazarsanız iki ağ birleşmeden önce sorulur. Toprak ağının adını toprak sembolü belirler. PCB ekranında adlar ped ve yolların üzerinde yazar (sol şeritteki NT düğmesi) ve fareyi bakırın üzerinde tutunca görünür.',
        },
        {
          heading: '3B görünüm',
          body: 'Araç çubuğunun sağındaki 2D düğmesi kartı üç boyutlu gösterir. Sol tuşla döndürün, sağ tuşla kaydırın, tekerlekle yakınlaşın. Kütüphanedeki her parçanın gövdesi veri sayfası ölçülerine göre çizilir; üretici STEP modelleri kullanılmaz. Alttaki çubuk katmanları ayırır, maske rengini ve yüzey kaplamasını değiştirir. Kart GLB, STL, OBJ ve WRL olarak dışa aktarılır. Bakır dolgular 3B görünümde çizilmez.',
        },
        {
          heading: 'DXF/DWG Kart Sınırı ve Geniş Çalışma Alanı',
          body: 'DXF/DWG düğmesiyle mekanik CAD yazılımlarından kart dış sınırı (Edge.Cuts) ve montaj deliklerini içe aktarabilirsiniz. F11 ("Geniş Alan") ile tam ekran CAD tuvaline geçin.',
        },
      ],
    },
    {
      id: 'eco-drc',
      number: '04',
      title: 'ECO Senkronizasyonu ve DRC / ERC Kuralları',
      summary: 'F8 ileri/geri ECO, kapsamlı kural motoru, termal rahatlatma (DRC-008/009) ve bakır boşluk kontrolü (DRC-010).',
      targetModule: 'design-hub',
      sections: [
        {
          heading: 'Şematik ↔ PCB Çift Yönlü ECO (F8)',
          body: 'Şematikte bileşen değeri, MPN veya ayak kalıbı değiştiğinde Tasarım Merkezi ve PCB editöründe ECO farkı otomatik görünür. Seçici ECO ile yalnızca onayladığınız bileşenleri PCB’ye aktarabilirsiniz.',
        },
        {
          heading: 'Yüksek Akım Termal Rahatlatma & Bakır Boşluğu',
          body: 'DRC-008 güç pinlerindeki termal köprü genişliği ve IPC-2152 akım taşıma kapasitesini denetler; DRC-009 yüksek akımlı güç pinleri etrafındaki bakır dolgu boşluğunu, DRC-010 ise aynı katmandaki kısa devre ve yol-yol açıklığını kontrol eder.',
        },
      ],
    },
    {
      id: 'analysis-spice-rf',
      number: '05',
      title: 'Analiz Merkezi: SPICE, RF Studio ve Empedans',
      summary: 'MNA AC Bode taraması, Transient adım yanıtı, Smith Abağı, Touchstone S1P/S2P ve kontrollü empedans.',
      targetModule: 'analysis-hub',
      sections: [
        {
          heading: 'SPICE Simülasyon Stüdyosu',
          body: 'Aktif şematiğinizden deterministik MNA (Modified Nodal Analysis) çözücüsü ile AC frekans yanıtı (Bode genlik/faz, -3 dB kesim frekansı) ve Transient basamak yanıtı (τ zaman sabiti, yükselme süresi) hesaplanır.',
        },
        {
          heading: 'RF Studio & Kontrollü Empedans',
          body: 'Touchstone (.s1p / .s2p) dosyalarını yükleyip Smith Abağı, VSWR, geri dönüş kaybı ve Rollett K kararlılık faktörünü inceleyin. Stackup hesaplayıcı ile 50 Ω tek uçlu ve 90 Ω / 100 Ω USB-Ethernet diferansiyel iz genişliklerini doğrudan PCB izine uygulayın.',
        },
      ],
    },
    {
      id: 'library-suppliers',
      number: '06',
      title: 'Kütüphane, Tedarikçiler ve Ultra Librarian',
      summary: '135+ sembol, 70+ IPC-7351 ayak kalıbı, DigiKey/Mouser/Özdisan/JLCPCB entegrasyonu ve dış dosya içe aktarma.',
      targetModule: 'library',
      sections: [
        {
          heading: 'Tedarikçi Kataloğu & LCSC Canlı Ayak Kalıbı',
          body: 'Kütüphane modülündeki "Tedarikçiler & Ultra Librarian" sekmesinden MPN veya LCSC kodu (örn. C8734, C25804) ile arama yapabilir, JLCPCB/LCSC canlı araması ve EasyEDA ayak kalıbı geometrisini doğrudan PCB kütüphanenize çekebilirsiniz.',
          steps: [
            'DigiKey, Mouser, Özdisan veya JLCPCB’den indirdiğiniz CSV/TSV parça listesini doğrudan içe aktarın.',
            'Ultra Librarian’dan indirdiğiniz Eagle (.lbr) veya KiCad (.kicad_mod / .kicad_sym) dosyalarını sürükleyip bırakın.',
            'Özel Sembol ve IPC-7351 Ayak Kalıbı sihirbazı ile saniyeler içinde kendi kurumsal kütüphane paketinizi (.hldlib.json) oluşturun.',
          ],
        },
      ],
    },
    {
      id: 'manufacturing',
      number: '07',
      title: 'Üretim Çıktıları, Varyantlar ve Yayın Paketi',
      summary: 'Gerber RS-274X, Excellon NC delik, DNP varyantlı BOM/CPL ve doğrulanabilir manifest.',
      targetModule: 'manufacturing',
      sections: [
        {
          heading: 'Fabrikaya Hazır Üretim Paketi',
          body: 'Tüm bakır katmanları, lehim maskesi (F.Mask/B.Mask), serigrafi (F.SilkS/B.SilkS) ve kart kesim (Edge.Cuts) Gerber dosyaları ile Excellon delik dosyalarını tek pakette indirin. Tasarım varyantlarında DNP (Do Not Populate) işaretli bileşenler CPL dizgi dosyasından otomatik hariç tutulur.',
        },
      ],
    },
  ],
  shortcuts: [
    { keys: 'Ctrl + K', scope: 'Genel', action: 'Komut ve Hızlı Arama Paletini aç' },
    { keys: 'Ctrl + S / Ctrl + Shift + S', scope: 'Genel', action: 'Kaydet / Farklı kaydet' },
    { keys: 'Ctrl + O / Alt + N', scope: 'Genel', action: 'Proje aç / Yeni proje (masaüstünde Ctrl + N de olur)' },
    { keys: 'Ctrl + Z / Ctrl + Y', scope: 'Genel', action: 'Geri Al / İleri Al' },
    { keys: 'Ctrl + D', scope: 'Şematik / PCB', action: 'Seçimi çoğalt' },
    { keys: 'Sağ tık', scope: 'Şematik / PCB', action: 'İşlem menüsü (sürüklemek görünümü kaydırır)' },
    { keys: 'Farenin yan tuşları', scope: 'Şematik / PCB', action: 'Geri Al / İleri Al' },
    { keys: 'Fare tekerleği', scope: 'Şematik / PCB', action: 'İmlecin olduğu yere yakınlaş (Shift: yatay, Ctrl: dikey kaydır)' },
    { keys: 'Orta / Sağ tuşla sürükle', scope: 'Şematik / PCB', action: 'Görünümü kaydır' },
    { keys: 'Sol tuşla sürükle', scope: 'Şematik / PCB', action: 'Kutu ile seç (sağa: içindekiler, sola: dokunulanlar)' },
    { keys: 'Ok tuşları', scope: 'Şematik / PCB', action: 'Seçimi bir grid adımı kaydır (Shift: daha uzun)' },
    { keys: 'W', scope: 'Şematik', action: 'Kablo aracı; imleç pin üzerindeyse kablo oradan başlar' },
    { keys: 'X', scope: 'PCB', action: 'Yol çiz' },
    { keys: 'N / Shift + N', scope: 'PCB', action: 'Sonraki / önceki grid adımı' },
    { keys: 'U', scope: 'PCB', action: 'Seçili yolun bütün ağını seç' },
    { keys: 'Shift + P / Shift + O', scope: 'PCB', action: 'Katman ön ayarları / kayıtlı görünümler arasında geç' },
    { keys: 'R / X', scope: 'Şematik / PCB', action: 'Seçili bileşeni 90° döndür / Yansıt' },
    { keys: 'Del / Backspace', scope: 'Şematik / PCB', action: 'Yalnızca seçili yol, kablo veya öğeyi sil' },
    { keys: 'E', scope: 'PCB', action: 'Tekil Yol Sil (tıkla-sil) modunu aç' },
    { keys: 'K', scope: 'PCB', action: 'Kes (Knife) aracıyla bakır yolu ikiye böl' },
    { keys: 'V / F', scope: 'PCB', action: 'Via ekle / Bileşeni arka yüzeye çevir' },
    { keys: 'Shift + S', scope: 'PCB', action: 'Tek Katman Görünümü (Single-Layer Mode)' },
    { keys: 'F8', scope: 'Tasarım', action: 'Şematik → PCB ECO senkronizasyonunu çalıştır' },
    { keys: 'F11', scope: 'Şematik / PCB', action: 'Geniş alan: yalnız çizim ve araçları' },
    { keys: 'F4', scope: 'Genel', action: 'Tüm panelleri gizle / geri getir' },
    { keys: 'Home', scope: 'Şematik / PCB', action: 'Tüm tasarımı ekrana sığdır' },
  ],
  rules: [
    { code: 'ERC-001', domain: 'ERC', title: 'Toprak Referansı Yok', description: 'Şematikte hiçbir GND ağı bulunmuyor.' },
    { code: 'ERC-002', domain: 'ERC', title: 'Yinelenen Referans (RefDes)', description: 'İki veya daha fazla bileşen aynı RefDes değerine sahip.' },
    { code: 'ERC-003', domain: 'ERC', title: 'Bağlantısız (Yüzer) Pin', description: 'Pinde ne kablo ne de bağlanmaz (NC) işareti var.' },
    { code: 'ERC-004', domain: 'ERC', title: 'Ayak Kalıbı Eksik', description: 'Fiziksel elemana PCB ayak kalıbı atanmamış.' },
    { code: 'ERC-005', domain: 'ERC', title: 'Geçersiz Değer', description: 'Pasif bileşen değeri sıfır, negatif veya okunamıyor.' },
    { code: 'ERC-006', domain: 'ERC', title: 'Kısa Devre Kaynak', description: 'Bir kaynağın iki ucu aynı ağda.' },
    { code: 'ERC-007', domain: 'ERC', title: 'Pin Tipi Çakışması', description: 'Aynı ağda birbirini süren pinler var (ör. iki çıkış, regülatör çıkışı ile GND).' },
    { code: 'ERC-009', domain: 'ERC', title: 'Beslenmeyen Hat / Sürülmeyen Giriş', description: 'Güç bekleyen hattı besleyen regülatör ya da kaynak yok veya hat yalnızca bir sinyal konnektöründen beslenebiliyor.' },
    { code: 'ERC-010 / 011 / 015', domain: 'ERC', title: 'Ağ Adı Sorunları', description: 'İki ad kısa devre olmuş, aynı ad ayrı ağlarda kullanılmış veya adlar yalnızca büyük/küçük harfle ayrılıyor.' },
    { code: 'ERC-012 / 013 / 014', domain: 'ERC', title: 'Boşta Uç, Etiket veya NC İşareti', description: 'Kablo ucu, etiket ya da bağlanmaz işareti hiçbir yere denk gelmiyor.' },
    { code: 'ERC-016', domain: 'ERC', title: 'Sembol Pini Ayak Kalıbında Yok', description: 'Sembolün pin numarasına karşılık gelen pad bulunmuyor.' },
    { code: 'ERC-017', domain: 'ERC', title: 'Pull-up Direnci Eksik', description: 'Açık drain hat (I²C vb.) pull-up direncine bağlı değil.' },
    { code: 'ERC-018', domain: 'ERC', title: 'Kütüphane Parçası Doğrulanmamış', description: 'Kütüphanedeki pin veya pad bilgisi gerçek parçayla uyuşmuyor; üretimden önce veri sayfasından düzeltilmeli.' },
    { code: 'DRC-001', domain: 'DRC', title: 'Kart Sınırı İhlali', description: 'Bileşen veya pad kart kenarına izin verilen minimum mesafeden yakın.' },
    { code: 'DRC-002', domain: 'DRC', title: 'Yerleşim Çakışması', description: 'İki bileşenin yerleşim alanı (courtyard) üst üste biniyor.' },
    { code: 'DRC-003', domain: 'DRC', title: 'Minimum İz Genişliği', description: 'Bakır yol genişliği bağlı olduğu net sınıfı alt sınırının altında.' },
    { code: 'DRC-004', domain: 'DRC', title: 'Yönlendirilmemiş Ağ (Ratsnest)', description: 'Şematikte bağlı olan pinler arasında henüz bakır yol tamamlanmamış.' },
    { code: 'DRC-008', domain: 'DRC', title: 'Termal Rahatlatma (IPC-2152)', description: 'Güç pini termal köprü sayısı veya genişliği akım/lehimleme standardının altında.' },
    { code: 'DRC-009', domain: 'DRC', title: 'Yüksek Akım Dolgu Boşluğu', description: 'Güç pini çevresindeki bakır dolgu açıklığı Power kural sınıfından dar.' },
    { code: 'DRC-010', domain: 'DRC', title: 'Bakır-Bakır Açıklık & Kısa Devre', description: 'Farklı ağlara ait aynı katmandaki iki bakır yol/pad birbirine çok yakın veya kesişiyor.' },
    { code: 'DRC-011', domain: 'DRC', title: 'Bakır-Kart Kenarı', description: 'Bakır kart kenarına, kesime veya deliğe çok yakın.' },
    { code: 'DRC-012', domain: 'DRC', title: 'Delik-Delik Mesafesi', description: 'İki delik arasındaki malzeme çok ince.' },
    { code: 'DRC-013', domain: 'DRC', title: 'Pad Üzerinde Serigrafi', description: 'Serigrafi çizgisi lehim alanının üzerinden geçiyor.' },
    { code: 'DRC-014', domain: 'DRC', title: 'Boşta Yol veya Via', description: 'Yolun ucu ya da via hiçbir bakıra bağlanmıyor.' },
    { code: 'DRC-015', domain: 'DRC', title: 'Yetersiz Termal Köprü / Boş Dolgu', description: 'Pad dolguya istenenden az köprüyle bağlı veya dolgu ağına ulaşmıyor.' },
    { code: 'DRC-016', domain: 'DRC', title: 'Şematikte Olmayan Ağ', description: 'PCB bakırı şematikte bulunmayan bir ağa ait.' },
    { code: 'DRC-017', domain: 'DRC', title: 'Pad Halkası', description: 'Delikli pad çevresindeki bakır halka üretim sınırından ince.' },
    { code: 'DRC-018', domain: 'DRC', title: 'Kart Konturu Bozuk', description: 'Edge.Cuts çizgileri kapanmıyor, dallanıyor, kesişiyor veya kart dışında ikinci bir sınır oluşturuyor.' },
  ],
  formats: [
    { ext: '.hleda', direction: 'İçe / Dışa Aktar', description: 'HendeseLab EDA yerel UUID tabanlı proje dosyası (Şematik + PCB + Kurallar).' },
    { ext: '.hldlib.json', direction: 'İçe / Dışa Aktar', description: 'Özel sembol ve PCB ayak kalıbı kütüphane paketi.' },
    { ext: '.kicad_pcb / .kicad_mod / .kicad_sym', direction: 'İçe / Dışa Aktar', description: 'KiCad S-Expression PCB kartı, ayak kalıbı ve sembol kütüphanesi.' },
    { ext: '.lbr (Ultra Librarian / Eagle)', direction: 'İçe Aktar', description: 'Ultra Librarian ve Eagle XML ayak kalıbı paketleri.' },
    { ext: '.csv / .tsv (DigiKey, Mouser, Özdisan, JLCPCB)', direction: 'İçe / Dışa Aktar', description: 'Tedarikçi parça listesi içe aktarma; BOM & CPL dışa aktarma.' },
    { ext: '.dxf', direction: 'İçe / Dışa Aktar', description: 'Mekanik CAD kart dış sınırı (Edge.Cuts) ve delik kesimleri.' },
    { ext: '.gbr / .drl', direction: 'Dışa Aktar', description: 'Gerber X2 katmanları (dolgular dahil) ve ayrı PTH / NPTH Excellon delik dosyaları.' },
    { ext: '.ipc / .gbrjob', direction: 'Dışa Aktar', description: 'IPC-D-356A elektriksel test netlisti ve Gerber iş dosyası.' },
    { ext: '.cir / .s1p / .s2p', direction: 'İçe / Dışa Aktar', description: 'SPICE netlist ve RF Touchstone S-parametre ölçüm verileri.' },
  ],
};

const GUIDE_EN: LocalizedUserGuide = {
  title: 'HendeseLab EDA — Comprehensive User Guide',
  subtitle:
    'End-to-end engineering handbook for schematic capture, multi-layer PCB layout, SPICE & RF simulation, supplier libraries, and fabrication outputs.',
  searchPlaceholder: 'Search topics, rule IDs (DRC-008), or shortcuts...',
  downloadMdLabel: 'Download Guide (.md)',
  openModuleLabel: 'Open Module',
  chaptersHeading: 'Chapters',
  shortcutsHeading: 'Keyboard Shortcuts',
  rulesHeading: 'ERC & DRC Rule Reference',
  formatsHeading: 'Supported File Formats',
  chapters: [
    {
      id: 'getting-started',
      number: '01',
      title: 'Quick Start & Platform Architecture',
      summary: 'Home Hub, Design Hub, Analysis Hub, multi-project workspace, and live theme customization.',
      targetModule: 'home',
      sections: [
        {
          heading: 'Modular Workspace Architecture',
          body: 'HendeseLab EDA unifies your entire hardware workflow on a single UUID-linked project graph. Launch Design Hub (SCH + PCB), Analysis Hub (SPICE + RF + Stackup), Library, or Manufacturing with one click from the sidebar or Home portal.',
          steps: [
            'Create a blank project via "+ New Project" or open one of the 24 ready circuits (power, analog, RF, MCU and IoT). Their design values are worked out on the sheet.',
            'Enter Design Hub to inspect synchronized Schematic (.SchDoc) and PCB (.PcbDoc) documents and open each in its own dedicated page.',
            'Click the Theme & Colors gear in the top bar to switch between Dark, Light, Emerald, Nordic, Amethyst, Solar Copper, or custom accent colors.',
          ],
          tip: 'Press Ctrl+K anywhere to jump to any module, part, or command via the Command Palette.',
        },
        {
          heading: 'Multi-Project Workspace Group (.hldwrk)',
          body: 'Keep multiple projects open simultaneously in the Workspace Group explorer and switch seamlessly without losing undo history. Open projects are still there after a restart.',
        },
        {
          heading: 'New Project, Saving and Closing',
          body: 'File > New Project (Alt+N) asks for the name, sheet size, board size and number of layers. Projects are written to the default save folder as .hleda.json files.',
          steps: [
            'In the Windows app the folder is Documents/HendeseLab EDA from the start. In a browser you choose it once; File > Default Save Folder changes it. Browsers without folder access (Firefox, Safari) download the file instead.',
            'Ctrl+S saves, Ctrl+Shift+S saves under another name, Ctrl+O lists the projects in the folder. A yellow dot next to the name marks unsaved changes.',
            'Closing a project with unsaved changes asks whether to save, discard or cancel. The Windows app asks the same when you quit.',
          ],
        },
      ],
    },
    {
      id: 'schematic-capture',
      number: '02',
      title: 'Schematic Editor (.SchDoc)',
      summary: 'ISO 5457 multi-sheet capture, orthogonal wiring, single/multi-wire deletion, global labels, and ERC.',
      targetModule: 'schematic',
      sections: [
        {
          heading: 'Placing Parts & Precision Wiring',
          body: 'Insert symbols from the 135+ built-in catalog via quick buttons (+R, +C, +L) or the "+ Part" drawer. Press W to draw grid-snapped wires between component pins.',
          steps: [
            'Dragging a component stretches connected wires automatically (rubber-band mode); hold Ctrl while dragging to detach.',
            'Hold the left button on empty space and drag: a box drawn to the right takes what is fully inside, to the left everything it touches. Shift adds and Ctrl removes; the group moves together, R rotates it and Ctrl+C/V copies it.',
            'To wire without changing tools, press on a pin, drag to another pin and release. With the Wire tool you can also click corner by corner; double click or Enter ends the wire.',
            'The wheel zooms at the cursor, the middle or right button pans, and the side buttons of the mouse undo and redo.',
            'Click any wire (Shift+Click for multi-select) and press Delete/Backspace or click "Delete Selected Wire" in the floating bar to remove only the selected wire.',
            'Place Global Labels (+3V3, VOUT, GND) to link nets across multiple schematic sheets.',
          ],
        },
        {
          heading: 'Pulling a wire into shape',
          body: 'Take hold of a wire and drag it: that run slides on the grid, its corners and the branches on it follow, and pins stay connected.',
          steps: [
            'With the wire selected, drag the square on a corner to move the corner, or the one at the end to move the end. Double clicking a corner removes it.',
            'Corners and runs can be pulled while you are still drawing as well; Backspace takes one corner back.',
            'If a move makes two separate nets touch, the status bar says so.',
            'The right-click menu can split a wire, highlight its net, and align or distribute symbols. Ctrl+D duplicates the selection.',
          ],
        },
        {
          heading: 'Blocks and Free Blocks',
          body: 'A block frames and names a part of the circuit. Drag a rectangle from corner to corner, or use Free Block for any outline.',
          steps: [
            'With Free Block click the corners; clicking the first one, a double click or Enter closes the outline and Backspace takes one corner back. You can also hold the left button and draw around the area.',
            'Click the border or empty space inside a block to select it. The white dots resize it; on a free block, pulling the dot on an edge adds a corner and double clicking a corner removes it.',
            'The Properties panel holds title, description, colour, border, title size, fill, place and size. With "Take the contents along when moving" the block moves together with the parts and wires inside.',
          ],
        },
        {
          heading: 'Physical vs. Simulation-Only Components',
          body: 'Sources (V1) and Probes (PRB1) carry the Sim-Only role: they drive SPICE MNA analyses while staying excluded from PCB footprints and assembly BOM/CPL lists.',
        },
      ],
    },
    {
      id: 'pcb-layout',
      number: '03',
      title: 'PCB Layout, Routing & CAD Tools (.PcbDoc)',
      summary: '2/4/6/8-layer layout, individual track select & delete, knife split, diff pairs, DXF import, and 3D viewer.',
      targetModule: 'pcb',
      sections: [
        {
          heading: 'Copper Routing, Single-Track Selection & Deletion',
          body: 'Route copper tracks on F.Cu, B.Cu, or inner layers (In1.Cu–In6.Cu) at 45° or 90°. Click any individual copper trace to highlight it with vertex handles and inspect its net, layer, width, and length.',
          steps: [
            'Press Delete/Backspace or click "Delete Selected Track" in the floating bar to remove only the selected track(s).',
            'A box dragged with the left button selects tracks, vias, footprints, zones and drawings together: to the right what is fully inside, to the left everything touched. The Selection filter below the right panel decides what can be picked.',
            'With the Route tool, press on a pad, drag to the target and release; clicking corner by corner works as well.',
            'Press E to enter interactive Delete Track mode and remove single tracks directly by clicking them.',
            '"Clear All Routes" requires two-step confirmation so existing routing is never wiped accidentally.',
          ],
          tip: 'Press K (Knife) to split an existing copper trace into two isolated segments at the clicked point.',
        },
        {
          heading: 'Pulling tracks and vias into shape',
          body: 'Take hold of a track and drag it: that run slides and keeps its direction, the runs next to it stretch, and pads, vias and branches stay connected. The target snaps to the track grid.',
          steps: [
            'The squares on a selected track move its corners; a double click removes one. Tracks stretch when a via is dragged. Dragging with Ctrl takes the whole track off its place.',
            'A broken clearance is shown in red with its size while you drag.',
            'While routing, earlier corners and runs can be pulled and Backspace takes one corner back. A route may also start and end on a via or a track and takes the net from it.',
            'The Class entry in the width list uses the width of the net class. Vias are placed in the size of the class too.',
            'With several tracks or vias selected, the Properties panel changes width, layer and diameter together.',
          ],
        },
        {
          heading: 'Drawing and editing copper zones (polygons)',
          body: 'Choose Place > Copper Zone or the zone tool on the right, then drag a rectangle or click the corners. The zone belongs to the chosen net and keeps its distance from other copper.',
          steps: [
            'Click the copper of a zone to select it (a part or track there comes first, Alt steps to what lies below). Delete removes it. The list in Appearance > Rules selects and deletes too. Drag its border to move it.',
            'On a selected zone squares pull a corner and dots pull an edge. Double click a dot to add a corner, a square to remove it.',
            'The Properties panel sets net, layer, priority, clearance, minimum width, pad connection, solid or hatched fill, islands and corner shape.',
            '"Cut an opening" makes a hole, takes a bite out of the border or divides the zone. Zones of one net can be merged and copied to other layers by right click.',
            'Drawn polygons, rectangles and circles turn into a copper zone or a rule area by right click. A rule area can keep out tracks, vias and pours separately.',
            'Via stitching adds legal vias where the net has copper on a second layer too. The via fence beside a track, for RF lines, is in the properties of the track.',
          ],
        },
        {
          heading: 'Board Size and the Edge.Cuts Layer',
          body: 'The size button in the toolbar sets width, height, corner style and corner coordinates as numbers. Edge.Cuts lines can be selected on the board and dragged by their handles, and "Draw contour" sets a new outline corner by corner. Closed shapes inside the board become cutouts. DRC-018 reports an outline that does not close.',
        },
        {
          heading: 'Layers, Appearance Panel and Drawing Tools',
          body: 'The panel on the right holds all copper, paste, mask, silkscreen, Fab, courtyard, Margin, Edge.Cuts and user layers; clicking a row makes the layer active and the eye hides it. The Objects tab sets opacities, the Nets tab net colours and ratsnest visibility. Presets and viewports can be saved. The line, arc, rectangle, circle, polygon, Bezier, text, text box, table and dimension tools draw on the active layer, and the drawings reach the Gerber and KiCad output.',
        },
        {
          heading: 'Grid Settings',
          body: 'Ready-made steps run from 0.001 mm to 10 mm and from 0.1 mil to 1000 mil; a custom step can differ in X and Y, and the grid origin can be picked on the board. Footprints, tracks, vias, drawings and text can each have their own grid. N goes to the next step, Shift+N to the previous one.',
        },
        {
          heading: 'Arranging Panels and Layouts',
          body: 'The Projects, Navigator, Properties, View and Messages panels sit around the drawing area. The pin button tucks a panel away at the edge: pointing at its tab opens it over the drawing and moving away closes it, while a click keeps it open. Drag a panel by its header to the left, right or bottom, and drag the lines between panels to resize them. The Panels button shows or hides every panel and bar, offers ready-made layouts and saves your own under a name.',
        },
        {
          heading: 'Net names',
          body: 'Every wire on the schematic shows its net name; names given automatically are italic and pale. To rename, double click a wire, a name or a label, or use the pencil in the Navigator, Properties or PCB View > Nets. Enter applies, Esc cancels. The name changes on the schematic, the board, the net classes and the rules together. When a net is drawn in several places, "This branch only" splits off one of them; typing a name that exists asks before the two nets become one. The ground symbol sets the name of the ground net. The PCB shows names on pads and tracks (NT button in the left strip) and when the pointer rests on copper.',
        },
        {
          heading: '3D view',
          body: 'The 2D button at the right end of the toolbar shows the board in 3D. Left button turns, right button pans, the wheel zooms. The body of every library part is drawn to its data sheet size; vendor STEP models are not used. The bar below separates the layers and changes mask colour and finish. The board exports as GLB, STL, OBJ and WRL. Copper pours are not drawn in 3D.',
        },
        {
          heading: 'DXF/DWG Board Outline & Wide Canvas',
          body: 'Import mechanical board outlines and mounting cutouts directly from DXF files, and press F11 for an expanded full-width CAD viewport.',
        },
      ],
    },
    {
      id: 'eco-drc',
      number: '04',
      title: 'ECO Sync & Deterministic DRC / ERC',
      summary: 'Forward/backward ECO (F8), scoped rule engine, thermal reliefs (DRC-008/009), and clearance checks (DRC-010).',
      targetModule: 'design-hub',
      sections: [
        {
          heading: 'Bidirectional Schematic ↔ PCB ECO',
          body: 'Whenever values, MPNs, or footprints change in the schematic, Design Hub and PCB Studio highlight exact ECO diffs. Selective ECO lets you apply only chosen component updates.',
        },
        {
          heading: 'Thermal Reliefs & High-Current Clearance',
          body: 'DRC-008 checks IPC-2152 thermal spoke ampacity and solderability on power pins; DRC-009 validates copper pour clearance around high-current power nets; DRC-010 detects same-layer copper shorts and clearance violations.',
        },
      ],
    },
    {
      id: 'analysis-spice-rf',
      number: '05',
      title: 'Analysis Hub: SPICE, RF Studio & Impedance',
      summary: 'MNA AC Bode sweeps, Transient step response, Smith Chart, Touchstone S1P/S2P, and controlled impedance.',
      targetModule: 'analysis-hub',
      sections: [
        {
          heading: 'SPICE Simulation Studio',
          body: 'Run deterministic MNA frequency sweeps (Bode magnitude/phase, automatic -3 dB cutoff detection) and Transient step simulations (time constant τ, 10–90% rise time) directly from your active schematic.',
        },
        {
          heading: 'RF Studio & Stackup Solver',
          body: 'Load S1P/S2P Touchstone files to inspect impedance trajectories on the Smith Chart, VSWR, return loss, and Rollett K stability. Synthesize 50 Ω single-ended or 90 Ω / 100 Ω differential trace widths and apply them directly to PCB routing.',
        },
      ],
    },
    {
      id: 'library-suppliers',
      number: '06',
      title: 'Library, Suppliers & Ultra Librarian',
      summary: '135+ symbols, 70+ IPC-7351 footprints, DigiKey/Mouser/Ozdisan/JLCPCB integration, and external imports.',
      targetModule: 'library',
      sections: [
        {
          heading: 'Cross-Distributor Search & Live LCSC Footprints',
          body: 'Use the "Suppliers & Ultra Librarian" tab inside Library Studio to search by MPN or LCSC code (e.g. C8734, C25804), fetch live EasyEDA/LCSC pad geometry into your PCB catalog, or open verified vendor pages.',
          steps: [
            'Import component tables exported as CSV/TSV from DigiKey, Mouser, Ozdisan, or JLCPCB Parts.',
            'Drop Ultra Librarian Eagle (.lbr) or KiCad (.kicad_mod / .kicad_sym) files to parse pads and pins automatically.',
            'Build custom components or parametric IPC-7351 footprints and export reusable .hldlib.json packs.',
          ],
        },
      ],
    },
    {
      id: 'manufacturing',
      number: '07',
      title: 'Manufacturing Outputs, Variants & Release',
      summary: 'Gerber RS-274X, Excellon NC drill, DNP variant BOM/CPL, and SHA-256 release manifest.',
      targetModule: 'manufacturing',
      sections: [
        {
          heading: 'Fab-Ready Release Package',
          body: 'Export multi-layer RS-274X Gerber copper, solder mask, silkscreen, and Edge.Cuts files alongside Excellon drill tables. Assembly variants automatically filter DNP parts out of Pick-and-Place (CPL) CSVs.',
        },
      ],
    },
  ],
  shortcuts: [
    { keys: 'Ctrl + K', scope: 'Global', action: 'Open Command & Quick Search Palette' },
    { keys: 'Ctrl + S / Ctrl + Shift + S', scope: 'Global', action: 'Save / Save as' },
    { keys: 'Ctrl + O / Alt + N', scope: 'Global', action: 'Open project / New project (Ctrl + N works in the desktop app)' },
    { keys: 'Ctrl + Z / Ctrl + Y', scope: 'Global', action: 'Undo / Redo transaction' },
    { keys: 'Mouse side buttons', scope: 'Schematic / PCB', action: 'Undo / Redo' },
    { keys: 'Mouse wheel', scope: 'Schematic / PCB', action: 'Zoom at the cursor (Shift: pan sideways, Ctrl: pan up and down)' },
    { keys: 'Middle / right drag', scope: 'Schematic / PCB', action: 'Pan the view' },
    { keys: 'Left drag', scope: 'Schematic / PCB', action: 'Box selection (right: inside, left: touched)' },
    { keys: 'Arrow keys', scope: 'Schematic / PCB', action: 'Nudge the selection by one grid step (Shift: further)' },
    { keys: 'W', scope: 'Schematic', action: 'Wire tool; over a pin the wire starts right there' },
    { keys: 'X', scope: 'PCB', action: 'Route tracks' },
    { keys: 'N / Shift + N', scope: 'PCB', action: 'Next / previous grid step' },
    { keys: 'U', scope: 'PCB', action: 'Select the whole net of the selected track' },
    { keys: 'Shift + P / Shift + O', scope: 'PCB', action: 'Cycle layer presets / saved viewports' },
    { keys: 'R / X', scope: 'Schematic / PCB', action: 'Rotate 90° / Mirror selected item' },
    { keys: 'Del / Backspace', scope: 'Schematic / PCB', action: 'Delete only selected track, wire, or object' },
    { keys: 'E', scope: 'PCB', action: 'Toggle single-track click-to-delete mode' },
    { keys: 'K', scope: 'PCB', action: 'Split copper track with Knife tool' },
    { keys: 'V / F', scope: 'PCB', action: 'Place Via / Flip footprint side' },
    { keys: 'Shift + S', scope: 'PCB', action: 'Toggle Single-Layer Mode' },
    { keys: 'F8', scope: 'Design', action: 'Run Schematic → PCB ECO sync' },
    { keys: 'F11', scope: 'Schematic / PCB', action: 'Wide area: only the drawing and its tools' },
    { keys: 'F4', scope: 'Global', action: 'Hide all panels / bring them back' },
    { keys: 'Home', scope: 'Schematic / PCB', action: 'Fit design to viewport' },
  ],
  rules: [
    { code: 'ERC-001', domain: 'ERC', title: 'No Ground Reference', description: 'The schematic has no ground net.' },
    { code: 'ERC-002', domain: 'ERC', title: 'Duplicate Reference Designator', description: 'Two or more components share the same RefDes.' },
    { code: 'ERC-003', domain: 'ERC', title: 'Unconnected (Floating) Pin', description: 'The pin has neither a wire nor a no-connect flag.' },
    { code: 'ERC-004', domain: 'ERC', title: 'Missing Footprint', description: 'A physical part has no PCB footprint assigned.' },
    { code: 'ERC-005', domain: 'ERC', title: 'Invalid Passive Value', description: 'The value is zero, negative or cannot be parsed.' },
    { code: 'ERC-006', domain: 'ERC', title: 'Shorted Source', description: 'Both ends of a source are on the same net.' },
    { code: 'ERC-007', domain: 'ERC', title: 'Pin Type Conflict', description: 'Pins on one net drive each other (e.g. two outputs, a regulator output and GND).' },
    { code: 'ERC-009', domain: 'ERC', title: 'Unpowered Rail / Undriven Input', description: 'No regulator or source feeds a rail that needs power, or it could only be fed through a signal header.' },
    { code: 'ERC-010 / 011 / 015', domain: 'ERC', title: 'Net Naming', description: 'Two names are shorted, one name is used on separate nets, or names differ only by case.' },
    { code: 'ERC-012 / 013 / 014', domain: 'ERC', title: 'Loose Wire End, Label or NC Flag', description: 'A wire end, label or no-connect flag does not land on anything.' },
    { code: 'ERC-016', domain: 'ERC', title: 'Symbol Pin Without Pad', description: 'The footprint has no pad for this symbol pin number.' },
    { code: 'ERC-017', domain: 'ERC', title: 'Missing Pull-up', description: 'An open-drain line (I²C etc.) has no pull-up resistor.' },
    { code: 'ERC-018', domain: 'ERC', title: 'Library Part Mismatch', description: 'The library pins or pads do not match the real device; correct them from the datasheet before fabrication.' },
    { code: 'DRC-001', domain: 'DRC', title: 'Board Edge Clearance', description: 'Footprint or pad violates minimum distance to board outline.' },
    { code: 'DRC-002', domain: 'DRC', title: 'Courtyard Overlap', description: 'The courtyards of two parts overlap.' },
    { code: 'DRC-003', domain: 'DRC', title: 'Minimum Track Width', description: 'Copper track width is narrower than its winning net class rule.' },
    { code: 'DRC-004', domain: 'DRC', title: 'Unrouted Net (Ratsnest)', description: 'Schematic net connection has not been completed in copper.' },
    { code: 'DRC-008', domain: 'DRC', title: 'Thermal Relief Integrity (IPC-2152)', description: 'Power pin spoke width, count, or ampacity falls below IPC rules.' },
    { code: 'DRC-009', domain: 'DRC', title: 'High-Current Pour Clearance', description: 'Copper pour clearance around power pins is tighter than Power rule class.' },
    { code: 'DRC-010', domain: 'DRC', title: 'Same-Layer Copper Clearance / Short', description: 'Different-net copper objects on the same layer violate spacing or overlap.' },
    { code: 'DRC-011', domain: 'DRC', title: 'Copper to Board Edge', description: 'Copper is too close to the board edge, a cutout or a hole.' },
    { code: 'DRC-012', domain: 'DRC', title: 'Hole to Hole', description: 'The web between two holes is too thin.' },
    { code: 'DRC-013', domain: 'DRC', title: 'Silkscreen over Pad', description: 'A silkscreen line crosses a solderable pad.' },
    { code: 'DRC-014', domain: 'DRC', title: 'Dangling Track or Via', description: 'A track end or via does not connect to copper.' },
    { code: 'DRC-015', domain: 'DRC', title: 'Starved Thermal / Empty Pour', description: 'A pad has fewer spokes than requested, or the pour never reaches its net.' },
    { code: 'DRC-016', domain: 'DRC', title: 'Net Not in Schematic', description: 'Board copper belongs to a net the schematic does not have.' },
    { code: 'DRC-017', domain: 'DRC', title: 'Pad Annular Ring', description: 'The copper ring around a plated hole is below the fabrication limit.' },
    { code: 'DRC-018', domain: 'DRC', title: 'Broken Board Outline', description: 'Edge.Cuts lines do not close, branch, cross, or form a second outline outside the board.' },
  ],
  formats: [
    { ext: '.hleda', direction: 'Import / Export', description: 'Native HendeseLab EDA UUID project graph (Schematic + PCB + Rules).' },
    { ext: '.hldlib.json', direction: 'Import / Export', description: 'Custom symbol and PCB footprint library package.' },
    { ext: '.kicad_pcb / .kicad_mod / .kicad_sym', direction: 'Import / Export', description: 'KiCad S-Expression board, footprint, and symbol formats.' },
    { ext: '.lbr (Ultra Librarian / Eagle)', direction: 'Import', description: 'Ultra Librarian & Eagle XML footprint libraries.' },
    { ext: '.csv / .tsv (DigiKey, Mouser, Ozdisan, JLCPCB)', direction: 'Import / Export', description: 'Supplier part catalogs import; BOM & CPL assembly export.' },
    { ext: '.dxf', direction: 'Import / Export', description: 'Mechanical CAD board outline (Edge.Cuts) and mounting cutouts.' },
    { ext: '.gbr / .drl', direction: 'Export', description: 'Gerber X2 layers (pours included) and separate PTH / NPTH Excellon drill files.' },
    { ext: '.ipc / .gbrjob', direction: 'Export', description: 'IPC-D-356A electrical test netlist and Gerber job file.' },
    { ext: '.cir / .s1p / .s2p', direction: 'Import / Export', description: 'SPICE netlists & RF Touchstone S-parameter measurements.' },
  ],
};

function makeEuroGuide(
  base: LocalizedUserGuide,
  meta: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    downloadMdLabel: string;
    openModuleLabel: string;
    chaptersHeading: string;
    shortcutsHeading: string;
    rulesHeading: string;
    formatsHeading: string;
    chapterTitles: Record<string, { title: string; summary: string }>;
  }
): LocalizedUserGuide {
  return {
    ...base,
    title: meta.title,
    subtitle: meta.subtitle,
    searchPlaceholder: meta.searchPlaceholder,
    downloadMdLabel: meta.downloadMdLabel,
    openModuleLabel: meta.openModuleLabel,
    chaptersHeading: meta.chaptersHeading,
    shortcutsHeading: meta.shortcutsHeading,
    rulesHeading: meta.rulesHeading,
    formatsHeading: meta.formatsHeading,
    chapters: base.chapters.map((ch) => ({
      ...ch,
      title: meta.chapterTitles[ch.id]?.title ?? ch.title,
      summary: meta.chapterTitles[ch.id]?.summary ?? ch.summary,
    })),
  };
}

const GUIDE_DE = makeEuroGuide(GUIDE_EN, {
  title: 'HendeseLab EDA — Benutzerhandbuch',
  subtitle: 'Umfassendes Handbuch für Schaltplanentwurf, Multilayer-PCB-Layout, SPICE- & HF-Simulation, Bibliotheken und Fertigungsdaten.',
  searchPlaceholder: 'Themen, Regel-IDs (DRC-008) oder Tastenkürzel suchen...',
  downloadMdLabel: 'Handbuch herunterladen (.md)',
  openModuleLabel: 'Modul öffnen',
  chaptersHeading: 'Kapitel',
  shortcutsHeading: 'Tastenkürzel',
  rulesHeading: 'ERC- & DRC-Regelreferenz',
  formatsHeading: 'Unterstützte Dateiformate',
  chapterTitles: {
    'getting-started': { title: 'Schnellstart & Plattformarchitektur', summary: 'Startseite, Design-Zentrum, Analyse-Zentrum, Multiprojekt-Gruppe und Design-Anpassung.' },
    'schematic-capture': { title: 'Schaltplan-Editor (.SchDoc)', summary: 'ISO-5457-Mehrseiten-Schaltpläne, Verdrahtung, Einzelleitungslöschung, globale Labels & ERC.' },
    'pcb-layout': { title: 'PCB-Layout, Routing & CAD-Werkzeuge (.PcbDoc)', summary: '2/4/6/8-Lagen-Layout, Einzelleiterbahn-Auswahl/-Löschung (E), Trennen (K), DXF-Import & 3D.' },
    'eco-drc': { title: 'ECO-Synchronisation & DRC / ERC', summary: 'Bidirektionales ECO (F8), Regel-Engine, Thermal-Reliefs (DRC-008/009) & Kupferabstand (DRC-010).' },
    'analysis-spice-rf': { title: 'Analyse-Zentrum: SPICE, HF & Impedanz', summary: 'MNA-AC-Bode, Transientenanalyse, Smith-Diagramm, Touchstone S1P/S2P & Stackup-Rechner.' },
    'library-suppliers': { title: 'Bibliothek, Distributoren & Ultra Librarian', summary: '135+ Symbole, 70+ IPC-Footprints, DigiKey/Mouser/Özdisan/JLCPCB & Ultra-Librarian-Import.' },
    manufacturing: { title: 'Fertigungsdaten, Varianten & Freigabe', summary: 'Gerber RS-274X, Excellon-Bohrdaten, DNP-BOM/CPL & SHA-256-Freigabemanifest.' },
  },
});

const GUIDE_FR = makeEuroGuide(GUIDE_EN, {
  title: 'HendeseLab EDA — Guide Utilisateur Complet',
  subtitle: 'Manuel d’ingénierie pour la saisie de schémas, le routage PCB multicouche, la simulation SPICE/RF, les bibliothèques et la fabrication.',
  searchPlaceholder: 'Rechercher un sujet, une règle (DRC-008) ou un raccourci...',
  downloadMdLabel: 'Télécharger le Guide (.md)',
  openModuleLabel: 'Ouvrir le Module',
  chaptersHeading: 'Chapitres',
  shortcutsHeading: 'Raccourcis Clavier',
  rulesHeading: 'Référence des Règles ERC & DRC',
  formatsHeading: 'Formats de Fichiers Pris en Charge',
  chapterTitles: {
    'getting-started': { title: 'Démarrage Rapide & Architecture', summary: 'Accueil, Centre Conception, Centre Analyse, multi-projets et personnalisation des thèmes.' },
    'schematic-capture': { title: 'Éditeur de Schéma (.SchDoc)', summary: 'Feuilles ISO 5457, câblage, suppression individuelle de fil, étiquettes globales et ERC.' },
    'pcb-layout': { title: 'Routage PCB & Outils CAO (.PcbDoc)', summary: 'Cartes 2/4/6/8 couches, sélection/suppression de piste (E), découpe (K), import DXF et 3D.' },
    'eco-drc': { title: 'Synchronisation ECO & Règles DRC / ERC', summary: 'ECO bidirectionnel (F8), freins thermiques (DRC-008/009) et isolement cuivre (DRC-010).' },
    'analysis-spice-rf': { title: 'Centre d’Analyse : SPICE, RF & Impédance', summary: 'Bode AC MNA, réponse transitoire, Abaque de Smith, Touchstone S1P/S2P et stackup.' },
    'library-suppliers': { title: 'Bibliothèque, Fournisseurs & Ultra Librarian', summary: '135+ symboles, 70+ empreintes IPC, DigiKey/Mouser/Özdisan/JLCPCB et import Ultra Librarian.' },
    manufacturing: { title: 'Sorties Fabrication, Variantes & Publication', summary: 'Gerber RS-274X, perçage Excellon, BOM/CPL avec variantes DNP et manifeste SHA-256.' },
  },
});

const GUIDE_ES = makeEuroGuide(GUIDE_EN, {
  title: 'HendeseLab EDA — Guía Completa de Usuario',
  subtitle: 'Manual integral de ingeniería para esquemáticos, diseño PCB multicapa, simulación SPICE/RF, bibliotecas y fabricación.',
  searchPlaceholder: 'Buscar temas, reglas (DRC-008) o atajos...',
  downloadMdLabel: 'Descargar Guía (.md)',
  openModuleLabel: 'Abrir Módulo',
  chaptersHeading: 'Capítulos',
  shortcutsHeading: 'Atajos de Teclado',
  rulesHeading: 'Referencia de Reglas ERC y DRC',
  formatsHeading: 'Formatos de Archivo Compatibles',
  chapterTitles: {
    'getting-started': { title: 'Inicio Rápido y Arquitectura', summary: 'Inicio, Centro de Diseño, Centro de Análisis, multiproyecto y temas personalizables.' },
    'schematic-capture': { title: 'Editor Esquemático (.SchDoc)', summary: 'Hojas ISO 5457, cableado, borrado individual de cables, etiquetas globales y ERC.' },
    'pcb-layout': { title: 'Diseño PCB, Enrutado y CAD (.PcbDoc)', summary: 'Placas 2/4/6/8 capas, selección/borrado de pista única (E), corte (K), DXF y vista 3D.' },
    'eco-drc': { title: 'Sincronización ECO y Reglas DRC / ERC', summary: 'ECO bidireccional (F8), alivios térmicos (DRC-008/009) y separación de cobre (DRC-010).' },
    'analysis-spice-rf': { title: 'Centro de Análisis: SPICE, RF e Impedancia', summary: 'Barrido AC Bode, respuesta transitoria, Carta de Smith, Touchstone S1P/S2P y stackup.' },
    'library-suppliers': { title: 'Biblioteca, Proveedores y Ultra Librarian', summary: '135+ símbolos, 70+ huellas IPC, DigiKey/Mouser/Özdisan/JLCPCB e importación Ultra Librarian.' },
    manufacturing: { title: 'Fabricación, Variantes y Publicación', summary: 'Gerber RS-274X, taladrado Excellon, BOM/CPL con variantes DNP y manifiesto SHA-256.' },
  },
});

const GUIDE_IT = makeEuroGuide(GUIDE_EN, {
  title: 'HendeseLab EDA — Guida Utente Completa',
  subtitle: 'Manuale ingegneristico completo per cattura schematica, layout PCB multistrato, simulazione SPICE/RF, librerie e produzione.',
  searchPlaceholder: 'Cerca argomenti, codici regola (DRC-008) o scorciatoie...',
  downloadMdLabel: 'Scarica Guida (.md)',
  openModuleLabel: 'Apri Modulo',
  chaptersHeading: 'Capitoli',
  shortcutsHeading: 'Scorciatoie da Tastiera',
  rulesHeading: 'Riferimento Regole ERC e DRC',
  formatsHeading: 'Formati File Supportati',
  chapterTitles: {
    'getting-started': { title: 'Avvio Rapido e Architettura', summary: 'Home, Centro Progetto, Centro Analisi, multi-progetto e personalizzazione temi.' },
    'schematic-capture': { title: 'Editor Schematico (.SchDoc)', summary: 'Fogli ISO 5457, cablaggio, eliminazione singolo filo, etichette globali ed ERC.' },
    'pcb-layout': { title: 'Layout PCB, Routing e Strumenti CAD (.PcbDoc)', summary: 'Schede 2/4/6/8 strati, selezione/cancellazione singola pista (E), taglio (K), DXF e 3D.' },
    'eco-drc': { title: 'Sincronizzazione ECO e Regole DRC / ERC', summary: 'ECO bidirezionale (F8), thermal relief (DRC-008/009) e distanze rame (DRC-010).' },
    'analysis-spice-rf': { title: 'Centro Analisi: SPICE, RF e Impedenza', summary: 'Bode AC MNA, risposta transitoria, Carta di Smith, Touchstone S1P/S2P e stackup.' },
    'library-suppliers': { title: 'Libreria, Distributori e Ultra Librarian', summary: '135+ simboli, 70+ footprint IPC, DigiKey/Mouser/Özdisan/JLCPCB e import Ultra Librarian.' },
    manufacturing: { title: 'Produzione, Varianti e Rilascio', summary: 'Gerber RS-274X, foratura Excellon, BOM/CPL con varianti DNP e manifesto SHA-256.' },
  },
});

export const USER_GUIDES: Record<Language, LocalizedUserGuide> = {
  tr: GUIDE_TR,
  en: GUIDE_EN,
  de: GUIDE_DE,
  fr: GUIDE_FR,
  es: GUIDE_ES,
  it: GUIDE_IT,
};

export function getUserGuide(lang: Language): LocalizedUserGuide {
  return USER_GUIDES[lang] ?? GUIDE_EN;
}

export function exportUserGuideMarkdown(lang: Language): string {
  const g = getUserGuide(lang);
  const lines: string[] = [
    `# ${g.title}`,
    '',
    g.subtitle,
    '',
  ];
  for (const ch of g.chapters) {
    lines.push(`## ${ch.number}. ${ch.title}`);
    lines.push(`_${ch.summary}_`, '');
    for (const sec of ch.sections) {
      lines.push(`### ${sec.heading}`);
      lines.push(sec.body, '');
      if (sec.steps) {
        sec.steps.forEach((st, idx) => lines.push(`${idx + 1}. ${st}`));
        lines.push('');
      }
      if (sec.tip) {
        lines.push(`> **Tip:** ${sec.tip}`, '');
      }
    }
  }
  lines.push(`## ${g.shortcutsHeading}`, '', '| Shortcut | Scope | Action |', '| --- | --- | --- |');
  for (const sc of g.shortcuts) {
    lines.push(`| \`${sc.keys}\` | ${sc.scope} | ${sc.action} |`);
  }
  lines.push('', `## ${g.rulesHeading}`, '', '| Code | Domain | Title | Description |', '| --- | --- | --- | --- |');
  for (const r of g.rules) {
    lines.push(`| \`${r.code}\` | ${r.domain} | ${r.title} | ${r.description} |`);
  }
  lines.push('', `## ${g.formatsHeading}`, '', '| Format | Mode | Description |', '| --- | --- | --- |');
  for (const f of g.formats) {
    lines.push(`| \`${f.ext}\` | ${f.direction} | ${f.description} |`);
  }
  return lines.join('\n');
}
