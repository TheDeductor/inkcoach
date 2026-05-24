// src/App.jsx
import { useState, useEffect, useRef, useCallback } from 'react'
import TopBar from './components/TopBar.jsx'
import Sidebar from './components/Sidebar.jsx'
import Editor from './components/Editor.jsx'
import AssistantPanel from './components/AssistantPanel.jsx'
import StatusBar from './components/StatusBar.jsx'

const FONT_CHOICES = [
  { id: 'serif',  label: 'Charter (Serif)',  css: "'Charter','Iowan Old Style','Georgia',serif" },
  { id: 'lora',   label: 'Lora',             css: "'Lora','Georgia',serif" },
  { id: 'inter',  label: 'Inter',            css: "'Inter',system-ui,sans-serif" },
  { id: 'plex',   label: 'IBM Plex Sans',    css: "'IBM Plex Sans',sans-serif" },
  { id: 'mono',   label: 'JetBrains Mono',   css: "'JetBrains Mono',monospace" },
]

export default function App() {
  const [theme, setTheme] = useState('dark')
  const [fontId, setFontId] = useState('serif')

  // Document state
  const [activeDocId, setActiveDocId] = useState(null)
  const [docTitle, setDocTitle] = useState('Untitled')
  const [initialContent, setInitialContent] = useState('<p></p>')
  const [editorKey, setEditorKey] = useState(0)
  const [saveState, setSaveState] = useState('idle')

  // Editor stats
  const [wordCount, setWordCount] = useState(0)
  const [readability, setReadability] = useState(null)
  const [tone, setTone] = useState(null)
  const [selectedText, setSelectedText] = useState('')
  const [grammarMatches, setGrammarMatches] = useState([])

  const editorRef = useRef(null)
  const latestHTML = useRef('<p></p>')
  const latestPlain = useRef('')
  const autoSaveTimer = useRef(null)
  const isDirty = useRef(false)

  // ── Theme + font applied to :root ─────────────────────────────────────
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => {
    const font = FONT_CHOICES.find(f => f.id === fontId) || FONT_CHOICES[0]
    document.documentElement.style.setProperty('--editor-font', font.css)
  }, [fontId])

  // ── Boot ──────────────────────────────────────────────────────────────
  useEffect(() => {
    async function boot() {
      if (!window.inkcoach) return
      try {
        const t = await window.inkcoach.getSetting({ key: 'theme' })
        if (t?.value === 'light' || t?.value === 'dark') setTheme(t.value)
        const f = await window.inkcoach.getSetting({ key: 'editorFont' })
        if (f?.value) setFontId(f.value)
      } catch {}

      const list = await window.inkcoach.listDocuments()
      const docs = list?.documents || []
      if (docs.length === 0) {
        const created = await window.inkcoach.createDocument({ title: 'Untitled' })
        if (created?.document) openDoc(created.document)
      } else {
        const full = await window.inkcoach.loadDocument({ id: docs[0].id })
        if (full?.document) openDoc(full.document)
      }
    }
    boot()
  }, [])

  // ── Open a document ───────────────────────────────────────────────────
  function openDoc(doc) {
    setActiveDocId(doc.id)
    setDocTitle(doc.title || 'Untitled')
    setInitialContent(normalizeContent(doc.content))
    setEditorKey(k => k + 1)
    setWordCount(doc.word_count || 0)
    setReadability(null)
    setTone(null)
    setGrammarMatches([])
    setSelectedText('')
    latestHTML.current = normalizeContent(doc.content)
    latestPlain.current = ''
    isDirty.current = false
    setSaveState('idle')
  }

  function normalizeContent(content) {
    if (!content) return '<p></p>'
    const trimmed = String(content).trim()
    if (trimmed.startsWith('<')) return trimmed
    const esc = trimmed.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return esc.split(/\n+/).map(l => `<p>${l || '<br>'}</p>`).join('') || '<p></p>'
  }

  // ── Editor callbacks ──────────────────────────────────────────────────
  const handleEditorUpdate = useCallback(({ html, text }) => {
    latestHTML.current = html
    latestPlain.current = text
    isDirty.current = true
    scheduleAutoSave()
  }, [])

