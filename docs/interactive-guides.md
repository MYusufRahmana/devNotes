# Panduan interaktif

Catatan DevNotes bisa berisi satu atau beberapa **panduan interaktif** di antara teks Markdown biasa:

- foto asli sebagai latar, dengan **penanda bernomor** yang bisa diklik;
- **tombol tindakan** (mis. Cleaning, Nozzle check, Informasi/IP, Fotokopi, Wi-Fi) yang menyorot penanda terkait dan menampilkan instruksi;
- **langkah demi langkah** dengan Sebelumnya/Berikutnya, indikator langkah, tandai selesai, dan ulangi panduan.

## Membuat dari editor (tanpa kode)

1. Buka catatan di editor, letakkan kursor di posisi yang diinginkan.
2. Klik **Sisipkan panduan interaktif** di toolbar.
3. Unggah foto (pilih file, seret, atau tempel screenshot dengan Ctrl+V).
4. Klik foto untuk menambah penanda. Seret untuk memindahkan, atau fokuskan penanda lalu tekan tombol panah (Shift = lebih jauh). Isi nama dan deskripsinya.
5. Opsional: centang **Tampilkan sebagian foto saja** atau klik **Potong otomatis di sekitar penanda**. Foto asli tidak diubah.
6. **Tambah tindakan** → isi nama tombol, instruksi singkat, pilih penanda yang disorot, lalu tambahkan langkah (judul, penjelasan, catatan penting, gambar opsional, sorotan tambahan).
7. Preview langsung ada di sebelah kanan (atau tab Preview di layar kecil). Klik **Simpan ke catatan**. Autosave menyimpan catatan seperti biasa.

Untuk mengubah panduan: klik **Edit “judul”** di bawah toolbar, tombol **Edit panduan** di Preview/Split, atau letakkan kursor di dalam blok lalu klik tombol toolbar.

## Cara penyimpanan

Panduan disimpan sebagai blok kode berisi JSON di `content_markdown`:

````markdown
```devnotes-guide
{ "version": 1, "id": "guide-…", "image": { … }, "markers": [ … ], "actions": [ … ] }
```
````

- Tidak ada migrasi database. Catatan lama tanpa blok ini dirender persis seperti sebelumnya.
- Owner-only write, Private/Public, Draft/Published, dan RLS berlaku otomatis karena datanya ada di kolom yang sama.
- Setiap blok divalidasi (`src/features/guides/schema.ts`) sebelum dirender. Blok tidak valid menampilkan pesan error, bukan konten mentah.
- Posisi penanda disimpan dalam **persen** dari foto penuh (`x`, `y` 0–100; `size` = diameter sorotan dalam persen lebar foto), sehingga tetap tepat di semua ukuran layar.
- Alamat gambar yang diterima: `https://`, gambar unggahan DevNotes (`local-image://` di demo mode), atau path situs `/…`. `javascript:`, `data:`, dan path lokal seperti `D:/…` ditolak.
- Progres pembaca (tindakan aktif, langkah, langkah selesai) disimpan di `localStorage` perangkat pembaca dengan kunci `devnotes:guide-progress:v1:<noteId>:<guideId>`. Isi catatan penulis tidak pernah diubah oleh pembaca.

## Paket ZIP (impor/ekspor)

```
paket.zip
├── manifest.json
├── images/panel.jpeg
└── README.txt          (opsional, diabaikan)
```

`manifest.json` (versi 1):

```json
{
  "format": "devnotes-guide-package",
  "version": 1,
  "note": {
    "title": "Judul catatan",
    "slug": "judul-catatan",
    "type": "GUIDE",
    "tags": ["printer"],
    "category": "Printer",
    "cover": null,
    "body": [
      { "type": "markdown", "text": "## Bagian 1\n\nTeks biasa…" },
      { "type": "guide", "guide": { "version": 1, "id": "guide-1", "image": { "src": "asset:images/panel.jpeg", "alt": "…", "width": 900, "height": 1600 }, "markers": [], "actions": [] } }
    ]
  },
  "assets": [
    { "path": "images/panel.jpeg", "mime": "image/jpeg", "size": 101472, "sha256": "…" }
  ]
}
```

Aturan impor:

- Gambar dirujuk dengan `asset:<path>` (di blok panduan atau di Markdown `![alt](asset:images/x.png)`). Setiap rujukan harus tercantum di `assets` dan ada di ZIP.
- Hanya PNG, JPG, GIF, WEBP, AVIF; maksimal 10 MB per gambar, 60 gambar, ZIP 60 MB. Isi file diperiksa (magic bytes) dan `sha256` dicocokkan bila ada.
- File lain (HTML, JS, SVG, dll.) diabaikan dengan peringatan dan **tidak pernah dijalankan**. HTML mentah di Markdown tidak dirender.
- Preview dan hasil validasi tampil sebelum menyimpan. Catatan disimpan sebagai **draft privat**.
- Gambar diunggah lewat penyimpanan DevNotes (Supabase bucket `note-images` atau IndexedDB di demo mode), lalu URL-nya ditautkan otomatis.
- Aman diulang: impor kedua dengan slug yang sama membuka pilihan “Buka catatan yang ada” atau “Impor sebagai salinan”. Jika unggahan gagal, draft tetap ada dengan penanda `devnotes-pending://…`; klik **Coba lagi** (atau impor paket yang sama) untuk melanjutkan tanpa membuat catatan baru.

Ekspor: menu **⋯ → Ekspor paket panduan (.zip)** pada catatan. Teks, posisi penanda, tindakan, hubungan penanda, urutan langkah, tautan sumber, dan gambar dimasukkan ke paket. Gambar yang tidak bisa diunduh (mis. diblokir CORS) tetap memakai URL aslinya dan dilaporkan sebagai peringatan.

## Contoh: Epson L3250

- Paket: `public/guides/epson-l3250/devnotes-guide-epson-l3250.zip` (juga `output/paket-panduan-interaktif-epson-l3250.zip`).
- Settings → **Paket panduan interaktif** → **Buka contoh: Epson L3250**, atau **Pilih paket (.zip)**.
- Dibangun dari data terstruktur di `scripts/build-epson-guide-package.mjs` (`npm run build:sample`). Tindakan pada `output/epson-l3250/panduan-epson-l3250.html` dikonversi menjadi data; script HTML tidak disalin.
