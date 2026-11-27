import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { ImageOff } from 'lucide-react'
import type { GuideImage, GuideMarker } from '@/features/guides/schema'
import { isPendingSrc } from '@/features/guides/schema'
import { useImageSrc } from '@/components/notes/SmartImage'
import { cn } from '@/lib/utils'

/**
 * The original photo with numbered markers on top. Marker positions are stored
 * as percentages of the full image, so they stay on the right spot at any width
 * and with or without a crop.
 */
export function GuideStage({
  image,
  markers,
  highlighted,
  selected,
  onSelect,
  edit,
  maxHeight,
  onNaturalSize,
}: {
  image: GuideImage
  markers: GuideMarker[]
  /** Markers to emphasise; null = all shown normally. */
  highlighted?: Set<string> | null
  selected?: string | null
  onSelect?: (id: string) => void
  /** Editor mode: full image, drag/arrow-key to move, click on the photo to add. */
  edit?: {
    onAdd: (x: number, y: number) => void
    onMove: (id: string, x: number, y: number) => void
  }
  maxHeight?: string
  onNaturalSize?: (w: number, h: number) => void
}) {
  const src = useImageSrc(isPendingSrc(image.src) ? null : image.src)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; moved: boolean; x: number; y: number } | null>(null)

  const W = image.width ?? natural?.w ?? 4
  const H = image.height ?? natural?.h ?? 3
  const crop = edit ? undefined : image.crop
  const ratio = crop ? (crop.w * W) / (crop.h * H) : W / H

  const outer: CSSProperties = { aspectRatio: String(ratio) }
  if (maxHeight) outer.width = `min(100%, calc(${maxHeight} * ${ratio}))`
  const inner: CSSProperties = crop
    ? {
        position: 'absolute',
        left: `${(-crop.x / crop.w) * 100}%`,
        top: `${(-crop.y / crop.h) * 100}%`,
        width: `${(100 / crop.w) * 100}%`,
        height: `${(100 / crop.h) * 100}%`,
      }
    : { position: 'absolute', inset: 0 }

  const spotlight = Boolean(highlighted && highlighted.size) || Boolean(selected)

  function percentFrom(e: { clientX: number; clientY: number }) {
    const rect = boxRef.current!.getBoundingClientRect()
    const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100
    return { x: clamp(((e.clientX - rect.left) / rect.width) * 100), y: clamp(((e.clientY - rect.top) / rect.height) * 100) }
  }

  function onMarkerPointerDown(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (!edit) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id, moved: false, x: e.clientX, y: e.clientY }
  }
  function onMarkerPointerMove(e: PointerEvent<HTMLButtonElement>) {
    if (!edit || !drag.current) return
    if (!drag.current.moved && Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) < 4) return
    drag.current.moved = true
    const p = percentFrom(e)
    edit.onMove(drag.current.id, p.x, p.y)
  }
  function onMarkerKey(e: KeyboardEvent<HTMLButtonElement>, m: GuideMarker) {
    if (!edit) return
    const step = e.shiftKey ? 2 : 0.5
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (!d) return
    e.preventDefault()
    edit.onMove(m.id, Math.min(100, Math.max(0, m.x + d[0])), Math.min(100, Math.max(0, m.y + d[1])))
  }

  return (
    <div
      className={cn('guide-stage relative mx-auto w-full overflow-hidden rounded-lg bg-[#121822]', edit && 'select-none')}
      style={outer}
    >
      <div
        ref={boxRef}
        style={inner}
        className={cn(edit && 'cursor-crosshair')}
        onClick={(e) => {
          if (!edit || e.target !== e.currentTarget.querySelector('img')) return
          const p = percentFrom(e)
          edit.onAdd(p.x, p.y)
        }}
      >
        {src && !failed ? (
          <img
            src={src}
            alt={image.alt}
            draggable={false}
            onLoad={(e) => {
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget
              setNatural({ w, h })
              onNaturalSize?.(w, h)
            }}
            onError={() => setFailed(true)}
            className={cn('guide-photo block size-full max-h-none rounded-none', spotlight && 'is-dimmed')}
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1 text-[13px] text-white/60">
            <ImageOff className="size-5" />
            {isPendingSrc(image.src) ? 'Gambar belum selesai diunggah' : failed ? 'Foto tidak dapat dimuat' : 'Memuat foto…'}
          </div>
        )}

        {edit && image.crop && (
          <div
            aria-hidden
            className="pointer-events-none absolute rounded-sm border-2 border-dashed border-white/80"
            style={{
              left: `${image.crop.x}%`,
              top: `${image.crop.y}%`,
              width: `${image.crop.w}%`,
              height: `${image.crop.h}%`,
              boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.45)',
            }}
          />
        )}

        {markers.map((m, i) => {
          const isSel = selected === m.id
          const isHi = isSel || Boolean(highlighted?.has(m.id))
          const dim = spotlight && !isHi
          return (
            <button
              key={m.id}
              type="button"
              aria-label={`Penanda ${i + 1}: ${m.label || 'tanpa nama'}${edit ? ' — seret atau pakai tombol panah untuk memindahkan' : ''}`}
              aria-pressed={edit ? undefined : isSel}
              title={`${i + 1}. ${m.label}`}
              onClick={(e) => {
                e.stopPropagation()
                if (drag.current?.moved) {
                  drag.current = null
                  return
                }
                drag.current = null
                onSelect?.(m.id)
              }}
              onPointerDown={(e) => onMarkerPointerDown(e, m.id)}
              onPointerMove={onMarkerPointerMove}
              onPointerUp={() => {
                if (drag.current && !drag.current.moved) drag.current = null
              }}
              onKeyDown={(e) => onMarkerKey(e, m)}
              className={cn('guide-marker', isHi && 'is-hi', isSel && 'is-sel', dim && 'is-dim', edit && 'touch-none cursor-grab')}
              style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.size}%` }}
            >
              <span className="guide-marker-ring" aria-hidden />
              <span className="guide-marker-badge" aria-hidden>
                {i + 1}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
