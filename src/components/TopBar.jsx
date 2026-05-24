// src/components/TopBar.jsx
import { useEffect, useState, useRef } from 'react'
import { Minus, Square, Copy as RestoreIcon, X, Sun, Moon, Download } from 'lucide-react'

export default function TopBar({ title, onTitleChange, theme, onToggleTheme, onExport }) {
  const [maximized, setMaximized] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!window.inkcoach?.window) return
    window.inkcoach.window.isMaximized().then(setMaximized)
    const off = window.inkcoach.window.onStateChange(({ maximized }) => setMaximized(maximized))
    return off
  }, [])

  // Close menu on outside click
  useEffect(() => {
    if (!showExport) return
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowExport(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showExport])

  const W = window.inkcoach?.window

  return (
    <div className="topbar">
      <div className="topbar-leading">
        <span className="brand-dot" />
        <span className="brand">InkCoach</span>

        {/* Export dropdown */}
        <div style={{ position: 'relative' }} ref={menuRef}>
          <button
            className="win-btn"
            onClick={() => setShowExport(p => !p)}
            title="Export"
            style={{ width: 32, height: 32, borderRadius: 'var(--radius-sm)' }}
          >
            <Download size={14} />
          </button>
          {showExport && (
            <div className="export-menu">
              <button className="export-item" onClick={() => { onExport?.('pdf'); setShowExport(false) }}>
                Export as PDF
              </button>
              <button className="export-item" onClick={() => { onExport?.('docx'); setShowExport(false) }}>
                Export as DOCX
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="topbar-drag" />

      <input
        className="doc-title-input"
        value={title}
        onChange={e => onTitleChange(e.target.value)}
        spellCheck={false}
        aria-label="Document title"
      />

      <div className="topbar-drag" />

      <button className="win-btn" onClick={onToggleTheme} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
        {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
      </button>

      <div className="win-controls">
        <button className="win-btn" onClick={() => W?.minimize()} aria-label="Minimize"><Minus size={14} /></button>
        <button className="win-btn" onClick={() => W?.maximize()} aria-label={maximized ? 'Restore' : 'Maximize'}>
          {maximized ? <RestoreIcon size={12} /> : <Square size={12} />}
        </button>
        <button className="win-btn close" onClick={() => W?.close()} aria-label="Close"><X size={14} /></button>
      </div>
    </div>
  )
}