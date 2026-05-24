# backend/rewriter.py
# Streams writing-focused AI output from a local Ollama server.
# Uses /api/chat (system + user roles) — the modern Ollama interface — instead
# of /api/generate. Qwen2.5-Instruct follows chat-format instructions far more
# reliably; the old /api/generate prompts produced preambles ("Sure! Here's...")
# and stage directions, which is unusable as inline rewrite output.

import json
import requests

OLLAMA_BASE = "http://localhost:11434"
MODEL = "qwen2.5:1.5b"

# (connect_timeout, read_timeout). Read timeout applies between chunks, not to
# total stream duration — so a 3-minute generation still works as long as
# tokens keep arriving.
TIMEOUT = (5, 120)

# ── System prompts ───────────────────────────────────────────────────────────
# These set the model's behaviour. They are strict on purpose: every rule
# corresponds to a real failure mode we saw with the previous prompts.

REWRITE_SYSTEM = (
    "You are a precise editor inside a professional writing application. "
    "You rewrite the user's passage according to the requested style.\n\n"
    "Strict rules:\n"
    "- Preserve the original meaning. Do not add new facts, claims, or examples.\n"
    "- Preserve proper nouns, technical terms, names, and numbers exactly.\n"
    "- Keep the rewritten length within roughly ±20% of the original.\n"
    "- Do not add headings, bullet points, quotes, labels, or commentary.\n"
    "- Do not begin with phrases like 'Here is', 'Sure', 'Certainly', or 'The rewritten passage'.\n"
    "- Output ONLY the rewritten passage. Nothing before it. Nothing after it."
)

TONE_INSTRUCTIONS = {
    'neutral': (
        "Rewrite the passage to be clearer and more concise. "
        "Fix awkward phrasing and unclear references. Keep the voice consistent."
    ),
    'formal': (
        "Rewrite the passage in formal professional English suitable for business "
        "or academic writing. No contractions. No colloquialisms. No idioms."
    ),
    'casual': (
        "Rewrite the passage in a warm, conversational voice — as if explaining "
        "to a thoughtful colleague. Use contractions and natural phrasing. "
        "Stay grammatical and avoid slang."
    ),
    'persuasive': (
        "Rewrite the passage to be more persuasive. Lead with the strongest point. "
        "Replace abstract language with concrete, specific phrasing. "
        "Do not invent supporting facts."
    ),
}

GENERATE_SYSTEM = (
    "You are a thoughtful writing assistant inside a desktop writing application. "
    "The user gives you a topic or prompt; you produce well-structured prose.\n\n"
    "Strict rules:\n"
    "- Write in complete sentences and natural paragraphs.\n"
    "- Match the register the user implies (formal/casual/technical).\n"
    "- Do not include headings, bullet points, labels, or meta-commentary unless the user explicitly asks for them.\n"
    "- Do not begin with 'Here is', 'Sure', 'Certainly', or any preamble.\n"
    "- Output ONLY the requested writing."
)


# ── Core streamer ────────────────────────────────────────────────────────────

def _stream_chat(messages, options=None):
    """Stream tokens from Ollama /api/chat.

    Yields, in order:
        zero or more {'type': 'token', 'text': '...'}
        optionally one {'type': 'error', 'text': '...'} if something went wrong
        exactly one {'type': 'done', 'full_text': '...'} as the final yield
    """
    payload = {
        'model': MODEL,
        'messages': messages,
        'stream': True,
        'options': options or {
            'temperature': 0.4,   # editing is not creative writing — keep it tight
            'top_p': 0.9,
            'num_predict': 600,
        },
    }

    full_text = ''
    try:
        with requests.post(
            f'{OLLAMA_BASE}/api/chat',
            json=payload,
            stream=True,
            timeout=TIMEOUT,
        ) as r:
            if r.status_code == 404:
                yield {'type': 'error',
                       'text': f'Model "{MODEL}" not installed. Run:  ollama pull {MODEL}'}
                yield {'type': 'done', 'full_text': ''}
                return
            r.raise_for_status()

            for raw in r.iter_lines():
                if not raw:
                    continue
                try:
                    chunk = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                # /api/chat shape: {message: {role, content}, done: bool, ...}
                token = (chunk.get('message') or {}).get('content', '')
                if token:
                    full_text += token
                    yield {'type': 'token', 'text': token}
                if chunk.get('done'):
                    break

        yield {'type': 'done', 'full_text': full_text.strip()}

    except requests.ConnectionError:
        yield {'type': 'error',
               'text': 'Cannot reach Ollama. Start it with:  ollama serve'}
        yield {'type': 'done', 'full_text': ''}
    except requests.Timeout:
        yield {'type': 'error',
               'text': 'Ollama timed out. The model may be loading for the first time — try again.'}
        yield {'type': 'done', 'full_text': full_text.strip()}
    except Exception as e:
        yield {'type': 'error', 'text': f'AI error: {e}'}
        yield {'type': 'done', 'full_text': full_text.strip()}


# ── Public API ───────────────────────────────────────────────────────────────

def rewrite_stream(text: str, tone: str = 'neutral'):
    text = (text or '').strip()
    if not text:
        yield {'type': 'error', 'text': 'No text selected to rewrite.'}
        yield {'type': 'done', 'full_text': ''}
        return
    instruction = TONE_INSTRUCTIONS.get(tone, TONE_INSTRUCTIONS['neutral'])
    messages = [
        {'role': 'system', 'content': REWRITE_SYSTEM},
        {'role': 'user',   'content': f'{instruction}\n\nPassage:\n{text}'},
    ]
    yield from _stream_chat(messages)


def generate_stream(prompt: str):
    prompt = (prompt or '').strip()
    if not prompt:
        yield {'type': 'error', 'text': 'No prompt provided.'}
        yield {'type': 'done', 'full_text': ''}
        return
    messages = [
        {'role': 'system', 'content': GENERATE_SYSTEM},
        {'role': 'user',   'content': prompt},
    ]
    yield from _stream_chat(messages, options={
        'temperature': 0.7,        # creative writing — more variance
        'top_p': 0.92,
        'num_predict': 800,
    })


# Sync helpers retained for any caller that wants the full output as a string.
def rewrite(text: str, tone: str = 'neutral') -> str:
    out = ''
    for ch in rewrite_stream(text, tone):
        if ch['type'] == 'token': out += ch['text']
        elif ch['type'] == 'done': return ch['full_text']
    return out


def generate(prompt: str) -> str:
    out = ''
    for ch in generate_stream(prompt):
        if ch['type'] == 'token': out += ch['text']
        elif ch['type'] == 'done': return ch['full_text']
    return out