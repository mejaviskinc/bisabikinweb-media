# Media Web — portal berita

Source V2 untuk **`media.bisabikinweb.site`**. Build produksi membaca tabel `public.media_articles` di project Supabase yang sama dengan website utama. Website utama memakai `public.bbweb_articles`; MediaWeb memakai tabel `media_articles` untuk mirror dan konten editorialnya sendiri. Kedua tabel tidak boleh diasumsikan tersinkron otomatis.

## Mode produksi

- Homepage editorial, kategori, halaman artikel, pencarian, mode gelap, halaman redaksi, mobile layout.
- GitHub Pages build per jam dan pada setiap push ke `main`, serta manual melalui Actions.
- GitHub Action mengambil source Media sendiri **dan** file konfigurasi publishable dari repository `mejaviskinc/bisabikinweb` secara read-only.
- Build produksi (`MEDIA_CONTENT_SOURCE=media`) membaca seluruh `public.media_articles` dengan `status=published` dan `is_active=true`; artikel mirror dan original sama-sama tampil di beranda, rubrik, pencarian, arsip, dan halaman artikel. Halaman artikel mirror tetap `noindex,follow` dan tidak masuk sitemap untuk mencegah duplikasi SEO. Hanya memakai public/publishable API key, bukan service-role key.
- `public.bbweb_articles` tetap menjadi CMS artikel utama. Jangan menganggap perubahan status di `bbweb_articles` otomatis mengubah `media_articles`.
- Validasi build membatalkan deployment jika Supabase tidak dapat diakses atau responsnya tidak valid. Nol artikel original yang sudah terbit adalah keadaan editorial yang sah: portal tetap dibangun tanpa artikel mirror dan tanpa URL artikel palsu.
- Dashboard admin **asli** tersedia di `https://media.bisabikinweb.site/admin/`, dengan login akun admin BisaBikinWeb yang terverifikasi. Dashboard mengelola `public.media_articles` melalui RLS dan allowlist yang sudah ada; tidak menulis ke `public.bbweb_articles`.
- Halaman unik Media (beranda, rubrik, redaksi, dan kebijakan) dapat diindeks. Artikel mirror (`media_original=false`), halaman pencarian, dan reader dinamis tetap `noindex,follow` agar tidak bersaing dengan URL artikel utama. Berita original hanya dapat diindeks jika `media_original=true`, status published/active, tanggal terbit valid dan tidak di masa depan, gambar HTTPS tersedia, `source_urls` tidak kosong, serta `editorial_checked_at` terisi. Artikel original yang lolos syarat masuk `sitemap.xml`; yang terbit dalam 48 jam terakhir juga masuk `news-sitemap.xml`.
- Artikel bertipe `Berita Bisnis` muncul di rubrik Bisnis, artikel `Ekspor` di rubrik Ekspor. Artikel demonstrasi tidak dipublikasikan saat mode produksi.
- Kontak, hak penggunaan foto, dan validitas jurnalistik masing-masing konten tetap harus dikurasi secara editorial.

## Menjalankan

Node.js >= 20.

```sh
npm test
npm run build
```

Tanpa mode produksi, build lokal menampilkan konten demo bertanda jelas `noindex`. Untuk simulasi produksi, diperlukan checkout repository utama di `source-main` dan akses REST Supabase publik:

```sh
MEDIA_CONTENT_SOURCE=bbweb MEDIA_MAIN_CONFIG_PATH=source-main/static-source/lib/supabase.ts MEDIA_INDEXABLE=false npm run build
```

`MEDIA_INDEXABLE=true` hanya mengindeks halaman unik portal. Artikel mirror tetap noindex melalui aturan per halaman.

## Dashboard Redaksi Media

Dashboard `/admin/` menampilkan ringkasan status artikel, filter dan pencarian, editor untuk draft/publikasi/arsip, pratinjau, serta upload gambar ke bucket `bbweb-article-images` (5 MB). Dashboard membaca dan mengubah `public.media_articles`, dengan mutasi dibatasi Supabase Auth, RLS, policy `bbweb_admin_full_access`, dan admin allowlist. Login memakai akun admin BisaBikinWeb yang sama, bukan membuat akun baru. Dashboard ini tidak mengubah tabel artikel utama `public.bbweb_articles`. Draft tidak ditampilkan di website publik; konten published akan masuk saat build GitHub Actions berikutnya. **Jangan** menjalankan `supabase/media_schema.sql` di produksi: file itu arsip opsi CMS independen, bukan dashboard aktif.

