"""Chapter-wise PYQ trend report: output/exam-focus/<exam>/trends.json -> content/trends/<exam>.pdf.

The PDF is sold in the ₹999 (3-month) and ₹1,499 (Complete) packs and served by
server/src/trend.rs. Every number in it comes from trends.json, which counts our own
classification of each past paper (classified/*.csv); nothing is estimated here.

    .venv/bin/python pipeline/trend_pdf.py ctet            # one exam
    .venv/bin/python pipeline/trend_pdf.py --all           # every exam with a trends.json
    .venv/bin/python pipeline/trend_pdf.py ctet --html-only

The HTML is kept next to trends.json (trend.html) for review. Printing needs node and the
Playwright Chromium in ~/.cache/ms-playwright (or CHROME=/path/to/chrome).
"""

from __future__ import annotations

import argparse
import html
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "output" / "exam-focus"
OUT = ROOT / "content" / "trends"
FONT = ROOT / "web" / "node_modules" / "@fontsource" / "mukta" / "files"
EXAMS = {
    "mppsc": ("MPPSC State Service Exam", "एमपीपीएससी राज्य सेवा परीक्षा"),
    "bpsc-tre": ("BPSC Teacher Recruitment Exam (TRE)", "बीपीएससी शिक्षक भर्ती परीक्षा (टीआरई)"),
    "bpsc-cce": ("BPSC Combined Competitive Exam", "बीपीएससी संयुक्त प्रतियोगी परीक्षा"),
    "ras": ("RPSC RAS/RTS Combined Competitive Exam", "आरपीएससी आरएएस/आरटीएस संयुक्त प्रतियोगी परीक्षा"),
    "bihar-stet": ("Bihar Secondary Teacher Eligibility Test (STET)", "बिहार माध्यमिक शिक्षक पात्रता परीक्षा (एसटीईटी)"),
    "ctet": ("Central Teacher Eligibility Test (CTET)", "केंद्रीय शिक्षक पात्रता परीक्षा (सीटीईटी)"),
    "cg-tet": ("Chhattisgarh Teacher Eligibility Test (CG TET)", "छत्तीसगढ़ शिक्षक पात्रता परीक्षा (सीजी टीईटी)"),
    "uptet": ("Uttar Pradesh Teacher Eligibility Test (UPTET)", "उत्तर प्रदेश शिक्षक पात्रता परीक्षा (यूपीटीईटी)"),
}
TREND = {
    "rising": ("▲", "rising", "बढ़ रहा", "#0a7a3d"),
    "falling": ("▼", "falling", "घट रहा", "#b3261e"),
    "stable": ("●", "steady", "स्थिर", "#555"),
    "new": ("★", "new", "नया", "#8a5a00"),
}
QTYPES = {
    "single": ("Direct one-line", "सीधे एक-पंक्ति"),
    "statement": ("Statement-based", "कथन आधारित"),
    "match": ("Match the following", "सुमेलित करें"),
    "assertion": ("Assertion-reason", "अभिकथन-कारण"),
    "other": ("Other", "अन्य"),
}
MAX_COLS = 8  # paper/year columns per chapter table; older ones fold into the total


def e(s) -> str:
    return html.escape(str(s if s is not None else ""))


def bi(v, cls: str = "") -> str:
    """Hindi first (most of our students), English under it."""
    if not v:
        return ""
    if isinstance(v, str):
        return f'<span class="hi {cls}">{e(v)}</span>'
    en, hi = v.get("en", ""), v.get("hi") or v.get("en", "")
    if hi == en:
        return f'<span class="hi {cls}">{e(hi)}</span>'
    return f'<span class="hi {cls}">{e(hi)}</span><span class="en">{e(en)}</span>'


def bil(en: str, hi: str) -> str:
    return bi({"en": en, "hi": hi})


def pct(x) -> str:
    return f"{x * 100:.1f}%" if isinstance(x, (int, float)) else "—"


def bar(share: float, scale: float, color: str = "#1f4fa3") -> str:
    w = 0 if not scale else max(0.0, min(100.0, share / scale * 100))
    return f'<span class="bar"><span style="width:{w:.1f}%;background:{color}"></span></span>'


