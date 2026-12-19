# Claude Code Usage

🌐 **Dil**: [Ana sayfa](README.md) · [English](README-en.md) · [Deutsch](README-de-DE.md) · [繁體中文](README-zh-TW.md) · [简体中文](README-zh-CN.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [Português (Brasil)](README-pt-BR.md) · [Bahasa Indonesia](README-id.md) · **Türkçe** · [Français](README-fr.md)

Claude Code, Codex ve Antigravity kullanımını yerel günlüklerden gösteren bir VS Code uzantısı. Durum çubuğundan özete, kullanım panelinden model, oturum ve proje ayrıntılarına ulaşabilirsiniz.

## Görselleştirme ve kota

- Claude ve Codex başarı sayfalarında ortak bir düzen kullanılır. Rozet görselleri tam boyda kalır. Paylaşım kartında rozetler ortalanır.
- Projeler sekmesi seçilen 30 veya 90 günlük dönemi, dizine eklenen belirteçlerin ara toplamını ve kapsamı grafiklerin üstünde gösterir. Tarihler yeniden eskiye sıralanır. Gün, hafta ve ay ölçekleri kullanılabilir. Kısmi veri, bilinmeyen değer ve doğrulanmış sıfır ayrı gösterilir.
- Isı haritası tutarlarında standart ve kompakt düzenler vardır. Tutarlar her sağlayıcı için ayrı gösterilir. Ayarlar değişirse dışa aktarmadan önce yeni önizleme oluşturun.
- Yedi günlük hacim ve tutar başarıları tamamlanmış, art arda yedi yerel takvim gününü kullanır. Önceki kuralla kazanılan rozetlerin ilk kayıt tarihi korunur.
- Codex’te GPT-6.3 Astra kullanımı, API eşdeğeri tutara dayalı başarılara ve akıl yürütme düzeyine göre maliyet dökümüne dahildir. Kazanılan rozetlerin ilk kaydındaki tarife korunur.
- Claude, Codex ve Antigravity analiz ekranları önce seçilen dönemin temel ölçümlerini, ardından gözlemleri, kanıtları ve önerileri gösterir. Saat başına çıkış ve kullanım değişimi tanılamaları varsayılan olarak kapalıdır.
- `codex.statusBarUsageFormat` ile giriş, çıkış ve önbellek kullanımını durum çubuğunda birlikte gösterebilirsiniz. Alanı boş bırakırsanız mevcut ölçüt kullanılır. [Biçim ayrıntıları](CHANGELOG.md)

## Ekran görüntüleri

### Durum çubuğu ve panel

![Durum çubuğu](images/v2-status-bar-en.png)

![Kota araç ipucu](images/v2-quota-en.png)

![Kullanım paneli](images/v2-dashboard-en.png)

### Codex ve karşılaştırma

![Claude Bugün görünümü, koyu tema](images/v2.3.1/claude-today-zh-CN-dark.png)

![Codex genel bakış, koyu tema](images/v2.3.1/codex-overview-zh-CN-dark.png)

![Codex haftalık kota tahmini](images/v2.3.1/codex-weekly-estimate-en-dark.png)

![Birleşik Claude ve Codex ısı haritası](images/v2.3.1/compare-heatmap-en-light.png)

![Proje etkinliği matrisi](images/v2.3.2/project-activity-matrix-en-dark.png)

Görseller mevcut İngilizce ve Basitleştirilmiş Çince arayüzlerden alınmıştır.
v2.3 örnekleri, sentetik kullanım kayıtları ve VS Code tema değişkenleriyle
hazırlanmıştır.

## Özellikler

- **Claude Code.** Belirteç toplamları, tahmini maliyet, önbellek isabeti, oturumlar, projeler ve iş akışları. Yapılandırılmışsa Anthropic'ten alınan 5 saatlik ve haftalık kota.
- **Codex.** Yerel oturum geçmişi, model ve akıl yürütme düzeyi dağılımı, proje etkinliği ve yerel iyileştirme önerileri. Kullanım sınırları günlüklerdeki son gözleme dayanır.
- **Antigravity (Beta).** Yerel konuşma kayıtlarından salt okunur kullanım takibi. Resmî `agy` CLI ile kota sorgusu isteğe bağlıdır ve varsayılan olarak kapalıdır.
- **Karşılaştırma ve paylaşım.** Sağlayıcıların yerel etkinliğini takvim gününe göre inceleyin. SVG veya Markdown olarak dışa aktarmadan önce önizleyin.

### Claude paneli

- **Durum çubuğu.** Bugünkü veya bu ayki tahmini maliyeti, belirteç sayısını, geçerli oturumun kullanımını ve bağlam penceresi doluluğunu gösterir. Kota görünümünde yerleşik düzen, 5 saatlik, haftalık veya özel biçim seçilebilir.
- **Zaman ve oturum görünümleri.** Bugün, son 30 gün ve tüm zamanlar özetleri ile sıralanabilir Oturumlar, Projeler, İçerik ve Dallar sekmeleri.
- **Maliyet dağılımı.** Yığılmış grafiklerle giriş, çıkış, önbelleğe yazma ve önbellekten okuma tutarlarını güne veya aya göre inceleyin.
- **İçerik analizi.** İstemler, araç sonuçları, yanıtlar ve akıl yürütmenin belirteç kullanımındaki yaklaşık payını gösterir. İçerik taramasını ayarlardan kapatabilirsiniz.
- **Yapay zekâ önerileri.** İsteğe bağlıdır. Yerel kanıtı inceleyip istek gövdesini önizleyin. Varsayılan istek yalnızca toplu verileri içerir. İstem örnekleri ve kişisel bağlam için ayrı onay gerekir. Gönder düğmesine basılmadan istek yapılmaz. Geri bildirim cihazda kalır.

## v2.6 yenilikleri

- **Türkçe arayüz** — VS Code dilini izleyin veya Türkçeyi seçin. Yaygın saat dilimleri listesinde İstanbul da var.
- **Bütçe ve dışa aktarma** — günlük/aylık bütçe ve isteğe bağlı uyarılar belirleyin, ayarları JSON olarak yedekleyin veya arındırılmış özeti kopyalayın; CSV/JSON oturum raporu Claude, Codex ve Antigravity’de seçilen aralıktaki tüm dizinli oturumları ve ad alanlı Codex takma adlarını korur. Codex, GPT-6.3 Astra ile `customModelPricing` kurallarını; Antigravity, Gemini Helium’u destekler (eski rozetler eski referans tarifesini korur).
- **Tarih aralığı, analiz ve paylaşım** — ortak tarih aralığını üstten seçin. Karşılaştırma, yerel SVG/PNG paylaşımından önce görünür. Codex ve Antigravity analizleri Claude düzenini yerel kayıt ölçümleriyle izler. Eksik fiyatlarda ısı haritası fiyatı bilinen ara toplamı gösterir; kesik kenarlıklar kaldırıldı.
- **Oturum ayrıntıları** — gün, model, proje veya daldan oturumlara gidin, Claude konuşmalarını panelde okuyun. Tek kayıtlı klasörle eşleşen Antigravity projeleri tahmini olarak işaretlenir.
- **Claude dizini ve kota** — sıkıştırılmış artımlı dizin daha düşük bellek/disk yükü ve boşta çalışan iş parçacığı temizliği sağlar. Yeniden değerlendirme yerel Antigravity geçmişini de kapsar. `{5h.eta}` beş saatlik kota süresini tahmin eder; haftalık tahminde kısa dönem/kapsam etiketleri yer alır.
- **Durum çubuğu ve yan çubuk** — hızlı eylemleri veya yan çubuk görünümünü açın; iki veya üç etkin sağlayıcıyı (ör. Codex + Antigravity) haftalık/5 saatlik kota yüzdesi ya da kullanım ölçümüyle gösterin. Varsayılan Otomatik kalır.

Ayrıntılar için [sürüm notlarına](CHANGELOG.md) ve [yerel veri belgesine](LOCAL-DATA.md) bakın.

## Proje etkinliği ve özetler

### Proje geçmişi

**Çalışma alanları → Projeler** bölümünde geçmişi açın veya VS Code’da **Claude Code Usage: Proje geçmişi** komutunu çalıştırın. Tarih aralığını seçin, etkin bir günü genişletin ve oturum özetini açın. Esc ile aynı güne dönün. İlk ve son tarihler yerel dizindeki kayıtlara dayanır. Antigravity proje eşleşmeleri tahmini olarak işaretlenir. Ayrı listelenen Codex deposunu geçmiş panelinde seçebilirsiniz. Git gerekmez.

Düğmeler, seçilen aralıktaki dönüm noktalarının ve etkin günlerin sayısını gösterir. Bir tarihe veya aralıktaki son etkinliğe gidebilirsiniz. Bazı oturum kimlikleri eksikse yalnızca bağlantılı oturumlar listelenir ve toplam sayı bilinmez. Claude önbelleğinden alınan klasör ipucu tek başına proje etkinliğini kanıtlamaz.

### Zaman çizelgesinde proje etkinliği

Kararlı zaman çizelgesi API’sini destekleyen VS Code 1.145 ve üzeri sürümlerde Komut Paleti’nden **Projedeki yapay zekâ etkinliğini zaman çizelgesinde göster veya gizle** komutunu çalıştırın. Varsayılan olarak kapalıdır. Yalnızca geçerli pencerede çalışır ve pencere yeniden yüklendiğinde kapanır.

Gezgin’de çalışma alanındaki yerel bir kök klasöre sağ tıklayıp **Open Timeline** seçeneğini veya zaman çizelgesi menüsünden **Pin Workspace Timeline** seçeneğini seçin. O proje kopyasının oturumlarını listelemek için bir gün seçin. Bir oturum seçip **Enter** tuşuna basarak oturumun o güne ait kullanım özetini yerel olarak görüntüleyin. İncelemeyi bitirince **Oturum listesine dön** seçeneğini kullanın. Konuşma içeriği açılmaz. Yalnızca dizine eklenmiş bir oturumu ve kayıtlı etkinlik saati olan günler görünür. Aynı adlı kök klasörler numarayla ayırt edilir. [Kapsam ve gizlilik](LOCAL-DATA.md) bilgilerine bakın.

### Yıllık Özet

Komut Paleti’nden **Yıllık Özet** komutunu çalıştırın. Paylaşım açıksa
düğmeyi birden fazla araç için **Paylaş ve karşılaştır** bölümünde, tek araç
için **Genel bakış → Tüm zamanlar** altında da bulabilirsiniz.

Yılı seçip etkin günler ve model aileleriyle ilgili bölümleri inceleyebilir
veya atlayabilirsiniz. Bu yıl için seçili saat diliminde bugün de hesaba
katılır. Kayıt olan bir ayı açarak etkin olduğunuz tarihleri ve her gün
kaydedilen araç sayısını görebilirsiniz. Her gün bir kez sayılır. Günlük
kayıtlar araçların aynı anda çalışıp çalışmadığını göstermez.

**3 görsel tema** (*Obsidian Telemetry*, *Editorial Paper*, *Aurora Bento*) ve **4 düzen** —
**Tam Profil** (varsayılan; kullanım ölçümlerini, izin verilen model etiketlerini, zirve tarihlerini
ve etiketli API eşdeğeri tutarı içerebilir), **Mühendislik** (tutarları gizler), **GitHub Afişi**
(52 haftalık mini ısı haritalı 16:9) ve katı **Anonim** mod (yalnızca sayılar, isteğe bağlı en
etkin ay adları) — arasında geçiş yapıp yerel 2× PNG kaydedebilir/kopyalayabilir, SVG kaydedebilir
veya düzene uygun README Markdown kopyalayabilirsiniz. Eklenti hiçbir kartı karşıya yüklemez.
[Kartın içerdiği veriler](LOCAL-DATA.md#annual-review)

### Sürüm özeti ve kapanış jeneriği

Güvenilen bir yerel çalışma alanında Komut Paleti’nden **Sürüm özeti ve kapanış jeneriği**
komutunu çalıştırın. Deponun kök dizinini ve iki Git etiketini seçin. Özette yeni
commit sayısı, commit yapılan gün sayısı ve projede yapay zekâ kullanılan gün sayısı
ayrı ayrı gösterilir. Yapay zekâ kullanımı için yalnızca seçilen dönemin tamamen
kapsadığı günler sayılır. Bu kayıtlardan kodu kimin yazdığı anlaşılamaz.

Jeneriği liste olarak okuyabilir, oynatabilir ve duraklatabilirsiniz. GitHub sürümü
için Markdown metnini kopyalamadan veya statik kartı SVG olarak kaydetmeden önce
[varsayılan olarak anonim olan önizlemeyi](LOCAL-DATA.md#release-recap-and-credits)
inceleyin. Uzantı hiçbir veriyi karşıya yüklemez.

## v2.5 yenilikleri

<details>
<summary>v2.5 sürüm özeti</summary>

- **Yerel başarılar.** İndekslenen kullanım dönüm noktalarını görün, rozetleri sabitleyin ve yerel bir SVG kartı oluşturun. Galeriyi `enableAchievements` ayarıyla gizleyebilirsiniz.
- **API eşdeğeri ısı haritası.** Sağlayıcı ve tarih aralığı seçin. Tutarları isteğe bağlı gösterin ve eksik fiyatlandırma kapsamını görün.
- **Proje grafikleri.** Projeleri filtreleyin, günlük, haftalık veya aylık ölçekler arasında geçiş yapın ve yığılmış eğilimleri inceleyin.
- **Codex geçmişi.** VS Code çalışma zamanı desteklediğinde hem `.jsonl` hem de sıkıştırılmış `.jsonl.zst` günlükleri salt okunur olarak dizine eklenir.
- **Kullanım tanılaması.** İsteğe bağlı görünümler geçen saat başına çıkışı ve günler arasındaki kullanım değişimini mevcut yerel toplamlardan gösterir.

Ayrıntılar için [sürüm notlarına](CHANGELOG.md) ve [yerel veri belgesine](LOCAL-DATA.md) bakın.

</details>

## Antigravity (Beta)

- Varsayılan olarak `~/.gemini/antigravity/brain` ve
  `~/.gemini/antigravity-cli/brain` altında bulunan oturumların
  `.system_generated/logs/transcript.jsonl` kayıtlarını salt okunur olarak
  dizine ekler. `antigravity.dataDirectory` ile başka dizin seçebilirsiniz.
- İsteğe bağlı `antigravity.quota.enabled` ayarı, yerel
  `agy -p /usage --output-format json` komutuyla kota havuzlarını sorgular.
  Bu ayar varsayılan olarak kapalıdır. Dolu havuzlarda AI Credits aşımı,
  haftalık API eşdeğeri tahminine katılmaz.
- Gemini Helium (`gemini-helium`, `low`/`medium`/`high`/`xhigh` dahil) için Google Standard fiyatları ve Aralık 2026 Google başarı referansı (eski rozetler korunur) yerleşiktir. Başka bir modelin yayımlanmış fiyatı yoksa `customModelPricing` ile kendi referans fiyatınızı tanımlayabilirsiniz. Karşılaştırma ve ısı haritası görünümleri üç sağlayıcıyı da destekler.

## v2.4 yenilikleri

<details>
<summary>v2.4 sürüm özeti</summary>

- Birleşik etkinlik ısı haritası, Claude paylaşım kartı ve Claude belirteç ısı haritası ortak bir paylaşım alanında önizlenebilir.
- `enableShareCard` paylaşım alanının görünürlüğünü denetler. `exportShareCard`, `exportHeatmap` ve `publishHeatmapToGitHub` komutları ilgili önizlemeyi açar.

- Başarısız bir yenilemede son doğrulanan veri görünür kalır. İlerleme, bekleme ve yeniden deneme durumları panelde gösterilir.
- Codex, durum çubuğunda varsayılan olarak bugünkü işlenen belirteçleri gösterir. Haftalık kota kalan kısmı gösterir. Kaydırma sırasında görünümün sıçramaması için yenileme kısa süre ertelenebilir.
- Dışa aktarılan SVG son kabul edilen önizlemeyle eşleşir. Denetimler değiştiğinde önizlemeyi yeniden oluşturun.
- Önizleme ve yerel dışa aktarma, mevcut toplu verileri kullanır. GitHub'da yayımlama ayrı bir işlemdir ve herkese açık depo, hedef dosya ve yazma işlemi için açık onay gerektirir.

![Birleşik paylaşım alanı](images/v2.4.0/compare-sharing-en-light.png)

</details>

## v2.3 yenilikleri

Codex takibi, sağlayıcı karşılaştırması, haftalık API eşdeğeri tahmini ve
aydan güne, günden saate ayrıntılı inceleme bu sürüm ailesinde eklendi.
Düzeltme sürümleri için [CHANGELOG.md](CHANGELOG.md) dosyasına bakın.

<details>
<summary>v2.3 teknik ayrıntıları</summary>

### Yerel dizine ekleme

- Codex geçmişi, `$CODEX_HOME` (varsayılan olarak `~/.codex`) içindeki
  `sessions` ve `archived_sessions` dizinleriyle sınırlıdır. Oturum
  başlıkları için `session_index.jsonl` dosyasından yalnızca oturum kimliği ile
  başlık eşleştirilir. Başlıklardaki mutlak yollar maskelenir ve başlıklar
  kalıcı olarak saklanmaz.
- Belirteç ataması geçerli istek kullanım bileşenlerini tercih eder. İstek
  bileşenleri bulunmuyorsa aynı oturum zincirindeki birikimli sayaçlar
  kullanılır. Sayaç gerilemesi ve doğrulanamayan oturum bağlantıları veri
  kalitesi uyarısı üretir.
- İlk dizine ekleme arka planda sürerken dosya, bayt ve ilerleme oranını
  görebilirsiniz. Mevcut kartlar doğrulanmış ara toplamları gösterir.
  Değişmeyen dosyaların günlük içeriği yeniden okunmaz.
- Codex'in son 30 günlük saatlik verileri önceden dizine eklenir. Bir günü
  genişletmek, o anda günlük dosyasını yeniden okumayı gerektirmez.

### Kota ve karşılaştırma

- Bugün, son 7 gün ve son 30 gün aralıklarının sınırları seçili saat
  dilimine göre hesaplanır. Haftalık kullanım, bilinen kota anlık
  görüntüleriyle ilişkilendirilir. Kota gözlemi bulunmuyorsa yalnızca
  kullanım tutarı gösterilir.
- Aynı Codex veri dizinindeki farklı girişlerin kullanım kayıtları
  birleştirilebilir. Kota gözlemleri toplanmaz. Belirsiz dönem sınırları veya
  örtüşen kayıtlar, tahminin güven düzeyini düşürür.
- Karşılaştırma, sağlayıcıların kendi ölçümlerini gösterir. Abonelik
  kotası ve tutarlar sağlayıcılar arasında toplanmaz.

</details>

## Kurulum ve dil seçimi

1. [Visual Studio Marketplace'ten](https://marketplace.visualstudio.com/items?itemName=growthjack.claude-code-usage) Claude Code Usage uzantısını yükleyin.
2. Komut Paleti'nden **Claude Code Usage: Show Usage Details** komutunu çalıştırın veya durum çubuğundaki kullanım öğesine tıklayın.
3. Türkçe VS Code kullanıyorsanız varsayılan `auto` seçeneği Türkçeyi algılar. Elle seçmek için VS Code `settings.json` dosyasına `"claudeCodeUsage.language": "tr"` ekleyin.

Desteklenen dil seçenekleri `auto`, `en`, `de-DE`, `zh-TW`, `zh-CN`, `ja`, `ko`, `pt-BR`, `id`, `tr` ve `fr` değerleridir. Panelde **Ayarlar → Genel → Tarihler için saat dilimi** alanındaki **Yaygın** grubundan **(UTC+03:00) İstanbul** seçilebilir. Tarih ve kullanım dönemleri için IANA `Europe/Istanbul` kuralları kullanılır.

## Yapılandırma

Paneldeki Ayarlar sekmesinden **Ayarları dışa aktar** ve **Ayarları içe aktar** ile taşınabilir tercihleri JSON dosyasıyla aktarabilirsiniz. Kimlik bilgileri, yerel dosya yolları, serbest metin ve kullanım verileri bulunduğu kurulumda kalır.

Çoğu seçenek kullanım panelinin **Ayarlar** sekmesindedir. VS Code
ayarlarında arayüz dili ve sağlayıcıların özel veri dizinleri seçilebilir.

| Ayar | İşlev |
|---|---|
| `language` | Arayüz dili. `auto`, VS Code'u izler. Türkçe için `tr` seçin. |
| `timezone` | Tarih ve kullanım dönemleri için saat dilimi. |
| `usageLimitTracking` | Claude 5 saatlik ve haftalık kota göstergesini açar veya kapatır. |
| `showCost`, `showContext` | Maliyet veya belirteç öğesini ve bağlam penceresi doluluğunu denetler. |
| `codex.enabled` | Yerel Codex takibini etkinleştirir. |
| `codex.optimization.enabled` | Yerel Codex iyileştirme önerilerini gösterir. |
| `customModelPricing` | 1 milyon belirteç başına USD cinsinden özel model fiyatları. |
| `advice.apiKey` | İsteğe bağlı öneriler ve İyileştirici için kendi API anahtarınız. VS Code SecretStorage'da saklanır. |
| `dashboardAutoRefresh` | Panelin otomatik yenilenmesini denetler. |

[Tüm ayarlar](README.md#configuration)

## Ölçümler ve maliyet

- Codex'te **işlenen belirteçler** giriş ve çıkış toplamıdır. **Önbelleksiz kullanım**, önbelleğe alınmamış giriş ile çıkışın toplamıdır. Önbelleğe alınmış giriş, toplam girişin parçasıdır. Akıl yürütme belirteçleri çıkışa dahildir.
- **API eşdeğeri maliyet**, yerelde dizine eklenen belirteçlerin yayımlanmış API fiyatlarıyla tahmin edilmesidir. Fatura veya abonelik ödemesi değildir. Fiyatı bilinmeyen modeller belirteç toplamında kalır. Karma kullanımda fiyatlandırılan ara toplam ve kapsam ayrı gösterilir.
- Codex kotaları **son gözlemlenen** değerlerdir. Aboneliğin güncel bakiyesi için sağlayıcının kendi arayüzüne bakın. Antigravity bağlamında projeye bağlanamayan oturumlar **Projeye atanmamış** olarak görünür.

Claude kullanım kayıtlarında doğrulanmış bir tarife değişikliği varsa maliyet,
kayıt tarihindeki fiyatla hesaplanır. Örneğin, Sonnet 5.5'in 7 Ekim 2026'dan
önceki önbellek okumaları eski fiyatını korur. [Başlangıç ve bitiş tarihleriyle referans tarifeler](ARCHITECTURE.md#dated-reference-rates)

## Yerel veri ve gizlilik

Kullanım dizinleri kaynak günlükleri değiştirmez. İsteğe bağlı Claude oturum işlemleri etkinleştirilirse, kullanıcı onayıyla seçilen tek oturum günlüğü çöp kutusuna taşınabilir. Codex ve Antigravity günlükleri salt okunurdur. Öneriler ve istem iyileştirici, yalnızca açık gönderme işlemiyle ağ isteği yapar. [Yerel veri ve gizlilik ayrıntıları](LOCAL-DATA.md)

### Yerelde ne saklanır?

| Veri | Yerel saklama | Ağ etkileşimi |
|---|---|---|
| Kaynak günlükler | Sağlayıcının dosyalarında kalır. | Kullanım dizini ağ isteği yapmaz. |
| Codex kullanım dizini | Makineye özgü takma kimlikler ve sınırlı toplu veriler. | Yok. |
| Kota geçmişi | Sınırlı, anonim kota dönemi gözlemleri. | Claude kota sorgusu ve isteğe bağlı Antigravity CLI sorgusu ayrı çalışır. |
| Arayüz ve paylaşım durumu | Filtreler, isteğe bağlı başlık ve tarih aralığı ile paylaşım tercihleri. | GitHub'da yayımlama açık onay gerektirir. |
| Öneri verileri ve API anahtarı | Sınırlı yerel toplu veriler. Anahtar yalnızca SecretStorage'da. | Yalnızca ayrı Gönder işlemiyle önizlenen istek. |

## Sorun giderme

- **Claude Code verisi yok.** Claude Code'u en az bir kez çalıştırın. Algılama
  varsayılan olarak `~/.claude/projects` dizinine bakar. Özel bir profil
  kullanıyorsanız `dataDirectory` ayarını kontrol edin.
- **Tek seferlik CLI komutu görünmüyor.** `--no-session-persistence` ile
  çalıştırılan komutlar kullanım belirteçleri içeren bir oturum günlüğü
  bırakmayabilir. Kayıt oluşmadıysa geçmiş kullanım yerelden hesaplanamaz.
- **Kota boş görünüyor.** Etkin Claude profilinde oturum açın. Profil
  sıralaması açıkça ayarlanmış `dataDirectory`, ardından geçerli
  `CLAUDE_CONFIG_DIR` ve son olarak `~/.claude` şeklindedir.
- **Eski Claude ayları görünmüyor.** Claude Code'un `cleanupPeriodDays`
  ayarını kontrol edin. Silinmiş günlükler uzantıdan geri getirilemez.
- **Belirteç toplamları Claude Code `stats-cache` değerinden farklı.**
  Bir yanıt ayrı akıl yürütme ve metin satırlarına bölünebilir. Uzantı
  doğrulanabilen aynı yanıt kimliğini bir kez sayar.
- **API eşdeğeri tutar — olarak görünüyor.** Model adını ve fiyatlandırma
  kapsamını inceleyin. Yayımlanmış fiyatı bulunmayan modeller için bilinen
  fiyatı `customModelPricing` ile girebilirsiniz. Kota veya ödeme bilgisi
  için sağlayıcının kendi ekranına bakın.
- **Büyük geçmişte yenileme yavaş.** Dosya değişikliği izleme gecikmesini
  artırın veya kapatın. Gerekirse İçerik analizini kapatın. Sorun bildirirken
  yalnızca anonim sayım ve süre içeren tanılama satırlarını paylaşın.

## Katkılar ve lisans

Bu uzantı [ClaudeCodeUsage/ClaudeCodeUsage](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage) projesini temel alır.
Türkçe çeviri, kullanım tarihine göre model fiyatlandırması ve panel ayarlarını yedekleme
özelliği için [@ramazansancar](https://github.com/ramazansancar)'a teşekkürler ([#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)).

Uzantıyı [@jack21](https://github.com/jack21) oluşturdu, [@Carl723000](https://github.com/Carl723000) bakımını sürdürüyor.
[Katkıda bulunanların tam listesinde](README.md#credits) birleştirilen PR'lar, sorun bildirimleri ve birleştirilmeyen öneriler ayrı ayrı yer alır.

Geliştirmede [Claude Code](https://claude.com/claude-code) ve [OpenAI Codex](https://developers.openai.com/codex/) kullanılmıştır. Katkı adımları için [CONTRIBUTING.md](CONTRIBUTING.md), lisans için [LICENSE](LICENSE) dosyasına bakın.
