"""Copy questions of the same taste between exams' banks, so full papers repeat less.

    .venv/bin/python pipeline/share.py [--dry-run]

Copies live in content/bank/<exam>/<slug>-shared.json (rebuilt on every run) with ids
<exam>-<slug>-2NNN and variant_of = the source id. Never shared: rejected items, items
about another state, current affairs, passage items, and anything close to a question
the exam already has. Exams sold together (TRE with CTET or STET) don't share.
"""
import difflib, json, re, sys
from collections import defaultdict
from pathlib import Path

BANK = Path(__file__).resolve().parent.parent / "content/bank"
# target exam, slug <- [(source exam, slug)], enough for this many questions in the bank
PLAN = {
    ("mppsc", "hist"): ([("ras", "hist")], 60), ("mppsc", "geo"): ([("ras", "geo")], 60), ("mppsc", "polity"): ([("ras", "polity")], 60),
    ("mppsc", "eco"): ([("ras", "eco")], 50), ("mppsc", "sci"): ([("ras", "sci")], 70),
    ("ras", "hist"): ([("mppsc", "hist")], 70), ("ras", "geo"): ([("mppsc", "geo")], 60), ("ras", "polity"): ([("mppsc", "polity")], 70),
    ("ras", "eco"): ([("mppsc", "eco")], 60), ("ras", "sci"): ([("mppsc", "sci")], 80), 
    ("bpsc-cce", "hist"): ([("mppsc", "hist"), ("ras", "hist")], 130), ("bpsc-cce", "geo"): ([("mppsc", "geo"), ("ras", "geo")], 100),
    ("bpsc-cce", "polity"): ([("mppsc", "polity"), ("ras", "polity")], 100), ("bpsc-cce", "eco"): ([("mppsc", "eco"), ("ras", "eco")], 90),
    ("bpsc-cce", "sci"): ([("mppsc", "sci"), ("ras", "sci")], 110),
    ("bpsc-tre", "hist"): ([("mppsc", "hist"), ("ras", "hist")], 80), ("bpsc-tre", "geo"): ([("mppsc", "geo"), ("ras", "geo")], 65),
    ("bpsc-tre", "polity"): ([("mppsc", "polity"), ("ras", "polity")], 65), ("bpsc-tre", "eco"): ([("mppsc", "eco"), ("ras", "eco")], 45),
    ("bpsc-tre", "sci"): ([("mppsc", "sci"), ("ras", "sci")], 95), ("bpsc-tre", "cdp"): ([("cg-tet", "cdp")], 130),
    ("bpsc-tre", "maths"): ([("cg-tet", "maths")], 120), ("bpsc-tre", "english"): ([("cg-tet", "english")], 120),
    ("ctet", "cdp"): ([("cg-tet", "cdp")], 160), ("ctet", "hindi"): ([("cg-tet", "hindi")], 140), ("ctet", "english"): ([("cg-tet", "english")], 120),
    ("ctet", "maths"): ([("cg-tet", "maths")], 120), ("ctet", "evs"): ([("cg-tet", "evs")], 120),
    ("cg-tet", "cdp"): ([("ctet", "cdp")], 160), ("cg-tet", "hindi"): ([("ctet", "hindi"), ("bpsc-tre", "hindi")], 140), ("cg-tet", "english"): ([("ctet", "english"), ("bpsc-tre", "english")], 130),
    ("cg-tet", "maths"): ([("ctet", "maths")], 120), ("cg-tet", "evs"): ([("ctet", "evs")], 110),
    ("bihar-stet", "pedagogy"): ([("ctet", "cdp"), ("cg-tet", "cdp")], 220),
}
# Same subject under another slug.
ALIAS = {"bpsc-tre": {"hist": "history"}}
STATE = re.compile(r"madhya pradesh|\bM\.?P\.?\b|rajasthan|bihar|chhattisgarh|मध्य ?प्रदेश|राजस्थान|बिहार|छत्तीसगढ़|मेवाड़|मारवाड़", re.I)
PASSAGE = re.compile(r"passage|गद्यांश|पद्यांश|अनुच्छेद (को|पढ़)|following lines|poem|कविता (को|पढ़)", re.I)
NONE5 = {"en": "None of the above / More than one of the above", "hi": "उपर्युक्त में से कोई नहीं / उपर्युक्त में से एक से अधिक"}


def slug(q):
    return q["id"][len(q["exam"]) + 1:].rsplit("-", 1)[0]


def text(q):
    t = q["text"]["en"] + " " + q["text"]["hi"]
    return re.sub(r"\W+", " ", t.lower()).strip()


def words(s):
    return {w for w in s.split() if len(w) > 3}


def close(a, b):
    wa, wb = words(a), words(b)
    if len(wa & wb) < 0.4 * min(len(wa), len(wb) or 1):
        return False
    return difflib.SequenceMatcher(None, a, b, autojunk=False).quick_ratio() > 0.7 and difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() > 0.7


def main():
    bank = defaultdict(list)
    for f in sorted(BANK.glob("*/*.json")):
        if f.name.endswith("-shared.json"):
            continue
        for q in json.loads(f.read_text(encoding="utf-8")):
            if q["status"] != "rejected":
                bank[(q["exam"], slug(q))].append(q)
    total = 0
    everything = defaultdict(list)  # exam -> texts of all its questions, whatever the subject
    for (e, _), qs in bank.items():
        everything[e] += [text(q) for q in qs]
    for (exam, s), (sources, want) in PLAN.items():
        s = ALIAS.get(exam, {}).get(s, s)
        own = bank[(exam, s)]
        assert own, (exam, s)
        names = {q["subject"]["en"]: q["subject"] for q in own}
        subject = list(names.values())[0]
        have = everything[exam]
        nopt = len(own[0]["options"])
        fam = {q["variant_of"] for q in own if q.get("variant_of")}
        out, skipped = [], 0
        for src in sources:
            for q in bank[src]:
                if len(own) + len(out) >= want:
                    break
                blob = json.dumps([q["text"], q["options"], q["explanation"]], ensure_ascii=False)
                if q.get("time_sensitive") or STATE.search(blob) or PASSAGE.search(blob) or q["id"] in fam or not 4 <= len(q["options"]) <= nopt:
                    continue
                t = text(q)
                if any(close(t, h) for h in have):
                    skipped += 1
                    continue
                have.append(t)
                opts = [dict(o) for o in q["options"]]
                if nopt == 5 and len(opts) == 4:
                    opts.append(dict(NONE5))
                out.append({**q, "id": f"{exam}-{s}-{2001 + len(out):04d}", "exam": exam, "subject": subject, "options": opts, "variant_of": q["id"]})
        total += len(out)
        print(f"{exam:10s} {s:10s} own {len(own):3d} + shared {len(out):3d} = {len(own) + len(out):3d} (wanted {want}; {skipped} near-duplicates left out)")
        f = BANK / exam / f"{s}-shared.json"
        if "--dry-run" not in sys.argv and out:
            f.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("shared", total)


if __name__ == "__main__":
    main()