def check(track: dict, problems: list[str]) -> None:
    """Totals must add up: counts per paper never exceed the questions read."""
    tid = track.get("id", "?")
    papers = track.get("papers_counted") or []
    if not papers:
        problems.append(f"{tid}: no papers_counted")
    if not track.get("chapters"):
        problems.append(f"{tid}: no chapters")
    for p in papers:
        got = sum((c.get("counts") or {}).get(p["id"], 0) for c in track.get("chapters") or [])
        cap = p.get("readable") or p.get("questions") or 0
        if cap and got > cap:
            problems.append(f"{tid}/{p['id']}: chapter counts add to {got}, more than {cap} readable questions")
    for c in track.get("chapters") or []:
        s = sum((c.get("counts") or {}).values())
        if c.get("total") is not None and s != c["total"]:
            problems.append(f"{tid}: {c.get('chapter', {}).get('en')} total {c['total']} but counts add to {s}")


def columns(track: dict) -> tuple[list[tuple[str, list[str]]], str | None]:
    """Column label -> paper ids. One column per paper if few, else one per year (newest last)."""
    papers = sorted(track.get("papers_counted") or [], key=lambda p: (p.get("year") or 0, p["id"]))
    if len(papers) <= MAX_COLS:
        cols = [(p.get("label", {}).get("en") or p["id"], [p["id"]]) for p in papers]
        note = None
    else:
        by = defaultdict(list)
        for p in papers:
            by[p.get("year") or 0].append(p["id"])
        cols = [(str(y), ids) for y, ids in sorted(by.items())]
        note = "Columns are years; a year with several shifts or sets adds them up."
    hidden = None
    if len(cols) > MAX_COLS:
        hidden = f"Years before {cols[-MAX_COLS][0]} count in the total but have no column."
        cols = cols[-MAX_COLS:]
    return cols, " ".join(x for x in (note, hidden) if x) or None


