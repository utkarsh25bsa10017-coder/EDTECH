#!/usr/bin/env python3
"""MPPSC 7 February Crash Pack: puts the December 2026 build into content/ and adds short papers.

  python3 pipeline/mppsc_crash.py            # write content/papers/mppsc, content/bank/mppsc, the free set
  python3 pipeline/mppsc_crash.py --check    # check only

What it does (safe to run again, same result every time):
  1. Copies the staged bank and the new mocks (GS mock-11..20, CSAT csat-04..13) into content/.
  2. Orders and names the tests: the new ones first (closest to the real difficulty), older ones as extra practice.
     Paper ids never change: students have attempts against them.
  3. Builds topic-01..10 (25 questions, one per syllabus unit) and mp-special-01..02 (50 questions).
     Unused questions first, then questions from the older mocks and revision papers; never from GS mock-11..20.
  4. Builds ca-update-01 from src/mppsc-t3-ca-dec.txt when that file exists.
  5. Gives the free set the real marking (+3 / -1).
Never uses a held, rejected or teacher-flagged question in the new papers.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "output/exam-build/mppsc"
STAGE = BUILD / "staging"
PAPERS = ROOT / "content/papers/mppsc"
BANK = ROOT / "content/bank/mppsc"
FREE = ROOT / "web/src/data/papers/mppsc/free-01.json"
CA_SRC = BUILD / "src/mppsc-t3-ca-dec.txt"
# Could still change before the exam, or rest on press reports only (notes/mppsc-t3-ca-dec.md): kept out until re-checked.
CA_HOLD = {20, 28, 31}

UNITS = [  # pool, name (syllabus unit order)
    ("hist", "History of India", "भारत का इतिहास"),
    ("mp-hist", "MP History, Culture and Literature", "म.प्र. का इतिहास, संस्कृति एवं साहित्य"),
    ("geo-in", "Geography of India", "भारत का भूगोल"),
    ("geo-mp", "Geography of MP", "म.प्र. का भूगोल"),
    ("polity", "Constitution: India and MP", "संविधान: भारत एवं म.प्र."),
    ("eco", "Economy: India and MP", "अर्थव्यवस्था: भारत एवं म.प्र."),
    ("sci", "Science, Environment and Health", "विज्ञान, पर्यावरण एवं स्वास्थ्य"),
    ("ca", "Current Affairs", "समसामयिकी"),
    ("ict", "Computer and ICT", "कंप्यूटर एवं सूचना प्रौद्योगिकी"),
    ("tribes", "Tribes of MP", "म.प्र. की जनजातियां"),
]
MIX = {"easy": 58, "medium": 28, "hard": 14}  # share of the real 2026 paper, percent
MARKING = {"marks_per_question": 3, "negative_marking": 1, "options": 4}
bi = lambda en, hi: {"en": en, "hi": hi}


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def dump(p: Path, v) -> None:
    p.write_text(json.dumps(v, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def rank(seed: str, qid: str) -> str:
    return hashlib.sha256(f"{seed}|{qid}".encode()).hexdigest()


def questions(paper: dict):
    return [q for s in paper["sections"] for q in s["questions"]]


def norm(s: str) -> str:
    return re.sub(r"\W+", " ", s.lower()).strip()


# Topic practice lists the bank by subject: the new questions go under the names it already uses.
SUBJECT = {
    "hist": ("Indian History", "भारतीय इतिहास"), "geo-in": ("Geography", "भूगोल"), "polity": ("Indian Polity", "भारतीय राजव्यवस्था"),
    "eco": ("Economy", "अर्थव्यवस्था"), "sci": ("Science and Technology", "विज्ञान एवं प्रौद्योगिकी"), "ca": ("Current Affairs", "समसामयिकी"),
    "ict": ("Computer and ICT", "कंप्यूटर एवं सूचना प्रौद्योगिकी"),
    **{u: ("Madhya Pradesh GK", "मध्य प्रदेश सामान्य ज्ञान") for u in ("mp-hist", "geo-mp", "tribes")},
}


def publish_staged() -> None:
    for f in sorted((STAGE / "bank/mppsc").glob("*.json")):
        qs = load(f)
        for q in qs:
            if q.get("pool") in SUBJECT:
                q["subject"] = bi(*SUBJECT[q["pool"]])
        dump(BANK / f.name, qs)
    for f in [*(STAGE / "papers/mppsc").glob("mock-*.json"), *(STAGE / "papers/mppsc").glob("csat-[0-9]*.json")]:
        shutil.copyfile(f, PAPERS / f.name)


def arrange() -> None:
    for n in range(1, 21):
        p = PAPERS / f"mock-{n:02d}.json"
        d = load(p)
        if n > 10:
            d.update(title=bi(f"GS Test {n - 10}", f"सामान्य अध्ययन टेस्ट {n - 10}"), group="mock", order=n - 10)
        else:
            d.update(title=bi(f"GS Hard Practice {n}", f"सामान्य अध्ययन कठिन अभ्यास {n}"), group="extra", order=100 + n)
        dump(p, d)
    for n in range(1, 14):
        p = PAPERS / f"csat-{n:02d}.json"
        d = load(p)
        if n > 3:
            d.update(title=bi(f"CSAT Test {n - 3}", f"सीसैट टेस्ट {n - 3}"), group="csat", order=n - 3)
        else:
            d.update(title=bi(f"CSAT Extra Practice {n}", f"सीसैट अतिरिक्त अभ्यास {n}"), group="extra", order=200 + n)
        dump(p, d)
    d = load(FREE)
    d.update(MARKING, title=bi("Free MPPSC Test", "मुफ़्त एमपीपीएससी टेस्ट"))
    dump(FREE, d)


class Pool:
    """Every question that may go into a short paper, with its syllabus unit."""

    def __init__(self) -> None:
        self.q: dict[str, dict] = {}
        for f in sorted(BANK.glob("*.json")):
            for q in load(f):
                self.q[q["id"]] = q
        notes = (BUILD / "notes/teacher-check-t1.md").read_text() + (BUILD / "notes/held-t1.md").read_text()
        self.flagged = set(re.findall(r"mppsc-[a-z0-9-]*?\d{4}", notes))
        self.unit = {i: q["pool"] for i, q in self.q.items() if q.get("pool")}
        reuse = json.dumps(load(BUILD / "notes/reuse-ids.json"))
        self.fit = set(re.findall(r"mppsc-[a-z0-9-]*?\d{4}", reuse))
        for f in (BUILD / "notes/used-t1b").glob("*.md"):
            for i in re.findall(r"mppsc-[a-z0-9-]*?\d{4}", f.read_text()):
                self.unit.setdefault(i, f.stem)
        self.unit = {i: re.sub(r"^t1b?-", "", u) for i, u in self.unit.items()}
        self.fresh_mock: set[str] = set()
        self.old_mock: set[str] = set()
        for f in PAPERS.glob("mock-*.json"):
            ids = {q.get("qid") for q in questions(load(f))}
            (self.fresh_mock if int(f.stem[-2:]) > 10 else self.old_mock).update(ids)
        self.free = {q.get("qid") for q in questions(load(FREE))}

    def usable(self, unit: str) -> list[dict]:
        out = []
        for i, q in self.q.items():
            if self.unit.get(i) != unit or i in self.flagged or i in self.fresh_mock or i in self.free:
                continue
            if q["status"] not in ("draft", "reviewed") or q.get("group") or q.get("passage"):
                continue
            if q.get("time_sensitive") and not q["id"].startswith(("mppsc-t1-", "mppsc-t1b-")) and i not in self.fit:
                continue
            out.append(q)
        return out


def pick(cands: list[dict], n: int, seed: str, used: set[str], stems: set[str], old: set[str]) -> list[dict]:
    want = {k: round(n * v / 100) for k, v in MIX.items()}
    want["easy"] += n - sum(want.values())
    order = sorted(cands, key=lambda q: (q["id"] in old, rank(seed, q["id"])))
    got: list[dict] = []
    topics: collections.Counter = collections.Counter()

    def take(q: dict, cap: int) -> bool:
        s = norm(q["text"]["en"])
        if q["id"] in used or s in stems or topics[q["topic"]["en"]] >= cap:
            return False
        used.add(q["id"]), stems.add(s), got.append(q)
        topics[q["topic"]["en"]] += 1
        return True

    for cap in (max(2, n // 6), n):  # spread over topics first, then fill what is missing
        for level in want:
            for q in order:
                if sum(x["difficulty"] == level for x in got) >= want[level]:
                    break
                if q["difficulty"] == level:
                    take(q, cap)
    for q in order:
        if len(got) >= n:
            break
        take(q, n)
    return sorted(got, key=lambda q: rank(seed + "order", q["id"]))


def as_items(sec: str, qs: list[dict]) -> list[dict]:
    keep = ("topic", "difficulty", "type", "text", "options", "answer", "explanation")
    return [{"id": f"{sec}{n}", "qid": q["id"], **{k: q[k] for k in keep if k in q}} for n, q in enumerate(qs, 1)]


def paper(pid: str, title: dict, minutes: int, group: str, order: int, secs: list[tuple[dict, list[dict]]]) -> dict:
    return {
        "id": pid, "exam": "mppsc", "title": title, "kind": "topic", "free": False, "status": "draft",
        "duration_minutes": minutes, **MARKING, "group": group, "order": order,
        "sections": [{"id": chr(65 + i), "name": name, "questions": as_items(chr(65 + i), qs)} for i, (name, qs) in enumerate(secs)],
        "assembly": {"tool": "pipeline/mppsc_crash.py", "mix": MIX},
    }


def short_papers() -> list[dict]:
    pool, used, stems = Pool(), set(), set()
    out = []
    for i, (unit, en, hi) in enumerate(UNITS, 1):
        qs = pick(pool.usable(unit), 25, f"topic-{i}", used, stems, pool.old_mock)
        out.append(paper(f"topic-{i:02d}", bi(f"Unit {i}: {en}", f"इकाई {i}: {hi}"), 30, "topic", i, [(bi(en, hi), qs)]))
    names = {u: bi(en, hi) for u, en, hi in UNITS}
    for n in (1, 2):
        secs = [(names[u], pick(pool.usable(u), c, f"mp-{n}", used, stems, pool.old_mock)) for u, c in (("mp-hist", 18), ("geo-mp", 17), ("tribes", 15))]
        out.append(paper(f"mp-special-{n:02d}", bi(f"MP Special {n}", f"म.प्र. विशेष {n}"), 60, "special", n, secs))
    return out


def parse_src(path: Path) -> list[dict]:
    """The writers' text format (output/exam-build/SPEC.md), bilingual single items only."""
    out = []
    for block in re.split(r"(?m)^### ", path.read_text(encoding="utf-8"))[1:]:
        head, *lines = block.strip().split("\n")
        f = [x.strip() for x in head.split("|")]
        parts: dict[str, str] = {}
        cur = ""
        for ln in lines:
            m = re.match(r"([QHABCDXY]): ?(.*)", ln)
            if m:
                cur = m[1]
                parts[cur] = m[2]
            elif cur and ln.strip():
                parts[cur] += "\n" + ln.strip()
        opts = [[x.strip() for x in parts[k].split(" ~ ")] for k in "ABCD"]
        out.append({
            "id": f"mppsc-t3-ca-{len(out) + 1:04d}", "pool": "ca", "exam": "mppsc",
            "subject": bi(*SUBJECT["ca"]),
            "topic": bi(f[1], f[2]), "difficulty": {"e": "easy", "m": "medium", "h": "hard"}[f[3]], "type": f[4],
            "text": bi(parts["Q"], parts["H"]), "options": [bi(o[0], o[-1]) for o in opts], "answer": "ABCD".index(f[5]),
            "explanation": bi(parts["X"], parts["Y"]), "source": "ai-2026-12", "pyq_ref": None, "variant_of": None,
            "time_sensitive": True, "facts_as_of": "2026-12", "status": "held" if len(out) + 1 in CA_HOLD else "draft",
        })
    return out


