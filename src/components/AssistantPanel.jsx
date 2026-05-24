// src/components/AssistantPanel.jsx

import { useEffect, useRef, useState } from 'react'
import {
  Sparkles,
  Wand2,
  MessageSquare,
  Send,
  Copy,
  RotateCcw,
  Check,
  AlertCircle,
  X
} from 'lucide-react'

const TABS = [
  { id: 'suggestions', label: 'Suggestions', icon: Sparkles },
  { id: 'rewrite',     label: 'Rewrite',     icon: Wand2 },
  { id: 'generate',    label: 'Generate',    icon: MessageSquare },
]

export default function AssistantPanel({
  grammarMatches,
  selectedText,
  onApplyFix
}) {
  const [tab, setTab] = useState('suggestions')
  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)
  const [activeAction, setActiveAction] = useState(null)
  const [error, setError] = useState(null)
  const currentStreamId = useRef(null)
  const [prompt, setPrompt] = useState('')
  const outputEndRef = useRef(null)
  const [dismissed, setDismissed] = useState(new Set())

  // Reset dismissed suggestions when grammar results change
  useEffect(() => {
    setDismissed(new Set())
  }, [grammarMatches])

  // Auto-scroll output as tokens arrive
  useEffect(() => {
    if (running && outputEndRef.current) {
      outputEndRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'end'
      })
    }
  }, [output, running])

  useEffect(() => {
    if (!window.inkcoach?.onStreamToken) return

    const off = window.inkcoach.onStreamToken((data) => {
      if (!data || data.id !== currentStreamId.current) return

      if (data.type === 'token') {
        setOutput(prev => prev + (data.text || ''))
      } else if (data.type === 'done') {
        setRunning(false)
        setActiveAction(null)
        currentStreamId.current = null
      } else if (data.type === 'error') {
        setError(data.text || data.message || 'AI error')
        setRunning(false)
        setActiveAction(null)
        currentStreamId.current = null
      }
    })

    return off
  }, [])

  async function startRewrite(tone) {
    if (!selectedText || running) return

    setOutput('')
    setError(null)
    setRunning(true)
    setActiveAction(tone)
    setTab('rewrite')

    const res = await window.inkcoach.rewriteStream(selectedText, tone)

    if (res?.error) {
      setError(res.error)
      setRunning(false)
      setActiveAction(null)
      return
    }

    currentStreamId.current = res.id
  }

  async function startGenerate() {
    if (!prompt.trim() || running) return

    setOutput('')
    setError(null)
    setRunning(true)
    setActiveAction('generate')

    const res = await window.inkcoach.generateStream(prompt.trim())

    if (res?.error) {
      setError(res.error)
      setRunning(false)
      setActiveAction(null)
      return
    }

    currentStreamId.current = res.id
  }

  function cancel() {
    currentStreamId.current = null
    setRunning(false)
    setActiveAction(null)
  }

  const visibleGrammarMatches = grammarMatches.filter(
    m => !dismissed.has(m._idx)
  )

  return (
    <aside className="aside">
      <div className="aside-tabs">
        {TABS.map(t => {
          const Icon = t.icon
          const badge =
            t.id === 'suggestions' && visibleGrammarMatches.length > 0
              ? visibleGrammarMatches.length
              : null

          return (
            <button
              key={t.id}
              className={`tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <Icon size={13} />
              {t.label}

              {badge !== null && (
                <span className="tab-badge">{badge}</span>
              )}
            </button>
          )
        })}
      </div>

      {/* Controls area */}
      <div className="aside-controls">
        {error && (
          <div className="error-banner">
            <AlertCircle size={13} />
            {error}
          </div>
        )}

        {tab === 'suggestions' && (
          <SuggestionsTab
            matches={visibleGrammarMatches}
            onApply={onApplyFix}
            onDismiss={(idx) => {
              setDismissed(prev => {
                const next = new Set(prev)
                next.add(idx)
                return next
              })
            }}
          />
        )}

        {tab === 'rewrite' && (
          <RewriteTab
            selectedText={selectedText}
            running={running}
            activeAction={activeAction}
            onAction={startRewrite}
          />
        )}

        {tab === 'generate' && (
          <GenerateTab
            prompt={prompt}
            onPromptChange={setPrompt}
            onGenerate={startGenerate}
            running={running && activeAction === 'generate'}
          />
        )}
      </div>

      {/* Output area */}
      {(output || (running && activeAction)) && (
        <div className="aside-output">
          <div className="output-box">
            <div className="output-scroll">
              <div className="output-content">
                {output}
                {running && <span className="cursor-blink" />}
                <span ref={outputEndRef} />
              </div>
            </div>

            <div className="output-actions">
              {running ? (
                <button className="btn-ghost" onClick={cancel}>
                  Cancel
                </button>
              ) : (
                <>
                  <button
                    className="btn-ghost"
                    onClick={() => navigator.clipboard.writeText(output)}
                  >
                    <Copy size={13} /> Copy
                  </button>

                  <button
                    className="btn-ghost"
                    onClick={() => setOutput('')}
                  >
                    <RotateCcw size={13} /> Clear
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}

function SuggestionsTab({ matches, onApply, onDismiss }) {
  if (matches.length === 0) {
    return (
      <div className="empty">
        <Check size={20} />
        <div className="empty-title">No issues found</div>
        <div>Suggestions appear here as you write.</div>
      </div>
    )
  }

  return (
    <>
      {matches.map((m) => (
        <div key={m._idx} className="sugg">
          <div className="sugg-head">
            <span className={`sugg-dot ${m.severity}`} />
            <span className="sugg-msg">{m.message}</span>

            <button
              className="sugg-dismiss"
              onClick={() => onDismiss(m._idx)}
              title="Dismiss"
              aria-label="Dismiss suggestion"
            >
              <X size={12} />
            </button>
          </div>

          <div className="sugg-text">
            <span className={m.severity === 'error' ? 'hi-err' : 'hi-warn'}>
              {m.wrong_text}
            </span>
          </div>

          {m.replacements?.length > 0 ? (
            <div className="sugg-fixes">
              {m.replacements.slice(0, 4).map((r, i) => (
                <button
                  key={i}
                  className="fix-btn"
                  onClick={() => onApply(m, r)}
                >
                  {r}
                </button>
              ))}
            </div>
          ) : (
            <div className="sugg-fixes">
              <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                No automatic fix available
              </span>
            </div>
          )}
        </div>
      ))}
    </>
  )
}

function RewriteTab({
  selectedText,
  running,
  activeAction,
  onAction
}) {
  const has = selectedText && selectedText.length > 0

  return (
    <>
      <div className="section-label">Selected passage</div>

      {has ? (
        <div className="selection-preview">{selectedText}</div>
      ) : (
        <div className="empty" style={{ padding: '24px 8px' }}>
          <Wand2 size={20} />
          <div className="empty-title">Select text in the editor</div>
          <div>Highlight a sentence or paragraph to rewrite it.</div>
        </div>
      )}

      <div className="section-label" style={{ marginTop: 16 }}>Style</div>

      <div className="action-grid">
        <ActionBtn
          title="Clearer"
          sub="Tighten and simplify"
          running={running && activeAction === 'neutral'}
          disabled={!has || running}
          onClick={() => onAction('neutral')}
        />
        <ActionBtn
          title="Formal"
          sub="Professional register"
          running={running && activeAction === 'formal'}
          disabled={!has || running}
          onClick={() => onAction('formal')}
        />
        <ActionBtn
          title="Casual"
          sub="Conversational tone"
          running={running && activeAction === 'casual'}
          disabled={!has || running}
          onClick={() => onAction('casual')}
        />
        <ActionBtn
          title="Persuasive"
          sub="Stronger argument"
          running={running && activeAction === 'persuasive'}
          disabled={!has || running}
          onClick={() => onAction('persuasive')}
        />
      </div>
    </>
  )
}

function GenerateTab({
  prompt,
  onPromptChange,
  onGenerate,
  running
}) {
  return (
    <>
      <div className="section-label">Prompt</div>

      <textarea
        className="prompt-textarea"
        placeholder="Describe what to write..."
        value={prompt}
        onChange={(e) => onPromptChange(e.target.value)}
      />

      <div style={{ marginTop: 12 }}>
        <button
          className="btn-primary"
          onClick={onGenerate}
          disabled={!prompt.trim() || running}
        >
          <Send size={13} />
          {running ? 'Generating...' : 'Generate'}
        </button>
      </div>
    </>
  )
}

function ActionBtn({
  title,
  sub,
  running,
  disabled,
  onClick
}) {
  return (
    <button
      className={`action ${running ? 'is-running' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      <div className="action-title">{title}</div>
      <div className="action-sub">{running ? 'Working...' : sub}</div>
    </button>
  )
}