def track_html(t: dict) -> str:
    out = [f'<section class="track"><h2>{bi(t.get("name"))}</h2>']
    papers = sorted(t.get("papers_counted") or [], key=lambda p: (p.get("year") or 0, p["id"]))
    nq = sum(p.get("readable") or p.get("questions") or 0 for p in papers)
    years = sorted({p.get("year") for p in papers if p.get("year")})
    span = f"{years[0]}–{years[-1]}" if len(years) > 1 else (str(years[0]) if years else "")
    out.append(
        f'<p class="lede">{bil(f"{len(papers)} papers ({span}), {nq} questions read and sorted by chapter.", f"{len(papers)} प्रश्नपत्र ({span}), {nq} प्रश्न पढ़कर अध्यायवार गिने गए।")}</p>'
    )

    # Where to start
    hy = t.get("high_yield") or []
    if hy:
        out.append(f'<h3>{bil("Start here: high-yield chapters", "यहां से शुरू करें: सबसे ज़्यादा अंक वाले अध्याय")}</h3><ol class="hy">')
        for h in hy:
            out.append(f'<li><strong>{bi(h.get("chapter"))}</strong><div class="why">{bi(h.get("why"))}</div></li>')
        out.append("</ol>")

    # Subjects
    subs = sorted(t.get("subjects") or [], key=lambda s: -(s.get("share") or 0))
    if subs:
        top = max((s.get("share") or 0) for s in subs) or 1
        out.append(f'<h3>{bil("Share of questions by subject", "विषयवार प्रश्नों का हिस्सा")}</h3><table class="subj">')
        for s in subs:
            out.append(f'<tr><td class="nm">{bi(s.get("subject"))}</td><td class="bc">{bar(s.get("share") or 0, top)}</td><td class="num">{pct(s.get("share"))}</td><td class="num muted">{e(s.get("total"))}</td></tr>')
        out.append("</table>")

    # Insights
    ins = t.get("insights") or []
    if ins:
        out.append(f'<h3>{bil("What the papers show", "प्रश्नपत्र क्या बताते हैं")}</h3><ul class="ins">')
        out += [f"<li>{bi(i)}</li>" for i in ins]
        out.append("</ul>")

    # Chapter tables, one per subject
    cols, note = columns(t)
    by_sub: dict[str, list[dict]] = defaultdict(list)
    sub_name: dict[str, dict] = {}
    for c in t.get("chapters") or []:
        k = (c.get("subject") or {}).get("en", "")
        by_sub[k].append(c)
        sub_name[k] = c.get("subject") or {}
    order = [s.get("subject", {}).get("en", "") for s in subs] + [k for k in by_sub if k not in {s.get("subject", {}).get("en", "") for s in subs}]
    out.append(f'<h3 class="pb">{bil("Chapter by chapter", "अध्यायवार गिनती")}</h3>')
    trends = any(c.get("trend") for c in t.get("chapters") or [])  # one exam session has weights, no trend
    legend = "" if not trends else " · ".join(f'<span style="color:{c}">{sym}</span> {bil(en, hi)}' for sym, en, hi, c in TREND.values())
    out.append(f'<p class="legend">{legend}</p>')
    if note:
        out.append(f'<p class="muted small">{e(note)}</p>')
    head = "".join(f'<th class="num">{e(lbl)}</th>' for lbl, _ in cols)
    for k in order:
        if k not in by_sub:
            continue
        rows = sorted(by_sub[k], key=lambda c: -(c.get("total") or 0))
        out.append(f'<table class="ch"><thead><tr><th class="sub">{bi(sub_name[k])}</th>{head}<th class="num">{bil("Total", "कुल")}</th><th class="num">{bil("Share", "हिस्सा")}</th>{"<th>" + bil("Trend", "रुझान") + "</th>" if trends else ""}</tr></thead><tbody>')
        for c in rows:
            counts = c.get("counts") or {}
            cells = "".join(f'<td class="num">{sum(counts.get(i, 0) for i in ids) or "·"}</td>' for _, ids in cols)
            sym, en, hi, color = TREND.get(c.get("trend") or "", ("", "", "", "#555"))
            topics = ", ".join(e(x) for x in (c.get("top_topics") or [])[:4])
            last = f'<td class="tr" style="color:{color}">{sym} {bil(en, hi)}</td>' if en else ""
            tt = f'<div class="tt">{topics}</div>' if topics else ""
            out.append(f'<tr><td class="nm">{bi(c.get("chapter"))}{tt}</td>{cells}<td class="num b">{e(c.get("total"))}</td><td class="num">{pct(c.get("share"))}</td>{last}</tr>')
        out.append("</tbody></table>")

    # Question types
    qt = t.get("question_types") or {}
    if qt:
        top = max(qt.values()) or 1
        out.append(f'<h3>{bil("Kinds of questions", "प्रश्नों के प्रकार")}</h3><table class="subj">')
        for k2, v in sorted(qt.items(), key=lambda kv: -kv[1]):
            en, hi = QTYPES.get(k2, (k2, k2))
            out.append(f'<tr><td class="nm">{bil(en, hi)}</td><td class="bc">{bar(v, top, "#6b4fa3")}</td><td class="num">{pct(v)}</td></tr>')
        out.append("</table>")

    # Papers counted
    out.append(f'<h3>{bil("Papers counted", "गिने गए प्रश्नपत्र")}</h3><table class="pc"><thead><tr><th>{bil("Paper", "प्रश्नपत्र")}</th><th class="num">{bil("Questions", "प्रश्न")}</th><th class="num">{bil("Read", "पढ़े गए")}</th><th>{bil("Answer key", "उत्तर कुंजी")}</th></tr></thead><tbody>')
    keyname = {"official": ("official", "आधिकारिक"), "unofficial": ("unofficial", "अनौपचारिक"), "none": ("none", "नहीं")}
    for p in papers:
        kn = keyname.get(p.get("key") or "none", ("—", "—"))
        out.append(f'<tr><td>{bi(p.get("label")) or e(p["id"])}</td><td class="num">{e(p.get("questions"))}</td><td class="num">{e(p.get("readable"))}</td><td>{bil(*kn)}</td></tr>')
    out.append("</tbody></table></section>")
    return "\n".join(out)


