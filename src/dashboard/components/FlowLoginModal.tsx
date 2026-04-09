interface FlowLoginModalProps {
  visible: boolean
}

export default function FlowLoginModal({ visible }: FlowLoginModalProps) {
  if (!visible) return null
  return (
    <div id="flowLoginModal" style={{ display: 'flex', position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(10px)', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#1A1A1A', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 22, padding: '28px 24px', maxWidth: 290, width: '90%', textAlign: 'center', boxShadow: '0 24px 60px rgba(0,0,0,0.9)' }}>
        <div style={{ fontSize: '2rem', marginBottom: 12 }}>🔐</div>
        <h3 style={{ fontWeight: 700, color: '#fff', fontSize: '1rem', marginBottom: 8 }}>Login Required</h3>
        <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: '0.82rem', lineHeight: 1.6, marginBottom: 18 }}>
          Google Flow has redirected to the login page.<br />
          Please <strong style={{ color: 'rgba(255,255,255,0.75)' }}>sign in on the Flow tab</strong> to continue.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'rgba(255,255,255,0.3)', fontSize: '0.78rem' }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#fff', display: 'inline-block', animation: 'flowLoginPulse 1.2s infinite' }} />
          Waiting for login...
        </div>
      </div>
    </div>
  )
}