**Batasan saat ini:** penjadwalan artikel otomatis per tanggal, analitik traffic riil, pengelolaan iklan, dan editor berlapis persetujuan belum diaktifkan. Aksi publish langsung menyimpan status published di database utama; perubahan website publik menunggu build. Karena Media masih mirror situs utama, noindex tetap aktif.

## Deployment GitHub Pages

- Repo: `mejaviskinc/bisabikinweb-media`
- GitHub Pages Source: GitHub Actions
- Custom Domain: `media.bisabikinweb.site`
- DNS `media` CNAME `mejaviskinc.github.io` (jika belum ada)
- Workflow: `.github/workflows/deploy-pages.yml`
- Validasi HTTPS dan build di GitHub Actions setelah push.

Tampilan berubah lewat deployment repo Media. Tidak perlu menyentuh file toko, checkout, atau halaman utama BisaBikinWeb.

## Pembaruan newsroom (November 2026)

Portal Media kini menambahkan rubrik Politik, Pemerintahan, Olahraga, Otomotif, Hiburan, dan Opini (data akan muncul jika tersedia dalam CMS), sorotan kabar terbaru dari artikel yang berlabel berita, arsip berdasarkan bulan, feed RSS di `/feed.xml`, serta halaman transparansi redaksi: Pedoman Media Siber, Kode Etik, Koreksi, Privasi, Kontak, Kerja Sama, dan Pasang Iklan.

Dashboard `/admin/` kini menampilkan **Audit Editorial** sebagai pemeriksaan heuristik metadata (bukan verifikasi kebenaran), **ekspor CSV**, indikator panjang konten, dan **checklist konfirmasi editor** sebelum menerbitkan berita. Checklist bersifat konfirmasi manual dan tidak disimpan sebagai riwayat persetujuan. Draft tetap dapat disimpan tanpa checklist.

### Aturan SEO yang dipertahankan

Situs Media memuat artikel mirror dan artikel original yang disetujui. Beranda, halaman rubrik, redaksi, dan kebijakan yang unik dapat diindeks; artikel mirror, pencarian, dan reader dinamis tetap `noindex,follow`. `sitemap.xml` memuat halaman unik serta berita original yang lolos syarat `isIndexableNews`. `news-sitemap.xml` memuat berita original yang memenuhi syarat dan diterbitkan dalam 48 jam terakhir. Keberadaan URL dalam sitemap atau feed RSS bukan bukti indexing maupun penerimaan Google News.

### Batas implementasi

Belum ada role Editor/Journalist terpisah yang didukung RLS, jadwal publikasi per artikel, berita otomatis dari feed eksternal, verifikasi fakta otomatis, iklan yang dapat dibeli langsung, newsletter aktif, dan data analitik trafik nyata. Jangan menampilkan fitur tersebut sebagai aktif. Sistem masih menggunakan dashboard administrator dengan allowlist yang sudah tersedia.

Kriteria tes tambahan: `npm test` harus memvalidasi policy pages, feed RSS, dan alat audit admin. Deployment produksi tetap dilindungi validasi build serta memakai artikel sungguhan dari CMS utama.


### Catatan sinkronisasi CMS (snapshot historis 30 November 2026, 12:44 WIB)

Audit tabel menunjukkan `media_articles` adalah tabel mirror/editorial terpisah dari `bbweb_articles`. Pada pemeriksaan terakhir terdapat 98 record MediaWeb, 82 published aktif, 16 draft/nonaktif, dan 0 record dengan `media_original=true`. Seluruh 98 ID yang diperiksa juga ada di CMS utama. Karena itu, seluruh artikel mirror tetap `noindex,follow` dan tidak masuk sitemap Media; jangan menandai mirror sebagai publikasi asli. `content/articles.json` berisi sembilan fixture demo untuk tes lokal, bukan sumber produksi.


## Program Kontributor Media Web (30 November 2026)

Portal kontributor tersedia di `/kontributor/` dan modul pengelolaannya ditambahkan ke dashboard admin. Skema database memakai tabel terpisah dengan RLS: profil, naskah, snapshot tayangan terverifikasi, honor, permintaan pembayaran, notifikasi, dan log aktivitas. Akun baru berstatus pending dan harus diaktifkan admin sebelum dapat mengirim naskah.