def css() -> str:
    f = FONT.as_uri()
    faces = "".join(
        f"@font-face{{font-family:M;font-weight:{w};src:url('{f}/mukta-devanagari-{w}-normal.woff2')}}"
        f"@font-face{{font-family:M;font-weight:{w};src:url('{f}/mukta-latin-{w}-normal.woff2');unicode-range:U+0000-024F,U+2000-206F,U+20B9,U+25A0-25FF,U+2600-26FF}}"
        for w in (400, 700)
    )
    return faces + """
@page{size:A4}
*{box-sizing:border-box}
body{font:10pt/1.42 M,sans-serif;color:#141414;margin:0}
.hi{display:block}.en{display:block;color:#555;font-size:.86em;line-height:1.3}
td .hi,td .en,th .hi,th .en,.legend .hi,.legend .en{display:inline}
td .en::before,th .en::before,.legend .en::before{content:" / "}
.cover{height:250mm;display:flex;flex-direction:column;justify-content:center;border-left:6pt solid #1f4fa3;padding-left:14mm}
.cover .brand{font-weight:700;color:#1f4fa3;letter-spacing:.04em}
.cover h1{font-size:25pt;line-height:1.2;margin:4mm 0}
.cover h1 .en{font-size:14pt;color:#333}
.cover .sub{font-size:13pt}
.cover .facts{margin-top:10mm;font-size:10.5pt}
.cover .facts li{margin:1.5mm 0}
h2{font-size:17pt;border-bottom:1.6pt solid #1f4fa3;padding-bottom:2pt;margin:0 0 6pt;break-before:page}
h2 .en{font-size:11pt}
h3{font-size:12pt;margin:14pt 0 5pt;color:#1f4fa3;break-after:avoid}
h3 .en{color:#4d6db3}
h3.pb{break-before:page}
.lede{font-size:10.5pt;margin:0 0 6pt}
.muted{color:#666}.small{font-size:8.5pt}
.hy li{margin:0 0 5pt;break-inside:avoid}.why{font-size:9pt;color:#333}
.ins li{margin:0 0 5pt;break-inside:avoid}
table{border-collapse:collapse;width:100%;margin:0 0 9pt;break-inside:auto}
tr{break-inside:avoid}
th,td{padding:2.2pt 4pt;border-bottom:.5pt solid #d6d6d6;vertical-align:top;text-align:left}
thead th{background:#eef2fa;font-size:8.5pt;border-bottom:1pt solid #1f4fa3}
th.sub{font-size:9.5pt;color:#1f4fa3}
.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.b{font-weight:700}
.ch td.nm{width:42%}.ch td{font-size:9pt}
.tt{font-size:7.6pt;color:#666;line-height:1.25}
.tr{white-space:nowrap;font-size:8.5pt}
.subj td.nm{width:42%}.subj td.bc{width:40%}
.bar{display:block;height:7pt;background:#eceff5;border-radius:2pt;margin-top:3pt}
.bar span{display:block;height:100%;border-radius:2pt}
.legend{font-size:8.5pt;margin:0 0 6pt}
.box{border:.75pt solid #bbb;border-radius:4pt;padding:6pt 9pt;margin:6pt 0;break-inside:avoid}
"""


