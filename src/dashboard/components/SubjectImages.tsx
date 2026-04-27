import { useRef, useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { fileToBase64 } from '@/lib/utils'
import type { ImageData } from '@/types'

interface SubjectImagesProps {
  selectedImages: ImageData[]
  onImagesChange: (images: ImageData[]) => void
}

// ── Hoisted outside component — no deps, stable reference ────────────────────
function collectFilesFromEntry(entry: FileSystemEntry): Promise<File[]> {
  return new Promise((resolve) => {
    if (entry.isFile) {
      ;(entry as FileSystemFileEntry).file(
        (file) => resolve([file]),
        () => resolve([])
      )
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      const allEntries: FileSystemEntry[] = []
      const readBatch = () => {
        reader.readEntries(async (batch) => {
          if (batch.length === 0) {
            const nested = await Promise.all(allEntries.map(collectFilesFromEntry))
            resolve(nested.flat())
          } else {
            allEntries.push(...batch)
            readBatch()
          }
        }, () => resolve([]))
      }
      readBatch()
    } else {
      resolve([])
    }
  })
}

export default function SubjectImages({ selectedImages, onImagesChange }: SubjectImagesProps) {
  const folderInputRef = useRef<HTMLInputElement>(null)
  const filesInputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const dragCounter = useRef(0)

  // ── Process files ────────────────────────────────────────────────────────────
  const processFiles = useCallback(async (files: File[]) => {
    const imageFiles = files.filter(f => f.type.startsWith('image/'))
    if (imageFiles.length === 0) {
      toast.error('No Images Found', { description: 'Please provide valid image files.' })
      return
    }
    try {
      const imagesData = await Promise.all(imageFiles.map(fileToBase64))
      const { db } = await import('@/lib/db')
      await db.saveImages(imagesData)
      onImagesChange(imagesData)
      toast.success('Images Loaded', { description: `Successfully loaded ${imagesData.length} image(s)` })
    } catch (e) {
      toast.error('Storage Error', { description: 'Failed to save images: ' + (e as Error).message })
    }
  }, [selectedImages, onImagesChange])

  // ── File input handler ───────────────────────────────────────────────────────
  const handleFileInput = async (files: FileList | null) => {
    if (!files) return
    await processFiles(Array.from(files))
  }

  // ── Drag & drop handlers ─────────────────────────────────────────────────────
  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current++
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) setIsDragging(true)
  }
  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current--
    if (dragCounter.current === 0) setIsDragging(false)
  }
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    dragCounter.current = 0

    // Use FileSystem API to support dropped folders recursively
    const items = Array.from(e.dataTransfer.items)
    const entries = items
      .map(item => item.webkitGetAsEntry())
      .filter((entry): entry is FileSystemEntry => entry !== null)

    if (entries.length > 0) {
      const nested = await Promise.all(entries.map(collectFilesFromEntry))
      await processFiles(nested.flat())
    } else {
      // Fallback for browsers without FileSystem API
      await processFiles(Array.from(e.dataTransfer.files))
    }
  }

  // ── Paste support (images + folders via FileSystem API) ──────────────────────
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      // Don't intercept if user is typing inside an input / textarea / contenteditable
      const active = document.activeElement as HTMLElement | null
      if (active) {
        const tag = active.tagName.toLowerCase()
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || active.isContentEditable) return
      }

      const items = e.clipboardData?.items
      if (!items || items.length === 0) return

      const allItems = Array.from(items)

      // Try FileSystem API first — supports folders pasted from file manager
      const entries = allItems
        .map(item => (item as DataTransferItem).webkitGetAsEntry?.())
        .filter((entry): entry is FileSystemEntry => entry !== null && entry !== undefined)

      if (entries.length > 0) {
        const hasDir = entries.some(e => e.isDirectory)
        toast.info(hasDir ? 'Reading folder…' : 'Pasting…')
        const nested = await Promise.all(entries.map(collectFilesFromEntry))
        await processFiles(nested.flat())
        return
      }

      // Fallback — plain image paste (screenshots, copied images from browser, etc.)
      const imageFiles = allItems
        .filter(i => i.type.startsWith('image/'))
        .map(i => i.getAsFile())
        .filter(Boolean) as File[]

      if (imageFiles.length > 0) {
        toast.info('Pasting image…')
        await processFiles(imageFiles)
      }
    }
    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [processFiles])

  // ── Remove image ─────────────────────────────────────────────────────────────
  const removeImage = async (idx: number) => {
    const updated = selectedImages.filter((_, i) => i !== idx)
    const { db } = await import('@/lib/db')
    await db.saveImages(updated)
    onImagesChange(updated)
  }

  return (
    <section style={sectionStyle}>
      <h2 style={h2Style}><span>📷</span> Subject Images</h2>

      {/* ── Drop Zone ── */}
      <div
        style={dropZoneStyle(isDragging)}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <div style={dropIconStyle}>{isDragging ? '📂' : '🖼️'}</div>
        <div style={dropTitleStyle}>
          {isDragging ? 'Release to add images or folders' : 'Drag & drop images or folders'}
        </div>
        <div style={dropSubStyle}>folders supported &nbsp;·&nbsp; or paste with <kbd style={kbdStyle}>Ctrl + V</kbd></div>

        {/* ── Buttons row ── */}
        <div style={{ display: 'flex', gap: 10, marginTop: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button id="selectFolderBtn" style={btnStyle} onClick={() => folderInputRef.current?.click()}>
            <span>📁</span> Choose Folder
          </button>
          <button id="selectImagesBtn" style={btnStyle} onClick={() => filesInputRef.current?.click()}>
            <span>🖼</span> Choose Images
          </button>
        </div>
      </div>

      {/* ── Hidden inputs ── */}
      <input ref={folderInputRef} type="file" style={{ display: 'none' }}
        // @ts-ignore
        webkitdirectory="true" multiple onChange={e => handleFileInput(e.target.files)} />
      <input ref={filesInputRef} type="file" accept="image/*" multiple style={{ display: 'none' }}
        onChange={e => handleFileInput(e.target.files)} />

      {/* ── Status bar ── */}
      <div style={infoText}>
        {selectedImages.length > 0
          ? `✓ ${selectedImages.length} image(s) selected`
          : 'No images selected — drag, choose, or paste'}
      </div>

      {/* ── Image strip ── */}
      {selectedImages.length > 0 && (
        <div id="subjectImageStrip" style={stripStyle}>
          {selectedImages.map((img, idx) => (
            <div key={idx} style={{ position: 'relative', flexShrink: 0 }}>
              <img
                src={img.data}
                title={img.name || `Image ${idx + 1}`}
                style={thumbStyle}
              />
              <button onClick={() => removeImage(idx)} style={removeBtnStyle}>✕</button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

// ── Styles ────────────────────────────────────────────────────────────────────
const sectionStyle: React.CSSProperties = {
  background: 'var(--surface)', borderRadius: 'var(--radius-xl)',
  border: '1px solid var(--border)', padding: 20, marginBottom: 10,
}
const h2Style: React.CSSProperties = {
  fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-3)',
  marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6,
  letterSpacing: '0.08em', textTransform: 'uppercase',
}
const dropZoneStyle = (active: boolean): React.CSSProperties => ({
  border: `2px dashed ${active ? 'var(--accent)' : 'var(--border)'}`,
  borderRadius: 'var(--radius-lg)',
  background: active ? 'rgba(99,102,241,0.08)' : 'var(--bg-2)',
  padding: '22px 16px',
  textAlign: 'center',
  transition: 'all 0.2s ease',
  cursor: 'default',
  marginBottom: 12,
  transform: active ? 'scale(1.01)' : 'scale(1)',
})
const dropIconStyle: React.CSSProperties = {
  fontSize: 32, marginBottom: 6, lineHeight: 1,
}
const dropTitleStyle: React.CSSProperties = {
  fontSize: '0.9rem', fontWeight: 600, color: 'var(--text)', marginBottom: 4,
}
const dropSubStyle: React.CSSProperties = {
  fontSize: '0.78rem', color: 'var(--text-3)',
}
const kbdStyle: React.CSSProperties = {
  background: 'var(--surface)', border: '1px solid var(--border)',
  borderRadius: 4, padding: '1px 5px', fontSize: '0.72rem',
  fontFamily: 'monospace', color: 'var(--text-2)',
}
const btnStyle: React.CSSProperties = {
  padding: '9px 18px', border: '1px solid var(--border)', borderRadius: 'var(--radius-full)',
  fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', background: 'var(--accent-dim)',
  color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6,
  fontFamily: 'inherit', minHeight: 38, transition: 'opacity 0.15s',
}
const infoText: React.CSSProperties = {
  fontSize: '0.813rem', color: 'var(--text-3)', padding: '8px 14px',
  background: 'var(--bg-2)', borderRadius: 'var(--radius-md)',
  textAlign: 'center', fontWeight: 500, border: '1px solid var(--border)',
}
const stripStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'row', gap: 8,
  overflowX: 'auto', padding: '10px 0 4px', marginTop: 8,
}
const thumbStyle: React.CSSProperties = {
  width: 60, height: 60, objectFit: 'cover', borderRadius: 10,
  border: '2px solid rgba(255,255,255,0.1)', display: 'block', background: '#252525',
}
const removeBtnStyle: React.CSSProperties = {
  position: 'absolute', top: -5, right: -5, width: 18, height: 18,
  borderRadius: '50%', background: '#EA4335', color: '#fff', border: 'none',
  fontSize: 9, fontWeight: 900, cursor: 'pointer', display: 'flex',
  alignItems: 'center', justifyContent: 'center', lineHeight: 1, padding: 0,
}
