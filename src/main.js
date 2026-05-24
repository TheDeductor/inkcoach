// src/main.js
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron')
const path = require('path')
const { spawn } = require('child_process')

const isDev = process.env.NODE_ENV !== 'production'

let mainWindow = null
let pythonProcess = null
let pythonReady = false

const pendingRequests = new Map()
let nextRequestId = 1
const REQUEST_TIMEOUT_MS = 30_000

// ── Python ───────────────────────────────────────────────────────────────────

function spawnPython() {
  const isWin = process.platform === 'win32'
  const pythonExe = isWin ? 'Scripts\\python.exe' : 'bin/python'
  const pythonPath = isDev
    ? path.join(__dirname, `../backend/venv/${pythonExe}`)
    : path.join(process.resourcesPath, 'backend', 'api')

  const scriptPath = path.join(__dirname, '../backend/api.py')
  console.log('[Electron] Spawning Python:', pythonPath)

  pythonProcess = spawn(pythonPath, [scriptPath], {
    cwd: path.join(__dirname, '../backend'),
  })

  let buffer = ''
  pythonProcess.stdout.on('data', (data) => {
    buffer += data.toString()
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (!line.trim()) continue
      try { routeResponse(JSON.parse(line)) }
      catch (e) { console.error('[Electron] Bad JSON from Python:', line) }
    }
  })
  pythonProcess.stderr.on('data', (d) => console.log('[Python stderr]', d.toString().trim()))
  pythonProcess.on('close', (code) => {
    console.log('[Electron] Python exited:', code)
    pythonReady = false
    failAllPending(new Error(`Python exited (code ${code})`))
  })
  pythonProcess.on('error', (err) => {
    console.error('[Electron] Python failed to start:', err.message)
    pythonReady = false
    failAllPending(err)
  })
}

function failAllPending(err) {
  for (const [, p] of pendingRequests) {
    clearTimeout(p.timer)
    try { p.reject(err) } catch (_) {}
  }
  pendingRequests.clear()
}

function routeResponse(response) {
  if (response.method === 'ready') { pythonReady = true; return }

  // Streaming — forward to renderer
  if (response.stream === true) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('stream-token', { ...response, id: response._reqId })
    }
    if (response.type === 'done' || response.type === 'error') {
      const rid = response._reqId
      if (rid && pendingRequests.has(rid)) {
        const p = pendingRequests.get(rid)
        clearTimeout(p.timer)
        pendingRequests.delete(rid)
        if (response.type === 'done') p.resolve({ ok: true, full_text: response.full_text })
        else p.reject(new Error(response.message || 'Stream error'))
      }
    }
    return
  }

  // Normal response — route by _reqId
  const rid = response._reqId
  if (rid && pendingRequests.has(rid)) {
    const p = pendingRequests.get(rid)
    clearTimeout(p.timer)
    pendingRequests.delete(rid)
    if (response.error) p.reject(new Error(response.error))
    else p.resolve(response)
    return
  }
  console.warn('[Electron] Unrouted response:', response)
}

function sendToPython(request, { timeout = REQUEST_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    if (!pythonProcess || !pythonReady) { reject(new Error('Python not ready')); return }
    const rid = String(nextRequestId++)
    const timer = setTimeout(() => {
      if (pendingRequests.has(rid)) {
        pendingRequests.delete(rid)
        reject(new Error(`Request timed out: ${request.method}`))
      }
    }, timeout)
    pendingRequests.set(rid, { resolve, reject, timer, method: request.method })
    // _reqId is the routing key — never collides with business fields like id
    pythonProcess.stdin.write(JSON.stringify({ ...request, _reqId: rid }) + '\n')
  })
}

function startStream(request, { timeout = 180_000 } = {}) {
  if (!pythonProcess || !pythonReady) throw new Error('Python not ready')
  const rid = String(nextRequestId++)
  const timer = setTimeout(() => {
    if (pendingRequests.has(rid)) {
      pendingRequests.delete(rid)
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('stream-token', {
          stream: true, _reqId: rid, method: request.method, type: 'error',
          message: 'Stream timed out',
        })
      }
    }
  }, timeout)
  pendingRequests.set(rid, { resolve: () => {}, reject: () => {}, timer, method: request.method })
  pythonProcess.stdin.write(JSON.stringify({ ...request, _reqId: rid, stream: true }) + '\n')
  return rid
}

