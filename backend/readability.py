# backend/readability.py
# Pure math formulas — no ML, no internet, instant results.
# textstat implements Flesch-Kincaid, Gunning Fog, etc.

import textstat

# Tone word lists — fast O(n) lookup
FORMAL_WORDS = {
    'therefore', 'moreover', 'consequently', 'nevertheless', 'regarding',
    'pursuant', 'aforementioned', 'hereby', 'whereas', 'notwithstanding',
    'subsequently', 'accordingly', 'henceforth', 'therein', 'wherein'
}

CASUAL_WORDS = {
    'stuff', 'thing', 'basically', 'literally', 'actually', 'totally',
    'really', 'pretty', 'kinda', 'gonna', 'wanna', 'yeah', 'okay',
    'cool', 'awesome', 'hey', 'folks', 'guys', 'alright', 'anyways'
}

def analyze(text: str) -> dict:
    if not text or not text.strip():
        return {'readability': 0, 'tone': 'neutral', 'word_count': 0}

    words = text.strip().split()
    word_count = len(words)

    # Flesch-Kincaid Grade Level: returns US school grade (8.0 = 8th grade)
    # We convert to a 1-10 clarity score (lower grade = clearer = higher score)
    fk_grade = textstat.flesch_kincaid_grade(text)
    # Clamp grade 0-16, invert to clarity scale 1-10
    clarity = round(max(1, min(10, 10 - (fk_grade - 6) * 0.5)), 1)

    tone = _detect_tone(words)

    return {
        'readability': clarity,
        'tone': tone,
        'word_count': word_count,
    }


def _detect_tone(words: list[str]) -> str:
    lowered = {w.lower().strip('.,!?;:') for w in words}
    formal_hits = len(lowered & FORMAL_WORDS)
    casual_hits = len(lowered & CASUAL_WORDS)

    if formal_hits > casual_hits:
        return 'formal'
    elif casual_hits > formal_hits:
        return 'casual'
    return 'neutral'