import { createContext, useContext, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ExternalLink, Info, MousePointerClick, Pencil, RotateCcw, X } from 'lucide-react'
import { parseGuideJson, type GuideData } from '@/features/guides/schema'
import { useGuideProgress } from '@/features/guides/progress'
import { SmartImage } from '@/components/notes/SmartImage'
import { cn } from '@/lib/utils'
import { GuideStage } from './GuideStage'
import { GuideText } from './GuideText'

/** Lets the editor preview offer “Edit” and keeps preview clicks out of saved progress. */
export interface GuideContextValue {
  /** Scope for per-device progress (usually the note id). */
  scope?: string
  persistProgress?: boolean
  onEdit?: (guideId: string) => void
}
export const GuideContext = createContext<GuideContextValue>({ persistProgress: true })

/** Rendered by the Markdown component for ```devnotes-guide fences. */
export function GuideBlock({ json }: { json: string }) {
  const ctx = useContext(GuideContext)
  const result = useMemo(() => parseGuideJson(json, { allowBlob: true }), [json])
  if (!result.ok) {
    return (
      <div role="alert" className="guide-block not-prose my-6 rounded-lg border border-danger/30 bg-danger/5 p-4 font-sans text-sm">
        <p className="flex items-center gap-2 font-medium text-danger">
          <AlertTriangle className="size-4" /> Panduan interaktif tidak dapat ditampilkan
        </p>
        <ul className="mt-2 list-disc pl-5 text-[13px] text-fg-muted">
          {result.errors.slice(0, 5).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    )
  }
  return <InteractiveGuide data={result.data} scope={ctx.scope} persistProgress={ctx.persistProgress !== false} onEdit={ctx.onEdit} />
}

export function InteractiveGuide({
  data,
  scope,
  persistProgress = true,
  onEdit,
}: {
  data: GuideData
  scope?: string
  persistProgress?: boolean
  onEdit?: (guideId: string) => void
}) {
  const uid = useId()
  const [progress, setProgress] = useGuideProgress(`${scope ?? 'note'}:${data.id}`, persistProgress)
  const [selected, setSelected] = useState<string | null>(null)

  const markerIndex = useMemo(() => new Map(data.markers.map((m, i) => [m.id, i])), [data.markers])
  const action = data.actions.find((a) => a.id === progress.action) ?? null
  const ap = action ? (progress.actions[action.id] ?? { step: 0, done: [] }) : null
  const stepIndex = action && ap ? Math.min(Math.max(0, ap.step), Math.max(0, action.steps.length - 1)) : 0
  const step = action?.steps[stepIndex] ?? null
  const doneIds = new Set(ap?.done ?? [])
  const doneCount = action ? action.steps.filter((s) => doneIds.has(s.id)).length : 0
  const allDone = Boolean(action && action.steps.length && doneCount === action.steps.length)

  const highlighted = useMemo(() => {
    if (!action) return null
    // The action's markers stay lit; a step can light up extra ones.
    return new Set([...action.markerIds, ...(step?.markerIds ?? [])])
  }, [action, step])

  const selectedMarker = selected ? data.markers.find((m) => m.id === selected) : null

  function pickAction(id: string | null) {
    setSelected(null)
    setProgress((p) => ({ ...p, action: id }))
  }

  function setStep(i: number) {
    if (!action) return
    const step = Math.min(Math.max(0, i), action.steps.length - 1)
    setProgress((p) => ({ ...p, actions: { ...p.actions, [action.id]: { done: p.actions[action.id]?.done ?? [], step } } }))
  }

  function toggleDone() {
    if (!action || !step) return
    const wasDone = doneIds.has(step.id)
    setProgress((p) => {
      const cur = p.actions[action.id] ?? { step: stepIndex, done: [] }
      const done = wasDone ? cur.done.filter((d) => d !== step.id) : [...cur.done, step.id]
      const next = !wasDone && stepIndex < action.steps.length - 1 ? stepIndex + 1 : stepIndex
      return { ...p, actions: { ...p.actions, [action.id]: { done, step: next } } }
    })
  }

  function restart() {
    if (!action) return
    setProgress((p) => ({ ...p, actions: { ...p.actions, [action.id]: { done: [], step: 0 } } }))
  }

  function onStepsKey(e: KeyboardEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('a, input, textarea')) return
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      setStep(stepIndex + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setStep(stepIndex - 1)
    }
  }

  const hint = action
    ? action.summary || `Ikuti ${action.steps.length} langkah di bawah.`
    : data.markers.length
      ? data.actions.length
        ? 'Pilih tindakan untuk menyorot bagian foto yang dipakai, atau klik nomor pada foto.'
        : 'Klik nomor pada foto untuk melihat penjelasannya.'
      : 'Pilih tindakan untuk melihat langkahnya.'

  return (
    <section className="guide-block not-prose my-8 font-sans" aria-labelledby={data.title ? `${uid}-title` : undefined} aria-label={data.title ? undefined : 'Panduan interaktif'}>
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-panel">
        {(data.title || data.intro || onEdit) && (
          <header className="flex items-start gap-3 border-b border-line-soft px-4 py-3 md:px-5">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold tracking-[0.08em] text-accent uppercase">Panduan interaktif</p>
              {data.title && (
                // Not an <h3>: guide titles should not appear in the note's table of contents.
                <p id={`${uid}-title`} role="heading" aria-level={3} className="mt-0.5 text-[17px] leading-snug font-semibold text-fg">
                  {data.title}
                </p>
              )}
              <GuideText text={data.intro} className="mt-1 text-[14px] text-fg-muted" />
            </div>
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(data.id)}
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line px-2.5 text-[13px] text-fg-muted hover:bg-hover hover:text-fg"
              >
                <Pencil className="size-3.5" /> Edit panduan
              </button>
            )}
          </header>
        )}

        {data.image && (
          <div className="bg-[#121822] p-2 md:p-3">
            <GuideStage
              image={data.image}
              markers={data.markers}
              highlighted={highlighted}
              selected={selected}
              onSelect={(id) => setSelected((cur) => (cur === id ? null : id))}
              maxHeight="70vh"
            />
          </div>
        )}

        {/* Marker legend: an accessible, mobile-friendly way to reach every marker. */}
        {data.markers.length > 0 && (
          <div className="border-b border-line-soft px-4 pt-3 pb-2 md:px-5">
            <p id={`${uid}-legend`} className="sr-only">
              Daftar penanda pada foto
            </p>
            <ul aria-labelledby={`${uid}-legend`} className="flex flex-wrap gap-1.5">
              {data.markers.map((m, i) => {
                const on = selected === m.id
                const hi = Boolean(highlighted?.has(m.id))
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSelected(on ? null : m.id)}
                      className={cn(
                        'flex h-7 items-center gap-1.5 rounded-full border pr-2.5 pl-1 text-[12.5px] transition-colors duration-150',
                        on ? 'border-accent bg-accent-soft text-fg' : hi ? 'border-warning/60 bg-warning/10 text-fg' : 'border-line text-fg-muted hover:bg-hover hover:text-fg',
                      )}
                    >
                      <span className={cn('grid size-5 place-items-center rounded-full text-[11px] font-bold', hi || on ? 'bg-[#ff5e49] text-white' : 'bg-[#ffcb47] text-[#172333]')}>
                        {i + 1}
                      </span>
                      {m.label}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {selectedMarker && (
          <div className="flex items-start gap-3 border-b border-line-soft bg-accent-soft/60 px-4 py-3 md:px-5" aria-live="polite">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#ff5e49] text-[13px] font-bold text-white">
              {(markerIndex.get(selectedMarker.id) ?? 0) + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-semibold text-fg">{selectedMarker.label}</p>
              {selectedMarker.description ? (
                <GuideText text={selectedMarker.description} className="text-[14px] text-fg-muted" />
              ) : (
                <p className="text-[13px] text-fg-faint">Belum ada deskripsi.</p>
              )}
            </div>
            <button type="button" onClick={() => setSelected(null)} aria-label="Tutup penjelasan penanda" className="grid size-7 place-items-center rounded-md text-fg-muted hover:bg-hover">
              <X className="size-4" />
            </button>
          </div>
        )}

        {data.actions.length > 0 && (
          <div className="px-4 pt-3 md:px-5">
            <div role="group" aria-label="Pilih tindakan" className="flex flex-wrap gap-1.5">
              <ActionButton active={!action} onClick={() => pickAction(null)}>
                Tampilkan semua
              </ActionButton>
              {data.actions.map((a) => (
                <ActionButton key={a.id} active={action?.id === a.id} onClick={() => pickAction(a.id)}>
                  {a.label}
                </ActionButton>
              ))}
            </div>
          </div>
        )}

        <p aria-live="polite" className="flex items-start gap-2 px-4 pt-3 pb-3 text-[14px] text-fg-muted md:px-5">
          {action ? <Info className="mt-0.5 size-4 shrink-0 text-accent" /> : <MousePointerClick className="mt-0.5 size-4 shrink-0 text-fg-faint" />}
          <GuideText text={hint} className={cn('inline-block min-w-0', action && 'text-fg')} />
        </p>

        {action && step && (
          <div
            role="region"
            aria-label={`Langkah-langkah ${action.label}`}
            tabIndex={-1}
            onKeyDown={onStepsKey}
            className="border-t border-line-soft px-4 pt-4 pb-4 outline-none md:px-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] font-medium text-fg-muted" aria-live="polite">
                Langkah {stepIndex + 1} dari {action.steps.length}
                <span className="text-fg-faint"> · {doneCount} selesai</span>
              </p>
              <button type="button" onClick={restart} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[12.5px] text-fg-muted hover:bg-hover hover:text-fg">
                <RotateCcw className="size-3.5" /> Ulangi panduan
              </button>
            </div>

            <ol className="mt-2 flex gap-1" aria-label="Indikator langkah">
              {action.steps.map((s, i) => (
                <li key={s.id} className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    aria-label={`Langkah ${i + 1}: ${s.title}${doneIds.has(s.id) ? ' (selesai)' : ''}`}
                    aria-current={i === stepIndex ? 'step' : undefined}
                    className={cn(
                      'block h-2 w-full rounded-full transition-colors duration-150',
                      i === stepIndex ? 'bg-accent' : doneIds.has(s.id) ? 'bg-success/70' : 'bg-line hover:bg-fg-faint/50',
                    )}
                  />
                </li>
              ))}
            </ol>

            <div className="mt-4">
              <h4 className="flex items-start gap-2 text-[16px] leading-snug font-semibold text-fg">
                {doneIds.has(step.id) && <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Selesai" />}
                {step.title}
              </h4>
              <GuideText text={step.body} className="mt-1.5 text-[15px] text-fg" />
              {step.image && (
                <div className="mt-3 overflow-hidden rounded-lg border border-line-soft">
                  <SmartImage src={step.image.src} alt={step.image.alt} zoomable className="guide-step-img block w-full" placeholderClassName="h-40" />
                </div>
              )}
              {step.note && (
                <div role="note" className="mt-3 flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[14px]">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                  <div>
                    <span className="font-semibold">Penting: </span>
                    <GuideText text={step.note} className="inline" />
                  </div>
                </div>
              )}
              {highlighted && highlighted.size > 0 && (
                <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-fg-muted">
                  Disorot:
                  {[...highlighted].map((id) => {
                    const m = data.markers.find((x) => x.id === id)
                    if (!m) return null
                    return (
                      <button key={id} type="button" onClick={() => setSelected(id)} className="rounded-full border border-line px-2 py-0.5 text-fg hover:bg-hover">
                        {(markerIndex.get(id) ?? 0) + 1}. {m.label}
                      </button>
                    )
                  })}
                </p>
              )}
            </div>

            {allDone && (
              <p role="status" className="mt-4 flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-[14px] text-fg">
                <Check className="size-4 text-success" /> Semua langkah {action.label} sudah ditandai selesai.
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <NavButton disabled={stepIndex === 0} onClick={() => setStep(stepIndex - 1)}>
                <ChevronLeft className="size-4" /> Sebelumnya
              </NavButton>
              <button
                type="button"
                aria-pressed={doneIds.has(step.id)}
                onClick={toggleDone}
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13.5px] font-medium transition-colors duration-150',
                  doneIds.has(step.id) ? 'border-success/40 bg-success/10 text-fg' : 'border-line text-fg hover:bg-hover',
                )}
              >
                <span className={cn('grid size-4 place-items-center rounded border', doneIds.has(step.id) ? 'border-success bg-success text-white' : 'border-fg-faint')}>
                  {doneIds.has(step.id) && <Check className="size-3" />}
                </span>
                Tandai selesai
              </button>
              <NavButton primary disabled={stepIndex >= action.steps.length - 1} onClick={() => setStep(stepIndex + 1)} className="ml-auto">
                Berikutnya <ChevronRight className="size-4" />
              </NavButton>
            </div>
          </div>
        )}

        {action && (action.note || action.sources.length > 0) && (
          <div className="space-y-3 border-t border-line-soft px-4 py-4 md:px-5">
            {action.note && (
              <div role="note" className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[14px]">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                <GuideText text={action.note} />
              </div>
            )}
            {action.sources.length > 0 && (
              <div className="text-[13px]">
                <p className="font-medium text-fg-muted">Sumber</p>
                <ul className="mt-1 space-y-0.5">
                  {action.sources.map((s, i) => (
                    <li key={i}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline">
                        {s.label} <ExternalLink className="size-3" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function ActionButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'h-8 rounded-md border px-3 text-[13px] font-medium transition-colors duration-150',
        active ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-fg hover:bg-hover',
      )}
    >
      {children}
    </button>
  )
}

function NavButton({ primary, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'flex h-9 items-center gap-1 rounded-md border px-3 text-[13.5px] font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40',
        primary ? 'border-transparent bg-accent text-accent-fg hover:bg-accent-hover' : 'border-line text-fg hover:bg-hover',
        className,
      )}
    />
  )
}