Honor per artikel dihitung satu kali berdasarkan tayangan valid pada 30 hari sejak tanggal terbit: 5.000–9.999 = Rp50.000; 10.000–19.999 = Rp75.000; 20.000–49.999 = Rp100.000; 50.000–99.999 = Rp150.000; 100.000+ = Rp250.000. Di bawah 5.000 tidak mendapat honor. Admin wajib memasukkan data tayangan dan URL bukti analitik setelah memeriksa validitasnya. **Belum ada integrasi GA4/penyedia analytics otomatis**, sehingga tidak ada angka views yang diklaim otomatis.

Permintaan pembayaran mengambil seluruh honor berstatus payable; admin memperbarui status dan referensi transfer. Program pembayaran masih berstatus nonaktif secara konfigurasi sampai anggaran bulanan dan jadwal pembayaran ditetapkan. Tidak ada pembayaran otomatis dari sistem. Contributor portal memakai Supabase Auth; role/status dikelola admin dan dibatasi RLS.

### Snapshot editorial terbaru (30 November 2026, 16:58 WIB)

Pemeriksaan ulang Supabase setelah publikasi newsroom menunjukkan 98 record `public.media_articles`, semuanya berstatus published dan aktif. Lima record memiliki `media_original=true`; 93 lainnya adalah artikel mirror. Kelima artikel original memiliki `source_urls`, `editorial_checked_at`, gambar, dan metadata gambar pada CMS. Kelimanya tercantum pada `sitemap.xml` dan `news-sitemap.xml` produksi.

Lima URL original yang diperiksa di Google Search Console masih berstatus **URL is unknown to Google**. Jangan mengklaim sudah terindeks atau diterima Google News hanya karena URL sudah berada dalam sitemap. Deployment MediaWeb run 46392550149 selesai dengan kesimpulan sukses pada 30 November 2026.

Kelima ID original tersebut juga ada pada `public.bbweb_articles`, tetapi semua salinan di CMS utama masih draft/inactive. Pertahankan status tersebut agar berita yang sama tidak diterbitkan ganda pada domain utama.

Catatan visual: lima artikel original saat ini menggunakan aset SVG ilustrasi grafis internal, bukan foto jurnalistik dokumenter. Metadata CMS menyebut karya grafis orisinal dan tidak memakai foto pihak ketiga. Jangan menyebut aset tersebut sebagai foto dokumentasi. Tinjau kembali kesesuaiannya dengan kebijakan gambar berita; jika foto jurnalistik diwajibkan, gunakan foto dengan izin komersial yang dapat dibuktikan atau pertahankan keputusan editorial yang sesuai. Label ilustrasi tidak boleh dihilangkan atau diganti dengan klaim foto.

### Standar foto artikel (30 November 2026)

- Artikel yang tidak memiliki dokumentasi peristiwa harus memakai foto stok nyata berlisensi yang sesuai, bukan gambar generatif yang disajikan sebagai foto jurnalistik.
- Foto stok yang menggambarkan konteks umum wajib diberi label **Foto ilustrasi** pada kredit/caption dan tidak boleh memberi kesan sebagai dokumentasi peristiwa tertentu.
- Simpan nama fotografer, platform, URL halaman sumber, serta keterangan lisensi pada metadata gambar CMS. Pexels mengizinkan penggunaan foto untuk situs dan penggunaan komersial berdasarkan Pexels License; atribusi tidak diwajibkan, tetapi tetap dicantumkan sebagai praktik editorial.
- Foto berita yang mengklaim merekam peristiwa spesifik harus memiliki bukti hak penggunaan yang sesuai. Foto agensi berita tidak boleh diunduh atau digunakan ulang hanya karena dapat dilihat di halaman publik.
- Audit CMS 30 November 2026 menemukan empat artikel terbit tanpa cover. Keempatnya telah diberi foto nyata dari Pexels, metadata kredit, URL sumber, dan label ilustrasi yang sesuai. Foto rapat pada artikel APEC secara eksplisit bukan dokumentasi KTT APEC.

### Audit foto editorial 30 November 2026

