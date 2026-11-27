/**
 * Guide packages: a ZIP with a versioned `manifest.json` and image assets.
 *
 *   manifest.json
 *   images/panel.jpeg
 *   README.txt            (optional, ignored)
 *
 * Nothing from a package is executed. HTML/JS files are ignored, Markdown is
 * rendered without raw HTML, and guide blocks are validated by `validateGuide`.
 * Images are re-uploaded through DevNotes storage and linked automatically.
 */
import type { DataSource } from '@/features/notes/dataSource'
import type { Category, Note, NoteType } from '@/types'
import { slugify } from '@/lib/markdown'
import {
  findGuideBlocks,
  isAllowedImageSrc,
  isPendingSrc,
  mapGuideImages,
  parseGuideJson,
  serializeGuide,
  validateGuide,
  withNewGuideId,
  type GuideData,
} from './schema'

export const PACKAGE_FORMAT = 'devnotes-guide-package'
export const PACKAGE_VERSION = 1
export const PENDING_PREFIX = 'devnotes-pending://'

export const PACKAGE_LIMITS = {
  zipBytes: 60 * 1024 * 1024,
  manifestBytes: 2 * 1024 * 1024,
  markdownChars: 400_000,
  assets: 60,
  assetBytes: 10 * 1024 * 1024,
}

const NOTE_TYPES: NoteType[] = ['SNIPPET', 'CHEATSHEET', 'TROUBLESHOOTING', 'GUIDE', 'ARTICLE']
const ASSET_PATH_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*){0,4}$/
const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
}
const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
}
/** `![alt](asset:images/a.png "title")` or `![alt](<asset:images/a.png>)` */
const MD_ASSET_RE = /\]\(\s*<?asset:([A-Za-z0-9][A-Za-z0-9._/-]*)>?/g
const MD_IMAGE_RE = /!\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^)\s]+)/g

export type BodySegment = { type: 'markdown'; text: string } | { type: 'guide'; guide: GuideData }

export interface ManifestAsset {
  path: string
  mime: string
  size: number
  sha256?: string
}

export interface PackageManifest {
  format: typeof PACKAGE_FORMAT
  version: typeof PACKAGE_VERSION
  generator?: string
  exportedAt?: string
  note: {
    title: string
    slug: string
    type: NoteType
    tags: string[]
    category?: string
    cover?: string | null
    body: BodySegment[]
  }
  assets: ManifestAsset[]
}

export interface PackagePreview {
  ok: boolean
  errors: string[]
  warnings: string[]
  manifest: PackageManifest | null
  /** Markdown for the note with `asset:` references (before upload). */
  markdown: string
  assets: Map<string, Blob>
  stats: { guides: number; markers: number; actions: number; steps: number; images: number }
}

/** Minimal JSZip surface we use, so tests can pass the real library. */
export interface ZipLike {
  files: Record<string, { name: string; dir: boolean; async(type: 'uint8array'): Promise<Uint8Array>; async(type: 'string'): Promise<string> }>
}
export interface ZipCtor {
  new (): {
    file(path: string, data: string | Blob | Uint8Array | ArrayBuffer): unknown
    generateAsync(options: { type: 'blob' | 'uint8array'; compression?: 'DEFLATE' | 'STORE' }): Promise<Blob | Uint8Array>
  }
  loadAsync(data: Blob | ArrayBuffer | Uint8Array): Promise<ZipLike>
}

async function loadJSZip(): Promise<ZipCtor> {
  const mod = await import('jszip')
  return mod.default as unknown as ZipCtor
}

// ─────────────────────────────────────────────────────────────
// Small helpers
// ─────────────────────────────────────────────────────────────
export function sniffImage(bytes: Uint8Array): string | null {
  const b = bytes
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif'
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to))
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (b.length >= 12 && ascii(4, 8) === 'ftyp' && /avi[fs]/.test(ascii(8, 12))) return 'image/avif'
  return null
}

