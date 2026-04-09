import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import type { PromptTemplate } from '@/types'
import EditTemplateDialog from './EditTemplateDialog'

interface ManageTemplatesDialogProps {
  onClose: () => void
  onUseTemplate: (template: PromptTemplate) => void
}

export default function ManageTemplatesDialog({ onClose, onUseTemplate }: ManageTemplatesDialogProps) {
  const [templates, setTemplates] = useState<PromptTemplate[]>([])
  const [editTemplate, setEditTemplate] = useState<PromptTemplate | null | 'new'>(null)

  const loadTemplates = async () => {
    const result = await chrome.storage.local.get('promptTemplates')
    setTemplates((result.promptTemplates as PromptTemplate[]) || [])
  }

  useEffect(() => { loadTemplates() }, [])

  const deleteTemplate = async (id: string) => {
    const updated = templates.filter(t => t.id !== id)
    await chrome.storage.local.set({ promptTemplates: updated })
    setTemplates(updated)
    toast.success('Template Deleted')
  }

  const onSaved = () => { setEditTemplate(null); loadTemplates() }

  if (editTemplate !== null) {
    return (
      <EditTemplateDialog
        template={editTemplate === 'new' ? null : editTemplate}
        onClose={() => setEditTemplate(null)}
        onSaved={onSaved}
      />
    )
  }

  return (
    <div style={overlay}>
      <div style={modalContent}>
        <div style={modalHeader}>
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text)', textTransform: 'none', letterSpacing: 0 }}>
            <span>📋</span> Manage Prompt Templates
          </h2>
          <span onClick={onClose} style={closeBtn}>×</span>
        </div>
        <div style={modalBody}>
          {templates.length === 0
            ? <p style={{ textAlign: 'center', color: 'var(--text-3)', fontSize: '0.875rem', padding: 32 }}>No saved templates yet.</p>
            : templates.map(t => (
              <div key={t.id} style={templateItem}>
                <div>
                  <h3 style={{ margin: '0 0 2px', fontSize: '0.9rem', color: 'var(--text)', fontWeight: 700 }}>{t.name}</h3>
                  <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-3)' }}>{t.prompts.length} prompt(s)</p>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button style={btnUse} onClick={() => { onUseTemplate(t); onClose() }}>Use</button>
                  <button style={btnEdit} onClick={() => setEditTemplate(t)}>Edit</button>
                  <button style={btnDelete} onClick={() => deleteTemplate(t.id)}>Delete</button>
                </div>
              </div>
            ))
          }
        </div>
        <div style={modalFooter}>
          <button id="openAddTemplateBtn" onClick={() => setEditTemplate('new')} style={btnPrimary}><span>＋</span> Create New Template</button>
        </div>
      </div>
    </div>
  )
}

const overlay: React.CSSProperties = { position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '5%' }
const modalContent: React.CSSProperties = { background: 'var(--bg-1)', borderRadius: 'var(--radius-2xl)', width: '90%', maxWidth: 600, boxShadow: 'var(--shadow-4)', display: 'flex', flexDirection: 'column', maxHeight: '85vh', border: '1px solid var(--border)' }
const modalHeader: React.CSSProperties = { padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-2)', borderRadius: '28px 28px 0 0' }
const closeBtn: React.CSSProperties = { width: 30, height: 30, borderRadius: '50%', color: 'var(--text-3)', fontSize: '1.3rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 200ms ease' }
const modalBody: React.CSSProperties = { padding: 20, overflowY: 'auto', flexGrow: 1, minHeight: 160 }
const modalFooter: React.CSSProperties = { padding: '14px 20px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8, background: 'var(--bg-2)', borderRadius: '0 0 28px 28px' }
const templateItem: React.CSSProperties = { background: 'var(--bg-2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '14px 16px', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }
const btnUse: React.CSSProperties = { padding: '6px 14px', borderRadius: 'var(--radius-full)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-text)', border: 'none', fontFamily: 'inherit' }
const btnEdit: React.CSSProperties = { padding: '6px 14px', borderRadius: 'var(--radius-full)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', background: 'var(--accent-dim)', color: 'var(--text-2)', border: '1px solid var(--border)', fontFamily: 'inherit' }
const btnDelete: React.CSSProperties = { padding: '6px 14px', borderRadius: 'var(--radius-full)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', background: 'var(--error-bg)', color: 'var(--error)', border: 'none', fontFamily: 'inherit' }
const btnPrimary: React.CSSProperties = { background: 'var(--accent)', color: 'var(--accent-text)', border: 'none', borderRadius: 'var(--radius-full)', fontSize: '0.875rem', fontWeight: 700, cursor: 'pointer', padding: '10px 20px', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6 }