def build_html(exam: str, data: dict, facts: dict | None) -> str:
    en, hi = EXAMS[exam]
    tracks = data.get("tracks") or []
    allp = [p for t in tracks for p in t.get("papers_counted") or []]
    nq = sum(p.get("readable") or p.get("questions") or 0 for p in allp)
    years = sorted({p.get("year") for p in allp if p.get("year")})
    span = f"{years[0]}–{years[-1]}" if len(years) > 1 else (str(years[0]) if years else "")
    toc = "".join(f"<li>{bi(t.get('name'))}</li>" for t in tracks)
    parts = [
        f"<!doctype html><html lang='hi'><head><meta charset='utf-8'><title>{e(en)}: chapter-wise PYQ trends</title><style>{css()}</style></head><body>",
        "<section class='cover'>",
        "<div class='brand'>प्रश्नोत्तर · Prashnottar</div>",
        f"<h1>{bil(en, hi)}</h1>",
        f"<div class='sub'>{bil('Topic weights in the July 2026 papers', 'जुलाई 2026 के प्रश्नपत्रों में टॉपिक-भार') if data.get('single_session') else bil('Chapter-wise trends in past papers', 'पिछले वर्षों के प्रश्नपत्रों का अध्यायवार ट्रेंड')}</div>",
        "<ul class='facts'>",
        f"<li>{bil(f'{len(allp)} past papers, {span}', f'{len(allp)} पिछले प्रश्नपत्र, {span}')}</li>",
        f"<li>{bil(f'{nq} questions, each one read and placed in one chapter', f'{nq} प्रश्न, हर प्रश्न पढ़कर एक अध्याय में रखा गया')}</li>",
        f"<li>{bil('Checked ' + e(data.get('checked', '')), e(data.get('checked', '')) + ' को जांचा गया')}</li>",
        "</ul>",
        f"<div class='facts'><strong>{bil('In this report', 'इस रिपोर्ट में')}</strong><ol>{toc}</ol></div>",
        "</section>",
    ]
    # How to read
    parts.append(f"<h2>{bil('How to use this report', 'इस रिपोर्ट का उपयोग कैसे करें')}</h2>")
    parts.append("<ol class='ins'>")
    single = data.get("single_session")
    for a, b in [
        ("Start with the high-yield chapters of your paper. They brought the most questions in the papers we counted.",
         "अपने प्रश्नपत्र के सबसे ज़्यादा अंक वाले अध्यायों से शुरू करें। गिने गए प्रश्नपत्रों में इनसे सबसे ज़्यादा प्रश्न आए।"),
        ("Do not skip a chapter with a small count: the official syllabus still has it.",
         "कम गिनती वाले अध्याय को छोड़ें नहीं: वह आधिकारिक पाठ्यक्रम में है।"),
    ] if single else [
        ("Start with the high-yield chapters of your paper. They have brought the most questions year after year.",
         "अपने प्रश्नपत्र के सबसे ज़्यादा अंक वाले अध्यायों से शुरू करें। इनसे साल-दर-साल सबसे ज़्यादा प्रश्न आए हैं।"),
        ("A rising chapter has brought more questions in recent papers than in earlier ones. Give it extra time.",
         "बढ़ते रुझान वाले अध्याय से हाल के प्रश्नपत्रों में पहले से ज़्यादा प्रश्न आए हैं। उसे ज़्यादा समय दें।"),
        ("Don't skip a chapter because it is falling: it still comes up. Revise it after the heavy ones.",
         "घटते रुझान वाले अध्याय को छोड़ें नहीं, वह अब भी पूछा जाता है। भारी अध्यायों के बाद उसे दोहराएं।"),
        ("The small grey words under a chapter are the sub-topics asked most often.",
         "अध्याय के नीचे छोटे स्लेटी शब्द सबसे ज़्यादा पूछे गए उप-विषय हैं।"),
    ]:
        parts.append(f"<li>{bil(a, b)}</li>")
    parts.append("</ol>")
    if data.get("method"):
        parts.append(f"<h3>{bil('How we counted', 'हमने कैसे गिना')}</h3><p>{bi(data['method'])}</p>")
    if data.get("trend_rule"):
        parts.append(f"<div class='box small'><strong>{bil('Trend rule', 'रुझान का नियम')}:</strong> {e(data['trend_rule'])}</div>")
    if facts and facts.get("papers"):
        parts.append(f"<h3>{bil('Current exam pattern', 'मौजूदा परीक्षा पैटर्न')}</h3><table class='pc'><thead><tr><th>{bil('Paper', 'प्रश्नपत्र')}</th><th class='num'>{bil('Questions', 'प्रश्न')}</th><th class='num'>{bil('Marks', 'अंक')}</th><th class='num'>{bil('Minutes', 'मिनट')}</th><th>{bil('Wrong answer', 'गलत उत्तर')}</th></tr></thead><tbody>")
        for p in facts["papers"]:
            if str(p.get("confidence", "")).lower() == "conflict":
                continue
            parts.append(f"<tr><td>{bi(p.get('name'))}</td><td class='num'>{e(p.get('questions') or '—')}</td><td class='num'>{e(p.get('marks') or '—')}</td><td class='num'>{e(p.get('minutes') or '—')}</td><td>{bi(p.get('negative')) or '—'}</td></tr>")
        parts.append("</tbody></table>")

    parts += [track_html(t) for t in tracks]

    # Limits, stated plainly
    parts.append(f"<h2>{bil('Limits of this report', 'इस रिपोर्ट की सीमाएं')}</h2><ul class='ins'>")
    parts.append(f"<li>{bil('Past papers show what was asked, not what will be asked. Use the counts to order your study, not to skip the syllabus.', 'पिछले प्रश्नपत्र बताते हैं कि क्या पूछा गया, यह नहीं कि क्या पूछा जाएगा। गिनती से पढ़ाई का क्रम तय करें, पाठ्यक्रम छोड़ने के लिए नहीं।')}</li>")
    parts.append(f"<li>{bil('A question that touches two chapters is counted once, in the chapter it mainly tests. Other analyses may place some questions differently.', 'दो अध्यायों को छूने वाला प्रश्न एक बार गिना गया, उस अध्याय में जिसे वह मुख्य रूप से जांचता है। दूसरे विश्लेषण कुछ प्रश्नों को अलग जगह रख सकते हैं।')}</li>")
    parts.append(f"<li>{bil('Prashnottar is independent and not linked to the exam body. The official notification is final.', 'प्रश्नोत्तर स्वतंत्र है और परीक्षा संस्था से जुड़ा नहीं है। आधिकारिक अधिसूचना ही अंतिम है।')}</li>")
    for g in data.get("gaps") or []:
        parts.append(f"<li class='muted small'>{bil('Not included: ' + str(g), 'शामिल नहीं: ' + str(g))}</li>")
    parts.append("</ul></body></html>")
    return "\n".join(parts)