const handleAnalysis = useCallback((result) => {
    setWordCount(result.word_count ?? 0)
    if (result.readability != null) setReadability(result.readability)
    if (result.tone != null) setTone(result.tone)

    // Use the exact text that LanguageTool analyzed, not the current text
    // which may have changed during the debounce + network round-trip
    const plain = result._analyzedText || latestPlain.current
    const currentPlain = latestPlain.current

    // Only apply matches if the text hasn't changed significantly
    // (prevents stale highlights on completely different text)
    if (plain !== currentPlain && Math.abs(plain.length - currentPlain.length) > 20) {
      // Text changed too much — discard these results, a new analysis is coming
      return
    }

    const enriched = (result.grammar || []).map((m, i) => {
      const wrongText = plain.slice(m.start, m.end)
      return {
        ...m,
        _idx: i,
        wrong_text: wrongText,
        // Verify the wrong text actually exists in current editor text
        _valid: currentPlain.includes(wrongText),
      }
    }).filter(m => m._valid && m.wrong_text.length > 0)

    setGrammarMatches(enriched)
  }, [])

  // ── Auto-save ─────────────────────────────────────────────────────────
  function scheduleAutoSave() {
    if (!activeDocId) return
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current)
    autoSaveTimer.current = setTimeout(doSave, 1500)
  }

  async function doSave() {
    if (!activeDocId || !isDirty.current) return
    setSaveState('saving')
    try {
      await window.inkcoach.saveDocument({
        id: activeDocId, title: docTitle,
        content: latestHTML.current, word_count: wordCount,
      })
      isDirty.current = false
      setSaveState('saved')
      setTimeout(() => setSaveState(p => p === 'saved' ? 'idle' : p), 1500)
    } catch (err) {
      console.error('Auto-save failed:', err)
      setSaveState('idle')
    }
  }

  useEffect(() => {
    if (!activeDocId) return
    isDirty.current = true
    scheduleAutoSave()
  }, [docTitle])

  // ── Document actions ──────────────────────────────────────────────────
  async function handleDocSelect(docId) {
    if (docId === activeDocId) return
    if (isDirty.current) await doSave()
    const res = await window.inkcoach.loadDocument({ id: docId })
    if (res?.document) openDoc(res.document)
  }

  async function handleDocCreate() {
    if (isDirty.current) await doSave()
    const res = await window.inkcoach.createDocument({ title: 'Untitled' })
    if (res?.document) openDoc(res.document)
  }

  async function handleDocDelete(docId) {
    await window.inkcoach.deleteDocument({ id: docId })
    if (docId === activeDocId) {
      const list = await window.inkcoach.listDocuments()
      const docs = list?.documents || []
      if (docs.length === 0) {
        const created = await window.inkcoach.createDocument({ title: 'Untitled' })
        if (created?.document) openDoc(created.document)
      } else {
        const full = await window.inkcoach.loadDocument({ id: docs[0].id })
        if (full?.document) openDoc(full.document)
      }
    }
  }

  async function handleRestoreVersion(versionId) {
    const res = await window.inkcoach.restoreVersion({ version_id: versionId })
    if (!res?.version) return
    setInitialContent(normalizeContent(res.version.content))
    setEditorKey(k => k + 1)
    latestHTML.current = normalizeContent(res.version.content)
    isDirty.current = true
    scheduleAutoSave()
  }

  function handleApplyFix(match, replacement) {
    if (!editorRef.current) return
    const applied = editorRef.current.replaceFirst(match.wrong_text, replacement)
    if (applied) setGrammarMatches(prev => prev.filter(m => m._idx !== match._idx))
  }

  // ── Settings ──────────────────────────────────────────────────────────
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    window.inkcoach?.setSetting({ key: 'theme', value: next })
  }
  //
async function handleExport(format) {
    const html = latestHTML.current
    const name = docTitle || 'document'
    try {
      if (format === 'pdf') {
        const res = await window.inkcoach.exportPDF(html, name)
        if (res?.error) console.error('PDF export failed:', res.error)
      } else if (format === 'docx') {
        const res = await window.inkcoach.exportDOCX(html, name)
        if (res?.error) console.error('DOCX export failed:', res.error)
      }
    } catch (err) {
      console.error('Export failed:', err)
    }
  }
  function changeFont(id) {
    setFontId(id)
    window.inkcoach?.setSetting({ key: 'editorFont', value: id })
  }

  return (

    <div className="app">
      <TopBar
        title={docTitle}
        onTitleChange={setDocTitle}
        theme={theme}
        onToggleTheme={toggleTheme}
        onExport={handleExport}
      />
      <div className="app-body">
        <Sidebar
          activeDocId={activeDocId}
          onDocSelect={handleDocSelect}
          onDocCreate={handleDocCreate}
          onDocDelete={handleDocDelete}
          onRestoreVersion={handleRestoreVersion}
        />
        <div className="main">
          <Editor
            key={editorKey}
            ref={editorRef}
            initialContent={initialContent}
            fonts={FONT_CHOICES}
            fontId={fontId}
            onFontChange={changeFont}
            onUpdate={handleEditorUpdate}
            onSelectionChange={setSelectedText}
            onAnalysis={handleAnalysis}
          />
        </div>
        <AssistantPanel
          grammarMatches={grammarMatches}
          selectedText={selectedText}
          onApplyFix={handleApplyFix}
        />
      </div>
      <StatusBar
        wordCount={wordCount}
        readability={readability}
        tone={tone}
        saveState={saveState}
      />
    </div>
  )
}