def ca_update() -> dict | None:
    if not CA_SRC.exists():
        return None
    qs = parse_src(CA_SRC)
    dump(BANK / "ca-dec26.json", qs)
    qs = [q for q in qs if q["status"] == "draft"]
    n = len(qs)
    return paper("ca-update-01", bi("Current Affairs Update: Oct to Dec 2026", "समसामयिकी अपडेट: अक्टूबर से दिसंबर 2026"), round(n * 1.2), "special", 9, [(bi("Current Affairs", "समसामयिकी"), qs)])


def check() -> list[str]:
    errs = []
    fresh = {q.get("qid") for n in range(11, 21) for q in questions(load(PAPERS / f"mock-{n:02d}.json"))}
    pool = Pool()
    seen: dict[str, str] = {}
    for f in sorted(PAPERS.glob("*.json")):
        d = load(f)
        if d["kind"] == "mains":
            continue
        qs = questions(d)
        new = d["kind"] == "topic"
        if (d["marks_per_question"], d["negative_marking"]) != (3, 1):
            errs.append(f"{f.name}: marking")
        if f.stem.startswith(("mock-", "csat-")) and (len(qs), d["duration_minutes"]) != (100, 120):
            errs.append(f"{f.name}: {len(qs)} questions")
        if f.stem.startswith("topic-") and len(qs) != 25 or f.stem.startswith("mp-special") and len(qs) != 50:
            errs.append(f"{f.name}: {len(qs)} questions")
        for q in qs:
            if len(q["options"]) != 4 or not 0 <= q["answer"] < 4 or not all(q["text"][k].strip() and q["explanation"][k].strip() for k in ("en", "hi")):
                errs.append(f"{f.name} {q['id']}: bad question")
            if len({(o["en"], o["hi"]) for o in q["options"]}) != 4:
                errs.append(f"{f.name} {q['id']}: repeated option")
            if new and q["qid"] in seen:
                errs.append(f"{f.name}: {q['qid']} is also in {seen[q['qid']]}")
            if new:
                seen[q["qid"]] = f.stem
                if q["qid"] in fresh or q["qid"] in pool.flagged:
                    errs.append(f"{f.name}: {q['qid']} is flagged or in a new GS test")
    d = load(FREE)
    if (d["marks_per_question"], d["negative_marking"]) != (3, 1):
        errs.append("free-01: marking")
    groups = collections.Counter(load(f).get("group") or load(f)["kind"] for f in PAPERS.glob("*.json"))
    ts = (ROOT / "web/src/lib/mppsc.ts").read_text(encoding="utf-8")
    for key, have in {
        "gsMocks": groups["mock"], "csatMocks": groups["csat"], "unitTests": groups["topic"], "extra": groups["extra"],
        "special": len(list(PAPERS.glob("mp-special-*.json"))), "caUpdate": len(questions(load(PAPERS / "ca-update-01.json"))), "revision": groups["sample"], "mainsPapers": groups["mains"],
    }.items():
        said = re.search(rf"{key}: (\d+)", ts)
        if not said or int(said[1]) != have:
            errs.append(f"web/src/lib/mppsc.ts says {key} = {said and said[1]}, content has {have}")
    return errs


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    if not ap.parse_args().check:
        publish_staged()
        arrange()
        papers = [*short_papers(), ca_update()]
        for p in filter(None, papers):
            dump(PAPERS / f"{p['id']}.json", p)
            qs = questions(p)
            print(p["id"], len(qs), dict(collections.Counter(q["difficulty"] for q in qs)), "key", dict(sorted(collections.Counter("ABCD"[q["answer"]] for q in qs).items())))
    errs = check()
    print("\n".join(errs) or "all checks passed")
    sys.exit(bool(errs))


if __name__ == "__main__":
    main()
