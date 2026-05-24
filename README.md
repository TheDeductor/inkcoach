# InkCoach

**Privacy-first offline writing assistant with AI-powered rewriting, real-time grammar checking, and rich text editing.**


<br>

## The Problem

Every major writing assistant — Grammarly, ProWritingAid, Wordtune — sends every word you type to their servers. For lawyers drafting contracts, journalists protecting sources, researchers handling unpublished work, and authors guarding manuscripts, this is a dealbreaker.

InkCoach solves this by running **100% offline**. Grammar checking, readability scoring, tone detection, and AI-powered rewriting all happen locally on your machine. Your writing never touches the internet.

<br>

## Features

### Writing & Editing
- Rich text editor with bold, italic, headings (H1–H3), bullet lists, numbered lists, and links
- Five font choices (Charter, Lora, Inter, IBM Plex Sans, JetBrains Mono)
- Real-time word count, reading time, and readability score (Flesch-Kincaid)
- Tone detection (formal / casual / neutral)
- Auto-save every 1.5 seconds with version history (snapshots every 30 seconds)
- Multiple document management — create, switch, delete, restore previous versions
- Export to PDF and DOCX with preserved formatting

### Grammar & Suggestions
- 1000+ grammar rules via LanguageTool (same engine as LibreOffice)
- Spelling correction, subject-verb agreement, passive voice detection, punctuation
- Clickable fix buttons — one click replaces the error directly in the editor
- Dismiss button for false positives (names, technical terms)
- Error vs warning classification (red for grammar errors, yellow for style suggestions)

### AI Rewriting & Generation
- Rewrite selected text in four styles: Clearer, Formal, Casual, Persuasive
- Generate new text from a prompt
- Streaming output — text appears word by word as the AI generates
- Runs locally via Ollama with **Qwen2.5 1.5B** (1GB model, no GPU required)
- Context-aware prompts engineered to avoid preambles and generic outputs

### Desktop App
- Custom window controls (minimize, maximize, close)
- Dark and light themes with instant switching
- Three-panel layout: document sidebar, editor, AI assistant panel
- Independent scrolling per panel
- Persistent settings across sessions
- Splash screen with loading animation

<br>

## Architecture

<p align="center">
  <img width="1024" height="559" alt="image" src="https://github.com/user-attachments/assets/ea6b0ec7-0d16-4841-bf20-8bdc0ebccfc5" />
</p>

InkCoach runs as a three-layer desktop application. The **React frontend** handles the UI — rich text editing, formatting toolbar, and the AI assistant panel. The **Electron shell** sits in the middle, routing messages between React and Python through a secure IPC bridge. The **Python backend** does the heavy lifting — grammar checking via LanguageTool, AI rewriting via a local Ollama model, document storage in SQLite, and export to PDF/DOCX. All communication happens over stdin/stdout JSON. No network calls. No cloud.

<br>

## How It Works

### Grammar Checking

<p align="center">
  <img width="1024" height="559" alt="image" src="https://github.com/user-attachments/assets/24ac3a43-5970-40c8-abf6-edbcac2359fc" />

</p>

As you type, the editor waits for a 450ms pause, then sends your text to LanguageTool — a rule-based grammar engine with 1000+ English rules running locally. Matches come back with character offsets marking where each error starts and ends. The editor draws wavy underlines at those positions, and the assistant panel renders each match as a card with clickable fix buttons. One click replaces the error directly in the editor.

### AI Rewriting

<p align="center">
  <img width="1024" height="559" alt="image" src="https://github.com/user-attachments/assets/d2266405-83af-45ce-aae8-fa0855d8c7e6" />
</p>

Select any text and choose a rewriting style — Clearer, Formal, Casual, or Persuasive. The request travels through Electron IPC to a local Qwen2.5 1.5B model running via Ollama. Tokens stream back word by word through the same pipeline, appearing live in the output panel. The entire process runs on your CPU. No GPU required. No data sent anywhere.


### Key Technical Decisions

| Decision | Why |
|----------|-----|
| TipTap over Monaco | Monaco is a code editor — no native bold/italic/headings/lists |
| Python subprocess over Node.js | LanguageTool, textstat, Ollama, reportlab are Python-native |
| stdin/stdout JSON over HTTP | Simpler, no port conflicts, easy to test Python standalone |
| `_reqId` routing over method-keyed FIFO | Prevents response mismatch when multiple requests overlap |
| Threading for AI streams | Prevents grammar/save operations from blocking during 3-5s AI generation |
| CSS variables over Tailwind | Zero build dependency, instant theme switching, smaller bundle |

<br>

## Tech Stack

### Frontend
| Technology | Purpose |
|-----------|---------|
| Electron 31 | Desktop window, system access, IPC routing |
| React 18 | Component UI |
| Vite 5 | Build tooling and dev server |
| TipTap (ProseMirror) | Rich text editor |
| Lucide React | Icon system |
| CSS Custom Properties | Design system and theming |

### Backend
| Technology | Purpose |
|-----------|---------|
| Python 3.10+ | Backend runtime |
| LanguageTool | Grammar checking (1000+ rules, offline) |
| textstat | Readability scoring (Flesch-Kincaid) |
| Ollama + Qwen2.5 1.5B | Local AI rewriting and generation |
| SQLite | Document storage, version history, settings |
| reportlab | PDF export |
| python-docx | DOCX export |

