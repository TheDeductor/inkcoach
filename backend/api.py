# backend/api.py
import sys
import json
import threading
import traceback

from grammar import check as grammar_check
from readability import analyze as readability_analyze
from rewriter import rewrite_stream, generate_stream
from storage import (
    init_db, create_document, save_document, load_document,
    list_documents, delete_document, get_versions, restore_version,
    get_setting, set_setting,
)
from exporter import export_pdf, export_docx

_stdout_lock = threading.Lock()


def log(msg: str) -> None:
    print(f"[Python] {msg}", file=sys.stderr, flush=True)


def send(data: dict) -> None:
    with _stdout_lock:
        sys.stdout.write(json.dumps(data) + '\n')
        sys.stdout.flush()


# ── Sync handlers ────────────────────────────────────────────────────────────

def _handle_analyze(req):
    text = req.get('text', '') or ''
    grammar = grammar_check(text)
    stats = readability_analyze(text)
    return {
        'grammar': grammar,
        'readability': stats['readability'],
        'tone': stats['tone'],
        'word_count': stats['word_count'],
    }

def _handle_create_document(req):
    return {'document': create_document(req.get('title', 'Untitled'))}

def _handle_save_document(req):
    doc = save_document(
        req.get('id'),
        req.get('title', 'Untitled'),
        req.get('content', '') or '',
        int(req.get('word_count', 0) or 0),
    )
    return {'document': doc}

def _handle_load_document(req):
    return {'document': load_document(req.get('id'))}

def _handle_list_documents(req):
    return {'documents': list_documents()}

def _handle_delete_document(req):
    delete_document(req.get('id'))
    return {'id': req.get('id')}

def _handle_get_versions(req):
    return {'versions': get_versions(req.get('document_id'))}

def _handle_restore_version(req):
    return {'version': restore_version(req.get('version_id'))}

def _handle_get_setting(req):
    return {'value': get_setting(req.get('key'), req.get('default'))}

def _handle_set_setting(req):
    set_setting(req.get('key'), req.get('value'))
    return {'ok': True}

def _handle_ping(req):
    return {'result': 'pong'}

def _handle_export_pdf(req):
    export_pdf(req.get('html', ''), req.get('path', ''), req.get('title', 'Document'))
    return {'ok': True}

def _handle_export_docx(req):
    export_docx(req.get('html', ''), req.get('path', ''), req.get('title', 'Document'))
    return {'ok': True}

SYNC_HANDLERS = {
    'ping': _handle_ping,
    'analyze': _handle_analyze,
    'create_document': _handle_create_document,
    'save_document': _handle_save_document,
    'load_document': _handle_load_document,
    'list_documents': _handle_list_documents,
    'delete_document': _handle_delete_document,
    'get_versions': _handle_get_versions,
    'restore_version': _handle_restore_version,
    'get_setting': _handle_get_setting,
    'set_setting': _handle_set_setting,
    'export_pdf': _handle_export_pdf,
    'export_docx': _handle_export_docx,
}


# ── Streaming ────────────────────────────────────────────────────────────────

def _run_stream(request):
    method = request.get('method')
    req_id = request.get('_reqId')
    try:
        if method == 'rewrite':
            gen = rewrite_stream(request.get('text', '') or '',
                                 request.get('tone', 'neutral'))
        elif method == 'generate':
            gen = generate_stream(request.get('prompt', '') or '')
        else:
            send({'_reqId': req_id, 'method': method, 'stream': True,
                  'type': 'error', 'message': f'Unknown stream method: {method}'})
            return

        for chunk in gen:
            send({**chunk, '_reqId': req_id, 'method': method, 'stream': True})
    except Exception as e:
        log(f"Stream error: {traceback.format_exc()}")
        send({'_reqId': req_id, 'method': method, 'stream': True,
              'type': 'error', 'message': str(e)})


# ── Dispatcher ───────────────────────────────────────────────────────────────

def handle(request: dict) -> None:
    method = request.get('method')
    req_id = request.get('_reqId')

    if method in ('rewrite', 'generate'):
        t = threading.Thread(target=_run_stream, args=(request,), daemon=True)
        t.start()
        return

    fn = SYNC_HANDLERS.get(method)
    if fn is None:
        send({'_reqId': req_id, 'method': method, 'error': f'Unknown method: {method}'})
        return

    try:
        result = fn(request) or {}
        send({'_reqId': req_id, 'method': method, **result})
    except Exception as e:
        log(f"Handler error in {method}: {traceback.format_exc()}")
        send({'_reqId': req_id, 'method': method, 'error': str(e)})


def main():
    log("Backend started. Initializing DB...")
    try:
        init_db()
    except Exception as e:
        log(f"FATAL: init_db failed: {e}")
        send({'method': 'fatal', 'error': str(e)})
        sys.exit(1)

    send({'method': 'ready'})

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
        except json.JSONDecodeError as e:
            send({'error': f'Invalid JSON: {e}'})
            continue

        log(f"Got: {request.get('method')} (_reqId={request.get('_reqId')})")
        try:
            handle(request)
        except Exception as e:
            req_id = request.get('_reqId') if isinstance(request, dict) else None
            method = request.get('method') if isinstance(request, dict) else None
            log(f"Top-level error: {traceback.format_exc()}")
            send({'_reqId': req_id, 'method': method, 'error': str(e)})


if __name__ == '__main__':
    main()