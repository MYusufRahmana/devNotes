/**
 * Interactive guide blocks.
 *
 * A guide is plain, validated JSON stored inside the note's Markdown as a fenced
 * code block:
 *
 *   ```devnotes-guide
 *   { "version": 1, "id": "…", "image": {…}, "markers": […], "actions": […] }
 *   ```
 *
 * Nothing in a guide is ever executed. The reader renders it with React
 * components after `validateGuide` has checked every field, so imported data
 * cannot inject HTML or scripts. Old notes are untouched: without such a fence
 * a note renders exactly as before, and the block lives in `content_markdown`,
 * so owner-only writes, Private/Public, Draft/Published and RLS apply as-is.
 *
 * This module has no imports so it can be unit-tested directly in Node.
 */

export const GUIDE_LANG = 'devnotes-guide'
export const GUIDE_VERSION = 1

export const LIMITS = {
  markers: 60,
  actions: 30,
  steps: 60,
  sources: 12,
  markerIds: 60,
  shortText: 120,
  longText: 4000,
  url: 2048,
  id: 64,
} as const

/** A rectangle in percent of the full image (0–100). */
export interface GuideRect {
  x: number
  y: number
  w: number
  h: number
}

export interface GuideImage {
  src: string
  alt: string
  /** Natural size in pixels; used to reserve space and to crop without layout jumps. */
  width?: number
  height?: number
  /** Optional visible area. The original photo is never modified. */
  crop?: GuideRect
}

export interface GuideMarker {
  id: string
  label: string
  description: string
  /** Centre of the marker in percent of the full image (0–100). */
  x: number
  y: number
  /** Diameter of the highlight ring in percent of the image width (2–40). */
  size: number
}

export interface GuideLink {
  label: string
  url: string
}

export interface GuideStep {
  id: string
  title: string
  /** Short Markdown (bold, italic, code, links, lists). Raw HTML is never rendered. */
  body: string
  /** Important note shown as a callout. */
  note: string
  image: GuideImage | null
  /** Extra markers to highlight while this step is shown (on top of the action's markers). */
  markerIds: string[]
}

export interface GuideAction {
  id: string
  label: string
  /** One-line instruction shown as soon as the action is picked. */
  summary: string
  markerIds: string[]
  steps: GuideStep[]
  note: string
  sources: GuideLink[]
}

export interface GuideData {
  version: typeof GUIDE_VERSION
  id: string
  title: string
  intro: string
  image: GuideImage | null
  markers: GuideMarker[]
  actions: GuideAction[]
}

export interface ImageSrcOptions {
  /** `asset:images/x.jpg` references inside an import package. */
  allowAsset?: boolean
  /** `blob:` URLs used only for in-browser previews. */
  allowBlob?: boolean
}

export type GuideValidation =
  | { ok: true; data: GuideData; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] }

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
export function newId(prefix = 'g'): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  const raw = c?.randomUUID ? c.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Date.now().toString(36)
  return `${prefix}-${raw.slice(0, 12)}`
}

export function emptyGuide(): GuideData {
  return { version: GUIDE_VERSION, id: newId('guide'), title: '', intro: '', image: null, markers: [], actions: [] }
}

export function emptyStep(): GuideStep {
  return { id: newId('s'), title: '', body: '', note: '', image: null, markerIds: [] }
}

