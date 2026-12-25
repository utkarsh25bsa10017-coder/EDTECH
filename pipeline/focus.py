"""Researched exam facts -> web/src/data/focus.json (dates and pattern on the exam pages).

Reads output/exam-focus/<exam>/facts.json (written by the research step, schema in
output/exam-focus/BRIEF.md) and keeps only what the site shows. Facts marked
"conflict" are left out; papers or dates without a value are skipped, never guessed.

    .venv/bin/python pipeline/focus.py            # all exams with a facts.json
    .venv/bin/python pipeline/focus.py --check    # validate only, write nothing
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "output" / "exam-focus"
OUT = ROOT / "web" / "src" / "data" / "focus.json"
EXAMS = ["mppsc", "bpsc-tre", "bpsc-cce", "ras", "bihar-stet", "ctet", "cg-tet", "uptet"]
STAGES = {"prelims", "mains", "exam", "notification", "application"}
STATUS = {"official", "tentative", "expected"}


def bi(v, where: str, problems: list[str]) -> dict | None:
    if v is None:
        return None
    if isinstance(v, dict) and isinstance(v.get("en"), str) and v["en"].strip():
        hi = v.get("hi") if isinstance(v.get("hi"), str) and v["hi"].strip() else v["en"]
        if hi == v["en"] and re.search(r"[a-zA-Z]", v["en"]):
            problems.append(f"{where}: Hindi missing")
        return {"en": v["en"].strip(), "hi": hi.strip()}
    problems.append(f"{where}: not a bilingual text")
    return None


def num(v) -> int | None:
    return v if isinstance(v, int) and not isinstance(v, bool) and v > 0 else None


def paper(p: dict, where: str, problems: list[str]) -> dict | None:
    if str(p.get("confidence", "")).lower() == "conflict":
        problems.append(f"{where}: confidence 'conflict', left out")
        return None
    name = bi(p.get("name"), f"{where}.name", problems)
    if not name:
        return None
    return {
        "id": str(p.get("id") or name["en"]).strip(),
        "name": name,
        "questions": num(p.get("questions")),
        "marks": num(p.get("marks")),
        "minutes": num(p.get("minutes")),
        "negative": bi(p.get("negative"), f"{where}.negative", problems) if p.get("negative") else None,
        "qualifying": bool(p.get("qualifying")),
    }


def convert(exam: str, f: dict, problems: list[str]) -> dict:
    dates = []
    for i, d in enumerate(f.get("dates") or []):
        w = f"{exam}.dates[{i}]"
        name, date = bi(d.get("name"), f"{w}.name", problems), bi(d.get("date"), f"{w}.date", problems)
        iso = d.get("iso")
        if iso is not None and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(iso)):
            problems.append(f"{w}: iso {iso!r} is not YYYY-MM-DD, dropped")
            iso = None
        if not (name and date):
            continue
        stage = d.get("stage") if d.get("stage") in STAGES else "exam"
        status = d.get("status") if d.get("status") in STATUS else "expected"
        dates.append({"name": name, "date": date, "iso": iso, "stage": stage, "status": status})
    # Known dates in order; undated ones (e.g. "expected mid-2027") last.
    dates.sort(key=lambda d: (d["iso"] is None, d["iso"] or ""))

    papers = [p for i, x in enumerate(f.get("papers") or []) if (p := paper(x, f"{exam}.papers[{i}]", problems))]
    mains_src = (f.get("mains") or {}).get("papers") or []
    mains = [p for i, x in enumerate(mains_src) if (p := paper(x, f"{exam}.mains[{i}]", problems))]

    posts = None
    vac = [v for v in f.get("vacancies") or [] if num(v.get("posts"))]
    if vac:
        # Latest cycle = the highest year named in the cycle label; on a tie the first listed (research lists the settled figure first).
        year = lambda v: max((int(y) for y in re.findall(r"20\d\d", str(v.get("cycle", "")))), default=0)  # noqa: E731
        last = max(vac, key=lambda v: (year(v), -vac.index(v)))
        posts = {"cycle": str(last.get("cycle", "")), "posts": last["posts"]}

    note = bi(f.get("dates_note"), f"{exam}.dates_note", problems) or {
        "en": "Tentative: confirm with the official notice.",
        "hi": "संभावित: आधिकारिक सूचना से पुष्टि करें।",
    }
    return {
        "checked": str(f.get("checked") or ""),
        "dates": dates,
        "datesNote": note,
        "papers": papers,
        "mains": mains,
        "cycles": bi(f.get("cycles_per_year"), f"{exam}.cycles_per_year", problems),
        "posts": posts,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--src", type=Path, default=SRC)
    ap.add_argument("--out", type=Path, default=OUT)
    a = ap.parse_args()
    out, problems = {}, []
    for exam in EXAMS:
        p = a.src / exam / "facts.json"
        if not p.is_file():
            print(f"{exam}: no facts.json, skipped")
            continue
        out[exam] = convert(exam, json.loads(p.read_text(encoding="utf-8")), problems)
        e = out[exam]
        print(f"{exam}: {len(e['dates'])} dates, {len(e['papers'])} papers, {len(e['mains'])} mains papers")
    for m in problems:
        print("  note:", m)
    if not a.check:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {a.out.relative_to(ROOT) if a.out.is_relative_to(ROOT) else a.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
