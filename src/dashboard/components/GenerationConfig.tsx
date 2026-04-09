import type { GenerationConfig } from '@/types'

interface GenerationConfigProps {
  config: GenerationConfig
  onChange: (config: GenerationConfig) => void
}

const cfgTab = (active: boolean): React.CSSProperties => ({
  padding: '5px 14px', border: 'none', borderRadius: 'var(--radius-full)',
  fontSize: '0.79rem', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
  whiteSpace: 'nowrap', lineHeight: 1.5,
  background: active ? 'var(--accent)' : 'transparent',
  color: active ? 'var(--accent-text)' : 'var(--text-3)',
  boxShadow: active ? '0 1px 4px rgba(0,0,0,0.4)' : 'none',
  transition: 'all 200ms cubic-bezier(0.2, 0, 0, 1)',
})

const tabGroup: React.CSSProperties = {
  display: 'flex', gap: 3, background: 'var(--bg-2)',
  borderRadius: 'var(--radius-full)', padding: 3,
  border: '1px solid var(--border)', flexWrap: 'wrap',
}

const cfgRow: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap',
}

const cfgLabel: React.CSSProperties = {
  fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-3)',
  textTransform: 'uppercase', letterSpacing: '0.08em', minWidth: 52, flexShrink: 0,
}

const selectStyle: React.CSSProperties = {
  width: '100%', padding: '7px 12px', border: '1px solid var(--border)',
  borderRadius: 'var(--radius-full)', fontSize: '0.82rem', fontFamily: 'inherit',
  fontWeight: 600, color: 'var(--text)', background: 'var(--bg-2)',
  cursor: 'pointer', appearance: 'auto',
}

export default function GenerationConfigSection({ config, onChange }: GenerationConfigProps) {
  const set = (key: keyof GenerationConfig, value: unknown) => onChange({ ...config, [key]: value } as GenerationConfig)

  const TabGroup = ({ options, value, onSelect }: { options: { label: string; value: string }[]; value: string; onSelect: (v: string) => void }) => (
    <div style={tabGroup}>
      {options.map(o => (
        <button key={o.value} style={cfgTab(value === o.value)} onClick={() => onSelect(o.value)}>{o.label}</button>
      ))}
    </div>
  )

  return (
    <section style={{ background: 'var(--surface)', borderRadius: 'var(--radius-xl)', border: '1px solid var(--border)', padding: '18px 20px', marginBottom: 10 }}>
      <h2 style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-3)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        <span>⚙️</span> Generation Config
      </h2>

      {/* Mode */}
      <div style={cfgRow}>
        <span style={cfgLabel}>Mode</span>
        <div id="cfgModeGroup" style={tabGroup}>
          <button style={cfgTab(config.mode === 'IMAGE')} onClick={() => set('mode', 'IMAGE')}>🖼 Image</button>
        </div>
      </div>

      {/* IMAGE options */}
      {config.mode === 'IMAGE' && (
        <div id="cfgImageOptions">
          <div style={cfgRow}>
            <span style={cfgLabel}>Ratio</span>
            <TabGroup
              options={[
                { label: '⬛ 16:9', value: 'LANDSCAPE' },
                { label: '▬ 4:3', value: 'LANDSCAPE_4_3' },
                { label: '⬜ 1:1', value: 'SQUARE' },
                { label: '▮ 3:4', value: 'PORTRAIT_3_4' },
                { label: '▯ 9:16', value: 'PORTRAIT' },
              ]}
              value={config.ratio || 'LANDSCAPE'}
              onSelect={v => set('ratio', v)}
            />
          </div>
          <div style={cfgRow}>
            <span style={cfgLabel}>Count</span>
            <TabGroup
              options={[{ label: '×1', value: '1' }, { label: '×2', value: '2' }, { label: '×3', value: '3' }, { label: '×4', value: '4' }]}
              value={String(config.count ?? 2)}
              onSelect={v => set('count', parseInt(v))}
            />
          </div>
          <div style={cfgRow}>
            <span style={cfgLabel}>Model</span>
            <div style={{ flex: 1, minWidth: 180 }}>
              <select id="cfgImageModel" style={selectStyle} value={config.aiModel || 'nano banana pro'} onChange={e => set('aiModel', e.target.value)}>
                <option value="nano banana pro">🍌 Nano Banana Pro</option>
                <option value="nano banana 2">🍌 Nano Banana 2</option>
                <option value="imagen 4">✨ Imagen 4</option>
              </select>
            </div>
          </div>
          <div style={cfgRow}>
            <span style={cfgLabel}>Quality</span>
            <TabGroup
              options={[{ label: '1k', value: '1k' }, { label: '2k', value: '2k' }, { label: '4k', value: '4k' }]}
              value={config.quality || '1k'}
              onSelect={v => set('quality', v)}
            />
            <span style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>⚠️ 4k is pro only.</span>
          </div>
          <div style={cfgRow}>
            <span style={cfgLabel}>Folder</span>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
              <input
                id="cfgFolderName"
                type="text"
                placeholder="Optional (e.g. MyProject)"
                value={config.folderName || ''}
                onChange={e => set('folderName', e.target.value)}
                style={{ width: '100%', maxWidth: 250, padding: '10px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: '0.875rem', fontFamily: 'inherit', background: 'var(--bg-3)', color: 'var(--text)' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* VIDEO options */}
      {config.mode === 'VIDEO' && (
        <div id="cfgVideoOptions">
          <div style={cfgRow}>
            <span style={cfgLabel}>Subject</span>
            <TabGroup
              options={[{ label: '🎞 Frames', value: 'VIDEO_FRAMES' }, { label: '🧩 Ingredients', value: 'VIDEO_REFERENCES' }]}
              value={config.subject || 'VIDEO_FRAMES'}
              onSelect={v => set('subject', v)}
            />
          </div>
          <div style={cfgRow}>
            <span style={cfgLabel}>Ratio</span>
            <TabGroup
              options={[{ label: '▯ 9:16', value: 'PORTRAIT' }, { label: '⬛ 16:9', value: 'LANDSCAPE' }]}
              value={config.ratio || 'LANDSCAPE'}
              onSelect={v => set('ratio', v)}
            />
          </div>
          <div style={cfgRow}>
            <span style={cfgLabel}>Count</span>
            <TabGroup
              options={[{ label: '×1', value: '1' }, { label: '×2', value: '2' }, { label: '×3', value: '3' }, { label: '×4', value: '4' }]}
              value={String(config.count ?? 2)}
              onSelect={v => set('count', parseInt(v))}
            />
          </div>
          <div style={cfgRow}>
            <span style={cfgLabel}>Model</span>
            <div style={{ flex: 1, minWidth: 180 }}>
              <select id="cfgVideoModel" style={selectStyle} value={config.aiModel || 'veo 3.1 - fast'} onChange={e => set('aiModel', e.target.value)}>
                <option value="veo 3.1 - fast">🎬 Veo 3.1 - Fast</option>
                <option value="veo 3.1 - quality">🎬 Veo 3.1 - Quality</option>
              </select>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
