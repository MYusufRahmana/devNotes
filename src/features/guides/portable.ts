import type { Category, Note } from '@/types'
import { LOCAL_IMAGE_PROTOCOL, blobStore } from '@/features/notes/localSource'
import { downloadBlob } from '@/lib/utils'
import { exportGuidePackage } from './package'

/** Loads an image for export: demo-mode blobs, DevNotes storage URLs or same-site files. */
async function loadImage(src: string): Promise<Blob> {
  if (src.startsWith(LOCAL_IMAGE_PROTOCOL)) {
    const blob = await blobStore.get(src.slice(LOCAL_IMAGE_PROTOCOL.length))
    if (!blob) throw new Error('gambar tidak ada di browser ini')
    return blob
  }
  const response = await fetch(src, { credentials: 'omit' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.blob()
}

/** Downloads `<slug>.devnotes-guide.zip`; returns warnings to show the user. */
export async function downloadGuidePackage(note: Note, category?: Category | null): Promise<string[]> {
  const result = await exportGuidePackage(note, { loadImage, category: category?.name ?? null })
  downloadBlob(result.blob as Blob, result.fileName)
  return result.warnings
}
