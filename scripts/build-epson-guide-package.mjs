/**
 * Builds the sample interactive guide package for the Epson L3250 panel.
 *
 *   node scripts/build-epson-guide-package.mjs
 *
 * The actions from output/epson-l3250/panduan-epson-l3250.html (its inline
 * `tips`/`targets` script) are converted to structured data here. No HTML or
 * script is copied into the package. Marker positions come from the same
 * SVG coordinates (image is 900 × 1600 px) converted to percentages.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const photoPath = join(root, 'public/guides/epson-l3250/panel-epson-l3250.jpeg')
const outputs = [
  join(root, 'public/guides/epson-l3250/devnotes-guide-epson-l3250.zip'),
  join(root, 'output/paket-panduan-interaktif-epson-l3250.zip'),
]

const W = 900
const H = 1600
const pct = (v, total) => Math.round((v / total) * 10000) / 100
const marker = (id, label, cx, cy, diameter, description) => ({ id, label, description, x: pct(cx, W), y: pct(cy, H), size: pct(diameter, W) })

const markers = [
  marker('power', 'Power', 38, 653, 86, 'Paling kiri; lingkaran hijau dengan simbol daya. Menyalakan dan mematikan printer. Lampunya **berkedip** saat printer sibuk (mis. cleaning).'),
  marker('wifi', 'Wi-Fi', 268, 653, 86, 'Lingkaran bertuliskan **Wi-Fi**. Untuk koneksi WPS ke router (tahan ±5 detik) dan Wi-Fi Direct (bersama tombol Informasi).'),
  marker('info', 'Informasi / Network Status', 372, 653, 86, 'Gambar lembar dengan huruf **i** dan simbol jaringan. Tekan sekali: laporan koneksi. Tahan minimal 7 detik: lembar status jaringan (IP, SSID, MAC).'),
  marker('copy-bw', 'Copy hitam-putih', 495, 653, 86, 'Gambar dua lembar putih. Memulai fotokopi hitam-putih. Juga dipakai untuk menghapus error kertas.'),
  marker('copy-color', 'Copy warna', 598, 653, 86, 'Gambar dua lembar biru. Memulai fotokopi warna.'),
  marker('stop', 'Stop', 739, 653, 86, 'Lingkaran dengan segitiga terbalik. Tekan sekali untuk membatalkan; **tahan ±5 detik saat printer menyala untuk cleaning**; tahan sambil menyalakan printer untuk nozzle check.'),
  marker('lamp-wifi', 'Lampu Wi-Fi & Wi-Fi Direct', 198, 652, 62, 'Dua lampu kecil di kiri tombol Wi-Fi. Menunjukkan status jaringan; **bukan tombol**.'),
  marker('lamp-ink-paper', 'Lampu tinta / kertas', 822, 652, 62, 'Simbol tetes tinta dan kertas di sisi kanan. Menunjukkan kondisi atau kesalahan; **bukan tombol**.'),
]

const step = (id, title, body, extra = {}) => ({ id, title, body, note: extra.note ?? '', image: null, markerIds: extra.markers ?? [] })
const src = (label, url) => ({ label, url })

const actions = [
  {
    id: 'do-cleaning',
    label: 'Cleaning',
    summary: 'Printer menyala: tahan **Stop (6)** sekitar 5 detik sampai **Power (1)** berkedip, lalu tunggu Power menyala stabil.',
    markerIds: ['stop'],
    steps: [
      step('clean-1', 'Pastikan printer siap', 'Printer **menyala** dan tidak ada lampu error. Selesaikan pekerjaan cetak yang sedang berjalan. Lampu tinta/kertas (8) harus padam.'),
      step('clean-2', 'Siapkan kertas', 'Masukkan kertas polos A4 untuk pemeriksaan setelah cleaning.'),
      step('clean-3', 'Tahan Stop ±5 detik', 'Tekan dan tahan **Stop (6) sekitar 5 detik**, sampai lampu **Power (1) berkedip**. Lalu lepaskan.', { markers: ['stop'] }),
      step('clean-4', 'Tunggu sampai selesai', 'Biarkan proses berjalan sampai lampu Power kembali menyala stabil.', { markers: ['power'], note: 'Jangan mematikan printer atau membuka penutup depan selama cleaning.' }),
      step('clean-5', 'Periksa dengan nozzle check', 'Jalankan **Nozzle check** (tombol tindakan di atas) dan bandingkan polanya dengan sebelumnya.', { markers: ['power', 'stop'] }),
    ],
    note: 'Cleaning memakai tinta. Jika sudah **3 kali cleaning** dan tidak membaik, matikan printer dan tunggu **minimal 12 jam** sebelum mencoba lagi. Power Cleaning adalah prosedur berbeda, bukan menahan Stop lebih lama.',
    sources: [src('Epson — cleaning dengan tombol', 'https://files.support.epson.com/docid/cpd6/cpd60185/source/printers/source/ink_functions/tasks/cleaning_head_buttons_spc.html')],
  },
  {
    id: 'do-nozzle',
    label: 'Nozzle check',
    summary: 'Printer mati: tahan **Stop (6)**, tekan **Power (1)**, lalu lepaskan keduanya setelah printer menyala.',
    markerIds: ['power', 'stop'],
    steps: [
      step('noz-1', 'Masukkan kertas A4', 'Masukkan beberapa lembar **kertas polos A4** ke pengumpan belakang dan buka baki keluaran.'),
      step('noz-2', 'Matikan printer', 'Tekan **Power (1)**. Tunggu sampai lampunya padam.', { markers: ['power'] }),
      step('noz-3', 'Tahan Stop', 'Tekan dan **tahan Stop (6)**.', { markers: ['stop'] }),
      step('noz-4', 'Sambil menahan Stop, tekan Power', 'Masih menahan Stop, tekan **Power (1)** untuk menyalakan printer.', { markers: ['stop', 'power'] }),
      step('noz-5', 'Lepaskan kedua tombol', 'Setelah printer menyala, **lepaskan kedua tombol**. Pola pemeriksaan tercetak tanpa perlu membuka dokumen di laptop.'),
      step('noz-6', 'Periksa pola', 'Jika garis utuh, cleaning tidak diperlukan. Jika putus-putus atau pudar, lanjutkan ke **Cleaning**.', { note: 'Jika hampir seluruh pola hilang, baca petunjuk Power Cleaning Epson atau hubungi dukungan; jangan terus mengulang cleaning biasa.' }),
    ],
    note: 'Jika lembar tidak keluar, periksa kertas lalu ulangi dari kondisi printer mati.',
    sources: [src('Epson — nozzle check dengan tombol', 'https://files.support.epson.com/docid/cpd6/cpd60185/source/printers/source/ink_functions/tasks/checking_nozzles_buttons_spc.html')],
  },
  {
    id: 'do-info',
    label: 'Informasi / IP',
    summary: 'Tekan **Informasi (3)** sekali untuk laporan koneksi; tahan minimal **7 detik** untuk lembar status jaringan (IP Address).',
    markerIds: ['info'],
    steps: [
      step('info-1', 'Siapkan printer', 'Nyalakan printer, masukkan kertas A4, dan buka baki keluaran.', { markers: ['power'] }),
      step('info-2', 'Laporan koneksi: tekan sekali', 'Tekan **Informasi (3) sekali**, lalu lepaskan. Laporan koneksi tercetak; baca hasil dan kode error, lalu ikuti sarannya.', { markers: ['info'] }),
      step('info-3', 'Status jaringan lengkap: tahan ≥ 7 detik', 'Tekan dan **tahan Informasi (3) minimal 7 detik**, lalu lepaskan. Jika dilepas terlalu cepat, yang keluar hanya laporan koneksi singkat.', { markers: ['info'] }),
      step('info-4', 'Cari IP, SSID, dan MAC', 'Pada lembar status, cari **IP Address** (alamat printer di jaringan), **Network Name / SSID** (nama Wi-Fi), dan **MAC Address**.', { note: 'Jangan unggah foto laporan yang berisi password Wi-Fi Direct ke catatan publik.' }),
    ],
    note: 'Lembar status jaringan bukan laporan sisa tinta. Untuk jumlah tinta, periksa tangki secara visual.',
    sources: [
      src('Epson — laporan koneksi jaringan', 'https://files.support.epson.com/docid/cpd6/cpd60185/source/printers/source/networking/tasks/l3250/printing_net_connect_button_l3250.html'),
      src('Epson — lembar status jaringan', 'https://files.support.epson.com/docid/cpd6/cpd60185/source/printers/source/networking/tasks/l3150/printing_network_status_sheet_l3150.html'),
    ],
  },
  {
    id: 'do-copy',
    label: 'Fotokopi',
    summary: 'Letakkan dokumen menghadap kaca, lalu tekan **Copy hitam-putih (4)** atau **Copy warna (5)**.',
    markerIds: ['copy-bw', 'copy-color'],
    steps: [
      step('copy-1', 'Isi kertas', 'Isi kertas A4 polos dan buka baki keluaran.'),
      step('copy-2', 'Letakkan dokumen', 'Buka penutup scanner. Letakkan dokumen dengan sisi yang disalin **menghadap kaca**, mengikuti tanda sudut. Tutup perlahan.'),
      step('copy-3', 'Pilih jenis salinan', 'Tekan **Copy hitam-putih (4)** atau **Copy warna (5)**.', { markers: ['copy-bw', 'copy-color'] }),
      step('copy-4', 'Beberapa salinan', 'Tekan tombol copy sebanyak jumlah salinan dengan jeda **kurang dari 1 detik**, maksimal **20 salinan**. Contoh: 3 kali tekan = 3 salinan.', { markers: ['copy-bw', 'copy-color'] }),
      step('copy-5', 'Membatalkan', 'Untuk membatalkan copy biasa, tekan **Stop (6) sekali**.', { markers: ['stop'] }),
    ],
    note: '',
    sources: [src('Epson — fotokopi dokumen', 'https://files.support.epson.com/docid/cpd6/cpd60185/source/copying/tasks/l3250/copying_documents_photos_l3250.html')],
  },
  {
    id: 'do-wifi',
    label: 'Wi-Fi',
    summary: '**Wi-Fi (2)** ditahan ±5 detik untuk WPS ke router; **Wi-Fi (2) + Informasi (3)** untuk Wi-Fi Direct langsung dari HP/laptop.',
    markerIds: ['wifi', 'info'],
    steps: [
      step('wifi-1', 'WPS: tekan WPS di router', 'Jika router mendukung WPS, tekan tombol **WPS di router** sesuai petunjuk router.'),
      step('wifi-2', 'WPS: tahan Wi-Fi ±5 detik', 'Dalam **2 menit**, tahan **Wi-Fi (2)** sekitar **5 detik**, sampai lampu jaringan berkedip bergantian.', { markers: ['wifi', 'lamp-wifi'] }),
      step('wifi-3', 'WPS: tunggu dan periksa', 'Lampu Wi-Fi menyala saat berhasil. Cetak laporan koneksi dengan **Informasi (3)** untuk memastikan.', { markers: ['lamp-wifi', 'info'] }),
      step('wifi-4', 'Wi-Fi Direct: aktifkan', 'Tahan **Wi-Fi (2)**, lalu tekan **Informasi (3)** sampai dua lampu jaringan berkedip bergantian. Lepaskan keduanya, tunggu lampu Wi-Fi Direct tetap menyala.', { markers: ['wifi', 'info', 'lamp-wifi'] }),
      step('wifi-5', 'Wi-Fi Direct: sambungkan perangkat', 'Tahan **Informasi (3)** sekitar 7 detik untuk mencetak lembar status. Di HP/laptop, pilih SSID dan password pada bagian **Wi-Fi Direct** lembar tersebut.', { markers: ['info'] }),
    ],
    note: 'Wi-Fi Direct terhubung langsung ke printer tanpa router. Gunakan aplikasi/driver Epson yang sesuai untuk mencetak.',
    sources: [
      src('Epson — WPS', 'https://files.support.epson.com/docid/cpd6/cpd60185/source/printers/source/networking/tasks/l3150/connecting_wps_l3150.html'),
      src('Epson — Wi-Fi Direct', 'https://files.support.epson.com/docid/cpd6/cpd60185/source/printers/source/networking/tasks/l3250/wifi_direct_nopanel_l3250.html'),
    ],
  },
]

const guide = {
  version: 1,
  id: 'guide-epson-l3250-panel',
  title: 'Panel Epson L3250',
  intro: 'Klik nomor pada foto untuk melihat fungsi tombol, atau pilih tindakan untuk menyorot tombol yang dipakai dan mengikuti langkahnya.',
  image: {
    src: 'asset:images/panel-epson-l3250.jpeg',
    alt: 'Foto asli panel Epson L3250: dari kiri Power, lampu jaringan, Wi-Fi, Informasi, Copy hitam-putih, Copy warna, Stop, dan lampu tinta/kertas',
    width: W,
    height: H,
    crop: { x: 0, y: pct(530, H), w: 100, h: pct(220, H) },
  },
  markers,
  actions,
}

// Reference sections (summary table, lights, practical order), taken from the earlier Markdown guide.
const SECTIONS = {
  "2": "## 2. Ringkasan cepat: tekan tombol apa?\n\n| Tujuan | Kondisi awal | Tindakan |\n| --- | --- | --- |\n| **Cleaning biasa** | Printer menyala, siap, tanpa error | Tahan **Stop (6)** sekitar **5 detik** sampai Power berkedip. |\n| **Nozzle check** | Printer mati; ada kertas A4 | Tahan **Stop (6)**, lalu tekan **Power (1)**. Lepas keduanya setelah printer menyala. |\n| **Laporan koneksi** | Printer menyala; ada kertas | Tekan **Informasi (3)** sekali. |\n| **Status jaringan lengkap** | Printer menyala; ada kertas | Tahan **Informasi (3)** minimal **7 detik**, lalu lepaskan. |\n| **Fotokopi hitam-putih** | Dokumen di kaca; ada kertas | Tekan **Copy hitam-putih (4)** sekali. |\n| **Fotokopi warna** | Dokumen di kaca; ada kertas | Tekan **Copy warna (5)** sekali. |\n| **Batalkan cetak / copy biasa** | Pekerjaan sedang berlangsung | Tekan **Stop (6)** sekali; jangan ditahan untuk cleaning. |\n\n**Bedakan tiga hal:** nozzle check mencetak pola pemeriksaan; cleaning membersihkan jalur nozzle; laporan jaringan memeriksa koneksi, bukan kualitas tinta.",
  "8": "## 8. Arti lampu yang sering ditemui\n\n| Kondisi | Arti / tindakan |\n| --- | --- |\n| Power berkedip | Printer sibuk. Tunggu; saat cleaning jangan dimatikan. |\n| Lampu kertas menyala | Kertas habis atau beberapa lembar masuk bersamaan. Perbaiki pemasukan kertas, lalu tekan salah satu tombol Copy untuk menghapus error. |\n| Lampu kertas berkedip | Ada kertas macet. Keluarkan kertas sesuai petunjuk manual, lalu tekan salah satu tombol Copy. |\n| Lampu tinta menyala | Bisa terkait pengisian tinta awal yang belum selesai; jangan langsung menyimpulkan tinta habis. Periksa proses setup dan level tangki. |\n| Lampu tinta dan kertas berkedip bersamaan | Bantalan tinta mendekati/di akhir masa pakai. Hubungi Epson. |\n| Lampu tinta dan kertas berkedip bergantian | Bantalan tinta pencetakan tanpa bingkai memerlukan pemeriksaan layanan. Hubungi Epson. |\n| Lampu Wi-Fi dan Wi-Fi Direct berkedip karena error koneksi | Tekan Wi-Fi untuk menghapus error, lalu coba pengaturan koneksi lagi. |\n\nSumber: [Epson — status lampu L3250](https://files.support.epson.com/docid/cpd6/cpd60185/source/troubleshooting/reference/l3250/problem_light_status_l3250.html).",
  "9": "## 9. Urutan praktis saat hasil cetak buruk\n\n**Nozzle check → periksa pola → cleaning jika perlu → tunggu selesai → nozzle check lagi.**\n\nJika masalahnya printer tidak ditemukan di jaringan, gunakan **Informasi (3)** untuk mencetak laporan; cleaning tidak memperbaiki koneksi Wi-Fi. Jika ingin salinan dokumen di kaca, gunakan tombol **Copy**, bukan Informasi.\n\nCatatan ini tidak menjalankan reset jaringan. Kombinasi tombol saat menyalakan printer dapat memiliki fungsi berbeda; ikuti urutan yang tertulis."
}
const section = (n) => SECTIONS[n]
const intro = 'Panduan praktis berdasarkan panel Epson L3250 pada foto milik pengguna: cleaning, nozzle check, informasi jaringan/IP, fotokopi, Wi-Fi, dan arti lampu. Petunjuk dicocokkan dengan manual resmi Epson L3250; diperiksa 27 November 2026.'

const body = [
  { type: 'markdown', text: intro },
  { type: 'markdown', text: '## 1. Kenali tombol pada foto\n\nFoto asli dipakai sebagai latar; penanda bernomor ditambahkan di atasnya. Pilih **Cleaning** untuk menyorot tombol **Stop** dan melihat langkah cleaning.' },
  { type: 'guide', guide },
  { type: 'markdown', text: section(2) },
  { type: 'markdown', text: section(8) },
  { type: 'markdown', text: section(9) },
]

const photo = readFileSync(photoPath)
const manifest = {
  format: 'devnotes-guide-package',
  version: 1,
  generator: 'DevNotes sample builder',
  exportedAt: '2026-11-27T09:00:00.000Z',
  note: {
    title: 'Panduan Tombol Epson L3250 — Cleaning, Nozzle Check, dan Informasi Wi-Fi',
    slug: 'panduan-interaktif-epson-l3250',
    type: 'GUIDE',
    tags: ['epson', 'l3250', 'printer', 'cleaning', 'wi-fi'],
    category: 'Printer',
    cover: null,
    body,
  },
  assets: [
    { path: 'images/panel-epson-l3250.jpeg', mime: 'image/jpeg', size: photo.length, sha256: createHash('sha256').update(photo).digest('hex') },
  ],
}

const zip = new JSZip()
const date = new Date('2026-11-27T09:00:00Z')
zip.file('manifest.json', JSON.stringify(manifest, null, 2), { date })
zip.file('images/panel-epson-l3250.jpeg', photo, { date })
zip.file(
  'README.txt',
  [
    'Paket panduan interaktif DevNotes — Epson L3250',
    '',
    '1. Login sebagai owner, buka Settings > Paket panduan interaktif > Pilih paket (.zip).',
    '2. Pilih file ZIP ini (tidak perlu diekstrak). Periksa preview dan hasil validasi.',
    '3. Klik Impor. Foto diunggah ke penyimpanan DevNotes dan ditautkan otomatis.',
    '4. Catatan tersimpan sebagai draft privat. Pilih Public lalu Publish bila ingin dibaca pengunjung.',
    '',
    'Paket ini hanya berisi data JSON dan gambar. Tidak ada HTML atau JavaScript yang dijalankan.',
  ].join('\r\n'),
  { date },
)
const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
for (const out of outputs) {
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, bytes)
  console.log(`wrote ${out} (${bytes.length} bytes)`)
}
