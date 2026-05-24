# backend/exporter.py
# Converts TipTap HTML to PDF (reportlab) and DOCX (python-docx).
# TipTap outputs a known, clean subset of HTML: p, h1-h3, ul, ol, li,
# strong, em, a. We parse that subset — nothing more.

import re
from html.parser import HTMLParser


# ── HTML Parser ──────────────────────────────────────────────────────────────
# Walks TipTap HTML and emits a flat list of blocks:
#   {'type': 'p'|'h1'|'h2'|'h3'|'li', 'runs': [{'text': str, 'bold': bool, 'italic': bool}]}

class TipTapParser(HTMLParser):
    BLOCK_TAGS = {'p', 'h1', 'h2', 'h3', 'li'}
    INLINE_TAGS = {'strong', 'em', 'a', 'b', 'i'}

    def __init__(self):
        super().__init__()
        self.blocks = []
        self._current = None
        self._bold = False
        self._italic = False
        self._list_type = None  # 'ul' or 'ol'
        self._li_index = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.BLOCK_TAGS:
            block_type = tag
            if tag == 'li':
                self._li_index += 1
                block_type = f'{"ol" if self._list_type == "ol" else "ul"}_li'
            self._current = {'type': block_type, 'runs': [], 'li_index': self._li_index}
        elif tag in ('strong', 'b'):
            self._bold = True
        elif tag in ('em', 'i'):
            self._italic = True
        elif tag == 'ul':
            self._list_type = 'ul'
            self._li_index = 0
        elif tag == 'ol':
            self._list_type = 'ol'
            self._li_index = 0

    def handle_endtag(self, tag):
        if tag in self.BLOCK_TAGS and self._current:
            self.blocks.append(self._current)
            self._current = None
        elif tag in ('strong', 'b'):
            self._bold = False
        elif tag in ('em', 'i'):
            self._italic = False
        elif tag in ('ul', 'ol'):
            self._list_type = None

    def handle_data(self, data):
        if self._current is not None:
            self._current['runs'].append({
                'text': data,
                'bold': self._bold,
                'italic': self._italic,
            })


def parse_html(html: str) -> list:
    parser = TipTapParser()
    parser.feed(html or '')
    return parser.blocks


def blocks_to_plain(blocks: list) -> str:
    lines = []
    for b in blocks:
        text = ''.join(r['text'] for r in b['runs'])
        lines.append(text)
    return '\n'.join(lines)


# ── PDF Export (reportlab) ───────────────────────────────────────────────────

def export_pdf(html: str, path: str, title: str = 'Document'):
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
    from reportlab.lib.enums import TA_LEFT

    blocks = parse_html(html)

    doc = SimpleDocTemplate(
        path,
        pagesize=A4,
        leftMargin=25 * mm,
        rightMargin=25 * mm,
        topMargin=25 * mm,
        bottomMargin=20 * mm,
        title=title,
    )

    styles = getSampleStyleSheet()

    # Custom styles matching InkCoach's editor feel
    style_body = ParagraphStyle(
        'InkBody', parent=styles['Normal'],
        fontName='Times-Roman', fontSize=12, leading=20,
        spaceAfter=8, alignment=TA_LEFT,
    )
    style_h1 = ParagraphStyle(
        'InkH1', parent=styles['Heading1'],
        fontName='Times-Bold', fontSize=22, leading=28,
        spaceBefore=16, spaceAfter=8,
    )
    style_h2 = ParagraphStyle(
        'InkH2', parent=styles['Heading2'],
        fontName='Times-Bold', fontSize=18, leading=24,
        spaceBefore=14, spaceAfter=6,
    )
    style_h3 = ParagraphStyle(
        'InkH3', parent=styles['Heading3'],
        fontName='Times-Bold', fontSize=14, leading=20,
        spaceBefore=10, spaceAfter=4,
    )
    style_li = ParagraphStyle(
        'InkLi', parent=style_body,
        leftIndent=20, bulletIndent=10,
    )

    STYLE_MAP = {
        'p': style_body,
        'h1': style_h1,
        'h2': style_h2,
        'h3': style_h3,
        'ul_li': style_li,
        'ol_li': style_li,
    }

    elements = []

    for block in blocks:
        style = STYLE_MAP.get(block['type'], style_body)
        text = _runs_to_rl(block['runs'])

        # Add bullet/number prefix for list items
        if block['type'] == 'ul_li':
            text = '\u2022  ' + text
        elif block['type'] == 'ol_li':
            text = f"{block.get('li_index', 1)}.  " + text

        if text.strip():
            elements.append(Paragraph(text, style))

    if not elements:
        elements.append(Paragraph('(empty document)', style_body))

    doc.build(elements)


def _runs_to_rl(runs: list) -> str:
    """Convert runs to reportlab XML markup."""
    parts = []
    for r in runs:
        text = _rl_escape(r['text'])
        if r['bold'] and r['italic']:
            text = f'<b><i>{text}</i></b>'
        elif r['bold']:
            text = f'<b>{text}</b>'
        elif r['italic']:
            text = f'<i>{text}</i>'
        parts.append(text)
    return ''.join(parts)


def _rl_escape(text: str) -> str:
    return text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


# ── DOCX Export (python-docx) ────────────────────────────────────────────────

def export_docx(html: str, path: str, title: str = 'Document'):
    from docx import Document
    from docx.shared import Pt, Inches
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    blocks = parse_html(html)
    doc = Document()

    # Set default font
    style = doc.styles['Normal']
    font = style.font
    font.name = 'Times New Roman'
    font.size = Pt(12)

    # Set margins
    for section in doc.sections:
        section.left_margin = Inches(1)
        section.right_margin = Inches(1)
        section.top_margin = Inches(1)
        section.bottom_margin = Inches(0.8)

    TYPE_TO_LEVEL = {'h1': 0, 'h2': 1, 'h3': 2}

    for block in blocks:
        btype = block['type']

        if btype in TYPE_TO_LEVEL:
            heading = doc.add_heading(level=TYPE_TO_LEVEL[btype])
            _add_runs_docx(heading, block['runs'])

        elif btype == 'ul_li':
            p = doc.add_paragraph(style='List Bullet')
            _add_runs_docx(p, block['runs'])

        elif btype == 'ol_li':
            p = doc.add_paragraph(style='List Number')
            _add_runs_docx(p, block['runs'])

        else:  # p or unknown
            p = doc.add_paragraph()
            _add_runs_docx(p, block['runs'])

    doc.save(path)


def _add_runs_docx(paragraph, runs: list):
    from docx.shared import Pt
    for r in runs:
        run = paragraph.add_run(r['text'])
        run.bold = r['bold']
        run.italic = r['italic']
        run.font.size = Pt(12)
        run.font.name = 'Times New Roman'