PLAYWRIGHT_IMAGE = "mcr.microsoft.com/playwright:v1.63.0-noble"  # same version as web/'s playwright-core


def print_pdf(page: Path, pdf: Path, footer: str) -> None:
    """Local Chromium if it starts, else the Playwright image (this host lacks Chromium's GTK libraries)."""
    cmd = ["node", str(ROOT / "pipeline" / "print_pdf.mjs"), str(page), str(pdf), footer]
    if subprocess.run(cmd, capture_output=True).returncode == 0:
        return
    mounts = {ROOT, page.parent.resolve(), pdf.parent.resolve()}
    vol = [x for m in sorted(mounts) for x in ("-v", f"{m}:{m}")]
    import os
    subprocess.run(["docker", "run", "--rm", "--user", f"{os.getuid()}:{os.getgid()}", "-e", "HOME=/tmp", "-e", "CHROME=",
                    *vol, PLAYWRIGHT_IMAGE, *cmd], check=True)


def build(exam: str, html_only: bool, out_dir: Path, src_dir: Path = SRC) -> bool:
    src = src_dir / exam / "trends.json"
    if not src.is_file():
        print(f"{exam}: no trends.json, skipped")
        return False
    data = json.loads(src.read_text(encoding="utf-8"))
    fp = src_dir / exam / "facts.json"
    facts = json.loads(fp.read_text(encoding="utf-8")) if fp.is_file() else None
    problems: list[str] = []
    for t in data.get("tracks") or []:
        check(t, problems)
    if not data.get("tracks"):
        problems.append("no tracks")
    for p in problems:
        print(f"{exam}: PROBLEM {p}")
    if problems:
        print(f"{exam}: not built; fix trends.json first")
        return False
    page = src_dir / exam / "trend.html"
    page.write_text(build_html(exam, data, facts), encoding="utf-8")
    if html_only:
        print(f"{exam}: wrote {page}")
        return True
    out_dir.mkdir(parents=True, exist_ok=True)
    pdf = out_dir / f"{exam}.pdf"
    tmp = pdf.with_suffix(".pdf.tmp")
    footer = f"Prashnottar · {EXAMS[exam][0]} · chapter-wise PYQ trends"
    print_pdf(page, tmp, footer)
    tmp.replace(pdf)  # never serve a half-written file
    print(f"{exam}: wrote {pdf.relative_to(ROOT) if pdf.is_relative_to(ROOT) else pdf} ({pdf.stat().st_size // 1024} KB)")
    return True


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("exam", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--html-only", action="store_true")
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--src", type=Path, default=SRC, help="folder with <exam>/trends.json")
    a = ap.parse_args()
    exams = list(EXAMS) if a.all else a.exam
    bad = [x for x in exams if x not in EXAMS]
    if bad or not exams:
        ap.error(f"give exams from {', '.join(EXAMS)} or --all")
    ok = [build(x, a.html_only, a.out, a.src) for x in exams]
    return 0 if all(ok) or a.all else 1


if __name__ == "__main__":
    sys.exit(main())