async function sha256Hex(bytes: Uint8Array): Promise<string | null> {
  const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle
  if (!subtle) return null
  const hash = await subtle.digest('SHA-256', bytes as unknown as ArrayBuffer)
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
}

function assetRefsInMarkdown(text: string): string[] {
  const links = Array.from(text.matchAll(MD_ASSET_RE), (m) => m[1])
  // Guide fences written directly inside a Markdown segment.
  const inJson = Array.from(text.matchAll(/"asset:([A-Za-z0-9][A-Za-z0-9._/-]*)"/g), (m) => m[1])
  return [...links, ...inJson]
}

function replaceAssetRefs(text: string, map: (path: string) => string): string {
  return text.replace(MD_ASSET_RE, (_all, path: string) => `](<${map(path)}>`)
}

/** Splits note Markdown into plain-Markdown and guide segments. */
export function splitBody(markdown: string): BodySegment[] {
  const out: BodySegment[] = []
  let last = 0
  findGuideBlocks(markdown).forEach((block, i) => {
    const before = markdown.slice(last, block.start)
    if (before.trim()) out.push({ type: 'markdown', text: before.trim() })
    const parsed = parseGuideJson(block.json, { allowAsset: true })
    if (!parsed.ok) throw new Error(`Panduan interaktif ke-${i + 1} tidak valid: ${parsed.errors[0]}`)
    out.push({ type: 'guide', guide: parsed.data })
    last = block.end
  })
  const rest = markdown.slice(last)
  if (rest.trim()) out.push({ type: 'markdown', text: rest.trim() })
  return out
}

export function joinBody(body: BodySegment[]): string {
  return body.map((s) => (s.type === 'markdown' ? s.text.trim() : serializeGuide(s.guide))).join('\n\n') + '\n'
}

// ─────────────────────────────────────────────────────────────
// Reading + validation
// ─────────────────────────────────────────────────────────────
function emptyPreview(errors: string[], warnings: string[] = []): PackagePreview {
  return {
    ok: false,
    errors,
    warnings,
    manifest: null,
    markdown: '',
    assets: new Map(),
    stats: { guides: 0, markers: 0, actions: 0, steps: 0, images: 0 },
  }
}

/**
 * Opens a package and checks everything before anything is saved.
 * Errors block the import; warnings are shown but do not.
 */
