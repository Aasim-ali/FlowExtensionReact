// Navbar component
export default function Navbar() {
  return (
    <nav style={{
      position: 'sticky', top: 0, zIndex: 200,
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      gap: 12, padding: '10px 20px',
      background: 'rgba(13,13,13,0.85)',
      borderBottom: '1px solid rgba(255,255,255,0.1)',
      backdropFilter: 'blur(20px)',
      WebkitBackdropFilter: 'blur(20px)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          width: 30, height: 30,
          borderRadius: 8, background: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '0.9rem', color: '#0D0D0D', flexShrink: 0,
        }}>⚡</div>
        <div>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff', letterSpacing: '-0.01em' }}>Flow Bot</div>
          <div style={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.45)', fontWeight: 500 }}>labs.google · automated</div>
        </div>
      </div>
    </nav>
  )
}
