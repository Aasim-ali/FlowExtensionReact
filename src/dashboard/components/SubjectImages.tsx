import { useRef } from 'react'
import { toast } from 'sonner'
import { fileToBase64 } from '@/lib/utils'
import type { ImageData } from '@/types'

interface SubjectImagesProps {
  selectedImages: ImageData[]
  onImagesChange: (images: ImageData[]) => void
}

export default function SubjectImages({ selectedImages, onImagesChange }: SubjectImagesProps) {
  const folderInputRef = useRef<HTMLInputElement>(null)
  const filesInputRef = useRef<HTMLInputElement>(null)

  const handleFileInput = async (files: FileList | null) => {
    if (!files) return
    const newFiles = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (newFiles.length === 0) return
    try {
      const imagesData = await Promise.all(newFiles.map(fileToBase64))
      // Persist to IndexedDB via chrome.storage helper
      const { db } = await import('@/lib/db')
      await db.saveImages(imagesData)
      onImagesChange(imagesData)
      toast.success('Images Loaded', { description: `Successfully loaded ${imagesData.length} image(s)` })
    } catch (e) {
      toast.error('Storage Error', { description: 'Failed to save images: ' + (e as Error).message })
    }
  }

  const removeImage = async (idx: number) => {
    const updated = selectedImages.filter((_, i) => i !== idx)
    const { db } = await import('@/lib/db')
    await db.saveImages(updated)
    onImagesChange(updated)
  }

  return (
    <section style={sectionStyle}>
      <h2 style={h2Style}><span>📷</span> Subject Images</h2>
      <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <button id="selectFolderBtn" style={btnSecondary} onClick={() => folderInputRef.current?.click()}>
          <span>📁</span> Choose Folder
        </button>
        <button id="selectImagesBtn" style={btnSecondary} onClick={() => filesInputRef.current?.click()}>
          <span>🖼</span> Choose Images
        </button>
      </div>
      <input ref={folderInputRef} type="file" style={{ display: 'none' }}
        // @ts-ignore
        webkitdirectory="true" multiple onChange={e => handleFileInput(e.target.files)} />
      <input ref={filesInputRef} type="file" accept="image/*" multiple style={{ display: 'none' }}
        onChange={e => handleFileInput(e.target.files)} />
      <div style={infoText}>
        {selectedImages.length > 0
          ? `✓ ${selectedImages.length} image(s) selected`
          : 'No images selected'}
      </div>
      {selectedImages.length > 0 && (
        <div id="subjectImageStrip" style={{ display: 'flex', flexDirection: 'row', gap: 8, overflowX: 'auto', padding: '10px 0 4px', marginTop: 8 }}>
          {selectedImages.map((img, idx) => (
            <div key={idx} style={{ position: 'relative', flexShrink: 0 }}>
              <img src={img.data} title={img.name || `Image ${idx + 1}`}
                style={{ width: 60, height: 60, objectFit: 'cover', borderRadius: 10, border: '2px solid rgba(255,255,255,0.1)', display: 'block', background: '#252525' }} />
              <button
                onClick={() => removeImage(idx)}
                style={{
                  position: 'absolute', top: -5, right: -5, width: 18, height: 18,
                  borderRadius: '50%', background: '#EA4335', color: '#fff', border: 'none',
                  fontSize: 9, fontWeight: 900, cursor: 'pointer', display: 'flex',
                  alignItems: 'center', justifyContent: 'center', lineHeight: 1, padding: 0,
                }}>✕</button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

const sectionStyle: React.CSSProperties = {
  background: 'var(--surface)', borderRadius: 'var(--radius-xl)',
  border: '1px solid var(--border)', padding: 20, marginBottom: 10,
}
const h2Style: React.CSSProperties = {
  fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-3)',
  marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6,
  letterSpacing: '0.08em', textTransform: 'uppercase',
}
const btnSecondary: React.CSSProperties = {
  padding: '10px 20px', border: '1px solid var(--border)', borderRadius: 'var(--radius-full)',
  fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer', background: 'var(--accent-dim)',
  color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6,
  fontFamily: 'inherit', minHeight: 40, flex: 1,
}
const infoText: React.CSSProperties = {
  fontSize: '0.813rem', color: 'var(--text-3)', padding: '10px 14px',
  background: 'var(--bg-2)', borderRadius: 'var(--radius-md)',
  textAlign: 'center', fontWeight: 500, border: '1px solid var(--border)',
}
