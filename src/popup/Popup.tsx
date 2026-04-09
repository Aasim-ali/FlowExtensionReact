export default function Popup() {
  const openDashboard = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/index.html') })
  }

  return (
    <div style={{
      width: 280,
      padding: '24px 20px 22px',
      fontFamily: "'Google Sans', 'Roboto', system-ui, sans-serif",
      background: '#0D0D0D',
      color: '#fff',
      WebkitFontSmoothing: 'antialiased',
      textAlign: 'center',
    }}>
      <div style={{
        width: 52, height: 52,
        background: '#fff',
        borderRadius: 14,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        margin: '0 auto 18px',
        fontSize: 24,
        color: '#0D0D0D',
        boxShadow: '0 4px 20px rgba(255,255,255,0.12)',
        cursor: 'default',
      }}>
        ⚡
      </div>
      <h1 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff', marginBottom: 6, letterSpacing: '-0.01em' }}>
        Flow Bot
      </h1>
      <p style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.4)', marginBottom: 20, lineHeight: 1.5 }}>
        Bulk AI image &amp; video generation<br />powered by Google Flow
      </p>
      <button
        id="openDashboard"
        onClick={openDashboard}
        style={{
          background: '#fff',
          color: '#0D0D0D',
          border: 'none',
          padding: '12px 24px',
          borderRadius: 9999,
          fontSize: '0.88rem',
          fontWeight: 700,
          cursor: 'pointer',
          width: '100%',
          fontFamily: "'Google Sans', 'Roboto', sans-serif",
          boxShadow: '0 2px 12px rgba(255,255,255,0.12)',
          transition: 'all 0.18s cubic-bezier(0.2,0,0,1)',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'rgba(255,255,255,0.9)'
          e.currentTarget.style.transform = 'translateY(-1px)'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = '#fff'
          e.currentTarget.style.transform = 'translateY(0)'
        }}
      >
        Open Dashboard
      </button>
    </div>
  )
}
