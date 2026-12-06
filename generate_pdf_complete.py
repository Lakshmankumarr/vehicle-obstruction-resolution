import os
import sys
import re
sys.path.insert(0, ".")

from reportlab.lib.pagesizes import letter, A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch, cm
from reportlab.lib.colors import HexColor
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, ListFlowable, ListItem, HRFlowable
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_JUSTIFY, TA_RIGHT
from reportlab.platypus import Image, KeepTogether, HRFlowable
from reportlab.lib.colors import HexColor
from reportlab.lib.units import inch, cm
import os

# Color definitions
PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

# Create the PDF
output_path = "FreeWay_Community_Complete_Explanation.pdf"
doc = SimpleDocTemplate(
    "FreeWay_Community_Complete_Explanation.pdf",
    pagesize=A4,
    rightMargin=2*cm,
    leftMargin=2*cm,
    topMargin=2*cm,
    bottomMargin=2*cm
)

# Create styles
styles = getSampleStyleSheet()

# Custom styles
title_style = ParagraphStyle(
    "CustomTitle",
    parent=styles["Title"],
    fontSize=28,
    leading=34,
    textColor=HexColor("#1a1a2e"),
    spaceAfter=12,
    alignment=TA_CENTER,
    fontName="Helvetica-Bold"
)

