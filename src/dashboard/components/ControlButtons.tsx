interface ControlButtonsProps {
  isRunning: boolean
  hasResume: boolean
  canStart: boolean
  onStart: () => void
  onStop: () => void
  onResume: () => void
  onRestart: () => void
}

export default function ControlButtons({ isRunning, hasResume, canStart, onStart, onStop, onResume, onRestart }: ControlButtonsProps) {
  return (
    <section style={sectionStyle}>
      {!isRunning && !hasResume && (
        <button id="startBtn" onClick={onStart} disabled={!canStart} style={btnPrimary(false)}>
          <span>▶</span> Start Generation
        </button>
      )}
      {!isRunning && hasResume && (
        <>
          <button id="resumeBtn" onClick={onResume} style={btnPrimary(false)}>
            <span>▶</span> Resume Last Session
          </button>
          <button id="restartBtn" onClick={onRestart} style={btnDanger}>
            <span>↻</span> Start Fresh
          </button>
        </>
      )}
      {isRunning && (
        <button id="stopBtn" onClick={onStop} style={btnDanger}>
          <span>■</span> Stop
        </button>
      )}
    </section>
  )
}

const sectionStyle: React.CSSProperties = { background: 'var(--surface)', borderRadius: 'var(--radius-xl)', border: '1px solid var(--border)', padding: 20, marginBottom: 10 }
const btnPrimary = (disabled: boolean): React.CSSProperties => ({
  background: 'var(--accent)', color: 'var(--accent-text)', border: 'none',
  borderRadius: 'var(--radius-full)', fontSize: '0.938rem', fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer',
  width: '100%', minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  gap: 6, fontFamily: 'inherit', opacity: disabled ? 0.3 : 1,
  boxShadow: 'var(--shadow-2)', transition: 'all 200ms cubic-bezier(0.2, 0, 0, 1)',
})
const btnDanger: React.CSSProperties = {
  background: 'var(--error-bg)', color: 'var(--error)', border: '1px solid rgba(234,67,53,0.2)',
  borderRadius: 'var(--radius-full)', fontSize: '0.938rem', fontWeight: 700, cursor: 'pointer',
  width: '100%', minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  gap: 6, fontFamily: 'inherit', marginTop: 8, transition: 'all 200ms cubic-bezier(0.2, 0, 0, 1)',
}
