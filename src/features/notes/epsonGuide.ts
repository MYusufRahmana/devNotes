import type { DataSource } from './dataSource'
import { parseFrontmatter } from '@/lib/markdown'

const SLUG = 'panduan-tombol-epson-l3250'
const PHOTO = 'panel-epson-l3250.jpeg'
const PENDING_PHOTO = 'devnotes-pending://epson-l3250-panel'

/** A saved draft survives a failed upload so the same button can resume it. */
export async function insertEpsonGuide(
  source: DataSource,
  assetBase: string,
  fetchAsset: typeof fetch = fetch,
) {
  if (!(await source.getUser())) throw new Error('Masuk sebagai owner untuk menambahkan panduan.')
  let note = await source.getNote({ slug: SLUG })
  if (note && !note.content_markdown.includes(PENDING_PHOTO)) return note

  const photoResponse = await fetchAsset(`${assetBase}${PHOTO}`)
  if (!photoResponse.ok) throw new Error('Foto panduan belum tersedia. Muat ulang setelah deploy selesai.')
  const photo = await photoResponse.blob()
  if (photo.type !== 'image/jpeg' || !photo.size || photo.size > 10 * 1024 * 1024) {
    throw new Error('Foto panduan tidak valid atau lebih besar dari 10 MB.')
  }

  if (!note) {
    const response = await fetchAsset(`${assetBase}panduan-epson-l3250.md`)
    if (!response.ok) throw new Error('Panduan belum tersedia. Muat ulang setelah deploy selesai.')
    const markdown = (await response.text()).replace(/^\uFEFF/, '')
    if (!markdown.startsWith('---')) throw new Error('File panduan tidak valid.')
    const { body } = parseFrontmatter(markdown)
    if (!body.includes(`](${PHOTO}`)) throw new Error('Foto tidak ditemukan pada isi panduan.')
    const content = body.replace(/^\s*# .+\n/, '').trim()
      .replace(/^> Untuk DevNotes:.*\n?/m, '')
      .replace(`](${PHOTO}`, `](${PENDING_PHOTO}`)
    note = await source.createNote({
      title: 'Panduan Tombol Epson L3250 — Cleaning, Nozzle Check, dan Informasi Wi-Fi',
      slug: SLUG,
      content_markdown: content,
      note_type: 'GUIDE',
      category_id: null,
      status: 'DRAFT',
      visibility: 'PRIVATE',
    }, ['Epson', 'L3250', 'Printer', 'Cleaning', 'Wi-Fi'])
  }

  try {
    const url = await source.uploadImage(note.id, new File([photo], PHOTO, { type: 'image/jpeg' }))
    // Keep edits made in another tab while the image was uploading.
    const current = await source.getNote({ id: note.id })
    if (!current) throw new Error('Catatan sudah dihapus.')
    if (!current.content_markdown.includes(PENDING_PHOTO)) return current
    return await source.updateNote(current.id, {
      content_markdown: current.content_markdown.replace(PENDING_PHOTO, url),
    })
  } catch {
    throw new Error('Draft panduan sudah tersimpan, tetapi foto belum berhasil disisipkan. Periksa koneksi lalu klik tombol panduan Epson lagi untuk melanjutkan.')
  }
}
