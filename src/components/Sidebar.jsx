// src/components/Sidebar.jsx
import { useEffect, useState, useCallback } from 'react'
import { Plus, X, History, FileText } from 'lucide-react'

export default function Sidebar({ activeDocId, onDocSelect, onDocCreate, onDocDelete, onRestoreVersion }) {
  const [docs, setDocs] = useState([])
  const [showVersions, setShowVersions] = useState(false)
  const [versions, setVersions] = useState([])

  const load = useCallback(async () => {
    try {
      const res = await window.inkcoach.listDocuments()
      setDocs(res?.documents || [])
    } catch (err) {
      console.error('Failed to load docs:', err)
    }
  }, [])

  useEffect(() => { load() }, [activeDocId, load])

  async function switchDoc(docId) {
    if (docId === activeDocId) return
    try {
      await onDocSelect(docId)
    } catch (err) {
      console.error('Failed to switch doc:', err)
    }
  }

  async function handleDelete(e, id) {
    e.stopPropagation()
    if (docs.length <= 1) return
    try {
      await onDocDelete(id)
      await load()
    } catch (err) {
      console.error('Failed to delete doc:', err)
    }
  }

  async function openVersions() {
    if (!activeDocId) return
    const res = await window.inkcoach.getVersions({ document_id: activeDocId })
    setVersions(res?.versions || [])
    setShowVersions(true)
  }

  function formatTime(iso) {
    if (!iso) return ''
    try {
      const d = new Date(iso)
      const now = new Date()
      if (d.toDateString() === now.toDateString()) {
        return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      }
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    } catch { return '' }
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-label">Documents</span>
        <button className="icon-btn" onClick={onDocCreate} title="New document"><Plus size={16} /></button>
      </div>

      <div className="doc-list">
        {docs.map(doc => (
          <div
            key={doc.id}
            className={`doc-item ${doc.id === activeDocId ? 'active' : ''}`}
            onClick={() => switchDoc(doc.id)}
          >
            <div className="doc-item-main">
              <div className="doc-item-title">{doc.title || 'Untitled'}</div>
              <div className="doc-item-meta">{doc.word_count || 0} words · {formatTime(doc.updated_at)}</div>
            </div>
            {docs.length > 1 && (
              <button className="icon-btn danger doc-delete" onClick={(e) => handleDelete(e, doc.id)} title="Delete"><X size={14} /></button>
            )}
          </div>
        ))}
      </div>

      <div className="sidebar-footer">
        <button className="btn-ghost" onClick={openVersions} disabled={!activeDocId}><History size={14} /> Version history</button>
      </div>

      {showVersions && (
        <div className="version-pop">
          <div className="version-head">
            <span className="version-title">Versions</span>
            <button className="icon-btn" onClick={() => setShowVersions(false)}><X size={14} /></button>
          </div>
          <div className="version-list">
            {versions.length === 0 && (
              <div className="empty"><FileText size={20} /><div className="empty-title">No snapshots yet</div></div>
            )}
            {versions.map(v => (
              <div key={v.id} className="version-item" onClick={() => { onRestoreVersion(v.id); setShowVersions(false) }}>
                <div className="version-item-time">{formatTime(v.saved_at)}</div>
                <div className="version-item-meta">{v.word_count} words</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  )
}