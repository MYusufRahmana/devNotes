import { useCallback, useEffect, useState } from 'react'

/**
 * Reader progress for one guide, stored only on this device.
 * It never touches the note, so visitors can use guides on notes they cannot edit.
 */
export interface ActionProgress {
  step: number
  done: string[]
}
export interface GuideProgress {
  action: string | null
  actions: Record<string, ActionProgress>
}

const EMPTY: GuideProgress = { action: null, actions: {} }
const key = (scope: string) => `devnotes:guide-progress:v1:${scope}`

function read(scope: string): GuideProgress {
  try {
    const raw = localStorage.getItem(key(scope))
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as GuideProgress
    if (!parsed || typeof parsed !== 'object' || typeof parsed.actions !== 'object') return EMPTY
    return { action: typeof parsed.action === 'string' ? parsed.action : null, actions: parsed.actions ?? {} }
  } catch {
    return EMPTY
  }
}

function write(scope: string, value: GuideProgress) {
  try {
    localStorage.setItem(key(scope), JSON.stringify(value))
  } catch {
    /* private mode or storage full: progress just isn't remembered */
  }
}

/** `persist = false` (editor preview) keeps progress in memory only. */
export function useGuideProgress(scope: string, persist = true) {
  const [state, setState] = useState<GuideProgress>(() => (persist ? read(scope) : EMPTY))

  useEffect(() => {
    if (persist) setState(read(scope))
  }, [scope, persist])

  const update = useCallback(
    (fn: (p: GuideProgress) => GuideProgress) => {
      setState((prev) => {
        const next = fn(prev)
        if (persist) write(scope, next)
        return next
      })
    },
    [scope, persist],
  )

  return [state, update] as const
}