export function emptyAction(label = ''): GuideAction {
  return { id: newId('a'), label, summary: '', markerIds: [], steps: [], note: '', sources: [] }
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const ASSET_RE = /^asset:[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/

/** Only image sources that can never run code are accepted. */
export function isAllowedImageSrc(src: string, options: ImageSrcOptions = {}): boolean {
  if (typeof src !== 'string' || !src || src.length > LIMITS.url) return false
  if (/[\s<>"'`\\]/.test(src)) return false
  if (/^https?:\/\/[^/]/i.test(src)) return true
  if (/^local-image:\/\/[A-Za-z0-9_-]+$/.test(src)) return true
  if (/^devnotes-pending:\/\/[A-Za-z0-9._/-]+$/.test(src)) return true
  if (/^\/(?!\/)[A-Za-z0-9._~%/-]*$/.test(src) && !src.includes('..')) return true
  if (options.allowAsset && ASSET_RE.test(src) && !src.includes('..')) return true
  if (options.allowBlob && /^blob:https?:\/\//i.test(src)) return true
  return false
}

export function isSafeLink(url: string): boolean {
  return typeof url === 'string' && url.length <= LIMITS.url && /^https?:\/\/[^\s/]+[^\s]*$/i.test(url)
}

export function isPendingSrc(src: string | undefined | null) {
  return Boolean(src && src.startsWith('devnotes-pending://'))
}

// ─────────────────────────────────────────────────────────────
// Validation
// ─────────────────────────────────────────────────────────────
class Checker {
  errors: string[] = []
  warnings: string[] = []
  constructor(readonly options: ImageSrcOptions) {}

  error(path: string, message: string) {
    if (this.errors.length < 50) this.errors.push(`${path}: ${message}`)
  }

  obj(v: unknown, path: string): Record<string, unknown> | null {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
    this.error(path, 'harus berupa objek')
    return null
  }

  arr(v: unknown, path: string, max: number): unknown[] {
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) {
      this.error(path, 'harus berupa daftar (array)')
      return []
    }
    if (v.length > max) this.error(path, `maksimal ${max} item (ada ${v.length})`)
    return v.slice(0, max)
  }

  str(v: unknown, path: string, max: number, required = false): string {
    if (v === undefined || v === null) {
      if (required) this.error(path, 'wajib diisi')
      return ''
    }
    if (typeof v !== 'string') {
      this.error(path, 'harus berupa teks')
      return ''
    }
    const s = v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
    if (required && !s) this.error(path, 'wajib diisi')
    if (s.length > max) this.error(path, `maksimal ${max} karakter (ada ${s.length})`)
    return s.slice(0, max)
  }

  num(v: unknown, path: string, min: number, max: number): number {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      this.error(path, 'harus berupa angka')
      return min
    }
    if (v < min || v > max) this.error(path, `harus di antara ${min} dan ${max} (nilai ${v})`)
    return Math.round(Math.min(max, Math.max(min, v)) * 100) / 100
  }

  id(v: unknown, path: string, seen: Set<string>): string {
    if (typeof v !== 'string' || !ID_RE.test(v)) {
      this.error(path, 'ID hanya boleh huruf, angka, "-" atau "_" (maks. 64)')
      return ''
    }
    if (seen.has(v)) this.error(path, `ID "${v}" dipakai lebih dari sekali`)
    seen.add(v)
    return v
  }

  image(v: unknown, path: string): GuideImage | null {
    if (v === undefined || v === null) return null
    const o = this.obj(v, path)
    if (!o) return null
    const src = typeof o.src === 'string' ? o.src.trim() : ''
    if (!src) this.error(`${path}.src`, 'alamat gambar wajib diisi')
    else if (!isAllowedImageSrc(src, this.options)) {
      this.error(
        `${path}.src`,
        /^[a-z]:[\\/]/i.test(src) || src.startsWith('file:')
          ? 'alamat file lokal (mis. D:/…) tidak bisa dibuka pengunjung; masukkan gambar ke paket atau unggah lewat editor'
          : 'alamat gambar tidak diizinkan (gunakan https://, gambar unggahan DevNotes, atau aset paket)',
      )
    }
    const image: GuideImage = { src, alt: this.str(o.alt, `${path}.alt`, LIMITS.shortText * 2) }
    if (o.width !== undefined) image.width = Math.round(this.num(o.width, `${path}.width`, 1, 20000))
    if (o.height !== undefined) image.height = Math.round(this.num(o.height, `${path}.height`, 1, 20000))
    if (o.crop !== undefined && o.crop !== null) {
      const c = this.obj(o.crop, `${path}.crop`)
      if (c) {
        const crop = {
          x: this.num(c.x, `${path}.crop.x`, 0, 100),
          y: this.num(c.y, `${path}.crop.y`, 0, 100),
          w: this.num(c.w, `${path}.crop.w`, 1, 100),
          h: this.num(c.h, `${path}.crop.h`, 1, 100),
        }
        if (crop.x + crop.w > 100.01 || crop.y + crop.h > 100.01) this.error(`${path}.crop`, 'area potong keluar dari gambar')
        else if (!(crop.x === 0 && crop.y === 0 && crop.w === 100 && crop.h === 100)) image.crop = crop
      }
    }
    return image
  }

  refs(v: unknown, path: string, markers: Set<string>): string[] {
    const list = this.arr(v, path, LIMITS.markerIds)
    const out: string[] = []
    list.forEach((ref, i) => {
      if (typeof ref !== 'string' || !markers.has(ref)) {
        this.error(`${path}[${i}]`, `penanda "${String(ref)}" tidak ditemukan`)
      } else if (!out.includes(ref)) out.push(ref)
    })
    return out
  }
}

/**
 * Validates untrusted guide JSON (from a note, an import package or the editor)
 * and returns a normalised copy. Unknown fields are dropped.
 */
export function validateGuide(input: unknown, options: ImageSrcOptions = {}): GuideValidation {
  const c = new Checker(options)
  const root = c.obj(input, 'panduan')
  if (!root) return { ok: false, errors: c.errors, warnings: c.warnings }

  if (root.version !== GUIDE_VERSION) {
    c.error('version', `versi ${JSON.stringify(root.version)} tidak didukung (gunakan ${GUIDE_VERSION})`)
    return { ok: false, errors: c.errors, warnings: c.warnings }
  }

  const ids = new Set<string>()
  const data: GuideData = {
    version: GUIDE_VERSION,
    id: c.id(root.id, 'id', ids),
    title: c.str(root.title, 'title', LIMITS.shortText * 2),
    intro: c.str(root.intro, 'intro', LIMITS.longText),
    image: c.image(root.image, 'image'),
    markers: [],
    actions: [],
  }

  const markerIds = new Set<string>()
  c.arr(root.markers, 'markers', LIMITS.markers).forEach((raw, i) => {
    const path = `markers[${i}]`
    const m = c.obj(raw, path)
    if (!m) return
    const marker: GuideMarker = {
      id: c.id(m.id, `${path}.id`, ids),
      label: c.str(m.label, `${path}.label`, LIMITS.shortText, true),
      description: c.str(m.description, `${path}.description`, LIMITS.longText),
      x: c.num(m.x, `${path}.x`, 0, 100),
      y: c.num(m.y, `${path}.y`, 0, 100),
      size: m.size === undefined ? 9 : c.num(m.size, `${path}.size`, 2, 40),
    }
    markerIds.add(marker.id)
    data.markers.push(marker)
  })
  if (data.markers.length && !data.image) c.error('image', 'penanda membutuhkan foto')

  c.arr(root.actions, 'actions', LIMITS.actions).forEach((raw, i) => {
    const path = `actions[${i}]`
    const a = c.obj(raw, path)
    if (!a) return
    const action: GuideAction = {
      id: c.id(a.id, `${path}.id`, ids),
      label: c.str(a.label, `${path}.label`, 60, true),
      summary: c.str(a.summary, `${path}.summary`, LIMITS.longText),
      markerIds: c.refs(a.markerIds, `${path}.markerIds`, markerIds),
      steps: [],
      note: c.str(a.note, `${path}.note`, LIMITS.longText),
      sources: [],
    }
    c.arr(a.steps, `${path}.steps`, LIMITS.steps).forEach((rawStep, j) => {
      const sp = `${path}.steps[${j}]`
      const s = c.obj(rawStep, sp)
      if (!s) return
      action.steps.push({
        id: c.id(s.id, `${sp}.id`, ids),
        title: c.str(s.title, `${sp}.title`, LIMITS.shortText * 2, true),
        body: c.str(s.body, `${sp}.body`, LIMITS.longText),
        note: c.str(s.note, `${sp}.note`, LIMITS.longText),
        image: c.image(s.image, `${sp}.image`),
        markerIds: c.refs(s.markerIds, `${sp}.markerIds`, markerIds),
      })
    })
    c.arr(a.sources, `${path}.sources`, LIMITS.sources).forEach((rawLink, j) => {
      const lp = `${path}.sources[${j}]`
      const l = c.obj(rawLink, lp)
      if (!l) return
      const url = typeof l.url === 'string' ? l.url.trim() : ''
      if (!isSafeLink(url)) c.error(`${lp}.url`, 'tautan harus diawali http:// atau https://')
      action.sources.push({ label: c.str(l.label, `${lp}.label`, LIMITS.shortText) || url, url })
    })
    if (!action.summary && !action.steps.length) c.warnings.push(`Tindakan "${action.label}" belum memiliki instruksi atau langkah.`)
    data.actions.push(action)
  })

  if (!data.image && !data.actions.length) c.warnings.push('Panduan belum memiliki foto atau tindakan.')

  return c.errors.length ? { ok: false, errors: c.errors, warnings: c.warnings } : { ok: true, data, warnings: c.warnings }
}

// ─────────────────────────────────────────────────────────────
// Markdown fences
// ─────────────────────────────────────────────────────────────
/** JSON inside a fence; backticks are escaped so the fence can never be closed early. */
export function serializeGuide(data: GuideData): string {
  const json = JSON.stringify(data, null, 2).replace(/`/g, '\\u0060')
  return '```' + GUIDE_LANG + '\n' + json + '\n```'
}

export function parseGuideJson(text: string, options: ImageSrcOptions = {}): GuideValidation {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return { ok: false, errors: [`JSON tidak valid: ${e instanceof Error ? e.message : 'format salah'}`], warnings: [] }
  }
  return validateGuide(parsed, options)
}

export interface GuideFence {
  /** Offset of the opening fence. */
  start: number
  /** Offset just after the closing fence line (exclusive, without trailing newline). */
  end: number
  json: string
}

/** Finds every ```devnotes-guide block, skipping look-alikes nested inside other fences. */
export function findGuideBlocks(markdown: string): GuideFence[] {
  const out: GuideFence[] = []
  const text = markdown
  let pos = 0
  let open: { char: string; len: number; start: number; bodyStart: number; guide: boolean } | null = null

  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos)
    const lineEnd = nl === -1 ? text.length : nl
    const line = text.slice(pos, lineEnd).replace(/\r$/, '')

    if (!open) {
      const m = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/.exec(line)
      if (m) open = { char: m[1][0], len: m[1].length, start: pos, bodyStart: nl === -1 ? lineEnd : nl + 1, guide: m[2] === GUIDE_LANG }
    } else {
      const m = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)
      if (m && m[1][0] === open.char && m[1].length >= open.len) {
        if (open.guide) out.push({ start: open.start, end: lineEnd, json: text.slice(open.bodyStart, pos).replace(/\n$/, '') })
        open = null
      }
    }
    if (nl === -1) break
    pos = nl + 1
  }
  return out
}

/** Every image source referenced by a guide (main photo + step images). */
export function guideImageSources(data: GuideData): string[] {
  const out: string[] = []
  if (data.image?.src) out.push(data.image.src)
  for (const a of data.actions) for (const s of a.steps) if (s.image?.src) out.push(s.image.src)
  return out
}

/** Returns a copy with every image `src` passed through `map`. */
export function mapGuideImages(data: GuideData, map: (src: string) => string): GuideData {
  const img = (i: GuideImage | null) => (i ? { ...i, src: map(i.src) } : null)
  return {
    ...data,
    image: img(data.image),
    actions: data.actions.map((a) => ({ ...a, steps: a.steps.map((s) => ({ ...s, image: img(s.image) })) })),
  }
}

/** Fresh IDs for a pasted/imported copy so reader progress does not mix between notes. */
export function withNewGuideId(data: GuideData): GuideData {
  return { ...data, id: newId('guide') }
}

/** Plain text of a guide, used for reading time and search excerpts. */
export function guidePlainText(data: GuideData): string {
  return [
    data.title,
    data.intro,
    ...data.markers.map((m) => `${m.label} ${m.description}`),
    ...data.actions.flatMap((a) => [a.label, a.summary, a.note, ...a.steps.map((s) => `${s.title} ${s.body} ${s.note}`)]),
  ]
    .filter(Boolean)
    .join(' ')
}

/** Replaces guide fences with their readable text (for word counts). */
export function markdownWithoutGuideJson(markdown: string): string {
  const blocks = findGuideBlocks(markdown)
  if (!blocks.length) return markdown
  let out = ''
  let last = 0
  for (const b of blocks) {
    out += markdown.slice(last, b.start)
    const parsed = parseGuideJson(b.json, { allowAsset: true, allowBlob: true })
    out += parsed.ok ? guidePlainText(parsed.data) : ''
    last = b.end
  }
  return out + markdown.slice(last)
}
