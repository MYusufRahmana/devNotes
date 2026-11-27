import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, ListChecks } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import type { Category } from '@/types'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { Markdown } from '@/components/notes/Markdown'
import { GuideContext } from './InteractiveGuide'
import { importGuidePackage, resolveAssets, type ImportOutcome, type PackagePreview } from '@/features/guides/package'
import { source } from '@/features/notes/source'
import { errorMessage } from '@/lib/utils'

/**
 * Shows what a package contains and whether it is valid before anything is
 * saved. Import runs once at a time; a failed upload can be retried safely.
 */
export function GuideImportDialog({
  preview,
  fileName,
  categories,
  onClose,
}: {
  preview: PackagePreview | null
  fileName: string
  categories: Category[]
  onClose: () => void
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exists, setExists] = useState<Extract<ImportOutcome, { status: 'exists' }>['note'] | null>(null)

  useEffect(() => {
    setError(null)
    setExists(null)
    setProgress(null)
  }, [preview])

  // Blob URLs so the preview shows the package images before upload.
  const blobUrls = useMemo(() => {
    const map = new Map<string, string>()
    preview?.assets.forEach((blob, path) => map.set(path, URL.createObjectURL(blob)))
    return map
  }, [preview])
  useEffect(() => () => blobUrls.forEach((u) => URL.revokeObjectURL(u)), [blobUrls])

  const previewMarkdown = useMemo(
    () => (preview?.ok ? resolveAssets(preview.markdown, (p) => blobUrls.get(p) ?? `devnotes-pending://${p}`) : ''),
    [preview, blobUrls],
  )

  async function run(asCopy = false) {
    if (!preview || running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      const outcome = await importGuidePackage(preview, source, { asCopy, categories, onProgress: setProgress })
      await qc.invalidateQueries()
      if (outcome.status === 'exists') {
        setExists(outcome.note)
        return
      }
      toast.success(outcome.resumed ? 'Impor dilanjutkan dan selesai.' : 'Paket diimpor sebagai draft privat.')
      onClose()
      navigate(`/notes/${outcome.note.slug}`)
    } catch (e) {
      setError(errorMessage(e))
      void qc.invalidateQueries()
    } finally {
      running.current = false
      setBusy(false)
      setProgress(null)
    }
  }

  const m = preview?.manifest
  return (
    <Dialog open={Boolean(preview)} onClose={() => !busy && onClose()} labelledBy="guide-import-title" className="flex max-h-[92dvh] max-w-4xl! flex-col">
      <div className="border-b border-line-soft px-5 py-3">
        <h2 id="guide-import-title" className="flex items-center gap-2 text-[15px] font-semibold">
          <ListChecks className="size-4 text-accent" /> Impor paket panduan
        </h2>
        <p className="mt-0.5 truncate text-[12.5px] text-fg-muted">{fileName}</p>
      </div>

      <div className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {preview && (
          <div
            role="status"
            className={
              preview.ok
                ? 'flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-[13.5px]'
                : 'flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-[13.5px]'
            }
          >
            {preview.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" />}
            <div>
              {preview.ok ? (
                <p>
                  Paket valid: {preview.stats.guides} panduan, {preview.stats.markers} penanda, {preview.stats.actions} tindakan, {preview.stats.steps} langkah,{' '}
                  {preview.stats.images} gambar. Akan disimpan sebagai <strong>draft privat</strong>.
                </p>
              ) : (
                <>
                  <p className="font-medium text-danger">Paket tidak dapat diimpor. Perbaiki hal berikut:</p>
                  <ul className="mt-1 list-disc pl-5 text-[13px]">
                    {preview.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}

        {preview && preview.warnings.length > 0 && (
          <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[13px]">
            <p className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="size-3.5 text-warning" /> Perhatian
            </p>
            <ul className="mt-1 list-disc pl-5">
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {m && preview?.ok && (
          <div>
            <p className="text-[12px] font-medium tracking-[0.04em] text-fg-faint uppercase">Preview</p>
            <h3 className="mt-1 text-[22px] leading-tight font-bold">{m.note.title}</h3>
            <p className="mt-1 text-[12.5px] text-fg-muted">
              {m.note.type} · slug <code>{m.note.slug}</code>
              {m.note.category ? ` · ${m.note.category}` : ''}
              {m.note.tags.length ? ` · ${m.note.tags.map((t) => `#${t}`).join(' ')}` : ''}
            </p>
            <div className="mt-4 rounded-lg border border-line-soft p-4">
              <GuideContext.Provider value={{ scope: 'import-preview', persistProgress: false }}>
                <Markdown content={previewMarkdown} />
              </GuideContext.Provider>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-line-soft px-5 py-3">
        {error && (
          <div role="alert" className="mb-2 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">
            {error}
          </div>
        )}
        {exists && (
          <div role="status" className="mb-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[13px]">
            Catatan “{exists.title}” dari paket ini sudah ada. Buka catatan itu, atau impor sebagai salinan baru.
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  onClose()
                  navigate(`/notes/${exists.slug}`)
                }}
              >
                Buka catatan yang ada
              </Button>
              <Button size="sm" variant="ghost" loading={busy} onClick={() => run(true)}>
                Impor sebagai salinan
              </Button>
            </div>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-fg-muted" aria-live="polite">
            {progress}
          </span>
          <Button className="ml-auto" variant="ghost" disabled={busy} onClick={onClose}>
            {preview?.ok ? 'Batal' : 'Tutup'}
          </Button>
          {preview?.ok && !exists && (
            <Button variant="primary" loading={busy} onClick={() => run(false)}>
              {error ? 'Coba lagi' : 'Impor'}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  )
}