<br>

## Project Structure

```
inkcoach/
├── src/
│   ├── main.js              # Electron entry — window, IPC routing, Python spawn
│   ├── preload.js            # Security bridge — exposes safe API to renderer
│   ├── main.jsx              # React entry point
│   ├── App.jsx               # Root component — all state, all actions
│   ├── index.css             # Design system — tokens, themes, layout
│   └── components/
│       ├── TopBar.jsx        # Title bar, export menu, window controls
│       ├── Sidebar.jsx       # Document list, version history
│       ├── Editor.jsx        # TipTap editor with formatting toolbar
│       ├── AssistantPanel.jsx # AI panel — suggestions, rewrite, generate
│       └── StatusBar.jsx     # Word count, clarity, tone, save state
│
├── backend/
│   ├── api.py                # JSON router — stdin/stdout, threading
│   ├── grammar.py            # LanguageTool wrapper
│   ├── readability.py        # Flesch-Kincaid + tone word lists
│   ├── rewriter.py           # Ollama streaming via /api/chat
│   ├── storage.py            # SQLite CRUD, versioning, settings
│   └── exporter.py           # HTML → PDF and DOCX conversion
│
├── assets/                   # App icons
├── public/                   # Static assets served by Vite
├── package.json
└── vite.config.js
```

<br>

## Getting Started

### Prerequisites

- **Node.js** 18+
- **Python** 3.10+
- **Ollama** (for AI features) — [Install Ollama](https://ollama.com)

### Installation

```bash
# Clone
git clone https://github.com/YOUR_USERNAME/inkcoach.git
cd inkcoach

# Frontend dependencies
npm install

# Backend setup
cd backend
python -m venv venv

# Activate virtual environment
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# Install Python dependencies
pip install language-tool-python textstat requests python-docx reportlab

# Pull the AI model (1GB download, one-time)
ollama pull qwen2.5:1.5b

# Return to project root
cd ..
```

### Running

```bash
# Start Ollama (in a separate terminal)
ollama serve

# Start InkCoach
npm run dev
```

The app window opens once Vite and Electron are ready (5-10 seconds on first run while LanguageTool initializes).

<br>

## System Requirements

| Requirement | Minimum | Recommended |
|-------------|---------|-------------|
| RAM | 4 GB | 8 GB |
| Storage | 2 GB free | 3 GB free |
| CPU | Any (2015+) | Multi-core |
| GPU | Not required | Not required |
| OS | Windows 10+ / macOS 10.14+ / Ubuntu 18+ | — |

### Disk Breakdown

```
Electron + Node modules     ~150 MB
Python + packages            ~80 MB
LanguageTool                 ~50 MB
Qwen2.5 1.5B Q4           ~1000 MB
─────────────────────────────────
Total                      ~1.3 GB
```

<br>

## Security

- **Context isolation enabled** — renderer cannot access Node.js APIs
- **Preload bridge** — only whitelisted IPC methods exposed to React
- **Content Security Policy** — restricts script/style sources
- **No `nodeIntegration`** — prevents XSS from escalating to system access
- **No remote content** — app loads from localhost (dev) or local files (prod)
- **Navigation blocked** — `will-navigate` prevents redirects to external sites
- **`window.open` denied** — no popup windows

<br>

## How It Works

### Grammar Checking

LanguageTool tokenizes input text, tags parts of speech, and checks against 1000+ pattern rules. Results include character offsets marking where each error starts and ends. The editor uses these offsets to draw wavy underlines. The assistant panel renders each match as a card with clickable fix buttons.

A key implementation detail: the exact text sent to LanguageTool is captured at send time. When results arrive 400ms+ later, the text may have changed. Matches are validated against the current editor content before display, preventing stale offsets from highlighting wrong characters.

### AI Rewriting

Selected text is sent to a local Qwen2.5 1.5B model running via Ollama. The request uses the `/api/chat` endpoint with a system prompt engineered to suppress preambles and commentary. Tokens stream back via chunked HTTP, through Python stdout, through Electron IPC, to React — appearing word by word in the output panel.

Each stream is assigned a unique ID. The React listener filters incoming tokens by this ID, so clicking Rewrite twice quickly discards the first stream's output cleanly.

### Auto-Save & Versioning

Every 1.5 seconds of typing pause triggers an auto-save to SQLite. Version snapshots are throttled to every 30 seconds to prevent database bloat. Users can restore any snapshot from the version history panel.

<br>

## Future Improvements

- [ ] Keyboard shortcuts (Ctrl+S, Ctrl+B, Ctrl+I)
- [ ] Error toast notifications
- [ ] Search and replace in editor
- [ ] Word count goal / progress bar
- [ ] Custom spell check dictionary
- [ ] Focus mode (hide panels)
- [ ] Electron-builder packaging (.exe / .dmg)
- [ ] AI text detection (v2)

<br>

## License

MIT

<br>

## Acknowledgments

- [TipTap](https://tiptap.dev) — Rich text editor framework
- [LanguageTool](https://languagetool.org) — Open-source grammar checker
- [Ollama](https://ollama.com) — Local LLM runtime
- [Qwen2.5](https://huggingface.co/Qwen) — Language model by Alibaba Cloud
- [Lucide](https://lucide.dev) — Icon library
- [Electron](https://www.electronjs.org) — Desktop app framework
