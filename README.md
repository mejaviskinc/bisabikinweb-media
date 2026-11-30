# Media Web — portal berita

Source V2 untuk **`media.bisabikinweb.site`**. Build produksi membaca tabel `public.media_articles` di project Supabase yang sama dengan website utama. Website utama memakai `public.bbweb_articles`; MediaWeb memakai tabel `media_articles` untuk mirror dan konten editorialnya sendiri. Kedua tabel tidak boleh diasumsikan tersinkron otomatis.

## Mode produksi

- Homepage editorial, kategori, halaman artikel, pencarian, mode gelap, halaman redaksi, mobile layout.
- GitHub Pages build per jam dan pada setiap push ke `main`, serta manual melalui Actions.
- GitHub Action mengambil source Media sendiri **dan** file konfigurasi publishable dari repository `mejaviskinc/bisabikinweb` secara read-only.
- Build produksi (`MEDIA_CONTENT_SOURCE=media`) membaca `public.media_articles` dengan filter `status=published`; hanya memakai public/publishable API key, bukan service-role key.
- `public.bbweb_articles` tetap menjadi CMS artikel utama. Jangan menganggap perubahan status di `bbweb_articles` otomatis mengubah `media_articles`.
- Validasi build membatalkan deployment jika Supabase tidak dapat diakses atau data kosong, sehingga situs terakhir yang berhasil di-deploy tetap aman.
- Dashboard admin **asli** tersedia di `https://media.bisabikinweb.site/admin/`, dengan login akun admin BisaBikinWeb yang terverifikasi. Dashboard mengelola `public.media_articles` melalui RLS dan allowlist yang sudah ada; tidak menulis ke `public.bbweb_articles`.
- Halaman unik Media (beranda, rubrik, redaksi, dan kebijakan) dapat diindeks dan dimasukkan ke sitemap. Artikel mirror dari CMS utama, halaman pencarian, dan reader dinamis tetap `noindex,follow` agar tidak bersaing dengan URL artikel utama. Sitemap tidak memuat URL artikel mirror.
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

Situs Media masih mirror artikel utama. Karena itu, beranda, halaman rubrik, redaksi, dan kebijakan yang unik diindeks; halaman artikel mirror, pencarian, dan reader dinamis tetap `noindex,follow`. Sitemap XML hanya memuat halaman unik dan tidak memasukkan artikel mirror. `news-sitemap.xml` tidak dibuat sampai artikel asli dipindahkan dan URL kanonisnya ditetapkan. Feed RSS bukan bukti kelayakan Google News.

### Batas implementasi

Belum ada role Editor/Journalist terpisah yang didukung RLS, jadwal publikasi per artikel, berita otomatis dari feed eksternal, verifikasi fakta otomatis, iklan yang dapat dibeli langsung, newsletter aktif, dan data analitik trafik nyata. Jangan menampilkan fitur tersebut sebagai aktif. Sistem masih menggunakan dashboard administrator dengan allowlist yang sudah tersedia.

Kriteria tes tambahan: `npm test` harus memvalidasi policy pages, feed RSS, dan alat audit admin. Deployment produksi tetap dilindungi validasi build serta memakai artikel sungguhan dari CMS utama.


### Catatan sinkronisasi CMS (30 November 2026)

Audit tabel menunjukkan `media_articles` adalah tabel mirror/editorial terpisah dari `bbweb_articles`. Pada pemeriksaan terakhir terdapat 98 record MediaWeb, 82 published aktif, 16 draft/nonaktif, dan 0 record dengan `media_original=true`. Seluruh 98 ID yang diperiksa juga ada di CMS utama. Karena itu, seluruh artikel mirror tetap `noindex,follow` dan tidak masuk sitemap Media; jangan menandai mirror sebagai publikasi asli. `content/articles.json` berisi sembilan fixture demo untuk tes lokal, bukan sumber produksi.


## Program Kontributor Media Web (30 November 2026)

Portal kontributor tersedia di `/kontributor/` dan modul pengelolaannya ditambahkan ke dashboard admin. Skema database memakai tabel terpisah dengan RLS: profil, naskah, snapshot tayangan terverifikasi, honor, permintaan pembayaran, notifikasi, dan log aktivitas. Akun baru berstatus pending dan harus diaktifkan admin sebelum dapat mengirim naskah.

Honor per artikel dihitung satu kali berdasarkan tayangan valid pada 30 hari sejak tanggal terbit: 5.000–9.999 = Rp50.000; 10.000–19.999 = Rp75.000; 20.000–49.999 = Rp100.000; 50.000–99.999 = Rp150.000; 100.000+ = Rp250.000. Di bawah 5.000 tidak mendapat honor. Admin wajib memasukkan data tayangan dan URL bukti analitik setelah memeriksa validitasnya. **Belum ada integrasi GA4/penyedia analytics otomatis**, sehingga tidak ada angka views yang diklaim otomatis.

Permintaan pembayaran mengambil seluruh honor berstatus payable; admin memperbarui status dan referensi transfer. Program pembayaran masih berstatus nonaktif secara konfigurasi sampai anggaran bulanan dan jadwal pembayaran ditetapkan. Tidak ada pembayaran otomatis dari sistem. Contributor portal memakai Supabase Auth; role/status dikelola admin dan dibatasi RLS.
