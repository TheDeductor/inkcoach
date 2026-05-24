// src/components/Editor.jsx
import { forwardRef, useImperativeHandle, useRef, useEffect, useCallback } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import Typography from '@tiptap/extension-typography'
import {
  Bold, Italic, Heading1, Heading2, Heading3,
  List, ListOrdered, Link2, Undo, Redo,
} from 'lucide-react'

function debounce(fn, ms) {
  let t
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) }
}

const Editor = forwardRef(function Editor(
  { initialContent, fonts = [], fontId, onFontChange, onUpdate, onSelectionChange, onAnalysis },
  ref,

) {
  const debouncedAnalyze = useRef(
    debounce(async (text) => {
      if (!window.inkcoach) return
      const res = await window.inkcoach.analyze(text)
      // Attach the exact text that was analyzed so App can slice offsets correctly
      onAnalysis({ ...res, _analyzedText: text })
    }, 450),
  ).current

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
        horizontalRule: false,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      }),
      Placeholder.configure({ placeholder: 'Start writing…' }),
      Typography,
    ],
    content: initialContent || '<p></p>',
    autofocus: 'end',
    onUpdate: ({ editor }) => {
      const html = editor.getHTML()
      const text = editor.getText()
      onUpdate?.({ html, text })
      debouncedAnalyze(text)
    },
    onSelectionUpdate: ({ editor }) => {
      const { from, to } = editor.state.selection
      const text = editor.state.doc.textBetween(from, to, ' ').trim()
      onSelectionChange?.(text)
    },
  })

  // Expose imperative methods to App
  useImperativeHandle(ref, () => ({
    getText: () => editor?.getText() || '',
    getHTML: () => editor?.getHTML() || '',
    /** Replace the first occurrence of `find` with `replace`. Returns true if applied. */
    replaceFirst: (find, replace) => {
      if (!editor || !find) return false
      const doc = editor.state.doc
      let target = null
      doc.descendants((node, pos) => {
        if (target || !node.isText) return
        const idx = node.text.indexOf(find)
        if (idx >= 0) {
          target = { from: pos + idx, to: pos + idx + find.length }
          return false
        }
      })
      if (!target) return false
      editor.chain().focus().setTextSelection(target).insertContent(replace).run()
      return true
    },
  }), [editor])

  // Run an initial analysis once the editor mounts with content
  useEffect(() => {
    if (!editor) return
    const text = editor.getText()
    if (text.trim()) debouncedAnalyze(text)
  }, [editor])

  if (!editor) return <div className="editor-wrap" />

  return (
    <>
      <Toolbar editor={editor} fonts={fonts} fontId={fontId} onFontChange={onFontChange} />
      <div className="editor-wrap">
        <div className="editor-canvas">
          <EditorContent editor={editor} />
        </div>
      </div>
    </>
  )
})

function Toolbar({ editor, fonts, fontId, onFontChange }) {
  const promptLink = useCallback(() => {
    const prev = editor.getAttributes('link').href
    const url = window.prompt('Link URL', prev || 'https://')
    if (url === null) return
    if (url === '') { editor.chain().focus().unsetLink().run(); return }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }, [editor])

  return (
    <div className="toolbar">
      <div className="toolbar-group">
        <ToolBtn active={editor.isActive('bold')}     onClick={() => editor.chain().focus().toggleBold().run()}   title="Bold (Ctrl+B)"><Bold size={15} /></ToolBtn>
        <ToolBtn active={editor.isActive('italic')}   onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic (Ctrl+I)"><Italic size={15} /></ToolBtn>
      </div>
      <div className="toolbar-sep" />
      <div className="toolbar-group">
        <ToolBtn active={editor.isActive('heading', { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title="Heading 1"><Heading1 size={15} /></ToolBtn>
        <ToolBtn active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="Heading 2"><Heading2 size={15} /></ToolBtn>
        <ToolBtn active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title="Heading 3"><Heading3 size={15} /></ToolBtn>
      </div>
      <div className="toolbar-sep" />
      <div className="toolbar-group">
        <ToolBtn active={editor.isActive('bulletList')}  onClick={() => editor.chain().focus().toggleBulletList().run()}  title="Bullet list"><List size={15} /></ToolBtn>
        <ToolBtn active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Numbered list"><ListOrdered size={15} /></ToolBtn>
      </div>
      <div className="toolbar-sep" />
      <ToolBtn active={editor.isActive('link')} onClick={promptLink} title="Add link"><Link2 size={15} /></ToolBtn>
      <div className="toolbar-sep" />
      <div className="toolbar-group">
        <ToolBtn disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()} title="Undo (Ctrl+Z)"><Undo size={15} /></ToolBtn>
        <ToolBtn disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()} title="Redo (Ctrl+Y)"><Redo size={15} /></ToolBtn>
      </div>
      <div className="toolbar-spacer" />
      <select
        className="font-select"
        value={fontId}
        onChange={e => onFontChange(e.target.value)}
        aria-label="Editor font"
      >
        {(fonts || []).map(f => (
        <option key={f.id} value={f.id}>{f.label}</option>))}
      </select>
    </div>
  )
}

function ToolBtn({ children, active, disabled, onClick, title }) {
  return (
    <button
      className={`tbtn ${active ? 'is-active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
    >
      {children}
    </button>
  )
}

export default Editor