// ── Window ───────────────────────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1000,
    minHeight: 640,
    frame: false,
    backgroundColor: '#0f1014',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/renderer/index.html'))
  }

  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (isDev && url.startsWith('http://localhost:5173')) return
    e.preventDefault()
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  const emitState = (maximized) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-state-changed', { maximized })
    }
  }
  mainWindow.on('maximize',   () => emitState(true))
  mainWindow.on('unmaximize', () => emitState(false))
  mainWindow.on('enter-full-screen', () => emitState(true))
  mainWindow.on('leave-full-screen', () => emitState(false))
}

function setupCSP() {
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    const csp = isDev
      ? "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: http://localhost:5173 ws://localhost:5173 https://fonts.googleapis.com https://fonts.gstatic.com https://cdn.jsdelivr.net"
      : "default-src 'self' 'unsafe-inline' data: blob: https://fonts.googleapis.com https://fonts.gstatic.com"
    cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } })
  })
}

// ── IPC ──────────────────────────────────────────────────────────────────────

ipcMain.handle('ping', () => 'pong')

ipcMain.handle('analyze', async (event, text) => {
  if (typeof text !== 'string') text = ''
  if (!pythonReady) return { grammar: [], readability: 0, tone: 'neutral', word_count: 0 }
  try { return await sendToPython({ method: 'analyze', text }, { timeout: 5_000 }) }
  catch { return { grammar: [], readability: 0, tone: 'neutral', word_count: 0 } }
})

ipcMain.handle('rewrite-stream', async (event, text, tone) => {
  if (!pythonReady) return { error: 'Python not ready' }
  try { return { started: true, id: startStream({ method: 'rewrite', text, tone }) } }
  catch (err) { return { error: err.message } }
})
ipcMain.handle('generate-stream', async (event, prompt) => {
  if (!pythonReady) return { error: 'Python not ready' }
  try { return { started: true, id: startStream({ method: 'generate', prompt }) } }
  catch (err) { return { error: err.message } }
})

// Storage
const storageHandlers = {
  'create_document': (a) => sendToPython({ method: 'create_document', ...a }),
  'save_document':   (a) => sendToPython({ method: 'save_document', ...a }),
  'load_document':   (a) => sendToPython({ method: 'load_document', ...a }),
  'list_documents':  ()  => sendToPython({ method: 'list_documents' }),
  'delete_document': (a) => sendToPython({ method: 'delete_document', ...a }),
  'get_versions':    (a) => sendToPython({ method: 'get_versions', ...a }),
  'restore_version': (a) => sendToPython({ method: 'restore_version', ...a }),
  'get_setting':     (a) => sendToPython({ method: 'get_setting', ...a }),
  'set_setting':     (a) => sendToPython({ method: 'set_setting', ...a }),
}
for (const [ch, h] of Object.entries(storageHandlers)) {
  ipcMain.handle(ch, async (event, args = {}) => {
    if (!pythonReady) return { error: 'Python not ready' }
    try { return await h(args || {}) }
    catch (err) { return { error: err.message } }
  })
}

// Export — show save dialog then delegate to Python
ipcMain.handle('export-pdf', async (event, html, title) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: `${title || 'document'}.pdf`,
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  })
  if (canceled || !filePath) return { canceled: true }
  try {
    await sendToPython({ method: 'export_pdf', html, path: filePath, title }, { timeout: 30_000 })
    return { ok: true, path: filePath }
  } catch (err) { return { error: err.message } }
})

ipcMain.handle('export-docx', async (event, html, title) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: `${title || 'document'}.docx`,
    filters: [{ name: 'Word Documents', extensions: ['docx'] }],
  })
  if (canceled || !filePath) return { canceled: true }
  try {
    await sendToPython({ method: 'export_docx', html, path: filePath, title }, { timeout: 30_000 })
    return { ok: true, path: filePath }
  } catch (err) { return { error: err.message } }
})

// Window controls
ipcMain.handle('window-minimize', () => mainWindow?.minimize())
ipcMain.handle('window-maximize', () => {
  if (!mainWindow) return false
  if (mainWindow.isMaximized()) mainWindow.unmaximize()
  else mainWindow.maximize()
  return mainWindow.isMaximized()
})
ipcMain.handle('window-close', () => mainWindow?.close())
ipcMain.handle('window-is-maximized', () => mainWindow?.isMaximized() || false)

// ── Lifecycle ────────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  setupCSP()
  spawnPython()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (pythonProcess) { try { pythonProcess.kill() } catch {} pythonProcess = null }
  if (process.platform !== 'darwin') app.quit()
})
app.on('before-quit', () => { if (pythonProcess) { try { pythonProcess.kill() } catch {} } })