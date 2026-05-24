# backend/grammar.py
# Wraps LanguageTool. We initialize it ONCE at module level
# (not per-request) because startup takes ~3 seconds.
# After that, each check is <100ms.

import language_tool_python

# 'en-US' loads American English rules.
# disabled_rules: we skip WHITESPACE_RULE (fires too often mid-sentence)
# and COMMA_PARENTHESIS_WHITESPACE (annoys writers constantly)
_tool = language_tool_python.LanguageTool('en-US')

_tool.disabled_rules.update({
    'WHITESPACE_RULE',
    'COMMA_PARENTHESIS_WHITESPACE'
})

def check(text: str) -> list[dict]:
    """
    Returns list of grammar issues.
    Each issue has: message, start, end, rule_id, replacements, severity
    """
    if not text or not text.strip():
        return []

    matches = _tool.check(text)
    results = []

    for m in matches:
        # Classify severity so Monaco can color differently:
        # 'error'   → red underline (grammar mistakes, spelling)
        # 'warning' → yellow underline (style, passive voice, wordiness)
        severity = _classify_severity(m.rule_id, m.category)

        results.append({
            'message': m.message,
            'start': m.offset,
            'end': m.offset + m.error_length,
            'rule_id': m.rule_id,
            'replacements': list(m.replacements)[:3],  # max 3 suggestions
            'severity': severity,
            'category': str(m.category),
        })

    return results


def _classify_severity(rule_id: str, category: str) -> str:
    # These rule IDs/categories are style issues → yellow
    style_categories = {
        'STYLE', 'REDUNDANCY', 'PLAIN_ENGLISH',
        'TYPOGRAPHY', 'PUNCTUATION'
    }
    style_rules = {
        'PASSIVE_VOICE', 'TOO_LONG_SENTENCE', 'SENTENCE_WHITESPACE',
        'WORD_CONTAINS_UPPERCASE'
    }

    if category in style_categories or rule_id in style_rules:
        return 'warning'
    return 'error'