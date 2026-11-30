"""Bring every exam to 5 full mocks and 10 sample papers.

    .venv/bin/python pipeline/grow.py [--exam ctet] [--dry-run]

Existing papers are never changed (students may have attempts against them). New
ones keep the exam's subject split and difficulty mix, and share as few questions
as possible with every other mock and sample of the exam; the largest overlap of
any two papers is printed and stored in output/reports/grow.json.
"""
import argparse, json, sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import assemble as A, patterns, validate  # noqa: E402
from common import EXAMS, PAPERS, REPORTS, load_bank, subject_slug, write_json_atomic  # noqa: E402

TARGET = {"mock": 8, "sample": 10}
TITLE = {"mock": ("Full Mock Test {}", "फुल मॉक टेस्ट {}"), "sample": ("Sample Paper {}", "नमूना प्रश्न-पत्र {}")}


def grow(exam, write):
    bank = {}
    for L in load_bank(exam)[0]:
        q = L.q
        if q.get("status") != "rejected" and isinstance(q.get("answer"), int):
            bank.setdefault(q["id"], q)
    bank = [bank[k] for k in sorted(bank)]
    pat = patterns.get(exam)
    A.MERGE.clear(); A.MERGE.update(pat.get("merge", {}))
    excl = set(pat.get("exclude", []))
    if pat.get("strict"):
        excl |= {subject_slug(q) for q in bank} - set(pat["split"])
    names = {}
    for q in bank:
        if subject_slug(q) not in A.MERGE:
            names.setdefault(subject_slug(q), q.get("subject"))
    order = list(dict.fromkeys(list(pat["split"]) + sorted(names)))
    status = {q["id"]: q.get("status") for q in bank}
    picker = A.Picker(exam, A.build_units(bank), 2026)
    counts, notes = A.subject_counts(exam, pat["questions"], Counter(A.asm_subject(q) for q in bank if subject_slug(q) not in excl))
    size = pat["questions"]
    papers = {}
    for f in sorted((PAPERS / exam).glob("*.json")):
        if f.stem.startswith(("mock-", "sample-")):
            papers[f.stem] = set(A.paper_qids(json.loads(f.read_text(encoding="utf-8"))))
    other = Counter()
    for d in (PAPERS / exam, A.WEB_PAPERS / exam):
        for f in d.glob("*.json"):
            if f.stem.startswith(("free", "probable")):
                other.update(A.paper_qids(json.loads(f.read_text(encoding="utf-8"))))
    added = []
    for kind, target in TARGET.items():
        n = max([int(p.split("-")[1]) for p in papers if p.startswith(kind)] or [0])
        while n < target:
            n += 1
            pid = f"{kind}-{n:02d}"
            cap = int(0.25 * size)
            # keep the difficulty mix when that doesn't push any pair past the cap; else fewest repeats
            best = None
            for diff_first in (True, False):
                chosen, relaxed = A.pick_mock(picker, pid, counts, papers, cap, other, diff_first)
                ids = {q["id"] for qs in chosen.values() for q in qs}
                worst = max((len(ids & e) for e in papers.values()), default=0)
                if len(ids) == size and (best is None or (worst > cap and worst < best[2])):
                    best = (chosen, relaxed, worst, ids, diff_first)
                if best and best[2] <= cap:
                    break
            assert best, f"{exam} {pid}: bank can't fill it"
            chosen, relaxed, worst, ids, diff_first = best
            en, hi = TITLE[kind]
            doc = A.paper_doc(exam, pid, kind, {"en": en.format(n), "hi": hi.format(n)}, A.sections_from(chosen, order, names), pat, pat["duration_minutes"],
                              {"seed": 2026, "bank_size": len(bank), "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "pattern_source": pat["source"],
                               "pattern_notes": pat.get("notes"), "subject_counts": counts, "largest_overlap": worst, "relaxed_rule_questions": relaxed, "notes": notes})
            doc = A.finalize_status(doc, status)
            problems = validate.check_paper(doc, exam, pid, free_dir=False)
            assert not problems, (exam, pid, problems[:3])
            papers[pid] = ids
            added.append(pid)
            if write:
                write_json_atomic(PAPERS / exam / f"{pid}.json", doc)
    ks = sorted(papers)
    pairs = [(len(papers[a] & papers[b]) / min(len(papers[a]), len(papers[b])), a, b) for i, a in enumerate(ks) for b in ks[i + 1:]]
    use = Counter(q for p in papers.values() for q in p)
    diffs = {}
    by = {q["id"]: q["difficulty"] for q in bank}
    for p in ks:
        c = Counter(by.get(i, "?") for i in papers[p]); t = sum(c.values())
        diffs[p] = "/".join(str(round(100 * c[d] / t)) for d in ("easy", "medium", "hard"))
    r = {"exam": exam, "added": added, "bank": len(bank), "max_overlap": round(max(pairs)[0], 3), "worst_pair": max(pairs)[1:], "mean_overlap": round(sum(p[0] for p in pairs) / len(pairs), 3),
         "distinct_questions": len(use), "difficulty_easy_medium_hard": diffs}
    print(f"{exam:10s} +{len(added):2d} papers, {len(ks)} in all, {len(use)} distinct questions, overlap mean {r['mean_overlap']:.0%} max {r['max_overlap']:.0%} {r['worst_pair']}, difficulty {diffs['mock-01']} .. {diffs['mock-05']} .. {diffs['sample-10']}")
    return r


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--exam", nargs="*", choices=EXAMS, default=list(EXAMS))
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    rep = [grow(e, not a.dry_run) for e in a.exam]
    if not a.dry_run:
        write_json_atomic(REPORTS / "grow.json", rep)
