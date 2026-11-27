---
title: Membuat User Administrator Baru di Windows 11
type: GUIDE
tags: [Windows 11, Administrator, Laptop Baru]
visibility: PRIVATE
status: DRAFT
---
# Membuat User Administrator Baru di Windows 11

Panduan membuat akun lokal baru dengan hak Administrator pada laptop Windows 11 yang sudah selesai disiapkan. Akun ini dapat memasang aplikasi dan mengubah pengaturan sistem. Gambar di bawah adalah **ilustrasi petunjuk klik, bukan screenshot asli**. Nama menu dapat berbeda sesuai bahasa dan pembaruan Windows.

## Sebelum mulai

- Masuk memakai akun Administrator yang sudah ada. Jika Windows meminta kredensial Administrator, gunakan akun yang berwenang.
- Siapkan nama akun baru, password unik, dan jawaban pemulihan. Jangan tulis password asli di catatan ini.
- Untuk laptop kantor/sekolah yang dikelola organisasi, mintalah bantuan admin IT jika menu dibatasi.
- Panduan ini membuat akun pribadi baru, bukan mengaktifkan akun bawaan Windows bernama Administrator.

## 1. Buka Settings

1. Tekan **Windows + I**. Alternatif: klik **Start** lalu **Settings / Pengaturan**.
2. Klik **Accounts / Akun**.

![Tombol Accounts ditandai panah](/guides/windows11-admin/01-settings.svg "Langkah 1 — klik Accounts / Akun.")

## 2. Buka Other users

1. Di halaman Accounts, klik **Other users / Pengguna lain**; gulir jika belum terlihat.
2. Pada bagian penambahan pengguna, klik **Add account / Tambahkan akun**.

![Other users dan Add account ditandai panah](/guides/windows11-admin/02-other-users.svg "Langkah 2 — buka Other users, kemudian Add account.")

## 3. Pilih akun lokal

1. Pada dialog Microsoft, klik **I don't have this person's sign-in information**.
2. Di halaman berikutnya, klik **Add a user without a Microsoft account**.

Jika ingin memakai akun Microsoft, masukkan email akun tersebut pada dialog awal dan ikuti prosesnya, kemudian lanjut ke langkah 5 untuk memberikan hak Administrator.

![Dua pilihan untuk membuat akun lokal](/guides/windows11-admin/03-local-account.svg "Langkah 3 — dua pilihan ini muncul secara berurutan, bukan pada satu halaman.")

## 4. Isi data pengguna

1. Isi **User name**, misalnya `AdminLaptop`.
2. Isi **Password** dan **Confirm password** dengan sandi yang sama.
3. Isi pertanyaan keamanan yang ditampilkan dan simpan jawaban pemulihan di tempat aman.
4. Klik **Next / Berikutnya**. Tunggu akun muncul pada daftar Other users.

![Contoh kolom akun baru dan tombol Next](/guides/windows11-admin/04-create-user.svg "Langkah 4 — isi data akun, lalu klik Next. Contoh ini tidak berisi password asli.")

## 5. Buka Change account type

1. Kembali ke **Settings > Accounts > Other users**.
2. Klik nama akun baru, misalnya **AdminLaptop**, untuk membuka detailnya.
3. Klik **Change account type / Ubah jenis akun**.

![Akun baru dan tombol Change account type](/guides/windows11-admin/05-change-type.svg "Langkah 5 — pilih akun yang baru dibuat, lalu ubah jenis akunnya.")

## 6. Pilih Administrator

1. Pada pilihan **Account type**, pilih **Administrator**.
2. Klik **OK** untuk menyimpan.
3. Pastikan akun baru ditandai sebagai Administrator pada daftar pengguna.

![Pilihan Administrator dan tombol OK](/guides/windows11-admin/06-administrator.svg "Langkah 6 — pilih Administrator, lalu OK.")

## 7. Masuk dan periksa hasilnya

1. Simpan pekerjaan yang sedang terbuka.
2. Klik **Start > ikon profil > Sign out / Keluar**.
3. Di layar masuk, pilih akun baru dan masukkan password-nya.
4. Tunggu Windows menyiapkan profil pertama kali.
5. Buka Settings dan periksa informasi akun. Untuk memeriksa elevasi, cari **Terminal**, klik kanan, lalu **Run as administrator**. Setelah dialog izin muncul, batalkan jika tidak perlu membuka terminal.

Jangan hapus akun lama sebelum akun baru berhasil masuk dan hak Administrator sudah dipastikan. Berkas pada profil lama tidak otomatis pindah ke profil baru.

## Jika menemui kendala

| Kendala | Yang diperiksa |
| --- | --- |
| Add account tidak tersedia | Pastikan sedang memakai Administrator dan perangkat tidak dibatasi organisasi. |
| Nama pengguna ditolak | Coba nama lain yang belum digunakan, misalnya `AdminLaptop2`. |
| Akun masih Standard User | Ulangi langkah 5–6 dan pastikan nama akun yang dipilih benar. |
| Windows meminta password Administrator lain | Gunakan kredensial Administrator yang sah atau hubungi pengelola laptop. |
| Akun belum tampil pada layar masuk | Pastikan pembuatan akun selesai, lalu keluar dari sesi atau restart setelah menyimpan pekerjaan. |

## Menambahkan screenshot sendiri ke catatan ini

1. Buka catatan dalam mode edit **Write** atau **Split**.
2. Tekan **Windows + Shift + S**, lalu pilih area layar yang ingin ditangkap.
3. Klik posisi yang diinginkan pada **isi catatan**, lalu tekan **Ctrl + V**.
4. Alternatif: klik **Sisipkan gambar**, pilih gambar dari laptop, lalu klik Open. Bisa memilih beberapa gambar.
5. Tunggu unggahan selesai. Gunakan **Preview / Split** untuk melihat gambar.
6. Tunggu status **Saved**, lalu buka ulang catatan untuk memeriksa hasilnya. Di mode Supabase, pastikan sudah login dan memiliki koneksi internet.

Format yang didukung: PNG, JPG, GIF, WEBP, AVIF; maksimal 10 MB per gambar. Pada mode Write, gambar ditampilkan sebagai Markdown. Screenshot masuk ke isi catatan pada posisi kursor.

## Referensi

[Microsoft — Manage User Accounts in Windows](https://support.microsoft.com/en-au/windows/security/identity-signin/manage-user-accounts-in-windows)
