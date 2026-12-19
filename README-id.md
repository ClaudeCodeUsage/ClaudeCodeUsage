# Claude Code Usage

🌐 **Bahasa**: [🏠 Main](README.md) | [English](README-en.md) | [Deutsch](README-de-DE.md) | [繁體中文](README-zh-TW.md) | [简体中文](README-zh-CN.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [Português (Brasil)](README-pt-BR.md) | **Bahasa Indonesia** | [Türkçe](README-tr.md) | [Français](README-fr.md)

---

**Pelatih penggunaan lokal Claude Code dan Codex di status bar.** Bukan alat billing. Tampilan biaya / kuota Claude tetap ada; Codex menganalisis token dan perilaku sesuai semantik Codex.

> **Apa ini:** monitor status bar VS Code yang membaca log penggunaan lokal Claude Code dan Codex, lalu menampilkan token, kuota, dan estimasi sesuai makna data masing-masing penyedia. Saran opsional membantu mengurangi pemakaian yang tidak perlu.

> **Apa yang bukan:** alat penagihan. Biaya Claude dan biaya setara API Codex hanyalah estimasi, bukan tagihan langganan. Periksa akun penyedia terkait untuk tagihan sebenarnya. Kuota Codex adalah pengamatan lokal terakhir, bukan saldo langsung.

> Screenshot mencakup UI bahasa Inggris dan Tionghoa Sederhana. Lihat [README utama](README.md) untuk referensi lengkap.

## Pembaruan visualisasi dan kuota

- Halaman pencapaian Claude dan Codex memakai tata letak baru yang konsisten. Ilustrasi tetap berukuran penuh dengan ornamen tingkat di tepinya; kartu berbagi mengutamakan gambar dalam baris lencana yang rata tengah, tanpa mengubah syarat penghargaan.
- Grafik proyek mengelompokkan rentang 30/90 hari terpilih, subtotal Token yang terindeks, dan cakupan di atas legenda serta grafik yang sejajar. Tanggal terbaru ditampilkan terlebih dahulu dan posisi gulir pengguna dipertahankan. Tampilan hari/minggu/bulan, filter proyek, serta perbedaan nilai tidak diketahui, nol, dan subtotal parsial tetap tersedia.
- Berbagi nilai uang menyediakan tata letak ringkas opsional; standar tetap menjadi bawaan. Nilai setiap penyedia ditampilkan terpisah. Perubahan pengaturan memerlukan pratinjau baru yang diterima; byte SVG tersimpan dibaca ulang dan dibandingkan dengan pratinjau tersebut.
- Pencapaian volume dan nilai per penyedia selama tujuh hari memakai jendela bergulir tujuh hari kalender yang telah berakhir. Penghargaan lama mempertahankan catatan dan ditandai sebagai aturan lama; bukti yang kurang tidak menghasilkan tanggal buatan. Siklus reset kuota sebenarnya tidak berubah.
- Codex menyertakan penggunaan GPT-6.3 Astra dalam pencapaian berdasarkan nilai setara API dan biaya per tingkat upaya penalaran. Lencana yang sudah diperoleh tetap menggunakan acuan harga semula.
- Analisis Claude, Codex, dan Antigravity menampilkan angka utama untuk periode yang dipilih, lalu pengamatan, bukti, dan saran. Keluaran per jam berlalu dan perubahan penggunaan teramati tetap nonaktif secara default; cakupan parsial tetap terlihat. Keluaran per jam bukan TPS generasi, dan perubahan tidak membuktikan sebab.
- Codex dapat menampilkan input, output, dan cache bersama lewat `codex.statusBarUsageFormat` opsional; kosong mempertahankan metrik saat ini. Lihat [detail format](CHANGELOG.md).
- Pengambilan kuota Claude memakai endpoint OAuth terkini dan menyimpan kredensial yang dirotasi. Lihat [data lokal](LOCAL-DATA.md).

Pembaruan ini mempertahankan pemrosesan penggunaan lokal. Kuota Claude memakai alur penyegaran OAuth yang sudah ada. Lihat [data lokal dan pembersihan](LOCAL-DATA.md).

## Screenshot

### Status bar

![Status bar](images/v2-status-bar-en.png)

Arahkan kursor ke indikator kuota untuk melihat rinciannya:

![Quota tooltip](images/v2-quota-en.png)

### Dashboard

![Dashboard](images/v2-dashboard-en.png)

### Codex dan Perbandingan v2.3

![Claude hari ini, Tionghoa Sederhana, tema gelap](images/v2.3.1/claude-today-zh-CN-dark.png)

![Ringkasan Codex, Tionghoa Sederhana, tema gelap](images/v2.3.1/codex-overview-zh-CN-dark.png)

![Estimasi batas mingguan Codex, Inggris, tema gelap](images/v2.3.1/codex-weekly-estimate-en-dark.png)

![Heatmap gabungan Claude dan Codex, Inggris, tema terang](images/v2.3.1/compare-heatmap-en-light.png)

![Matriks aktivitas proyek, Inggris, tema gelap](images/v2.3.2/project-activity-matrix-en-dark.png)

Lima gambar v2.3 ini menggunakan renderer produksi, data sintetis, dan variabel tema VS Code Light+/Dark+, bukan bukti penggunaan pribadi atau tagihan. Instalasi VSIX native diverifikasi secara terpisah.

- Codex menampilkan **token terpakai hari ini** dan **sisa kuota** secara terpisah: penggunaan mingguan 36% berarti `wk 64%`. Tooltip tetap menampilkan bilah penggunaan, waktu reset, dan catatan berbaris. Kuota berasal dari pengamatan lokal terakhir, bukan saldo langsung.
- Detail periode tertutup secara default; pengaturan berbagi berada di bawah pratinjau. Berbagi aktif secara default dan dapat dimatikan, dengan intensitas kuantil, logaritmik, atau linear.
- Panggilan CLI dihitung hanya jika sesi persisten menyimpan log dengan usage. Panggilan tanpa log tidak dapat dipulihkan; Hari ini dan 30 hari terakhir memakai zona waktu yang dikonfigurasi.
- Setelah indeks riwayat Codex selesai, tambahan log atau file baru tidak lagi memunculkan pemberitahuan pengisian berulang. Identitas sesi ambigu tetap menjadi peringatan kualitas tanpa mengulang pekerjaan yang tidak dapat menyelesaikannya. Progres indeks yang benar-benar belum selesai dan percobaan ulang tetap terlihat.
- Projects menambahkan heatmap Token 30/90 hari “proyek × tanggal” dan tren harian bertumpuk untuk kedua penyedia, dengan tooltip presisi, cakupan eksplisit, baris terbatas, dan ekor “Proyek lain”.

## Fitur

- **Status bar** — biaya hari ini, biaya sesi saat ini, dan kuota 5-jam / mingguan yang sebenarnya (`5h:N% wk:N%`) dibaca dari sesi OAuth Claude Code sendiri. Tanpa konfigurasi.
- **Format kuota** — pilih Bawaan (default), hanya 5 jam, atau hanya Mingguan di ⚙ Pengaturan; pilihan Kustom baru menampilkan kolom templat.
- **Tab dashboard** — Hari Ini / 30 Hari Terakhir / Sepanjang Waktu, plus **Sesi / Proyek / Konten / Branch**, semuanya bisa diurutkan.
- **Grafik komposisi biaya bertumpuk** dengan sumbu Y dan garis referensi — lihat sekilas berapa banyak dari tiap hari / bulan yang terpakai untuk masukan, keluaran, cache-write, dan cache-read.
- **Tab Konten** — memperkirakan konten mana yang menghabiskan token Anda (prompt Anda vs. hasil tool vs. output / pemikiran asisten).
- **Saran AI** (opsional) — dimulai dari bukti lokal dan tindakan yang dapat dijelaskan. Personalisasi BYOK opsional hanya memakai agregat secara default; sampel prompt memerlukan persetujuan terpisah. Permintaan lengkap dipratinjau secara persis sebelum tindakan Kirim yang terpisah, dan umpan balik berguna / tidak berguna / diterapkan tetap lokal. Saran dapat ditunda untuk waktu terbatas dan muncul kembali setelah kedaluwarsa atau secara manual.
  Pencabutan persetujuan langsung membatalkan pratinjau dan permintaan saran yang sedang berjalan; data yang sudah terkirim tidak dapat ditarik kembali.
- **Harga multi-vendor** — Opus 4.x / Sonnet 4.x / Haiku 4.5 diverifikasi terhadap harga publik Anthropic; tarif referensi untuk OpenAI / Gemini / DeepSeek / Kimi / GLM / Qwen dengan fallback berbasis family model. `Refresh Token Pricing` menarik data LiteLLM langsung.
- **Personalisasi** — bahasa, zona waktu, angka desimal, angka ringkas, pengelompokan proyek, toggle penyegaran otomatis dashboard.

## Yang baru di v2.6

- **Anggaran dan ekspor** — atur anggaran per hari atau per bulan, notifikasi opsional, cadangan pengaturan, serta ekspor CSV/JSON semua sesi terindeks pada rentang terpilih untuk Claude, Codex, dan Antigravity (mempertahankan alias model Codex ber-namespace). Perbandingan memisahkan estimasi tiap penyedia. Codex mendukung GPT-6.3 Astra dan `customModelPricing`; Antigravity mendukung Gemini Helium untuk estimasi dan pencapaian, tetap menjaga referensi penghargaan lama.
- **Indeks Claude dan analisis** — indeks lokal terkompresi dan inkremental di latar belakang dengan memori/I/O lebih rendah serta pembersihan worker diam. Menampilkan token penalaran, cache, upaya, dan subagen jika tersedia. Analisis Codex dan Antigravity mengikuti tata letak Claude memakai metrik lokal.
- **Pencapaian dan kuota** — pencapaian Antigravity, lintas penyedia, dan gaya kerja Claude, dengan riwayat lokal Antigravity dalam kalibrasi ulang. `{5h.eta}` memperkirakan waktu habis kuota 5 jam Claude, dengan prakiraan yang dapat dibuka dan label singkat periode/cakupan mingguan.
- **Bilah status dan panel samping** — aktifkan tindakan cepat saat hover, ringkasan penyedia, atau panel samping penggunaan. Tampilkan dua atau tiga penyedia aktif (seperti Codex + Antigravity) menurut kuota mingguan/5 jam atau metrik lokal; Otomatis tetap bawaan.
- **Tanggal dan berbagi** — pilih rentang tanggal bersama di atas data. Perbandingan tampil sebelum alat berbagi dengan ekspor lokal SVG dan PNG. Peta panas menampilkan subtotal penggunaan yang memiliki harga saat sebagian tarif hilang, tanpa garis putus-putus.
- **Sesi dan pengaturan** — buka sesi dari tanggal, model, proyek, atau branch serta baca percakapan Claude di panel geser. Cari pengaturan, pratinjau format bilah status, ubah harga model (termasuk alias Codex), dan salin ringkasan pengaturan bersih. Antigravity menandai proyek perkiraan satu folder.

Lihat [catatan perubahan](CHANGELOG.md) dan [data lokal dan privasi](LOCAL-DATA.md).

## Aktivitas dan ulasan proyek

### Riwayat proyek

Buka riwayat di **Ruang kerja → Proyek** atau jalankan **Claude Code Usage: Riwayat proyek** di VS Code. Pilih rentang tanggal, buka hari aktif lalu lihat ringkasan sesi. Tekan Esc untuk kembali ke hari yang sama. Tanggal pertama dan terakhir berasal dari indeks lokal. Pencocokan proyek Antigravity ditandai sebagai perkiraan. Repositori Codex yang terdaftar terpisah dapat dipilih di panel riwayat. Git tidak diperlukan.

Tombol menampilkan jumlah tonggak dan hari aktif dalam rentang yang dipilih. Buka tanggal tertentu atau aktivitas terbaru dalam rentang itu. Jika sebagian ID sesi tidak tersedia, hanya sesi tertaut yang ditampilkan dan jumlah keseluruhan tetap tidak diketahui. Petunjuk folder dari cache Claude saja tidak membuktikan aktivitas proyek.

### Aktivitas proyek di linimasa

Di VS Code 1.145 atau yang lebih baru dengan API linimasa stabil, jalankan **Tampilkan atau sembunyikan aktivitas AI proyek di linimasa** dari Palet Perintah. Fitur ini nonaktif secara default, hanya berlaku untuk jendela saat ini, dan kembali nonaktif saat dimuat ulang.

Di Explorer, klik kanan folder akar ruang kerja lokal lalu pilih **Open Timeline**, atau pilih **Pin Workspace Timeline** dari menu linimasa. Pilih tanggal untuk melihat sesi pada salinan proyek tersebut. Pilih sesi lalu tekan **Enter** untuk melihat ringkasan penggunaan sesi hari itu secara lokal. Setelah selesai, pilih **Kembali ke daftar sesi**. Isi percakapan tetap tertutup. Hanya hari dengan sesi terindeks dan waktu aktivitas yang tercatat yang ditampilkan. Nomor membedakan folder akar bernama sama. Lihat [cakupan dan privasi](LOCAL-DATA.md).

### Ulasan Tahunan

Jalankan **Ulasan Tahunan** dari Palet Perintah. Jika fitur berbagi aktif,
tombolnya juga ada di **Bagikan & bandingkan** untuk beberapa alat atau di
**Ringkasan → Sepanjang Waktu** untuk satu alat.

Pilih tahun, lalu baca atau lewati bagian tentang hari aktif dan keluarga
model. Tahun berjalan mencakup hari ini sesuai zona waktu yang Anda atur.
Buka bulan yang memiliki catatan untuk melihat tanggal aktif dan jumlah
alat yang tercatat setiap hari. Setiap hari dihitung sekali. Catatan harian
tidak menunjukkan apakah alat tersebut berjalan bersamaan.

Pilih antara **3 tema visual** (*Obsidian Telemetry*, *Editorial Paper*, *Aurora Bento*)
dan **4 tata letak** — **Profil Lengkap** (bawaan; dapat memuat metrik penggunaan, label model
yang diizinkan, tanggal puncak, dan estimasi setara API berlabel), **Engineering** (menyembunyikan
biaya), **Banner GitHub** (16:9 dengan peta panas 52 minggu), dan mode **Anonim** ketat (hanya
hitungan, dengan opsi menyertakan nama bulan dengan hari aktif terbanyak) — lalu simpan atau salin
PNG 2× lokal, simpan SVG, atau salin Markdown README sesuai tata letak. Semua kartu dibuat secara
lokal dan tidak pernah diunggah.
[Data pada kartu](LOCAL-DATA.md#annual-review)

### Ringkasan rilis dan kredit penutup

Di ruang kerja lokal tepercaya, jalankan **Ringkasan rilis dan kredit penutup** dari
Palet Perintah. Pilih direktori utama repositori dan dua tag Git. Ringkasan
menampilkan jumlah commit baru, hari dengan commit, dan hari penggunaan AI
pada proyek secara terpisah. Penggunaan AI hanya dihitung untuk hari
yang tercakup sepenuhnya dalam periode pilihan. Catatan ini tidak menunjukkan siapa penulis kode.

Baca daftar kredit atau putar dan jeda tayangannya. Periksa
[pratinjau yang secara default anonim](LOCAL-DATA.md#release-recap-and-credits)
sebelum menyalin Markdown untuk GitHub Release atau menyimpan kartu statis
dalam format SVG. Ekstensi tidak mengunggah apa pun.

## Yang baru di v2.5

<details>
<summary>v2.5 · pencapaian lokal, laju kuota, dan riwayat terkompresi</summary>

- **Pencapaian lokal** — lihat lencana, progres, dan target berikutnya. Aktif secara default;
  nonaktifkan Local achievements di pengaturan (`enableAchievements`). Tanggal berasal dari
  log tersimpan, bukan seluruh riwayat akun; kalibrasi manual memperbarui tanggal yang didukung.
- **Kartu pencapaian** — pilih lencana yang diperoleh, periksa pratinjau, lalu ekspor secara
  eksplisit sebagai SVG lokal. Tanpa login GitHub atau unggahan otomatis.
- **Berbagi peta panas** — pilih Claude, Codex, atau keduanya, dengan Token atau nilai setara
  API opsional. Nilai berupa estimasi, bukan tagihan; nilai tiap penyedia ditampilkan terpisah.
- **Laju kuota mingguan** — prakiraan opsional, nonaktif secara default, berdasarkan pengamatan
  mingguan yang sudah ada. Memerlukan data baru dan tepercaya; log Codex saat ini belum mendukung prakiraan.
- **Riwayat Codex terkompresi** — baca `.jsonl.zst` bersama `.jsonl` secara lokal tanpa mengubah
  log sumber, menyimpan salinan hasil dekompresi, atau menghitung riwayat yang sama dua kali.

Lihat [catatan perubahan](CHANGELOG.md) dan [data lokal dan privasi](LOCAL-DATA.md)
untuk batas cakupan tanggal, ekspor, penyimpanan, dan kuota.

</details>

## Antigravity (Beta)

- **Pengindeksan transkrip lokal baca-saja** — membaca `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` dan `~/.gemini/antigravity-cli/...` (atau `antigravity.dataDirectory`) secara inkremental tanpa menyentuh berkas SQLite Antigravity.
- **Kuota resmi `agy` opsional** — nonaktif secara default (`antigravity.quota.enabled`); bila diaktifkan, menjalankan `agy -p /usage --output-format json` lokal secara baca-saja untuk kuota pool dan Nilai Setara Mingguan.
- **Harga model bawaan & kustom** — menyertakan tarif Google Standard untuk Gemini Helium (`gemini-helium`, termasuk `low`/`medium`/`high`/`xhigh`) dan referensi pencapaian Google Desember 2026 (mempertahankan lencana lama); gunakan JSON `customModelPricing` opsional untuk model lainnya, sementara model tanpa harga tetap ditandai Unpriced (`—`).
- **Perbandingan & peta panas 3 penyedia** — menambah tab `Antigravity (Beta)` dan `Compare` serta berbagi peta panas 3 penyedia (`claude`, `codex`, `antigravity`, `both`, `all`). Lihat [data lokal dan privasi](LOCAL-DATA.md).

## Yang baru di v2.4

<details>
<summary>Perubahan utama v2.4</summary>

- **Penyegaran dan pemulihan lebih jelas** — jeda otomatis berlaku pada kedua
  halaman, bukan pengumpulan latar atau status bar. Kegagalan mempertahankan
  data terverifikasi; pengisian riwayat dan tunggu ulang dibedakan. Panel tersembunyi
  yang tidak berubah memakai cache terbatas.
- **Pratinjau tepat dan pengaturan aman** — tujuan, format, dan model AI terlihat
  tanpa berpindah penyedia diam-diam. Share Card mengekspor SVG yang disetujui;
  perubahan kontrol perlu pratinjau baru. Reset biasa mempertahankan API key,
  dan direktori Codex dapat diperbaiki di kedua halaman pengaturan.
- **Diagnostik harga dibatasi** — peringatan model tidak dikenal dideduplikasi
  dan dibatasi per masa hidup Extension Host, mengatasi banjir peringatan
  [#122](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/122).
  Berkas analisis yang sudah
  kedaluwarsa mempertahankan kontribusi kosong agar penyegaran inkremental tetap ringan.
- **Model baru dan pembaruan aman** — tarif standar/cache tersendiri untuk Opus 5.5,
  Sonnet 5.5, GPT-6.1 Sol, GPT-6 Sol, dan GPT-6 Luna. Metadata model yang tidak valid
  tidak menggagalkan seluruh indeks; agregat disalin sekali per pembaruan. Hasil latar
  belakang dan pembaruan harga dibatasi kapasitasnya. ID Codex tak dikenal tetap tanpa harga.
- **Riwayat besar** — atribusi konten tanpa perubahan memakai cache, sementara kontrol AI
  tetap diperbarui. Pengaturan tampilan memakai ulang indeks yang selesai; hasil indeks
  terlambat tidak dapat menimpa harga yang baru diperbarui.
  Atribusi hari ini memakai cache per hari kalender: polling per menit tanpa perubahan
  memperbarui hitung mundur tanpa memindai seluruh riwayat dalam jam yang sama.
  Pembaruan panel tersembunyi setiap jam tetap menghitung ulang atribusi konten sekali.
- **Keamanan peningkatan** — polling tanpa perubahan mempertahankan pratinjau yang diterima;
  mengganti direktori Claude menghapus data lama meskipun pembaruan dijeda. Kunci lama tanpa
  format eksplisit tetap memakai format Anthropic. Jika tidak cocok, pilih format API dan URL
  di Pengaturan lalu tinjau kembali. Instalasi baru memakai OpenAI-compatible tanpa mengalihkan
  kunci lama ke host lain secara diam-diam.
- **Status Codex dan pengguliran** — metrik ringkas bawaan menampilkan token
  yang diproses hari ini, sedangkan jatah mingguan menampilkan sisanya.
  Pembaruan panel ditunda sebentar saat menggulir, dengan batas waktu tunggu.
- **Satu ruang kerja berbagi yang mengutamakan pratinjau** — pratinjau ekspor
  selebar penuh menjadi fokus, dengan kontrol di bawahnya. Satu pemilih tampilan
  berpindah antara **heatmap aktivitas gabungan**, **Claude Share Card**, dan
  **heatmap token Claude**. Tampilan gabungan hanya tersedia saat kedua penyedia
  memiliki data nyata; dua tampilan lama tetap khusus Claude.
- **Entri kompatibel tanpa panel ganda** — `exportShareCard`, `exportHeatmap`,
  dan `publishHeatmapToGitHub` tetap tersedia dan membuka pratinjau yang sesuai.
  `enableShareCard` tetap menjadi satu-satunya sakelar berbagi yang terlihat dan
  aktif secara default; `showHeatmap` yang dipensiunkan disimpan hanya untuk satu
  rilis kompatibilitas status dan penghapusan terbatas.
- **Batas artefak lokal dan penyedia yang ketat** — memilih tampilan, melihat
  pratinjau, serta mengekspor SVG/Markdown lokal hanya memakai agregat yang
  sudah tersedia dan tidak melakukan permintaan jaringan, login GitHub, atau
  pengambilan profil/avatar/nama. Hanya tindakan terpisah **Publikasikan ke
  GitHub** untuk heatmap Claude yang dapat terhubung; tindakan ini tetap khusus
  repositori publik dan mengonfirmasi target serta aksi buat/timpa yang tepat
  sebelum menulis. Aktivitas gabungan bukan klaim tagihan, produktivitas,
  kemampuan, atau kesetaraan penyedia.

</details>

## Yang baru di v2.3

<details>
<summary>Tampilkan fitur Codex, perbandingan, dan riwayat v2.3</summary>


- **Penyempurnaan di seluruh seri v2.3** — metadata model GPT-6 Astra dan
  Fable 5.1, harga AWS Bedrock opsional, pilihan mata uang tampilan dengan kurs
  referensi tetap, matriks aktivitas proyek khusus Token 30/90 hari, drill-down
  bulan/hari/jam lengkap, refresh yang mempertahankan state, grafik aksesibel,
  serta beban watcher dan indeks judul yang lebih rendah.
  Detail per patch hanya disimpan di CHANGELOG dan GitHub Releases.
- Catatan penggunaan Codex hanya ditemukan dari `sessions/**/*.jsonl` dan `archived_sessions/**/*.jsonl`; file kredensial, database, dan file tak dikenal tetap dikecualikan. Secara terpisah, ekstensi hanya melakukan streaming terhadap `$CODEX_HOME/session_index.jsonl` untuk memetakan `id` ke `thread_name` bagi judul thread yang sebenarnya. Jalur absolut dalam judul disamarkan dan judul hanya disimpan di memori. Setiap baris JSONL penggunaan di-stream dan diparse sementara hanya untuk mengambil metadata penggunaan dan struktur dalam daftar izin; field prompt, respons, perintah, dan argumen alat tidak diperiksa atau dipakai untuk analisis, serta tidak pernah disimpan atau dipersistenkan.
- **Diproses** = input + output, **Penggunaan tanpa cache** = Input tanpa cache + output, **cached input** tetap bagian dari input, dan reasoning bagian dari output. Ringkasan juga menampilkan tingkat hit cache input sebagai cached input / input. Biaya tagihan Codex tidak ditampilkan. Kartu ringkasan pertama menampilkan estimasi biaya ekuivalen API untuk cakupan terpilih dengan label yang jelas, sedangkan tampilan Sepanjang Waktu menunjukkan tren mingguan dengan dasar harga yang sama. Claude / Codex / Compare tetap memisahkan makna tiap penyedia.
- **Hari Ini** pada Codex berarti hari kalender saat ini dalam zona waktu yang dikonfigurasi. Tampilan ini menambahkan biaya ekuivalen API per jam yang tepat di samping tampilan komposisi Token yang terpisah. Grafik utama harian dan bulanan juga memakai biaya ekuivalen API sebagai default, sementara komposisi Token tetap tersedia secara terpisah. Hanya harga model yang dikenal dan cocok tepat yang dihitung; model tak dikenal tetap tanpa harga dan cakupan harga selalu terlihat. Sidecar per jam yang bersifat tambahan dan kompatibel dengan schema 3 menyimpan bucket tanggal / jam yang jarang untuk 30 hari bergulir, mendukung checkpoint dan resume, membuang hari ke-31, dan membuka tanggal tanpa membaca JSONL. Grafik dan tabel bulanan Codex menampilkan bulan dari yang paling lama ke yang terbaru.
- Atribusi Token per permintaan memprioritaskan component `last_token_usage` yang valid; `total_tokens` di dalamnya adalah ukuran konteks aktif, bukan penggunaan permintaan. Signature numerik lengkap total-plus-last hanya menghapus replay yang terbukti berasal dari sumber rate-limit pseudonim yang sama atau record yang tepat bersebelahan. Jika last snapshot tidak ada, parser kembali ke cumulative lineage high-water. Setelah upgrade, indeks dibangun ulang otomatis satu kali dan subtotal terindeks tetap terlihat selama prosesnya.
- Tampilan Sepanjang Waktu / Perbandingan Claude dan Codex menghitung ekuivalen terpakai historis langsung dari log Token lokal. Pengamatan reset resmi terbaru yang valid menjadi jangkar bagi rangkaian periode mingguan yang unik dan tidak tumpang tindih, sehingga setiap peristiwa penggunaan hanya dihitung dalam satu periode. Jika tidak ada pengamatan yang dapat dipakai, riwayat khusus pemakaian kembali ke minggu kalender UTC Senin-ke-Senin. Pengamatan dari series yang sama tetap menjadi satu series dan dapat ditampilkan sebagai perkiraan berkeyakinan rendah tanpa membuat periode berjalan kedua. Pengamatan account-wide `codex` dapat menghias periode historis dan berjalan; pergeseran reset, ketidakpastian sumber file, atau batas irisan harian menurunkan keyakinan. Kunci file bukan identitas akun, sehingga file lokal yang memenuhi syarat dalam satu home dipakai bersama. Jika series kuota lokal tumpang tindih, periode berjalan memakai pengamatan nyata terbaru untuk estimasi gabungan berkeyakinan rendah. Periode selesai yang atribusinya ambigu atau periode tanpa pengamatan tetap hanya menampilkan ekuivalen terpakai tanpa mengarang pemisahan akun. Setiap periode teramati yang konsisten, termasuk periode berjalan, dapat menampilkan estimasi total dan sisa daya tahan; ketidakpastian atribusi atau batas menurunkan keyakinan alih-alih menyembunyikan nilainya. Aturan tampilan ini tidak mengubah schema indeks dan tidak memicu pembangunan ulang. Harga API resmi saat ini diterapkan konsisten pada riwayat. Ini proksi, bukan tagihan, saldo resmi, atau harga langganan resmi. Panel ini aktif secara default dan dapat disembunyikan di Settings dengan `showWeeklyEquivalentValue`. Claude mulai merekam pengamatan batas per profil sejak rilis ini.
- Beralih ke Codex tetap memakai struktur Hari Ini / 30 Hari Terakhir / Sepanjang Waktu / Sesi / Proyek / Konten / Settings yang sudah ada, dengan label yang disesuaikan pada makna Codex. Kedua penyedia memakai render function, HTML class, grafik, tabel, jarak, dan aturan responsif yang sama; grafik deret waktunya tetap sejajar lebarnya, sedangkan konten padat hanya bergulir di areanya sendiri. Rekomendasi Codex memakai bukti struktural 30 hari yang telah diindeks.
- Tugas utama memakai judul thread nyata terbaru setelah jalur disamarkan. Baris tugas anak memprioritaskan judul thread nyatanya sendiri; jika tidak ada, baris memakai nama panggilan yang dilaporkan sambil menampilkan judul induk / tugas utama. Jika informasi itu juga tidak ada, baris memakai nama pengganti netral yang dilokalkan. Nama proyek memakai nama repositori Git, atau nama folder di luar Git. Ekstensi tidak mengarang Branches atau Workflows yang tidak dapat dihitung secara andal.
- Nilai 7 dan 30 hari memakai irisan tepat berdasarkan hari peristiwa di zona waktu yang dikonfigurasi. Saat migrasi atau pembangunan ulang belum selesai, setiap kartu, tabel, proyek, sesi, rekomendasi, dan nilai status Codex ditandai sebagai **subtotal terindeks**, sementara total lama yang belum diverifikasi dikecualikan. Setelah Codex home terdeteksi, tab penyedianya langsung ditampilkan; selama indeks pertama dibuat, jumlah file terindeks yang tepat, persentase, dan progres kapasitas tampil langsung di halaman, sedangkan Perbandingan menunggu hingga kedua penyedia memiliki data nyata. Setelah checkpoint atomik pertama dibuat, seluruh dasbor subtotal tetap dapat digunakan saat pengindeksan berlanjut; indikator progres tidak menggantikan kartu atau tabel. Codex home yang dipilih tidak membedakan akun, jadi log dari beberapa login di home yang sama digabung. Log lokal tidak memiliki identitas akun yang andal; kartu batas tetap **terakhir diamati** dan tidak dijumlahkan.
- Setiap rekomendasi hanya menampilkan pengamatan, bukti yang mudah dibaca, dan tindakan bersyarat bila agregat struktural 30 hari yang telah diindeks mendukungnya. Tanpa bukti, tidak ada saran umum.
- Indeks persisten menyimpan kunci pseudonim dengan salt khusus mesin; agregat numerik dan struktural; serta metadata proyek, direktori, agen, model, effort, peran, waktu, dan kualitas yang telah disanitasi. Indeks tidak pernah menyimpan ID mentah, jalur lengkap atau URL repositori, judul thread, maupun isi percakapan.
- Tab Settings bersama hanya menampilkan kontrol umum dan kontrol yang berlaku untuk Codex saat Codex dipilih. Pengumpulan Codex dan rekomendasi Codex lokal dapat dinonaktifkan secara terpisah; jeda watcher latar dapat diatur (default 30 detik, tersedia Off dan interval lebih panjang). Indeks pertama atau migrasi indeks lama yang belum tuntas mendapat satu batas streaming 64 GiB / 16.384 lintasan file; kapasitas itu tidak dialokasikan di memori di muka serta tetap dapat dibatalkan dan dilanjutkan. Setelah tuntas, kerja latar kembali ke 128 MiB / 64 lintasan file dan Refresh yang selalu terlihat memakai 2 GiB / 512 lintasan file. Refresh biasa tanpa perubahan tetap membaca nol isi JSONL penggunaan.
</details>

## Instalasi

Cari **`Claude Code Usage`** di tampilan Extensions (`Ctrl+Shift+X`), atau:

```
ext install GrowthJack.claude-code-usage
```

Juga tersedia di [Open VSX Registry](https://open-vsx.org/extension/GrowthJack/claude-code-usage) untuk Cursor / Windsurf.

## Konfigurasi

Gunakan **Ekspor pengaturan** dan **Impor pengaturan** pada tab Pengaturan untuk memindahkan preferensi portabel melalui file JSON. Kredensial, jalur lokal, teks bebas, dan data penggunaan tetap berada di instalasi asal.

Pilih `tr` untuk bahasa Turki atau biarkan `auto` mengikuti VS Code. Daftar zona waktu umum mencakup **(UTC+03:00) İstanbul** (`Europe/Istanbul`).

Buka Settings (`Ctrl+,`) dan cari **`Claude Code Usage`**. Semua pengaturan bersifat opsional. Yang paling berguna:

- `language` — bahasa UI (`auto` / `en` / `de-DE` / `zh-TW` / `zh-CN` / `ja` / `ko` / `pt-BR` / `id` / `tr` / `fr`).
- `timezone` — zona waktu IANA untuk tampilan tanggal (mis. `Asia/Jakarta`).
- `usageLimitTracking` — tampilkan indikator kuota 5 jam / mingguan yang sebenarnya.
- `showCost` / `showContext` — nyalakan/matikan item biaya dan indikator pengisian jendela konteks (seperti `/context`) di status bar.
- Setiap item status bar ini bisa dimatikan sendiri — atur `usageLimitTracking`, `showCost`, atau `showContext` ke `false` untuk menyembunyikan salah satunya saja.
- `advice.apiKey` — API key milik pengguna yang dipakai bersama oleh Saran AI dan Usage Optimizer (endpoint Anthropic atau kompatibel OpenAI).
- `dashboardAutoRefresh` — nyalakan/matikan penyegaran otomatis dashboard (bisa juga di-toggle di header dashboard).

Lihat [tabel pengaturan lengkap di README utama](README.md#configuration).

## Data lokal, privasi, dan batasan

Lihat [Local data and privacy](LOCAL-DATA.md) untuk inventaris lengkap,
retensi, migrasi, penghapusan, dan batas interaksi jarak jauh.

| Data | Retensi lokal | Perilaku jarak jauh |
|---|---|---|
| Log sumber | Milik penyedia, hanya-baca, tidak disalin utuh | Tidak ada secara default |
| Indeks Codex | Agregat pseudonim terbatas, terpisah menurut direktori log, salt profil dan zona waktu; bangun ulang hanya indeks aktif, Hapus Semua mencakup semua keluarga berkas indeks yang cocok persis | Tidak ada |
| Riwayat kuota | Pengamatan jendela anonim terbatas, tanpa ID akun mentah | Hanya kuota Claude saat aktif; Codex tetap lokal |
| UI/berbagi | Filter serta judul/rentang/tujuan GitHub opsional | Publikasi hanya setelah konfirmasi tepat |
| Saran/kunci | Bukti agregat terbatas; kunci hanya di SecretStorage | Hanya permintaan yang dipratinjau persis setelah tindakan Kirim terpisah |

Perubahan zona waktu dapat memakai checkpoint lengkap yang terbukti berasal dari sumber yang sama secara hanya-baca.
Hanya bucket tanggal/jam yang dimigrasikan, tanpa membangun ulang riwayat utama dari nol.

Reset tanpa bukti terstruktur tidak dapat direkonstruksi. Riwayat beberapa login
yang ambigu memakai pengamatan nyata terbaru untuk estimasi gabungan periode berjalan
berkeyakinan rendah; periode selesai tetap hanya menampilkan nilai terpakai. Nilai ekuivalen API bukan
tagihan. Retensi log sumber dikelola Claude Code/Codex; kontrol hapus eksplisit
adalah cara andal menghapus state turunan ekstensi.

## Pemecahan masalah

**"No Claude Code Data"** — pastikan Claude Code sudah terpasang dan pernah dipakai minimal sekali; periksa pengaturan `dataDirectory` (deteksi otomatis mencari di `~/.claude/projects`).

**Kuota menampilkan `5h:--% wk:--%`** — login ke profil Claude yang aktif.
Kredensial mengikuti `dataDirectory` eksplisit, lalu `CLAUDE_CONFIG_DIR` valid
pertama, lalu `~/.claude`; item Keychain macOS global hanya dipakai untuk profil
default.

**Riwayat penggunaan bulan-bulan lama hilang** — Claude Code menghapus log yang lebih lama dari `cleanupPeriodDays` (default 30). Untuk menyimpan lebih lama, atur `{ "cleanupPeriodDays": 365 }` di `~/.claude/settings.json`. Log yang sudah terhapus tidak bisa dipulihkan.

**Jumlah token lebih rendah daripada `stats-cache` Claude Code** — satu respons
dapat ditulis sebagai baris transkrip `thinking` dan `text` yang terpisah dengan
`messageId`, `requestId`, dan vektor `usage` lengkap yang sama. Extension ini
menghitung identitas respons tersebut satu kali dan menyimpan vektor terbesarnya;
`stats-cache` Claude Code menjumlahkan setiap baris. Extension tidak memakai
faktor pengali agar hasilnya menyerupai cache itu.

**Jumlah token lebih rendah dari dashboard provider Anda** — beberapa proxy / dynamic workflow menulis catatan per-agent ke sub-direktori yang mungkin tidak lengkap. Pengeluaran sebenarnya ada di halaman billing provider Anda. Atribusi workflow native sedang direncanakan.

## Kredit

Terima kasih kepada [@ramazansancar](https://github.com/ramazansancar) atas terjemahan bahasa Turki,
penerapan tarif model sesuai tanggal penggunaan, dan fitur pencadangan pengaturan dasbor ([#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)).
[Daftar kontributor di README utama](README.md#credits) membedakan PR yang digabungkan, laporan masalah, dan usulan yang tidak digabungkan.

Dibuat oleh [@jack21](https://github.com/jack21) dan dikelola oleh [@Carl723000](https://github.com/Carl723000). Berlisensi MIT.

Kredit alat pengembangan: pemeliharaan repositori menggunakan [Claude Code](https://claude.com/claude-code) dan [OpenAI Codex](https://developers.openai.com/codex/). Kredit alat ini dipisahkan dari kontributor manusia; Codex tidak ditambahkan ke daftar kontributor manusia Release Drafter dan tidak diberi identitas `Co-Authored-By` yang dibuat-buat.

**Issue, PR, dan ide sangat kami sambut** — begitulah proyek ini berkembang.

## Lisensi

[MIT](LICENSE)
