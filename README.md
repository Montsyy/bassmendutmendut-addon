# bassnyamendutmendut

**bassnyamendutmendut** adalah aplikasi web untuk mencari dan memutar musik dari tiga sumber (Tidal, NetEase Non-VIP, dan Internet Archive), memantau kondisi layanan secara langsung, serta menyediakan tautan sumber privat bagi pengguna aplikasi BitChord.

Aplikasi live: https://bassnyamendutmendut.vercel.app

---

## Tampilan Aplikasi

### Halaman Utama dan Pemutar Web (Mode Terang)
Pengunjung bisa langsung memilih sumber musik, mencari lagu, dan memutarnya lewat pemutar di bagian bawah layar tanpa perlu login.

![Halaman Utama dan Pemutar Web dalam Mode Terang](docs/screenshots/home-light.png)

### Daftar Antrean Lagu (Mode Gelap)
Kelola urutan lagu yang sedang dan akan diputar lewat panel antrean, lengkap dengan tombol hapus per lagu dan bersihkan antrean.

![Daftar Antrean Pemutaran dalam Mode Gelap](docs/screenshots/queue-night.png)

### Halaman Performa dengan Pemutar Tetap Aktif
Musik tetap berputar tanpa terputus saat berpindah ke halaman Performa untuk melihat status dan kecepatan respons tiap sumber musik.

![Halaman Performa dengan Pemutar Audio Tetap Aktif](docs/screenshots/performance-night.png)

---

## Fitur Utama

- **Pemutar Musik Web Tidal hingga Hi-Res Lossless**
  Siapa saja dapat mencari dan mendengarkan lagu dari katalog Tidal langsung di browser tanpa masuk ke akun Admin, lengkap dengan pilihan kualitas **Hi-Res Lossless (24-bit FLAC)**, **CD Lossless (16-bit FLAC)**, dan **High (320 kbps AAC)**.
- **Antrean Lagu dan Putar Otomatis**
  Setiap lagu pada hasil pencarian dilengkapi tombol **Putar Sekarang**, **Putar Berikutnya**, dan **+ Antrean**, ditambah tombol **Putar Semua** untuk memasukkan seluruh hasil pencarian ke antrean. Lagu berikutnya diputar otomatis saat lagu aktif selesai.
- **Audio Tetap Berjalan Saat Pindah Halaman**
  Pemutar audio tetap aktif di bagian bawah layar ketika pengunjung berpindah antara halaman Utama, Performa, maupun Admin.
- **Kontrol Volume, Pintasan Keyboard, dan Kontrol Perangkat**
  Pengaturan volume dan bisu tersimpan otomatis di browser. Judul lagu, artis, sampul album, serta tombol kontrol pemutaran juga tersambung dengan layar kunci perangkat dan tombol headset.
- **Mode Terang dan Mode Gelap**
  Tersedia tombol pengubah tema di pojok kanan atas yang menyesuaikan tampilan untuk layar desktop maupun ponsel.
- **Pantauan Kondisi Layanan**
  Halaman Utama dan Performa menampilkan status aktif setiap sumber musik beserta kecepatan respons terbarunya.
- **Workspace Admin Privat**
  Tautan addon BitChord dan pengelolaan daftar akun tetap terkunci dengan kata sandi khusus pengelola di halaman `/admin`.

---

## Pintasan Keyboard Pemutar

Saat pemutar aktif (dan kursor tidak sedang berada di kolom pencarian), tombol berikut dapat digunakan:

| Tombol | Fungsi |
| :--- | :--- |
| `Spasi` | Putar atau jeda lagu |
| `Panah Kiri` / `Panah Kanan` | Mundur atau maju 5 detik |
| `Shift + Panah Kiri` / `Shift + Panah Kanan` | Lagu sebelumnya atau lagu berikutnya |
| `M` | Bisukan atau aktifkan suara |
| `Esc` | Tutup daftar antrean |

---

## Halaman di Dalam Aplikasi

- **`/` (Dashboard)**: Pencarian katalog musik publik, pemutar web, dan ringkasan kondisi seluruh sumber musik.
- **`/performance` (Performa)**: Grafik kecepatan respons dan status tiap jalur sumber musik, tetap dilengkapi pencarian dan pemutar web.
- **`/admin` (Admin)**: Area khusus pengelola untuk menyalin tautan BitChord pribadi dan mengatur daftar akun.

---

## Sinkronisasi Playlist & Lagu Disukai

Playlist dan daftar lagu disukai dapat disinkronkan antar perangkat tanpa akun lewat endpoint `/api/sync/*` berbasis Vercel KV / Upstash Redis. Perangkat pertama membuat pairing key lewat `POST /api/sync/init`, lalu perangkat lain memakai pairing key yang sama. Spesifikasi lengkap ada di [docs/SYNC_API.md](docs/SYNC_API.md).
