import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Crop,
  Eye,
  ImagePlus,
  Link2,
  ListChecks,
  MapPin,
  PenLine,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  emptyAction,
  emptyStep,
  isAllowedImageSrc,
  newId,
  validateGuide,
  type GuideAction,
  type GuideData,
  type GuideImage,
  type GuideMarker,
  type GuideStep,
} from '@/features/guides/schema'
import { IMAGE_TYPES, validateImage } from '@/lib/uploads'
import { Button } from '@/components/ui/Button'
import { cn, errorMessage } from '@/lib/utils'
import { GuideStage } from './GuideStage'
import { InteractiveGuide } from './InteractiveGuide'

type PasteTarget = { kind: 'main' } | { kind: 'step'; action: string; step: string }

function readImageSize(file: File): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight })
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      resolve(null)
      URL.revokeObjectURL(url)
    }
    img.src = url
  })
}

const input =
  'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13.5px] text-fg outline-none placeholder:text-fg-faint focus:border-accent focus:ring-2 focus:ring-accent-soft'
const label = 'mb-1 block text-[12px] font-medium text-fg-muted'

/**
 * Visual editor for one interactive guide: photo, markers, actions and steps.
 * Produces validated JSON; the user never edits code.
 */
export function GuideEditorDialog({
  open,
  initial,
  onSave,
  onClose,
  onUpload,
}: {
  open: boolean
  initial: GuideData
  onSave: (data: GuideData) => void
  onClose: () => void
  onUpload: (file: File) => Promise<string>
}) {
  const titleId = useId()
  const [guide, setGuide] = useState<GuideData>(initial)
  const [errors, setErrors] = useState<string[]>([])
  const [uploading, setUploading] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [pasteTarget, setPasteTarget] = useState<PasteTarget>({ kind: 'main' })
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const [confirmClose, setConfirmClose] = useState(false)
  const [urlDraft, setUrlDraft] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const fileTarget = useRef<PasteTarget>({ kind: 'main' })
  const initialJson = useRef(JSON.stringify(initial))
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setGuide(initial)
    initialJson.current = JSON.stringify(initial)
    setErrors([])
    setUploadError(null)
    setConfirmClose(false)
    setTab('edit')
  }, [open, initial])

  const dirty = JSON.stringify(guide) !== initialJson.current

  function requestClose() {
    if (dirty) setConfirmClose(true)
    else onClose()
  }

  useEffect(() => {
    if (!open) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        if (dirty) setConfirmClose(true)
        else onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus())
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open, dirty, onClose])

  // ── Updates ──────────────────────────────────────────────
  const patch = (p: Partial<GuideData>) => setGuide((g) => ({ ...g, ...p }))
  const patchImage = (p: Partial<GuideImage>) => setGuide((g) => (g.image ? { ...g, image: { ...g.image, ...p } } : g))
  const patchMarker = (id: string, p: Partial<GuideMarker>) =>
    setGuide((g) => ({ ...g, markers: g.markers.map((m) => (m.id === id ? { ...m, ...p } : m)) }))
  const patchAction = (id: string, p: Partial<GuideAction> | ((a: GuideAction) => GuideAction)) =>
    setGuide((g) => ({ ...g, actions: g.actions.map((a) => (a.id === id ? (typeof p === 'function' ? p(a) : { ...a, ...p }) : a)) }))
  const patchStep = (actionId: string, stepId: string, p: Partial<GuideStep>) =>
    patchAction(actionId, (a) => ({ ...a, steps: a.steps.map((s) => (s.id === stepId ? { ...s, ...p } : s)) }))

  function addMarker(x = 50, y = 50) {
    setGuide((g) => ({
      ...g,
      markers: [...g.markers, { id: newId('m'), label: `Penanda ${g.markers.length + 1}`, description: '', x, y, size: 9 }],
    }))
  }

  function removeMarker(id: string) {
    const strip = (ids: string[]) => ids.filter((x) => x !== id)
    setGuide((g) => ({
      ...g,
      markers: g.markers.filter((m) => m.id !== id),
      actions: g.actions.map((a) => ({ ...a, markerIds: strip(a.markerIds), steps: a.steps.map((s) => ({ ...s, markerIds: strip(s.markerIds) })) })),
    }))
  }

  function move<T>(list: T[], index: number, dir: -1 | 1): T[] {
    const target = index + dir
    if (target < 0 || target >= list.length) return list
    const next = [...list]
    ;[next[index], next[target]] = [next[target], next[index]]
    return next
  }

  function autoCrop() {
    const img = guide.image
    if (!img || !guide.markers.length) return
    const W = img.width ?? 4
    const H = img.height ?? 3
    const pad = 4
    let x0 = 100, y0 = 100, x1 = 0, y1 = 0
    for (const m of guide.markers) {
      const rx = m.size / 2
      const ry = (m.size / 2) * (W / H)
      x0 = Math.min(x0, m.x - rx)
      x1 = Math.max(x1, m.x + rx)
      // Room for the number badge above the ring.
      y0 = Math.min(y0, m.y - ry * 1.9)
      y1 = Math.max(y1, m.y + ry)
    }
    const r = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10
    const x = r(x0 - pad), y = r(y0 - pad)
    patchImage({ crop: { x, y, w: r(Math.min(100 - x, x1 - x0 + pad * 2)), h: r(Math.min(100 - y, y1 - y0 + pad * 2)) } })
  }

  // ── Images ───────────────────────────────────────────────
  async function attachFile(file: File, target: PasteTarget) {
    const problem = validateImage(file)
    if (problem) return setUploadError(problem)
    setUploadError(null)
    setUploading(target.kind === 'main' ? 'main' : target.step)
    try {
      const [size, url] = await Promise.all([readImageSize(file), onUpload(file)])
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 120) || 'Foto panduan'
      if (target.kind === 'main') {
        setGuide((g) => ({
          ...g,
          image: { src: url, alt: g.image?.alt || alt, ...(size ? { width: size.w, height: size.h } : {}) },
        }))
      } else {
        patchStep(target.action, target.step, { image: { src: url, alt, ...(size ? { width: size.w, height: size.h } : {}) } })
      }
    } catch (e) {
      setUploadError(`Unggahan gagal: ${errorMessage(e)}. Coba lagi.`)
    } finally {
      setUploading(null)
    }
  }

  function pickFile(target: PasteTarget) {
    fileTarget.current = target
    setPasteTarget(target)
    fileRef.current?.click()
  }

  function onPaste(e: React.ClipboardEvent) {
    const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'))
    const fromItems = Array.from(e.clipboardData.items)
      .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
      .map((i) => i.getAsFile())
      .filter((f): f is File => Boolean(f))
    const file = files[0] ?? fromItems[0]
    if (!file) return
    e.preventDefault()
    void attachFile(file, pasteTarget)
  }

  function save() {
    const result = validateGuide(guide)
    if (!result.ok) {
      setErrors(result.errors)
      setTab('edit')
      return
    }
    setErrors([])
    onSave(result.data)
  }

  const markerNo = useMemo(() => new Map(guide.markers.map((m, i) => [m.id, i + 1])), [guide.markers])

  if (!open) return null

  return createPortal(
    <div className="backdrop-fade fixed inset-0 z-50 flex items-stretch justify-center bg-overlay p-0 md:p-4" onPaste={onPaste}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="dialog-in flex h-full w-full max-w-[1400px] flex-col overflow-hidden border-line bg-elevated text-fg shadow-pop md:rounded-xl md:border"
      >
        {/* Header */}
        <div className="flex items-center gap-2 border-b border-line-soft px-4 py-2.5">
          <ListChecks className="size-4 text-accent" />
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-[15px] font-semibold">
            Panduan interaktif
          </h2>
          <div className="flex rounded-md border border-line p-0.5 lg:hidden" role="tablist" aria-label="Tampilan editor">
            {(
              [
                ['edit', PenLine, 'Edit'],
                ['preview', Eye, 'Preview'],
              ] as const
            ).map(([v, Icon, text]) => (
              <button
                key={v}
                role="tab"
                aria-selected={tab === v}
                onClick={() => setTab(v)}
                className={cn('flex h-7 items-center gap-1 rounded px-2.5 text-[13px]', tab === v ? 'bg-active font-medium' : 'text-fg-muted')}
              >
                <Icon className="size-3.5" /> {text}
              </button>
            ))}
          </div>
          <button onClick={requestClose} aria-label="Tutup editor panduan" className="grid size-8 place-items-center rounded-md text-fg-muted hover:bg-hover">
            <X className="size-4" />
          </button>
        </div>

        {confirmClose && (
          <div role="alertdialog" aria-label="Perubahan belum disimpan" className="flex flex-wrap items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-2 text-[13px]">
            <span className="flex-1">Perubahan pada panduan belum dimasukkan ke catatan.</span>
            <Button size="sm" variant="ghost" onClick={() => setConfirmClose(false)} data-autofocus>
              Lanjut mengedit
            </Button>
            <Button size="sm" variant="danger" onClick={onClose}>
              Buang perubahan
            </Button>
          </div>
        )}

        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* ── Form ─────────────────────────────────────── */}
          <div className={cn('thin-scroll min-h-0 space-y-6 overflow-y-auto px-4 py-4 md:px-6', tab === 'preview' && 'hidden lg:block')}>
            <EditorSection title="Judul" icon={PenLine}>
              <label className={label} htmlFor={`${titleId}-t`}>
                Judul panduan (opsional)
              </label>
              <input id={`${titleId}-t`} data-autofocus className={input} value={guide.title} maxLength={240} placeholder="Mis. Tombol pada panel printer" onChange={(e) => patch({ title: e.target.value })} />
              <label className={cn(label, 'mt-3')} htmlFor={`${titleId}-i`}>
                Pengantar singkat
              </label>
              <textarea id={`${titleId}-i`} className={cn(input, 'min-h-16')} value={guide.intro} rows={2} placeholder="Apa yang bisa dilakukan pembaca dengan panduan ini?" onChange={(e) => patch({ intro: e.target.value })} />
            </EditorSection>

            <EditorSection title="Foto & penanda" icon={MapPin}>
              {!guide.image ? (
                <div className="space-y-3">
                  <ImageDrop
                    busy={uploading === 'main'}
                    active={pasteTarget.kind === 'main'}
                    onPick={() => pickFile({ kind: 'main' })}
                    onFocus={() => setPasteTarget({ kind: 'main' })}
                    onDropFile={(f) => attachFile(f, { kind: 'main' })}
                    text="Unggah foto, seret ke sini, atau tempel screenshot (Ctrl+V)"
                  />
                  <div className="flex gap-2">
                    <input className={input} value={urlDraft} placeholder="…atau alamat gambar https://" onChange={(e) => setUrlDraft(e.target.value)} aria-label="Alamat gambar" />
                    <Button
                      size="sm"
                      disabled={!urlDraft.trim()}
                      onClick={() => {
                        const url = urlDraft.trim()
                        if (!isAllowedImageSrc(url) || !/^https?:/.test(url)) return setUploadError('Alamat harus diawali https:// (alamat D:/… tidak bisa dibuka pengunjung).')
                        setUploadError(null)
                        patch({ image: { src: url, alt: 'Foto panduan' } })
                        setUrlDraft('')
                      }}
                    >
                      <Link2 className="size-3.5" /> Pakai
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[12.5px] text-fg-muted">
                    Klik foto untuk menambah penanda. Seret penanda untuk memindahkan, atau fokuskan lalu tekan tombol panah (Shift = lebih jauh).
                  </p>
                  <div className="rounded-lg bg-[#121822] p-2">
                    <GuideStage
                      image={guide.image}
                      markers={guide.markers}
                      maxHeight="55vh"
                      edit={{ onAdd: addMarker, onMove: (id, x, y) => patchMarker(id, { x, y }) }}
                      onNaturalSize={(w, h) => {
                        if (guide.image && (guide.image.width !== w || guide.image.height !== h)) patchImage({ width: w, height: h })
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" loading={uploading === 'main'} onClick={() => pickFile({ kind: 'main' })}>
                      <ImagePlus className="size-3.5" /> Ganti foto
                    </Button>
                    <Button size="sm" onClick={() => addMarker()}>
                      <Plus className="size-3.5" /> Tambah penanda
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => patch({ image: null })}>
                      <Trash2 className="size-3.5" /> Hapus foto
                    </Button>
                  </div>
                  <div>
                    <label className={label} htmlFor={`${titleId}-alt`}>
                      Teks alternatif foto (untuk pembaca layar)
                    </label>
                    <input id={`${titleId}-alt`} className={input} value={guide.image.alt} onChange={(e) => patchImage({ alt: e.target.value })} />
                  </div>
                  <CropControls
                    image={guide.image}
                    canAuto={guide.markers.length > 0}
                    onAuto={autoCrop}
                    onChange={(crop) => patchImage({ crop })}
                  />
                </div>
              )}

              {guide.markers.length > 0 && (
                <ol className="mt-4 space-y-2">
                  {guide.markers.map((m, i) => (
                    <li key={m.id} className="rounded-lg border border-line p-3">
                      <div className="flex items-center gap-2">
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#ffcb47] text-[12px] font-bold text-[#172333]">{i + 1}</span>
                        <input className={input} value={m.label} maxLength={120} aria-label={`Nama penanda ${i + 1}`} placeholder="Nama, mis. Stop" onChange={(e) => patchMarker(m.id, { label: e.target.value })} />
                        <IconBtn label="Naikkan" disabled={i === 0} onClick={() => setGuide((g) => ({ ...g, markers: move(g.markers, i, -1) }))}>
                          <ArrowUp className="size-3.5" />
                        </IconBtn>
                        <IconBtn label="Turunkan" disabled={i === guide.markers.length - 1} onClick={() => setGuide((g) => ({ ...g, markers: move(g.markers, i, 1) }))}>
                          <ArrowDown className="size-3.5" />
                        </IconBtn>
                        <IconBtn label={`Hapus penanda ${i + 1}`} danger onClick={() => removeMarker(m.id)}>
                          <Trash2 className="size-3.5" />
                        </IconBtn>
                      </div>
                      <textarea className={cn(input, 'mt-2')} rows={2} value={m.description} aria-label={`Deskripsi penanda ${i + 1}`} placeholder="Deskripsi: letak dan fungsinya" onChange={(e) => patchMarker(m.id, { description: e.target.value })} />
                      <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
                        <NumberField label="X %" value={m.x} min={0} max={100} onChange={(x) => patchMarker(m.id, { x })} />
                        <NumberField label="Y %" value={m.y} min={0} max={100} onChange={(y) => patchMarker(m.id, { y })} />
                        <NumberField label="Ukuran sorot %" value={m.size} min={2} max={40} onChange={(size) => patchMarker(m.id, { size })} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </EditorSection>

            <EditorSection title="Tindakan & langkah" icon={ListChecks}>
              <p className="mb-3 text-[12.5px] text-fg-muted">
                Tindakan menjadi tombol bagi pembaca (mis. Cleaning, Nozzle check, Informasi/IP, Fotokopi, Wi-Fi). Hubungkan ke penanda yang perlu disorot, lalu tulis langkahnya.
              </p>
              <div className="space-y-4">
                {guide.actions.map((a, ai) => (
                  <ActionEditor
                    key={a.id}
                    action={a}
                    index={ai}
                    count={guide.actions.length}
                    markers={guide.markers}
                    markerNo={markerNo}
                    uploading={uploading}
                    pasteTarget={pasteTarget}
                    onPatch={(p) => patchAction(a.id, p)}
                    onPatchStep={(sid, p) => patchStep(a.id, sid, p)}
                    onMove={(dir) => setGuide((g) => ({ ...g, actions: move(g.actions, ai, dir) }))}
                    onRemove={() => setGuide((g) => ({ ...g, actions: g.actions.filter((x) => x.id !== a.id) }))}
                    onPickImage={(sid) => pickFile({ kind: 'step', action: a.id, step: sid })}
                    onDropImage={(sid, f) => attachFile(f, { kind: 'step', action: a.id, step: sid })}
                    onFocusImage={(sid) => setPasteTarget({ kind: 'step', action: a.id, step: sid })}
                    move={move}
                  />
                ))}
              </div>
              <Button
                size="sm"
                className="mt-3"
                onClick={() => setGuide((g) => ({ ...g, actions: [...g.actions, { ...emptyAction(`Tindakan ${g.actions.length + 1}`), steps: [emptyStep()] }] }))}
              >
                <Plus className="size-3.5" /> Tambah tindakan
              </Button>
            </EditorSection>
          </div>

          {/* ── Live preview ─────────────────────────────── */}
          <div className={cn('thin-scroll min-h-0 overflow-y-auto border-line-soft bg-bg px-4 py-4 md:px-6 lg:border-l', tab === 'edit' && 'hidden lg:block')}>
            <p className="mb-2 text-[12px] font-medium tracking-[0.04em] text-fg-faint uppercase">Preview langsung</p>
            <div className="prose-note">
              <InteractiveGuide data={guide} persistProgress={false} scope="editor-preview" />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-line-soft px-4 py-2.5">
          {(errors.length > 0 || uploadError) && (
            <div role="alert" className="mb-2 max-h-28 overflow-y-auto rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[12.5px] text-danger">
              {uploadError && <p>{uploadError}</p>}
              {errors.length > 0 && (
                <>
                  <p className="flex items-center gap-1.5 font-medium">
                    <AlertCircle className="size-3.5" /> Lengkapi dulu sebelum menyimpan:
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {errors.slice(0, 8).map((e) => (
                      <li key={e}>{humanizeError(e, guide)}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <p className="hidden flex-1 text-[12px] text-fg-faint sm:block">Disimpan sebagai data terstruktur di dalam catatan. Tidak perlu menulis kode.</p>
            <Button className="ml-auto" variant="ghost" onClick={requestClose}>
              Batal
            </Button>
            <Button variant="primary" onClick={save} disabled={Boolean(uploading)}>
              Simpan ke catatan
            </Button>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void attachFile(f, fileTarget.current)
            e.target.value = ''
          }}
        />
      </div>
    </div>,
    document.body,
  )
}

/** Turns `actions[1].steps[0].title: wajib diisi` into something a writer understands. */
function humanizeError(e: string, g: GuideData): string {
  return e
    .replace(/^markers\[(\d+)\]\.label/, (_m, i) => `Penanda ${Number(i) + 1} — nama`)
    .replace(/^actions\[(\d+)\]\.steps\[(\d+)\]\.title/, (_m, a, s) => `Tindakan "${g.actions[Number(a)]?.label || Number(a) + 1}", langkah ${Number(s) + 1} — judul`)
    .replace(/^actions\[(\d+)\]\.label/, (_m, a) => `Tindakan ${Number(a) + 1} — nama tombol`)
    .replace(/^actions\[(\d+)\]/, (_m, a) => `Tindakan "${g.actions[Number(a)]?.label || Number(a) + 1}"`)
}

function EditorSection({ title, icon: Icon, children }: { title: string; icon: typeof MapPin; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-[13.5px] font-semibold">
        <Icon className="size-4 text-fg-muted" /> {title}
      </h3>
      {children}
    </section>
  )
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn('grid size-7 shrink-0 place-items-center rounded-md text-fg-faint hover:bg-hover disabled:opacity-30', danger ? 'hover:text-danger' : 'hover:text-fg')}
    >
      {children}
    </button>
  )
}

function NumberField({ label: text, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-fg-muted">{text}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={0.5}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)))
        }}
        className={input}
      />
    </label>
  )
}

function ImageDrop({
  busy,
  active,
  onPick,
  onFocus,
  onDropFile,
  text,
  compact,
}: {
  busy: boolean
  active: boolean
  onPick: () => void
  onFocus: () => void
  onDropFile: (f: File) => void
  text: string
  compact?: boolean
}) {
  const [over, setOver] = useState(false)
  return (
    <button
      type="button"
      onClick={onPick}
      onFocus={onFocus}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setOver(true)
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith('image/'))
        if (f) onDropFile(f)
      }}
      className={cn(
        'flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-center text-[13px] text-fg-muted transition-colors duration-150 hover:bg-hover',
        compact ? 'px-3 py-3' : 'px-4 py-8',
        over ? 'border-accent bg-accent-soft' : active ? 'border-accent/60' : 'border-line',
      )}
    >
      {busy ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <ImagePlus className="size-5" />}
      <span>{busy ? 'Mengunggah…' : text}</span>
    </button>
  )
}

function CropControls({ image, canAuto, onAuto, onChange }: { image: GuideImage; canAuto: boolean; onAuto: () => void; onChange: (c: GuideImage['crop']) => void }) {
  const crop = image.crop
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={Boolean(crop)} onChange={(e) => onChange(e.target.checked ? { x: 0, y: 0, w: 100, h: 100 } : undefined)} className="accent-[var(--accent)]" />
          <Crop className="size-3.5 text-fg-muted" /> Tampilkan sebagian foto saja
        </label>
        <Button size="sm" variant="ghost" className="ml-auto" disabled={!canAuto} onClick={onAuto}>
          Potong otomatis di sekitar penanda
        </Button>
      </div>
      {crop && (
        <div className="mt-2 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
          <NumberField label="Kiri %" value={crop.x} min={0} max={99} onChange={(x) => onChange({ ...crop, x, w: Math.min(crop.w, 100 - x) })} />
          <NumberField label="Atas %" value={crop.y} min={0} max={99} onChange={(y) => onChange({ ...crop, y, h: Math.min(crop.h, 100 - y) })} />
          <NumberField label="Lebar %" value={crop.w} min={1} max={100 - crop.x} onChange={(w) => onChange({ ...crop, w })} />
          <NumberField label="Tinggi %" value={crop.h} min={1} max={100 - crop.y} onChange={(h) => onChange({ ...crop, h })} />
        </div>
      )}
      <p className="mt-2 text-[12px] text-fg-faint">Foto asli tidak diubah; pembaca hanya melihat area bergaris.</p>
    </div>
  )
}

function MarkerPicker({
  markers,
  markerNo,
  value,
  onChange,
  label: text,
}: {
  markers: GuideMarker[]
  markerNo: Map<string, number>
  value: string[]
  onChange: (ids: string[]) => void
  label: string
}) {
  if (!markers.length) return <p className="text-[12px] text-fg-faint">Tambahkan penanda pada foto untuk menghubungkannya.</p>
  return (
    <fieldset>
      <legend className={label}>{text}</legend>
      <div className="flex flex-wrap gap-1.5">
        {markers.map((m) => {
          const on = value.includes(m.id)
          return (
            <label
              key={m.id}
              className={cn(
                'flex h-7 cursor-pointer items-center gap-1.5 rounded-full border pr-2.5 pl-1 text-[12.5px] focus-within:ring-2 focus-within:ring-accent',
                on ? 'border-accent bg-accent-soft text-fg' : 'border-line text-fg-muted hover:bg-hover',
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={() => onChange(on ? value.filter((x) => x !== m.id) : [...value, m.id])}
              />
              <span className={cn('grid size-5 place-items-center rounded-full text-[11px] font-bold', on ? 'bg-[#ff5e49] text-white' : 'bg-[#ffcb47] text-[#172333]')}>
                {markerNo.get(m.id)}
              </span>
              {m.label || 'tanpa nama'}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function ActionEditor({
  action: a,
  index,
  count,
  markers,
  markerNo,
  uploading,
  pasteTarget,
  onPatch,
  onPatchStep,
  onMove,
  onRemove,
  onPickImage,
  onDropImage,
  onFocusImage,
  move,
}: {
  action: GuideAction
  index: number
  count: number
  markers: GuideMarker[]
  markerNo: Map<string, number>
  uploading: string | null
  pasteTarget: PasteTarget
  onPatch: (p: Partial<GuideAction> | ((a: GuideAction) => GuideAction)) => void
  onPatchStep: (stepId: string, p: Partial<GuideStep>) => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
  onPickImage: (stepId: string) => void
  onDropImage: (stepId: string, f: File) => void
  onFocusImage: (stepId: string) => void
  move: <T>(list: T[], index: number, dir: -1 | 1) => T[]
}) {
  const [open, setOpen] = useState(true)
  const id = useId()
  return (
    <div className="rounded-lg border border-line">
      <div className="flex items-center gap-2 border-b border-line-soft px-3 py-2">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="text-[12px] font-medium text-fg-muted hover:text-fg">
          {open ? '▾' : '▸'} Tindakan {index + 1}
        </button>
        <input className={cn(input, 'h-8 flex-1 font-medium')} value={a.label} maxLength={60} aria-label={`Nama tombol tindakan ${index + 1}`} placeholder="Nama tombol, mis. Cleaning" onChange={(e) => onPatch({ label: e.target.value })} />
        <IconBtn label="Naikkan tindakan" disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp className="size-3.5" />
        </IconBtn>
        <IconBtn label="Turunkan tindakan" disabled={index === count - 1} onClick={() => onMove(1)}>
          <ArrowDown className="size-3.5" />
        </IconBtn>
        <IconBtn label={`Hapus tindakan ${a.label}`} danger onClick={onRemove}>
          <Trash2 className="size-3.5" />
        </IconBtn>
      </div>
      {open && (
        <div id={id} className="space-y-3 p-3">
          <div>
            <label className={label} htmlFor={`${id}-sum`}>
              Instruksi singkat (muncul saat tombol diklik)
            </label>
            <textarea id={`${id}-sum`} className={input} rows={2} value={a.summary} onChange={(e) => onPatch({ summary: e.target.value })} />
          </div>
          <MarkerPicker markers={markers} markerNo={markerNo} value={a.markerIds} onChange={(markerIds) => onPatch({ markerIds })} label="Penanda yang disorot" />

          <div>
            <p className={label}>Langkah ({a.steps.length})</p>
            <ol className="space-y-2">
              {a.steps.map((s, si) => (
                <li key={s.id} className="rounded-md border border-line-soft bg-subtle/50 p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-6 shrink-0 text-center text-[12px] font-semibold text-fg-muted">{si + 1}.</span>
                    <input className={input} value={s.title} aria-label={`Judul langkah ${si + 1}`} placeholder="Judul langkah" onChange={(e) => onPatchStep(s.id, { title: e.target.value })} />
                    <IconBtn label="Naikkan langkah" disabled={si === 0} onClick={() => onPatch((x) => ({ ...x, steps: move(x.steps, si, -1) }))}>
                      <ArrowUp className="size-3.5" />
                    </IconBtn>
                    <IconBtn label="Turunkan langkah" disabled={si === a.steps.length - 1} onClick={() => onPatch((x) => ({ ...x, steps: move(x.steps, si, 1) }))}>
                      <ArrowDown className="size-3.5" />
                    </IconBtn>
                    <IconBtn label={`Hapus langkah ${si + 1}`} danger onClick={() => onPatch((x) => ({ ...x, steps: x.steps.filter((y) => y.id !== s.id) }))}>
                      <Trash2 className="size-3.5" />
                    </IconBtn>
                  </div>
                  <div className="mt-2 space-y-2 pl-8">
                    <textarea className={input} rows={2} value={s.body} aria-label={`Penjelasan langkah ${si + 1}`} placeholder="Penjelasan (boleh **tebal**, daftar, tautan)" onChange={(e) => onPatchStep(s.id, { body: e.target.value })} />
                    <input className={input} value={s.note} aria-label={`Catatan penting langkah ${si + 1}`} placeholder="Catatan penting (opsional)" onChange={(e) => onPatchStep(s.id, { note: e.target.value })} />
                    {s.image ? (
                      <div className="flex items-center gap-2 text-[12.5px]">
                        <span className="min-w-0 flex-1 truncate text-fg-muted">Gambar: {s.image.alt || 'tanpa teks alt'}</span>
                        <Button size="sm" variant="ghost" onClick={() => onPickImage(s.id)} loading={uploading === s.id}>
                          Ganti
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => onPatchStep(s.id, { image: null })}>
                          Hapus
                        </Button>
                      </div>
                    ) : (
                      <ImageDrop
                        compact
                        busy={uploading === s.id}
                        active={pasteTarget.kind === 'step' && pasteTarget.step === s.id}
                        onPick={() => onPickImage(s.id)}
                        onFocus={() => onFocusImage(s.id)}
                        onDropFile={(f) => onDropImage(s.id, f)}
                        text="Gambar langkah (opsional) — klik, seret, atau fokus lalu Ctrl+V"
                      />
                    )}
                    {markers.length > 0 && (
                      <MarkerPicker
                        markers={markers}
                        markerNo={markerNo}
                        value={s.markerIds}
                        onChange={(markerIds) => onPatchStep(s.id, { markerIds })}
                        label="Sorot tambahan saat langkah ini tampil (opsional)"
                      />
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => onPatch((x) => ({ ...x, steps: [...x.steps, emptyStep()] }))}>
              <Plus className="size-3.5" /> Tambah langkah
            </Button>
          </div>

          <div>
            <label className={label} htmlFor={`${id}-note`}>
              Catatan penting untuk tindakan ini
            </label>
            <textarea id={`${id}-note`} className={input} rows={2} value={a.note} onChange={(e) => onPatch({ note: e.target.value })} />
          </div>

          <div>
            <p className={label}>Tautan sumber</p>
            <div className="space-y-1.5">
              {a.sources.map((src, li) => (
                <div key={li} className="flex gap-2">
                  <input className={input} value={src.label} placeholder="Nama sumber" aria-label={`Nama sumber ${li + 1}`} onChange={(e) => onPatch((x) => ({ ...x, sources: x.sources.map((y, k) => (k === li ? { ...y, label: e.target.value } : y)) }))} />
                  <input className={input} value={src.url} placeholder="https://…" aria-label={`Alamat sumber ${li + 1}`} onChange={(e) => onPatch((x) => ({ ...x, sources: x.sources.map((y, k) => (k === li ? { ...y, url: e.target.value } : y)) }))} />
                  <IconBtn label={`Hapus sumber ${li + 1}`} danger onClick={() => onPatch((x) => ({ ...x, sources: x.sources.filter((_, k) => k !== li) }))}>
                    <Trash2 className="size-3.5" />
                  </IconBtn>
                </div>
              ))}
            </div>
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => onPatch((x) => ({ ...x, sources: [...x.sources, { label: '', url: '' }] }))}>
              <Plus className="size-3.5" /> Tambah tautan
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
