import { useEffect, useRef } from 'react'
import type { ConsoleLogEntry, ProgressState } from '@/types'

interface ProgressConsoleProps {
  logs: ConsoleLogEntry[]
  progress: ProgressState | null
  status: string
}

export default function ProgressConsole({ logs, progress, status }: ProgressConsoleProps) {
  const consoleRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTo({ top: consoleRef.current.scrollHeight, behavior: 'smooth' })
    }
  }, [logs])

  const pct = progress && progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0

  return (
    <section style={sectionStyle}>
      <h2 style={h2Style}><span>📊</span> Progress</h2>

      {/* Status */}
      {status && (
        <div style={statusStyle}>{status}</div>
      )}

      {/* Progress Bar */}
      {progress && progress.total > 0 && (
        <div id="progressBarWrapper" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78em', color: 'var(--text-3)', marginBottom: 5, fontWeight: 600 }}>
            <span>Generation Progress</span>
            <span id="progressText">{progress.current} / {progress.total} images</span>
          </div>
          <div style={{ background: 'var(--bg-3)', borderRadius: 'var(--radius-full)', height: 8, overflow: 'hidden' }}>
            <div id="progressBarFill" style={{ height: '100%', width: `${pct}%`, background: 'var(--info)', borderRadius: 'var(--radius-full)', transition: 'width 0.5s ease' }} />
          </div>
        </div>
      )}

      {/* Console */}
      <div id="console" ref={consoleRef} style={consoleStyle}>
        {logs.map(entry => (
          <div key={entry.id} className={`log-${entry.type}`}>
            <span className="log-timestamp">[{entry.timestamp}]</span> {entry.text}
          </div>
        ))}
      </div>
    </section>
  )
}

const sectionStyle: React.CSSProperties = { background: 'var(--surface)', borderRadius: 'var(--radius-xl)', border: '1px solid var(--border)', padding: 20, marginBottom: 10 }
const h2Style: React.CSSProperties = { fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-3)', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6, letterSpacing: '0.08em', textTransform: 'uppercase' }
const statusStyle: React.CSSProperties = { marginBottom: 10, padding: '11px 16px', background: 'rgba(66,133,244,0.1)', borderRadius: 'var(--radius-lg)', fontSize: '0.875rem', textAlign: 'center', fontWeight: 600, color: '#82b4ff', border: '1px solid rgba(66,133,244,0.2)' }
const consoleStyle: React.CSSProperties = { background: '#0A0A0A', color: 'rgba(255,255,255,0.75)', padding: '16px 18px', borderRadius: 'var(--radius-lg)', fontFamily: "'SF Mono', 'Cascadia Code', 'Roboto Mono', monospace", fontSize: '0.775rem', maxHeight: 260, overflowY: 'auto', lineHeight: 1.9, border: '1px solid var(--border)' }