- Sumber produksi website adalah tabel `media_articles`: 98 artikel terbit aktif, 0 tanpa cover.
- Seluruh 10 cover yang sebelumnya secara eksplisit dikreditkan sebagai gambar AI pada tabel produksi telah diganti dengan foto stok nyata dari Pexels. Setiap foto baru diberi kredit fotografer, tautan halaman sumber, alt text, dan caption yang menyatakan konteks ilustrasi, bukan dokumentasi kejadian.
- Tabel editorial pendamping `bbweb_articles`: 87 artikel terbit dan 14 draft; semuanya kini memiliki cover. Seluruh 14 draft memakai foto stok nyata Pexels dengan sumber dan kredit; 9 artikel terbit yang sebelumnya berlabel gambar AI juga telah diganti dengan foto nyata.
- Foto stok tidak boleh disamarkan sebagai dokumentasi peristiwa tertentu. Untuk berita yang memerlukan foto pejabat, lokasi, atau kejadian spesifik, gunakan foto dokumentasi resmi yang hak penggunaannya jelas; jika tidak tersedia, gunakan foto konteks berlabel **Foto ilustrasi**.
- Jangan membuat atau mempublikasikan cover AI untuk berita. Prioritaskan foto asli dari sumber resmi berlisensi atau foto stok nyata dengan kredit dan tautan sumber.


### Gerbang visual untuk indexing berita (30 November 2026)

- Status `media_original=true` menandai orisinalitas editorial, tetapi tidak otomatis meloloskan gambar untuk indeks.
- Berita yang dapat diindeks harus memakai WebP dengan alt text, caption, kredit, URL sumber, dan bukti hak penggunaan yang jelas.
- Foto dokumentasi harus secara eksplisit ditandai sebagai foto dokumentasi pada alt dan caption serta memiliki izin tertulis atau lisensi editorial yang sesuai.
- Pengecualian ilustrasi AI hanya berlaku bila foto dokumentasi berizin tidak tersedia dan redaksi memilih pengecualian secara sadar. Alt dan caption wajib diawali **Ilustrasi AI — bukan dokumentasi peristiwa**, dengan metadata kredit dan hak penggunaan internal yang jelas.
- Foto stok konteks umum, grafik SVG, dan ilustrasi tanpa label tersebut tidak memenuhi gerbang visual berita. Halaman tetap dapat dibaca, tetapi harus `noindex,follow` dan dikeluarkan dari `sitemap.xml` serta `news-sitemap.xml` sampai visualnya lolos QA.
- Gerbang visual ini terpisah dari status orisinalitas konten; artikel original tidak diubah menjadi mirror hanya karena gambarnya belum memenuhi syarat.


### QA gate applied — 30 November 2026, 18:36 WIB

- Audit menemukan bahwa kelima artikel original yang sebelumnya published memakai aset SVG ilustrasi grafis internal. Aset tersebut bukan foto dokumentasi dan tidak memenuhi pengecualian ilustrasi AI berlabel.
- Kelima record tetap ditandai `media_original=true`, tetapi status publikasinya dikembalikan menjadi `draft` dan `is_active=false` sampai visual berizin lolos QA.
- Snapshot setelah perubahan CMS: 98 record total, 93 published aktif (mirror), 5 draft/nonaktif (original), 0 original published.
- Seluruh mirror tetap `noindex,follow`. Kelima artikel original yang ditahan juga tidak muncul pada halaman publik atau sitemap karena belum published.
- Jangan mengaktifkan ulang kelima artikel hanya untuk mengejar sitemap. Minta foto dokumentasi berizin yang relevan; gunakan pengecualian ilustrasi AI hanya bila disetujui editor dan label wajib ada pada alt serta caption.

### Audit CMS dan renderer original (1 Desember 2026, 16:53 WIB)

Pemeriksaan read-only pada project Supabase menemukan 99 baris di tabel media_articles: 93 mirror (media_original=false) dan satu original (media_original=true) berstatus published/aktif; lima artikel original masih draft/nonaktif. Build produksi menampilkan seluruh artikel published/aktif, termasuk mirror, tetapi hanya artikel original yang memenuhi syarat editorial dapat masuk sitemap. Tidak satu pun dari lima draft boleh diterbitkan otomatis.

Kelima naskah original memiliki 425–662 kata substantif dan 9–16 paragraf substantif, tetapi cover saat audit masih berupa SVG grafis, bukan WebP 16:9 yang memenuhi gerbang foto jurnalistik. Status draft dipertahankan. Renderer menerima nol artikel original published sebagai keadaan valid, mengecualikan seluruh mirror, dan tidak mengarang konten untuk mengisi beranda.

Kolom body pada lima record original tersimpan sebagai string JSON yang berisi array Markdown. Adapter produksi wajib mem-parse string tersebut menjadi blok teks agar heading, paragraf, dan daftar tidak tampil sebagai teks JSON mentah.
