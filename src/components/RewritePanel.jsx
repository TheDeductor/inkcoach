// src/components/RewritePanel.jsx
// Week 4 change: uses streaming.
// useEffect subscribes to window.inkcoach.onStreamToken on mount.
// When a token arrives: append to output string → React re-renders → user sees text grow.
// When {type:'done'} arrives: set loading=false, stream complete.

import { useState, useEffect, useRef } from 'react'

export default function RewritePanel({ theme, selectedText }) {
  const [output, setOutput] = useState('')
  const [loading, setLoading] = useState(false)
  const [activeAction, setActiveAction] = useState(null)
  const [generatePrompt, setGeneratePrompt] = useState('')
  const [showGenerateInput, setShowGenerateInput] = useState(false)

  // Track if a stream is currently active
  const streamingRef = useRef(false)

  const hasSelection = selectedText && selectedText.length > 0

  // ── Subscribe to stream tokens ──────────────────────────────────────────────
  useEffect(() => {
    if (!window.inkcoach?.onStreamToken) return

    // Register listener — returns cleanup fn
    const cleanup = window.inkcoach.onStreamToken((data) => {
      if (!streamingRef.current) return   // ignore stale tokens

      if (data.type === 'token') {
        setOutput(prev => prev + data.text)
      } else if (data.type === 'done') {
        streamingRef.current = false
        setLoading(false)
        setActiveAction(null)
      } else if (data.type === 'error') {
        setOutput(prev => prev + '\n[Error: ' + data.text + ']')
        streamingRef.current = false
        setLoading(false)
        setActiveAction(null)
      }
    })

    return cleanup   // cleanup on component unmount
  }, [])

  // ── Actions ────────────────────────────────────────────────────────────────

  async function handleRewrite(tone) {
    if (!hasSelection || loading) return
    setLoading(true)
    setActiveAction(tone)
    setOutput('')           // clear previous output
    streamingRef.current = true

    await window.inkcoach.rewriteStream(selectedText, tone)
    // Tokens will now arrive via onStreamToken listener above
  }

  async function handleGenerate() {
    if (!generatePrompt.trim() || loading) return
    setLoading(true)
    setActiveAction('generate')
    setOutput('')
    streamingRef.current = true

    await window.inkcoach.generateStream(generatePrompt)
    setShowGenerateInput(false)
  }

  function copyOutput() {
    navigator.clipboard.writeText(output)
  }

  function cancelStream() {
    // Stops UI from accepting more tokens
    // Python will finish its current generation but output is discarded
    streamingRef.current = false
    setLoading(false)
    setActiveAction(null)
  }

  // ── Styles ─────────────────────────────────────────────────────────────────

  const btnStyle = (active) => ({
    padding: '5px 14px',
    borderRadius: 4,
    border: `1px solid ${theme.border}`,
    background: active ? theme.statusBg : 'transparent',
    color: active ? '#fff' : theme.topText,
    cursor: loading ? 'not-allowed' : 'pointer',
    fontSize: 12,
    fontWeight: 500,
    opacity: loading && !active ? 0.4 : 1,
    transition: 'all 0.15s',
  })

  return (
    <div style={{
      borderTop: `1px solid ${theme.border}`,
      background: theme.topBg,
      padding: '8px 16px',
    }}>

      {/* Button Row */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>

        <span style={{ fontSize: 11, color: theme.topText, opacity: 0.6, marginRight: 4, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {hasSelection
            ? `"${selectedText.slice(0, 25)}${selectedText.length > 25 ? '…' : ''}"`
            : 'Select text to rewrite'}
        </span>

        <ActionButton
          label="✨ Rewrite"
          loadingLabel="⏳ Rewriting…"
          action="neutral"
          activeAction={activeAction}
          loading={loading}
          disabled={!hasSelection}
          style={btnStyle(activeAction === 'neutral')}
          onClick={() => handleRewrite('neutral')}
        />
        <ActionButton
          label="🎩 Formal"
          loadingLabel="⏳ Working…"
          action="formal"
          activeAction={activeAction}
          loading={loading}
          disabled={!hasSelection}
          style={btnStyle(activeAction === 'formal')}
          onClick={() => handleRewrite('formal')}
        />
        <ActionButton
          label="😎 Casual"
          loadingLabel="⏳ Working…"
          action="casual"
          activeAction={activeAction}
          loading={loading}
          disabled={!hasSelection}
          style={btnStyle(activeAction === 'casual')}
          onClick={() => handleRewrite('casual')}
        />
        <ActionButton
          label="💬 Persuasive"
          loadingLabel="⏳ Working…"
          action="persuasive"
          activeAction={activeAction}
          loading={loading}
          disabled={!hasSelection}
          style={btnStyle(activeAction === 'persuasive')}
          onClick={() => handleRewrite('persuasive')}
        />

        <button
          style={btnStyle(showGenerateInput)}
          onClick={() => setShowGenerateInput(prev => !prev)}
          disabled={loading}
        >
          ✍️ Generate
        </button>

        {/* Cancel button shown while streaming */}
        {loading && (
          <button
            style={{ ...btnStyle(false), borderColor: '#F87171', color: '#F87171' }}
            onClick={cancelStream}
          >
            ✕ Cancel
          </button>
        )}
      </div>

      {/* Generate Input Row */}
      {showGenerateInput && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input
            type="text"
            placeholder="Describe what to write... (press Enter)"
            value={generatePrompt}
            onChange={e => setGeneratePrompt(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleGenerate()}
            autoFocus
            style={{
              flex: 1,
              padding: '4px 10px',
              borderRadius: 4,
              border: `1px solid ${theme.border}`,
              background: theme.editorBg,
              color: theme.text,
              fontSize: 13,
              outline: 'none',
            }}
          />
          <button
            style={btnStyle(activeAction === 'generate')}
            onClick={handleGenerate}
            disabled={!generatePrompt.trim() || loading}
          >
            {activeAction === 'generate' ? '⏳' : 'Go'}
          </button>
        </div>
      )}

      {/* Streaming Output Box */}
      {(output || loading) && (
        <div style={{
          marginTop: 8,
          padding: '10px 12px',
          background: theme.editorBg,
          borderRadius: 4,
          border: `1px solid ${theme.border}`,
          fontSize: 13,
          color: theme.text,
          lineHeight: 1.7,
          minHeight: 40,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <span style={{ flex: 1, whiteSpace: 'pre-wrap' }}>
              {output}
              {/* Blinking cursor while streaming */}
              {loading && <span style={{ animation: 'blink 1s infinite', marginLeft: 2 }}>▌</span>}
            </span>

            {!loading && output && (
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button onClick={copyOutput} style={{ ...btnStyle(false), fontSize: 11 }} title="Copy">
                  📋 Copy
                </button>
                <button onClick={() => setOutput('')} style={{ ...btnStyle(false), fontSize: 11 }} title="Dismiss">
                  ✕
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Blinking cursor CSS */}
      <style>{`
        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
      `}</style>
    </div>
  )
}

// Small helper to avoid repeating button logic
function ActionButton({ label, loadingLabel, action, activeAction, loading, disabled, style, onClick }) {
  const isActive = activeAction === action
  return (
    <button style={style} onClick={onClick} disabled={disabled || (loading && !isActive)}>
      {isActive ? loadingLabel : label}
    </button>
  )
}