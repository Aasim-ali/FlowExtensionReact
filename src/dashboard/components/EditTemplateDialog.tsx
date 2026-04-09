import { useState } from 'react'
import { toast } from 'sonner'
import type { PromptTemplate } from '@/types'

interface EditTemplateDialogProps {
  template: PromptTemplate | null
  onClose: () => void
  onSaved: () => void
}

export default function EditTemplateDialog({ template, onClose, onSaved }: EditTemplateDialogProps) {
  const [name, setName] = useState(template?.name || '')
  const [prompts, setPrompts] = useState<string[]>(template?.prompts || [''])

  const addPromptInput = () => setPrompts(p => [...p, ''])
  const removePromptInput = (idx: number) => { if (prompts.length > 1) setPrompts(p => p.filter((_, i) => i !== idx)) }
  const setPrompt = (idx: number, val: string) => { const n = [...prompts]; n[idx] = val; setPrompts(n) }

  const save = async () => {
    if (!name.trim()) { toast.error('Please enter a template name.'); return }
    const validPrompts = prompts.map(p => p.trim()).filter(Boolean)
    if (validPrompts.length === 0) { toast.error('At least one prompt is required.'); return }
    const result = await chrome.storage.local.get('promptTemplates')
    const existing: PromptTemplate[] = (result.promptTemplates as PromptTemplate[]) || []
    const newTemplate: PromptTemplate = { id: template?.id || `${Date.now()}`, name: name.trim(), prompts: validPrompts }
    const updated = template ? existing.map(t => t.id === template.id ? newTemplate : t) : [...existing, newTemplate]
    await chrome.storage.local.set({ promptTemplates: updated })
    toast.success(template ? 'Template Updated' : 'Template Created')
    onSaved()
  }

  return (
    <div style={overlay}>
      <div style={modalContent}>
        <div style={modalHeader}>
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text)', textTransform: 'none', letterSpacing: 0 }}>
            <span>📝</span> {template ? 'Edit Template' : 'New Template'}
          </h2>
          <span onClick={onClose} style={closeBtn}>×</span>
        </div>
        <div style={modalBody}>
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>Template Name:</label>
            <input id="templateName" type="text" placeholder="e.g., Jewelry Product Shots" value={name} onChange={e => setName(e.target.value)} style={textInput} />
          </div>
          <div>
            <label style={labelStyle}>Prompts:</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {prompts.map((p, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 14, background: 'var(--bg-2)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}>
                  <textarea
                    className="template-prompt-input-unique"
                    placeholder="Enter prompt..."
                    value={p}
                    onChange={e => setPrompt(idx, e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: '0.875rem', fontFamily: 'inherit', resize: 'vertical', minHeight: 74, background: 'var(--bg-3)', color: 'var(--text)', lineHeight: 1.6 }}
                  />
                  {prompts.length > 1 && (
                    <button className="remove-template-prompt" onClick={() => removePromptInput(idx)} style={{ padding: '5px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-full)', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-3)', background: 'transparent', fontFamily: 'inherit', marginTop: 4, alignSelf: 'flex-start' }}>✗</button>
                  )}
                </div>
              ))}
            </div>
            <button id="addTemplatePromptBtn" onClick={addPromptInput} style={{ marginTop: 10, padding: '7px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-full)', fontSize: '0.813rem', fontWeight: 600, cursor: 'pointer', background: 'var(--accent-dim)', color: 'var(--text)', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>＋</span> Add Another Prompt
            </button>
          </div>
        </div>
        <div style={modalFooter}>
          <button id="cancelEditBtn" onClick={onClose} style={btnSecondary}>Cancel</button>
          <button id="saveTemplateBtn" onClick={save} style={btnPrimary}><span>💾</span> Save Template</button>
        </div>
      </div>
    </div>
  )
}

const overlay: React.CSSProperties = { position: 'fixed', inset: 0, zIndex: 1001, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '5%' }
const modalContent: React.CSSProperties = { background: 'var(--bg-1)', borderRadius: 'var(--radius-2xl)', width: '90%', maxWidth: 600, boxShadow: 'var(--shadow-4)', display: 'flex', flexDirection: 'column', maxHeight: '85vh', border: '1px solid var(--border)' }
const modalHeader: React.CSSProperties = { padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-2)', borderRadius: '28px 28px 0 0' }
const closeBtn: React.CSSProperties = { width: 30, height: 30, borderRadius: '50%', color: 'var(--text-3)', fontSize: '1.3rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }
const modalBody: React.CSSProperties = { padding: 20, overflowY: 'auto', flexGrow: 1 }
const modalFooter: React.CSSProperties = { padding: '14px 20px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8, background: 'var(--bg-2)', borderRadius: '0 0 28px 28px' }
const labelStyle: React.CSSProperties = { display: 'block', marginBottom: 6, fontWeight: 600, color: 'var(--text-3)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em' }
const textInput: React.CSSProperties = { width: '100%', padding: '10px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: '0.875rem', fontFamily: 'inherit', background: 'var(--bg-3)', color: 'var(--text)' }
const btnSecondary: React.CSSProperties = { padding: '10px 20px', border: '1px solid var(--border)', borderRadius: 'var(--radius-full)', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer', background: 'var(--accent-dim)', color: 'var(--text)', fontFamily: 'inherit' }
const btnPrimary: React.CSSProperties = { background: 'var(--accent)', color: 'var(--accent-text)', border: 'none', borderRadius: 'var(--radius-full)', fontSize: '0.875rem', fontWeight: 700, cursor: 'pointer', padding: '10px 20px', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6 }
