#!/usr/bin/env python3
"""Printable sheet of the MPPSC questions a writer was not sure about, for a teacher to check.

  python3 pipeline/mppsc_teacher_sheet.py   # writes output/exam-build/mppsc/teacher-sheet.html (paid content: never commit)

Order: questions in tests on sale first (by test), then the held ones.
"""
import html
import json
import re

from mppsc_crash import BANK, BUILD, CA_HOLD, PAPERS, load, questions

ID = r"mppsc-[a-z0-9-]*?\d{4}"
e = lambda s: html.escape(str(s)).replace("\n", "<br>")


def main() -> None:
    bank = {q["id"]: q for f in BANK.glob("*.json") for q in load(f)}
    doubt: dict[str, str] = {}
    for name in ("teacher-check-t1.md", "held-t1.md"):
        for line in (BUILD / "notes" / name).read_text(encoding="utf-8").splitlines():
            ids = re.findall(ID, line)
            if ids:
                cells = [c.strip() for c in line.strip("| \n").split("|")]
                doubt.setdefault(ids[0], cells[-1] if len(cells) > 3 else line.split(ids[0], 1)[1].strip(" |:-"))
    for n in CA_HOLD:
        doubt[f"mppsc-t3-ca-{n:04d}"] = "May change before 7 February, or rests on press reports only. Kept out of the test until confirmed."
    where: dict[str, list[str]] = {}
    for f in sorted(PAPERS.glob("*.json")):
        d = load(f)
        if d["kind"] != "mains":
            for q in questions(d):
                if q.get("qid") in doubt:
                    where.setdefault(q["qid"], []).append(f"{d['title']['en']}, Q{questions(d).index(q) + 1}")
    ids = sorted((i for i in doubt if i in bank), key=lambda i: (i not in where, where.get(i, [""])[0], i))
    out = []
    for n, i in enumerate(ids, 1):
        q = bank[i]
        opts = "".join(
            f"<li{' class=key' if k == q['answer'] else ''}>{e(o['hi'])}{'' if o['hi'] == o['en'] else ' <small>' + e(o['en']) + '</small>'}</li>" for k, o in enumerate(q["options"])
        )
        out.append(
            f"<article><h2>{n}. <small>{e('; '.join(where.get(i, ['Not in a test'])))} · {e(i)}</small></h2><p>{e(q['text']['hi'])}</p>"
            + (f"<p class=en>{e(q['text']['en'])}</p>" if q["text"]["en"] != q["text"]["hi"] else "")
            + f"<ol type=A>{opts}</ol><p class=ex><b>व्याख्या:</b> {e(q['explanation']['hi'])}</p><p class=why><b>Doubt:</b> {e(doubt[i])}</p>"
            "<p class=mark>☐ सही / Correct &nbsp; ☐ उत्तर बदलें / Key should be ____ &nbsp; ☐ हटाएं / Remove &nbsp; स्रोत / Source: ______________________</p></article>"
        )
    style = "body{font:15px/1.45 'Noto Sans Devanagari','Kohinoor Devanagari',sans-serif;max-width:820px;margin:1.5rem auto;padding:0 1rem}article{break-inside:avoid;border-top:1px solid #999;padding:.5rem 0}h2{font-size:1rem;margin:.2rem 0}small,.en{color:#555}p{margin:.3rem 0}ol{margin:.3rem 0}.key{font-weight:700}.why{background:#fff4d6;padding:.2rem .4rem}.mark{margin-top:.5rem}"
    page = f"<!doctype html><html lang=hi><meta charset=utf-8><title>MPPSC teacher check</title><style>{style}</style><h1>MPPSC: {len(ids)} questions to check</h1><p>{sum(i in where for i in ids)} are in tests on sale; the rest are held back. Bold = our answer.</p><p>Teacher: ____________________ &nbsp; Date: ____________</p>{''.join(out)}</html>"
    p = BUILD / "teacher-sheet.html"
    p.write_text(page, encoding="utf-8")
    print(p, len(ids), "questions,", sum(i in where for i in ids), "in tests on sale")


if __name__ == "__main__":
    main()