export async function readGuidePackage(file: Blob | ArrayBuffer | Uint8Array, JSZip?: ZipCtor): Promise<PackagePreview> {
  const size = file instanceof Uint8Array ? file.byteLength : file instanceof ArrayBuffer ? file.byteLength : file.size
  if (size > PACKAGE_LIMITS.zipBytes) return emptyPreview([`Paket lebih besar dari ${PACKAGE_LIMITS.zipBytes / 1024 / 1024} MB.`])

  let zip: ZipLike
  try {
    zip = await (JSZip ?? (await loadJSZip())).loadAsync(file)
  } catch {
    return emptyPreview(['File bukan ZIP yang valid atau rusak.'])
  }

  const errors: string[] = []
  const warnings: string[] = []
  const entries = Object.values(zip.files).filter((f) => !f.dir)
  const byName = new Map(entries.map((f) => [f.name.replace(/^\.?\//, ''), f]))

  // Allow the whole package to sit inside one top-level folder.
  let root = ''
  if (!byName.has('manifest.json')) {
    const nested = [...byName.keys()].filter((n) => /^[^/]+\/manifest\.json$/.test(n))
    if (nested.length === 1) root = nested[0].slice(0, -'manifest.json'.length)
  }
  const manifestEntry = byName.get(`${root}manifest.json`)
  if (!manifestEntry) {
    const hasHtml = [...byName.keys()].some((n) => /\.html?$/i.test(n))
    return emptyPreview([
      'manifest.json tidak ditemukan. Paket panduan DevNotes harus berisi manifest.json di folder utama.' +
        (hasHtml ? ' File HTML tidak diimpor dan tidak dijalankan.' : ''),
    ])
  }

  const manifestBytes = await manifestEntry.async('uint8array')
  if (manifestBytes.byteLength > PACKAGE_LIMITS.manifestBytes) return emptyPreview(['manifest.json lebih besar dari 2 MB.'])
  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder().decode(manifestBytes).replace(/^﻿/, ''))
  } catch (e) {
    return emptyPreview([`manifest.json bukan JSON yang valid: ${e instanceof Error ? e.message : ''}`.trim()])
  }

  const m = raw as Record<string, unknown>
  if (!m || typeof m !== 'object' || m.format !== PACKAGE_FORMAT) {
    return emptyPreview([`manifest.json: "format" harus "${PACKAGE_FORMAT}".`])
  }
  if (m.version !== PACKAGE_VERSION) {
    return emptyPreview([
      `manifest.json: versi paket ${JSON.stringify(m.version)} tidak didukung. Versi yang didukung: ${PACKAGE_VERSION}.`,
    ])
  }

  // ── Note fields
  const n = (m.note ?? {}) as Record<string, unknown>
  if (!m.note || typeof m.note !== 'object') errors.push('manifest.json: bagian "note" wajib ada.')
  const title = typeof n.title === 'string' ? n.title.trim().slice(0, 200) : ''
  if (!title) errors.push('note.title: judul catatan wajib diisi.')
  const slug = slugify(typeof n.slug === 'string' && n.slug.trim() ? n.slug : title)
  const typeRaw = typeof n.type === 'string' ? n.type.toUpperCase() : 'GUIDE'
  const type: NoteType = NOTE_TYPES.includes(typeRaw as NoteType) ? (typeRaw as NoteType) : 'GUIDE'
  if (typeRaw !== type) warnings.push(`note.type "${String(n.type)}" tidak dikenal; memakai GUIDE.`)
  const tags = Array.isArray(n.tags) ? n.tags.filter((t): t is string => typeof t === 'string').slice(0, 20) : []
  const category = typeof n.category === 'string' && n.category.trim() ? n.category.trim().slice(0, 60) : undefined
  let cover: string | null = null
  if (typeof n.cover === 'string' && n.cover) {
    if (isAllowedImageSrc(n.cover, { allowAsset: true })) cover = n.cover
    else errors.push('note.cover: alamat cover tidak diizinkan.')
  }

  // ── Body segments
  const body: BodySegment[] = []
  if (!Array.isArray(n.body) || !n.body.length) errors.push('note.body: isi catatan wajib berupa daftar segmen.')
  let markdownChars = 0
  ;(Array.isArray(n.body) ? n.body : []).forEach((seg: unknown, i: number) => {
    const s = seg as Record<string, unknown>
    const path = `note.body[${i}]`
    if (s?.type === 'markdown') {
      if (typeof s.text !== 'string') return errors.push(`${path}.text: harus berupa teks.`)
      markdownChars += s.text.length
      if (/<\s*(script|iframe|object|embed|style|link|meta)\b/i.test(s.text) || /\bon[a-z]+\s*=/i.test(s.text.replace(/`[^`]*`/g, ''))) {
        warnings.push(`${path}: berisi HTML/script. HTML mentah tidak pernah ditampilkan atau dijalankan.`)
      }
      const nested = findGuideBlocks(s.text)
      nested.forEach((block, j) => {
        const parsed = parseGuideJson(block.json, { allowAsset: true })
        if (!parsed.ok) parsed.errors.forEach((e) => errors.push(`${path} panduan ${j + 1} → ${e}`))
      })
      body.push({ type: 'markdown', text: s.text.replace(/\r\n/g, '\n') })
    } else if (s?.type === 'guide') {
      const result = validateGuide(s.guide, { allowAsset: true })
      result.warnings.forEach((w) => warnings.push(`${path}: ${w}`))
      if (!result.ok) result.errors.forEach((e) => errors.push(`${path} → ${e}`))
      else body.push({ type: 'guide', guide: withNewGuideId(result.data) })
    } else errors.push(`${path}.type: harus "markdown" atau "guide".`)
  })
  if (markdownChars > PACKAGE_LIMITS.markdownChars) errors.push('Isi Markdown terlalu panjang (maks. 400.000 karakter).')

  // ── Assets
  const listed = new Map<string, ManifestAsset>()
  const assetList = Array.isArray(m.assets) ? m.assets : []
  if (m.assets !== undefined && !Array.isArray(m.assets)) errors.push('manifest.json: "assets" harus berupa daftar.')
  if (assetList.length > PACKAGE_LIMITS.assets) errors.push(`Maksimal ${PACKAGE_LIMITS.assets} gambar per paket.`)
  for (const [i, a] of assetList.slice(0, PACKAGE_LIMITS.assets).entries()) {
    const asset = a as Record<string, unknown>
    const path = typeof asset?.path === 'string' ? asset.path : ''
    if (!ASSET_PATH_RE.test(path) || path.includes('..')) {
      errors.push(`assets[${i}].path: "${path}" bukan path aset yang aman (contoh: images/foto.jpg).`)
      continue
    }
    const ext = path.split('.').pop()?.toLowerCase() ?? ''
    const mime = typeof asset.mime === 'string' ? asset.mime : EXT_MIME[ext]
    if (!EXT_MIME[ext] || EXT_MIME[ext] !== (mime === 'image/jpg' ? 'image/jpeg' : mime)) {
      errors.push(`assets[${i}] (${path}): hanya gambar PNG, JPG, GIF, WEBP atau AVIF yang didukung.`)
      continue
    }
    listed.set(path, {
      path,
      mime: EXT_MIME[ext],
      size: typeof asset.size === 'number' ? asset.size : 0,
      sha256: typeof asset.sha256 === 'string' ? asset.sha256.toLowerCase() : undefined,
    })
  }

  // Every reference must point to a listed asset.
  const referenced = new Set<string>()
  const addRef = (src: string | null | undefined, where: string) => {
    if (!src?.startsWith('asset:')) return
    const path = src.slice('asset:'.length)
    referenced.add(path)
    if (!listed.has(path)) errors.push(`${where}: aset "${path}" tidak tercantum di manifest.assets.`)
  }
  addRef(cover, 'note.cover')
  body.forEach((seg, i) => {
    if (seg.type === 'markdown') assetRefsInMarkdown(seg.text).forEach((p) => addRef(`asset:${p}`, `note.body[${i}]`))
    else {
      addRef(seg.guide.image?.src, `note.body[${i}].image`)
      seg.guide.actions.forEach((a) => a.steps.forEach((s) => addRef(s.image?.src, `note.body[${i}] langkah "${s.title}"`)))
    }
  })

  const assets = new Map<string, Blob>()
  for (const [path, info] of listed) {
    const entry = byName.get(root + path)
    if (!entry) {
      errors.push(`Aset hilang: "${path}" tercantum di manifest tetapi tidak ada di dalam ZIP.`)
      continue
    }
    const bytes = await entry.async('uint8array')
    if (bytes.byteLength > PACKAGE_LIMITS.assetBytes) {
      errors.push(`${path}: gambar lebih besar dari 10 MB.`)
      continue
    }
    const sniffed = sniffImage(bytes)
    if (!sniffed) {
      errors.push(`${path}: isi file bukan gambar yang dikenali.`)
      continue
    }
    if (sniffed !== info.mime) warnings.push(`${path}: isi file adalah ${sniffed}, bukan ${info.mime}; memakai jenis sebenarnya.`)
    if (info.size && info.size !== bytes.byteLength) warnings.push(`${path}: ukuran berbeda dari manifest (${bytes.byteLength} vs ${info.size} byte).`)
    if (info.sha256) {
      const hash = await sha256Hex(bytes)
      if (hash && hash !== info.sha256) errors.push(`${path}: checksum SHA-256 tidak cocok; file mungkin rusak atau diubah.`)
    }
    if (!referenced.has(path)) warnings.push(`${path}: tidak dipakai di catatan dan akan dilewati.`)
    else assets.set(path, new Blob([bytes as unknown as ArrayBuffer], { type: sniffed }))
  }

  const known = new Set([`${root}manifest.json`, ...[...listed.keys()].map((p) => root + p)])
  const ignored = [...byName.keys()].filter((name) => !known.has(name) && !/(^|\/)(readme|baca-dulu)[^/]*\.(txt|md)$/i.test(name))
  if (ignored.length) {
    const sample = ignored.slice(0, 4).join(', ') + (ignored.length > 4 ? `, +${ignored.length - 4} lainnya` : '')
    warnings.push(`File lain diabaikan dan tidak dijalankan: ${sample}.`)
  }

  const guides = body.filter((s): s is Extract<BodySegment, { type: 'guide' }> => s.type === 'guide').map((s) => s.guide)
  const stats = {
    guides: guides.length,
    markers: guides.reduce((t, g) => t + g.markers.length, 0),
    actions: guides.reduce((t, g) => t + g.actions.length, 0),
    steps: guides.reduce((t, g) => t + g.actions.reduce((u, a) => u + a.steps.length, 0), 0),
    images: assets.size,
  }
  if (!guides.length) warnings.push('Paket tidak berisi panduan interaktif; hanya teks Markdown yang akan diimpor.')

  const markdown = joinBody(body)
  // Supabase rejects notes over 500.000 characters (migration 0003).
  if (markdown.length > 490_000) errors.push(`Isi catatan terlalu besar (${markdown.length.toLocaleString('id-ID')} karakter; maks. 490.000).`)

  const manifest: PackageManifest = {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    generator: typeof m.generator === 'string' ? m.generator : undefined,
    exportedAt: typeof m.exportedAt === 'string' ? m.exportedAt : undefined,
    note: { title, slug, type, tags, category, cover, body },
    assets: [...listed.values()],
  }
  return { ok: errors.length === 0, errors, warnings, manifest, markdown, assets, stats }
}

/** Swaps `asset:` references for other URLs (blob: for previews, pending markers for import). */
export function resolveAssets(markdown: string, map: (path: string) => string): string {
  let out = ''
  let last = 0
  for (const block of findGuideBlocks(markdown)) {
    out += replaceAssetRefs(markdown.slice(last, block.start), map)
    const parsed = parseGuideJson(block.json, { allowAsset: true, allowBlob: true })
    out += parsed.ok
      ? serializeGuide(mapGuideImages(parsed.data, (src) => (src.startsWith('asset:') ? map(src.slice(6)) : src)))
      : markdown.slice(block.start, block.end)
    last = block.end
  }
  return out + replaceAssetRefs(markdown.slice(last), map)
}

// ─────────────────────────────────────────────────────────────
// Import
// ─────────────────────────────────────────────────────────────
export interface ImportOptions {
  /** Create a second note even when one with the same slug exists. */
  asCopy?: boolean
  categories?: Category[]
  onProgress?: (message: string) => void
}

export type ImportOutcome =
  | { status: 'imported'; note: Note; resumed: boolean }
  | { status: 'exists'; note: Note }

function pendingPaths(markdown: string): string[] {
  return Array.from(new Set(Array.from(markdown.matchAll(/devnotes-pending:\/\/([A-Za-z0-9._/-]+)/g), (m) => m[1])))
}

async function freeSlug(source: DataSource, base: string): Promise<string> {
  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`
    if (!(await source.getNote({ slug: candidate }))) return candidate
  }
  return `${base}-${Date.now().toString(36)}`
}

/**
 * Saves a validated package as a private draft, then uploads each image and
 * links it. Safe to retry: a draft that still has pending images is resumed
 * instead of being created again, and finished notes are never duplicated
 * unless `asCopy` is set.
 */
export async function importGuidePackage(
  preview: PackagePreview,
  source: DataSource,
  options: ImportOptions = {},
): Promise<ImportOutcome> {
  if (!preview.ok || !preview.manifest) throw new Error('Paket belum lolos validasi.')
  if (!(await source.getUser())) throw new Error('Masuk sebagai owner untuk mengimpor paket.')
  const { note: meta } = preview.manifest
  const progress = options.onProgress ?? (() => {})

  let note = await source.getNote({ slug: meta.slug })
  let resumed = false
  if (note && !options.asCopy) {
    const pending = pendingPaths(note.content_markdown + ' ' + (note.cover_image ?? ''))
    if (!pending.length) return { status: 'exists', note }
    resumed = true
  } else {
    let categoryId: string | null = null
    if (meta.category) {
      const existing = options.categories?.find((c) => c.name.toLowerCase() === meta.category!.toLowerCase())
      try {
        categoryId = (existing ?? (await source.createCategory({ name: meta.category }))).id
      } catch {
        categoryId = null // A category problem should not block the guide itself.
      }
    }
    progress('Menyimpan draft…')
    const pendingUrl = (path: string) => `${PENDING_PREFIX}${path}`
    const content = resolveAssets(preview.markdown, pendingUrl)
    note = await source.createNote(
      {
        title: meta.title,
        slug: note ? await freeSlug(source, meta.slug) : meta.slug,
        content_markdown: content,
        note_type: meta.type,
        category_id: categoryId,
        status: 'DRAFT',
        visibility: 'PRIVATE',
        cover_image: meta.cover?.startsWith('asset:') ? pendingUrl(meta.cover.slice(6)) : (meta.cover ?? null),
      },
      meta.tags,
    )
  }

  const paths = pendingPaths(note.content_markdown + ' ' + (note.cover_image ?? ''))
  let done = 0
  for (const path of paths) {
    const blob = preview.assets.get(path)
    if (!blob) {
      throw new Error(`Draft sudah tersimpan, tetapi aset "${path}" tidak ada di paket ini. Impor paket yang sama untuk melanjutkan.`)
    }
    progress(`Mengunggah gambar ${++done} dari ${paths.length}…`)
    const name = path.split('/').pop() || 'gambar'
    let url: string
    try {
      url = await source.uploadImage(note.id, new File([blob], name, { type: blob.type }))
    } catch (e) {
      throw new Error(
        `Draft sudah tersimpan, tetapi unggahan "${name}" gagal (${e instanceof Error ? e.message : 'koneksi'}). ` +
          'Klik Coba lagi untuk melanjutkan tanpa membuat catatan baru.',
      )
    }
    // Re-read so edits made elsewhere while uploading are kept.
    const current = await source.getNote({ id: note.id })
    if (!current) throw new Error('Catatan sudah dihapus saat impor berlangsung.')
    const marker = `${PENDING_PREFIX}${path}`
    const patch: { content_markdown?: string; cover_image?: string } = {}
    if (current.content_markdown.includes(marker)) patch.content_markdown = current.content_markdown.split(marker).join(url)
    if (current.cover_image === marker) patch.cover_image = url
    note = Object.keys(patch).length ? await source.updateNote(current.id, patch) : current
  }
  progress('Selesai')
  return { status: 'imported', note, resumed }
}

// ─────────────────────────────────────────────────────────────
// Export
// ─────────────────────────────────────────────────────────────
export interface ExportDeps {
  /** Loads an image by URL (http(s), relative or local-image://). */
  loadImage: (src: string) => Promise<Blob>
  JSZip?: ZipCtor
  category?: string | null
}

export interface ExportResult {
  blob: Blob | Uint8Array
  fileName: string
  manifest: PackageManifest
  warnings: string[]
}

function safeName(src: string, index: number, mime: string) {
  const last = decodeURIComponent(src.split(/[?#]/)[0].split('/').pop() ?? '')
  const base = last.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return `images/${String(index).padStart(2, '0')}-${base || 'gambar'}.${MIME_EXT[mime] ?? 'img'}`
}

/** Builds a portable ZIP for one note (text, guides, marker positions, actions, steps and images). */
export async function exportGuidePackage(note: Note, deps: ExportDeps): Promise<ExportResult> {
  const warnings: string[] = []
  const body = splitBody(note.content_markdown)

  // Collect every image used by the note.
  const sources = new Set<string>()
  if (note.cover_image) sources.add(note.cover_image)
  for (const seg of body) {
    if (seg.type === 'markdown') {
      for (const m of seg.text.matchAll(MD_IMAGE_RE)) sources.add(m[1].replace(/^<|>$/g, ''))
    } else {
      if (seg.guide.image) sources.add(seg.guide.image.src)
      seg.guide.actions.forEach((a) => a.steps.forEach((s) => s.image && sources.add(s.image.src)))
    }
  }

  const JSZip = deps.JSZip ?? (await loadJSZip())
  const zip = new JSZip()
  const assets: ManifestAsset[] = []
  const map = new Map<string, string>()
  let index = 1
  for (const src of sources) {
    if (!src || isPendingSrc(src) || src.startsWith('asset:')) continue
    try {
      const blob = await deps.loadImage(src)
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const mime = sniffImage(bytes)
      if (!mime) throw new Error('bukan gambar')
      if (bytes.byteLength > PACKAGE_LIMITS.assetBytes) throw new Error('lebih dari 10 MB')
      const path = safeName(src, index++, mime)
      zip.file(path, bytes)
      assets.push({ path, mime, size: bytes.byteLength, sha256: (await sha256Hex(bytes)) ?? undefined })
      map.set(src, `asset:${path}`)
    } catch (e) {
      const keep = /^https?:\/\//.test(src)
      warnings.push(
        `Gambar ${src.slice(0, 80)} tidak bisa dimasukkan ke paket (${e instanceof Error ? e.message : 'gagal dimuat'})` +
          (keep ? '; alamat aslinya dipertahankan.' : '; gambar ini tidak ikut terbawa.'),
      )
    }
  }

  const swap = (src: string) => map.get(src) ?? src
  const exportedBody: BodySegment[] = body.map((seg) =>
    seg.type === 'markdown'
      ? { type: 'markdown', text: seg.text.replace(MD_IMAGE_RE, (all, raw: string) => {
          const src = raw.replace(/^<|>$/g, '')
          return map.has(src) ? all.replace(raw, `<${map.get(src)}>`) : all
        }) }
      : { type: 'guide', guide: mapGuideImages(seg.guide, swap) },
  )

  const manifest: PackageManifest = {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    generator: 'DevNotes',
    exportedAt: new Date().toISOString(),
    note: {
      title: note.title,
      slug: note.slug,
      type: note.note_type,
      tags: note.tags,
      category: deps.category ?? undefined,
      cover: note.cover_image ? swap(note.cover_image) : null,
      body: exportedBody,
    },
    assets,
  }
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))
  zip.file(
    'README.txt',
    [
      'Paket panduan DevNotes',
      '',
      'Impor: login sebagai owner, buka Settings > Paket panduan interaktif > Pilih paket (.zip).',
      'Periksa preview dan hasil validasi, lalu klik Impor. Gambar diunggah otomatis ke penyimpanan DevNotes.',
      'Catatan disimpan sebagai draft privat. Tidak ada HTML atau JavaScript yang dijalankan dari paket ini.',
      '',
      `Format: ${PACKAGE_FORMAT} v${PACKAGE_VERSION}`,
    ].join('\r\n'),
  )
  const blob = await zip.generateAsync({ type: typeof Blob === 'undefined' ? 'uint8array' : 'blob', compression: 'DEFLATE' })
  return { blob, fileName: `${note.slug}.devnotes-guide.zip`, manifest, warnings }
}
