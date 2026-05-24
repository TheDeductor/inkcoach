// src/components/StatusBar.jsx
export default function StatusBar({ wordCount, readability, tone, saveState }) {
  const readTime = Math.max(1, Math.round((wordCount || 0) / 200))
  const saveLabel = saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : ''
  const saveClass = saveState === 'saving' ? 'saving' : saveState === 'saved' ? '' : 'offline'

  return (
    <div className="statusbar">
      <span className="status-item">{wordCount || 0} words</span>
      <span className="status-item">{readTime} min read</span>
      {readability !== null && readability !== undefined && (
        <span className="status-item">Clarity {readability}/10</span>
      )}
      {tone && <span className="status-item" style={{ textTransform: 'capitalize' }}>{tone}</span>}

      <span className="status-spacer" />

      {saveLabel && (
        <span className="status-item">
          <span className={`status-dot ${saveClass}`} />
          {saveLabel}
        </span>
      )}
    </div>
  )
}