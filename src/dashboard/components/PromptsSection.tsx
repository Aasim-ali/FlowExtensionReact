import { useState, useCallback } from 'react'
import type { PromptTemplate } from '@/types'
import ManageTemplatesDialog from './ManageTemplatesDialog'

interface PromptsSectionProps {
  prompts: string[]
  onChange: (prompts: string[]) => void
}

export default function PromptsSection({ prompts, onChange }: PromptsSectionProps) {
  const [showManage, setShowManage] = useState(false)

  const setPrompt = (idx: number, value: string) => {
    const next = [...prompts]
    next[idx] = value
    onChange(next)
  }

  const addPrompt = () => onChange([...prompts, ''])

  const removePrompt = (idx: number) => {
    if (prompts.length <= 1) return
    onChange(prompts.filter((_, i) => i !== idx))
  }

  const useTemplate = useCallback((template: PromptTemplate) => {
    onChange(template.prompts)
    setShowManage(false)
  }, [onChange])

  const placeholders = [
    'e.g., Ultra-realistic front view...',
    'e.g., Side view with dramatic lighting...',
    'e.g., Top-down perspective...',
    'e.g., Close-up detail shot...',
    'e.g., 45-degree angle showcase...',
  ]

  return (
    <section style={sectionStyle}>
      <h2 style={h2Style}><span>📝</span> Prompts</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {prompts.map((p, idx) => (
          <div key={idx} style={promptGroup}>
            <label style={labelStyle}>Prompt :</label>
            <textarea
              className={`prompt-input prompt-input-${idx}`}
              placeholder={placeholders[idx] || 'Enter prompt...'}
              value={p}
              onChange={e => setPrompt(idx, e.target.value)}
              style={textareaStyle}
            />
            {prompts.length > 1 && (
              <button onClick={() => removePrompt(idx)} style={removeBtn}>✗ Remove</button>
            )}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
        <button id="addPromptBtn" onClick={addPrompt} style={btnSecondary}><span>＋</span> Add Prompt</button>
        <button id="managePromptsBtn" onClick={() => setShowManage(true)} style={btnSecondary}><span>⚙</span> Manage Templates</button>
      </div>
      {showManage && <ManageTemplatesDialog onClose={() => setShowManage(false)} onUseTemplate={useTemplate} />}
    </section>
  )
}

const sectionStyle: React.CSSProperties = { background: 'var(--surface)', borderRadius: 'var(--radius-xl)', border: '1px solid var(--border)', padding: 20, marginBottom: 10 }
const h2Style: React.CSSProperties = { fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-3)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6, letterSpacing: '0.08em', textTransform: 'uppercase' }
const promptGroup: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, padding: 14, background: 'var(--bg-2)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }
const labelStyle: React.CSSProperties = { fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-3)' }
const textareaStyle: React.CSSProperties = { width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: '0.875rem', fontFamily: 'inherit', resize: 'vertical', minHeight: 74, background: 'var(--bg-3)', color: 'var(--text)', lineHeight: 1.6 }
const removeBtn: React.CSSProperties = { padding: '7px 14px', border: '1px solid rgba(234,67,53,0.2)', borderRadius: 'var(--radius-full)', fontSize: '0.813rem', fontWeight: 600, cursor: 'pointer', background: 'var(--error-bg)', color: 'var(--error)', fontFamily: 'inherit', marginTop: 4 }
const btnSecondary: React.CSSProperties = { padding: '10px 20px', border: '1px solid var(--border)', borderRadius: 'var(--radius-full)', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer', background: 'var(--accent-dim)', color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: 'inherit', flex: 1 }