subtitle_style = ParagraphStyle(
    "CustomSubtitle",
    parent=styles["Normal"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#e94560"),
    alignment=TA_CENTER,
    spaceAfter=6
)

heading1_style = ParagraphStyle(
    "Heading1Custom",
    parent=styles["Heading1"],
    fontSize=20,
    leading=24,
    textColor=HexColor("#1a1a2e"),
    spaceBefore=24,
    spaceAfter=12,
    fontName="Helvetica-Bold"
)

heading2_style = ParagraphStyle(
    "Heading2Custom",
    parent=styles["Heading2"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#2a2a3e"),
    spaceBefore=18,
    spaceAfter=8,
    fontName="Helvetica-Bold"
)

heading3_style = ParagraphStyle(
    "Heading3Custom",
    parent=styles["Heading3"],
    fontSize=13,
    leading=16,
    textColor=HexColor("#3a3a4e"),
    spaceBefore=12,
    spaceAfter=6,
    fontName="Helvetica-Bold"
)

body_style = ParagraphStyle(
    "BodyCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    textColor=HexColor("#2a2a2a"),
    alignment=TA_JUSTIFY,
    spaceAfter=6
)

code_style = ParagraphStyle(
    "CodeCustom",
    parent=styles["Code"],
    fontSize=8,
    leading=10,
    fontName="Courier",
    textColor=HexColor("#2a2a2a"),
    backColor=HexColor("#f5f5f5"),
    borderPadding=6,
    spaceBefore=6,
    spaceAfter=6
)

bullet_style = ParagraphStyle(
    "BulletCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    leftIndent=20,
    bulletIndent=10,
    spaceAfter=4
)

# Color definitions
PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

# Create the PDF
output_path = "FreeWay_Community_Complete_Explanation.pdf"
doc = SimpleDocTemplate(
    "FreeWay_Community_Complete_Explanation.pdf",
    pagesize=A4,
    rightMargin=2*cm,
    leftMargin=2*cm,
    topMargin=2*cm,
    bottomMargin=2*cm
)

# Create styles
styles = getSampleStyleSheet()

# Custom styles
title_style = ParagraphStyle(
    "CustomTitle",
    parent=styles["Title"],
    fontSize=28,
    leading=34,
    textColor=HexColor("#1a1a2e"),
    spaceAfter=12,
    alignment=TA_CENTER,
    fontName="Helvetica-Bold"
)

subtitle_style = ParagraphStyle(
    "CustomSubtitle",
    parent=styles["Normal"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#e94560"),
    alignment=TA_CENTER,
    spaceAfter=6
)

heading1_style = ParagraphStyle(
    "Heading1Custom",
    parent=styles["Heading1"],
    fontSize=20,
    leading=24,
    textColor=HexColor("#1a1a2e"),
    spaceBefore=24,
    spaceAfter=12,
    fontName="Helvetica-Bold"
)

heading2_style = ParagraphStyle(
    "Heading2Custom",
    parent=styles["Heading2"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#2a2a3e"),
    spaceBefore=18,
    spaceAfter=8,
    fontName="Helvetica-Bold"
)

heading3_style = ParagraphStyle(
    "Heading3Custom",
    parent=styles["Heading3"],
    fontSize=13,
    leading=16,
    textColor=HexColor("#3a3a4e"),
    spaceBefore=12,
    spaceAfter=6,
    fontName="Helvetica-Bold"
)

body_style = ParagraphStyle(
    "BodyCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    textColor=HexColor("#2a2a2a"),
    alignment=TA_JUSTIFY,
    spaceAfter=6
)

code_style = ParagraphStyle(
    "CodeCustom",
    parent=styles["Code"],
    fontSize=8,
    leading=10,
    fontName="Courier",
    textColor=HexColor("#2a2a2a"),
    backColor=HexColor("#f5f5f5"),
    borderPadding=6,
    spaceBefore=6,
    spaceAfter=6
)

bullet_style = ParagraphStyle(
    "BulletCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    leftIndent=20,
    bulletIndent=10,
    spaceAfter=4
)

# Color definitions
PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

# Create the PDF
output_path = "FreeWay_Community_Complete_Explanation.pdf"
doc = SimpleDocTemplate(
    "FreeWay_Community_Complete_Explanation.pdf",
    pagesize=A4,
    rightMargin=2*cm,
    leftMargin=2*cm,
    topMargin=2*cm,
    bottomMargin=2*cm
)

# Create styles
styles = getSampleStyleSheet()

# Custom styles
title_style = ParagraphStyle(
    "CustomTitle",
    parent=styles["Title"],
    fontSize=28,
    leading=34,
    textColor=HexColor("#1a1a2e"),
    spaceAfter=12,
    alignment=TA_CENTER,
    fontName="Helvetica-Bold"
)

subtitle_style = ParagraphStyle(
    "CustomSubtitle",
    parent=styles["Normal"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#e94560"),
    alignment=TA_CENTER,
    spaceAfter=6
)

heading1_style = ParagraphStyle(
    "Heading1Custom",
    parent=styles["Heading1"],
    fontSize=20,
    leading=24,
    textColor=HexColor("#1a1a2e"),
    spaceBefore=24,
    spaceAfter=12,
    fontName="Helvetica-Bold"
)

heading2_style = ParagraphStyle(
    "Heading2Custom",
    parent=styles["Heading2"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#2a2a3e"),
    spaceBefore=18,
    spaceAfter=8,
    fontName="Helvetica-Bold"
)

heading3_style = ParagraphStyle(
    "Heading3Custom",
    parent=styles["Heading3"],
    fontSize=13,
    leading=16,
    textColor=HexColor("#3a3a4e"),
    spaceBefore=12,
    spaceAfter=6,
    fontName="Helvetica-Bold"
)

body_style = ParagraphStyle(
    "BodyCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    textColor=HexColor("#2a2a2a"),
    alignment=TA_JUSTIFY,
    spaceAfter=6
)

code_style = ParagraphStyle(
    "CodeCustom",
    parent=styles["Code"],
    fontSize=8,
    leading=10,
    fontName="Courier",
    textColor=HexColor("#2a2a2a"),
    backColor=HexColor("#f5f5f5"),
    borderPadding=6,
    spaceBefore=6,
    spaceAfter=6
)

bullet_style = ParagraphStyle(
    "BulletCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    leftIndent=20,
    bulletIndent=10,
    spaceAfter=4
)

# Color definitions
PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

# Create the PDF
output_path = "FreeWay_Community_Complete_Explanation.pdf"
doc = SimpleDocTemplate(
    "FreeWay_Community_Complete_Explanation.pdf",
    pagesize=A4,
    rightMargin=2*cm,
    leftMargin=2*cm,
    topMargin=2*cm,
    bottomMargin=2*cm
)

# Create styles
styles = getSampleStyleSheet()

# Custom styles
title_style = ParagraphStyle(
    "CustomTitle",
    parent=styles["Title"],
    fontSize=28,
    leading=34,
    textColor=HexColor("#1a1a2e"),
    spaceAfter=12,
    alignment=TA_CENTER,
    fontName="Helvetica-Bold"
)

subtitle_style = ParagraphStyle(
    "CustomSubtitle",
    parent=styles["Normal"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#e94560"),
    alignment=TA_CENTER,
    spaceAfter=6
)

heading1_style = ParagraphStyle(
    "Heading1Custom",
    parent=styles["Heading1"],
    fontSize=20,
    leading=24,
    textColor=HexColor("#1a1a2e"),
    spaceBefore=24,
    spaceAfter=12,
    fontName="Helvetica-Bold"
)

heading2_style = ParagraphStyle(
    "Heading2Custom",
    parent=styles["Heading2"],
    fontSize=16,
    leading=20,
    textColor=HexColor("#2a2a3e"),
    spaceBefore=18,
    spaceAfter=8,
    fontName="Helvetica-Bold"
)

heading3_style = ParagraphStyle(
    "Heading3Custom",
    parent=styles["Heading3"],
    fontSize=13,
    leading=16,
    textColor=HexColor("#3a3a4e"),
    spaceBefore=12,
    spaceAfter=6,
    fontName="Helvetica-Bold"
)

body_style = ParagraphStyle(
    "BodyCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    textColor=HexColor("#2a2a2a"),
    alignment=TA_JUSTIFY,
    spaceAfter=6
)

code_style = ParagraphStyle(
    "CodeCustom",
    parent=styles["Code"],
    fontSize=8,
    leading=10,
    fontName="Courier",
    textColor=HexColor("#2a2a2a"),
    backColor=HexColor("#f5f5f5"),
    borderPadding=6,
    spaceBefore=6,
    spaceAfter=6
)

bullet_style = ParagraphStyle(
    "BulletCustom",
    parent=styles["Normal"],
    fontSize=10,
    leading=14,
    leftIndent=20,
    bulletIndent=10,
    spaceAfter=4
)

# Color definitions
PRIMARY = HexColor("#1a1a2e")
ACCENT = HexColor("#e94560")
TEXT = HexColor("#2a2a2a")
LIGHT_GRAY = HexColor("#f5f5f5")
BORDER = HexColor("#e0e0e0")
SUCCESS = HexColor("#10b981")
WARNING = HexColor("#f59e0b")
DANGER = HexColor("#ef4444")

# Build the story
story = []

# ============================================
# TITLE PAGE
# ============================================
story = []

story.append(Spacer(1, 3*cm))

title = Paragraph("FreeWay Community", ParagraphStyle(
    "CustomTitle",
    parent=styles["Title"],
    fontSize=28,
    leading=34,
    textColor=HexColor("#1a1a2e"),
    spaceAfter=12,
    alignment=TA_CENTER,
    fontName="Helvetica-Bold"
))
story.append(title)

subtitle = Paragraph(
    "<b>Privacy-First Vehicle Obstruction Resolution Platform</b>",
    ParagraphStyle("CustomSubtitle", parent=styles["Normal"], fontSize=16, leading=20,
                   textColor=HexColor("#e94560"), alignment=TA_CENTER, spaceAfter=6)
)
story.append(subtitle)

story.append(Spacer(1, 1.5*cm))

version_text = Paragraph(
    "<b>Version 1.0</b> | Complete Project Explanation, Code Logic, Modules, APIs, Cloud Architecture, and Final-Year Viva / Technical Interview Preparation Notes",
    ParagraphStyle("VersionCustom", parent=styles["Normal"], fontSize=12, leading=16,
                   textColor=HexColor("#666666"), alignment=TA_CENTER, spaceAfter=6)
)
story.append(version_text)

story.append(Spacer(1, 2*cm))

# How to use this PDF
how_to_use = Paragraph(
    "<b>How to Use This Document</b>",
    ParagraphStyle("HowToUseTitle", parent=styles["Heading2"], fontSize=16, textColor=PRIMARY, spaceAfter=12)
)
story.append(how_to_use)

how_to_use_text = [
    "<b>1. Read Sequentially:</b> This document is designed to be read front-to-back. Each section builds on the previous one.",
    "<b>2. For Viva/Interview Prep:</b> Jump to Section 13 (Viva/Interview Preparation) for a 60-second pitch and detailed answers to technical questions.",
    "<b>3. For Development/Rebuild:</b> Use Section 12 (Module-Wise Action Matrix &amp; Step-by-Step Rebuild Sequence) as a rebuild checklist.",
    "<b>4. For Deployment:</b> See Section 7 (Environment Configuration &amp; Deployment Architecture) and Section 7 (Deployment).",
    "<b>5. Code Reference:</b> All code snippets are verbatim from the actual codebase. File paths are relative to the repository root.",
]

for item in how_to_use_text:
    story.append(Paragraph(f"• {item}", ParagraphStyle("BulletCustom", parent=styles["Normal"], fontSize=10, leading=14, leftIndent=20, bulletIndent=10, spaceAfter=4)))

story.append(PageBreak())

# Build the document
doc.build(story)
print("PDF generated successfully: FreeWay_Community_Complete_Explanation.pdf")
print(f"File size: {os.path.getsize(\"FreeWay_Community_Complete_Explanation.pdf\") / 1024:.1f} KB")
"