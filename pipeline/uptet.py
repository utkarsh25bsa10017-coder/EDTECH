"""UPTET packs (₹799 Mock Pack, ₹1,399 Complete): builds every paper and the practice bank from pipeline/uptet_pool.py.

    python3 pipeline/uptet.py            # build into content/ and web/src/data/papers/uptet/free-01.json
    python3 pipeline/uptet.py --check    # check what is there against the pattern, the pool and web/src/lib/uptet.ts

What is built (output/exam-focus/uptet/PATTERN.md has the sources):
  p1-mock-01..15, p2-mock-01..15   150 marks, 150 minutes, no negative marking. 1-5 warm-up, 6-10 exam level, 11-15 harder.
  p1-probable-01..05, p2-probable-01..05   the measured July 2026 topic weights and difficulty.
  p1-/p2-<subject>-NN              subject tests of 30 questions.
  p1-/p2-revision-NN               only questions from the mocks, the harder ones first choice.
Every question is used once, except: Language II of Paper I mock n is also Language II of Paper II mock n (same for the
probable sets), and the revision papers. The practice bank holds only questions that are in no mock, set or test.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import random
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import uptet_pool as pool  # noqa: E402

ROOT = pool.ROOT
PAPERS = ROOT / "content/papers/uptet"
BANK = ROOT / "content/bank/uptet"
FREE = ROOT / "web/src/data/papers/uptet/free-01.json"
LEVELS = ("easy", "medium", "hard")
MOCKS, SETS, REVISION = 15, 5, 3
# easy, medium, hard in a section of 30
MIX = {"warm": (18, 10, 2), "exam": (15, 11, 4), "hard": (11, 13, 6), "real": (16, 11, 3)}
LEVEL_NAME = {"warm": ("warm-up", "शुरुआती"), "exam": ("exam level", "परीक्षा स्तर"), "hard": ("harder than the exam", "परीक्षा से कठिन")}
LANGS = ("english", "sanskrit", "urdu")
# subject tests: (id prefix, subject, how many at most)
TESTS = [("p1-cdp", "cdp", 2), ("p1-hindi", "hindi", 3), ("p1-english", "english", 2), ("p1-sanskrit", "sanskrit", 1), ("p1-urdu", "urdu", 3), ("p1-maths", "p1maths", 2), ("p1-evs", "evs", 2),
         ("p2-maths", "p2maths", 3), ("p2-sci", "sci", 4), ("p2-sst", "sst", 6)]
MARKING = {"marks_per_question": 1, "negative_marking": 0, "options": 4}
LETTER = re.compile(r"\boptions? \(?[A-D]\b|\([A-D]\)|विकल्प \(?[A-D]\b|\b[A-D] (is|and|are) |केवल [A-D]")
TIED = re.compile(pool.TIED, re.I)


def level(n: int) -> str:
    return "warm" if n <= 5 else "exam" if n <= 10 else "hard"


def h(*x) -> int:
    return int(hashlib.sha1("|".join(map(str, x)).encode()).hexdigest()[:12], 16)


# ------------------------------------------------------------------ choosing questions
class Slot:
    """One 30-question section (60 for Social Studies) to fill."""

    def __init__(self, sub: str, key: str, mix: str, size: int = 30):
        self.sub, self.key, self.mix = sub, key, mix
        self.want = dict(zip(LEVELS, (x * size // 30 for x in MIX[mix])))
        self.room: dict[str, int] = {}
        self.qs: list[dict] = []
        self.answers: set[str] = set()

    def clash(self, q: dict) -> bool:
        a = pool.norm(q["options"][q["answer"]]["en"])
        return q["sub"] in ("cdp", "evs", "sst", "sci") and len(a) > 3 and a in self.answers

    def add(self, q: dict) -> None:
        self.qs.append(q)
        self.room[q["top"]] -= 1
        self.want[q["d"]] -= 1
        self.answers.add(pool.norm(q["options"][q["answer"]]["en"]))


def passages(sub: str, stock: list[dict], slots: list[Slot], used: set[str]) -> None:
    """Three questions on one passage in each slot, as in the July 2026 papers."""
    groups = collections.defaultdict(list)
    for q in stock:
        groups[q["g"]].append(q)
    lo, hi = {"hindi": (60, 150), "english": (80, 220), "sanskrit": (25, 90), "urdu": (40, 200)}[sub]
    side = "en" if sub == "english" else "hi"
    size = lambda g: len(groups[g][0]["text"][side].split()) - len(groups[g][0]["stem"][side].split())
    ok = sorted((g for g in groups if len(groups[g]) >= 3), key=lambda g: (not lo <= size(g) <= hi, h("passage", g)))
    if len(ok) < len(slots):
        sys.exit(f"{sub}: {len(ok)} passages for {len(slots)} papers")
    hard = lambda g: sum(LEVELS.index(q["d"]) for q in groups[g]) / len(groups[g])
    chosen = sorted(ok[: len(slots)], key=hard)
    for s, g in zip(sorted(slots, key=lambda s: MIX[s.mix][0], reverse=True), chosen):
        for q in sorted(groups[g], key=lambda q: h(q["id"]))[:3]:
            s.add(q)
        used.update(q["id"] for q in groups[g])  # the rest of the passage is not used elsewhere


def rooms(sub: str, slots: list[Slot], stock: dict[str, list[dict]], size: int) -> None:
    """Topic counts for each slot: the measured weights, moved to better stocked topics where a topic runs out."""
    weights = {k: w for k, _, _, w in pool.TOPICS[sub]}
    need = {k: w * len(slots) for k, w in weights.items()}
    have = {k: (len({q["g"] for q in stock[k]}) * 3 if k == "passage" else len(stock[k])) for k in weights}
    give = {k: min(need[k], have[k]) for k in weights}
    short = size * len(slots) - sum(give.values())
    while short > 0:
        spare = {k: (have[k] - give[k]) * weights[k] for k in weights if k != "passage" and have[k] > give[k]}
        if not spare:
            sys.exit(f"{sub}: {short} questions short")
        k = max(spare, key=lambda k: (have[k] - give[k]) / have[k] * weights[k] / (1 + max(0, give[k] - need[k]) / 20))
        give[k] += 1
        short -= 1
    for k, n in give.items():
        base, extra = divmod(n, len(slots))
        for s in slots:
            s.room[k] = base
        # hand the odd ones to the slots with most room left
        for s in sorted(slots, key=lambda s: (sum(s.room.values()), h(sub, k, s.key)))[:extra]:
            s.room[k] += 1
    for _ in range(4000):  # even out so that every slot has exactly `size`
        over, under = max(slots, key=lambda s: sum(s.room.values())), min(slots, key=lambda s: sum(s.room.values()))
        if sum(over.room.values()) == sum(under.room.values()):
            break
        k = max((k for k in over.room if k != "passage"), key=lambda k: (over.room[k] - under.room[k], h(k, over.key)))
        over.room[k] -= 1
        under.room[k] += 1
    assert all(sum(s.room.values()) == size for s in slots), sub


def fill(sub: str, slots: list[Slot], stock: dict[str, list[dict]], used: set[str]) -> None:
    size = 60 if sub == "sst" else 30
    rooms(sub, slots, stock, size)
    if "passage" in stock:
        passages(sub, stock["passage"], slots, used)
    left = {k: collections.defaultdict(list) for k in stock}
    for k, qs in stock.items():
        if k != "passage":
            for q in sorted(qs, key=lambda q: (q["ex"] != "uptet", q["pool"].endswith("psychology"), h("pick", q["id"]))):  # new UPTET questions first
                left[k][q["d"]].append(q)

    def take(s: Slot, d: str) -> bool:
        ks = [k for k, r in s.room.items() if r > 0 and k != "passage" and left[k][d]]
        # topics richest in this level first, against the room still open for them
        for k in sorted(ks, key=lambda k: (-len(left[k][d]) / (1 + sum(x.room[k] for x in slots)), h(s.key, k, len(s.qs)))):
            for i, q in enumerate(left[k][d][:40]):
                if not s.clash(q):
                    s.add(left[k][d].pop(i))
                    return True
        return False

    for d in ("hard", "easy", "medium"):
        moving = True
        while moving:
            moving = False
            for s in sorted(slots, key=lambda s: -s.want[d]):
                if s.want[d] > 0:
                    moving |= take(s, d)
    for s in slots:  # whatever is left open, nearest level first
        while len(s.qs) < size:
            if not any(take(s, d) for d in sorted(LEVELS, key=lambda d: -s.want[d])):
                s.answers.clear()
                if not any(take(s, d) for d in LEVELS):
                    sys.exit(f"{s.key}: cannot fill {s.room}")
    for s in slots:
        used.update(q["id"] for q in s.qs)


# ------------------------------------------------------------------ writing papers
def movable(q: dict) -> bool:
    texts = " ".join([q["text"]["en"], q["text"]["hi"], q["explanation"]["en"], q["explanation"]["hi"]])
    return "fix" not in q["tags"] and not any(TIED.search(o["en"] + " " + o["hi"]) for o in q["options"]) and not LETTER.search(texts) and not numeric(q)


def numeric(q: dict) -> bool:
    """Number options stay in order, smallest to largest, as printed papers have them."""
    v = [re.sub(r"[₹, %]|cm|m|km|°", "", o["en"]) for o in q["options"]]
    try:
        f = [float(x) for x in v]
    except ValueError:
        return False
    return f == sorted(f) or f == sorted(f, reverse=True)


def keyed(qs: list[dict], seed: str) -> list[dict]:
    """Spread the right answers evenly over A-D by moving options where that is safe."""
    r = random.Random(h("key", seed))
    fixed = collections.Counter(q["answer"] for q in qs if not movable(q))
    n = sum(movable(q) for q in qs)
    bag: list[int] = []
    count = collections.Counter(fixed)
    for _ in range(n):
        k = min(range(4), key=lambda k: (count[k], r.random()))
        count[k] += 1
        bag.append(k)
    r.shuffle(bag)
    out, last = [], []
    for q in qs:
        if movable(q):
            i = next((i for i, k in enumerate(bag) if last[-2:] != [k, k]), 0)
            k = bag.pop(i)
            opts = [o for j, o in enumerate(q["options"]) if j != q["answer"]]
            r.shuffle(opts)
            opts.insert(k, q["options"][q["answer"]])
            q = {**q, "options": opts, "answer": k}
        last.append(q["answer"])
        out.append(q)
    return out


def topic(q: dict) -> dict:
    return next({"en": en, "hi": hi} for k, en, hi, _ in pool.TOPICS[q["sub"]] if k == q["top"])


def section(sid: str, name: tuple[str, str], qs: list[dict], seed: str) -> dict:
    """Mixed order, as in the real papers; the passage stays together."""
    alone = sorted((q for q in qs if not q["g"]), key=lambda q: h("order", seed, q["id"]))
    group = [q for q in qs if q["g"]]
    at = h("at", seed) % 3 * 10 if len(alone) >= 20 else len(alone)
    items = keyed(alone[:at] + group + alone[at:], seed)
    return {"id": sid, "name": {"en": name[0], "hi": name[1]}, "questions": [
        {"id": f"{sid}{n}", "qid": qid(q), "topic": topic(q), "difficulty": q["d"], "type": q["type"], "text": q["text"], "options": q["options"], "answer": q["answer"], "explanation": q["explanation"]} for n, q in enumerate(items, 1)]}


IDS: dict[str, str] = {}
TAKEN: set[str] = set()


def qid(q: dict) -> str:
    """A stable UPTET id that does not show where the question came from."""
    if q["id"] in IDS:
        return IDS[q["id"]]
    n = 0
    while True:  # two questions can hash to the same number: take the next free one
        x = f"uptet-{q['sub']}-p{h('g', q['g']) % 10**6:06d}{(h('id', q['id']) + n) % 1000:03d}" if q["g"] else f"uptet-{q['sub']}-{(h('id', q['id']) + n) % 10**9:09d}"  # one passage stays together in id order
        if x not in TAKEN:
            TAKEN.add(x)
            IDS[q["id"]] = x
            return x
        n += 1


PART = {
    "cdp": ("Child Development and Teaching Methods", "बाल विकास एवं शिक्षण विधि"), "hindi": ("Language I: Hindi", "भाषा I: हिन्दी"), "english": ("Language II: English", "भाषा II: अंग्रेज़ी"), "sanskrit": ("Language II: Sanskrit", "भाषा II: संस्कृत"),
    "urdu": ("Language II: Urdu", "भाषा II: उर्दू"), "p1maths": ("Mathematics", "गणित"), "evs": ("Environmental Studies", "पर्यावरणीय अध्ययन"),
    "ms": ("Part IV: Mathematics and Science", "भाग IV: गणित एवं विज्ञान"), "sst": ("Part IV: Social Studies", "भाग IV: सामाजिक अध्ययन"),
}


def full(p: int, pid: str, title: tuple[str, str], kind: str, group: str, order: int, part: dict[str, list[dict]]) -> dict:
    s = [section("A", PART["cdp"], part["cdp"], pid + "A"), section("B", PART["hindi"], part["hindi"], pid + "B"), *(section(c, PART[x], part[x], f"{order}{kind}{c}") for c, x in zip("CDE", LANGS))]
    choices = [{"sections": ["C", "D", "E"], "choose": 1}]
    if p == 1:
        s += [section("F", PART["p1maths"], part["p1maths"], pid + "F"), section("G", PART["evs"], part["evs"], pid + "G")]
    else:
        m, c = section("F", PART["ms"], part["p2maths"], pid + "F"), section("F", PART["ms"], part["sci"], pid + "f")
        m["questions"] += [{**q, "id": f"F{30 + n}"} for n, q in enumerate(c["questions"], 1)]
        s += [m, section("G", PART["sst"], part["sst"], pid + "G")]
        choices.append({"sections": ["F", "G"], "choose": 1})
    return {"id": pid, "exam": "uptet", "title": {"en": title[0], "hi": title[1]}, "kind": kind, "free": False, "status": "draft", "duration_minutes": 150, **MARKING, "marks": 150, "group": group, "order": order,
            "choices": choices, "sections": s, "assembly": {"tool": "pipeline/uptet.py"}}


FREE_PICK = [("cdp", "thorndike", "easy"), ("cdp", "incl", "easy"), ("cdp", "cogn", "medium"), ("cdp", "teach", "easy"), ("cdp", "guid", "medium"),
             ("hindi", "sandhi", "easy"), ("hindi", "varna", "easy"), ("hindi", "matra", "medium"), ("hindi", "idiom", "easy"), ("hindi", "sentence", "medium"),
             ("p1maths", "commerce", "easy"), ("p1maths", "geometry", "medium"), ("p1maths", "time", "medium"), ("p1maths", "lcm", "easy"), ("p1maths", "data", "hard"),
             ("evs", "env", "easy"), ("evs", "civics", "medium"), ("evs", "ped", "medium"), ("sci", "phys", "easy"), ("sci", "bio", "medium")]
PAST = [  # typed from the commission's own response pages (output/exam-build/uptet/pyq), with its provisional key
    ("p1-july-2026", "jul26-p1*.txt", ("UPTET July 2026, Paper I (4 July, first shift)", "यूपीटीईटी जुलाई 2026, प्रश्नपत्र I (4 जुलाई, प्रथम पाली)")),
    ("p2-july-2026", "jul26-p2*.txt", ("UPTET July 2026, Paper II (2 July, first shift)", "यूपीटीईटी जुलाई 2026, प्रश्नपत्र II (2 जुलाई, प्रथम पाली)")),
]
PAST_SECTIONS = {"p1": [("q-cdp", "cdp"), ("q-hindi-hindi", "hindi"), ("q-english-english", "english"), ("q-maths", "p1maths"), ("q-evs", "evs")],
                 "p2": [("q-cdp", "cdp"), ("q-hindi-hindi", "hindi"), ("q-english-english", "english"), ("q-sanskrit-hindi", "sanskrit"), ("q-maths|q-science", "ms"), ("q-sst", "sst")]}
PAST_LANG = {"p1": "Language II: English", "p2": "Language II: English or Sanskrit"}


def past_papers() -> list[dict]:
    out, index = [], []
    for pid, pattern, title in PAST:
        qs = sorted((q for f in sorted((pool.BUILD / "uptet/pyq").glob(pattern)) for q in pool.check.parse(str(f))[0]), key=lambda q: int(next(t[2:] for t in q["tags"] if t.startswith("n:"))))
        if not qs:
            continue
        secs = []
        for pl, part in PAST_SECTIONS[pid[:2]]:
            nm, mine = PART[part], [q for q in qs if q["pool"] in pl.split("|")]
            if mine:
                sid = chr(65 + len(secs))
                secs.append({"id": sid, "name": {"en": nm[0], "hi": nm[1]}, "questions": [
                    {"id": f"{sid}{next(t[2:] for t in q['tags'] if t.startswith('n:'))}", "qid": f"uptet-{pid}-{sid.lower()}{next(t[2:] for t in q['tags'] if t.startswith('n:'))}", "topic": {"en": q["ten"], "hi": q["thi"]}, "difficulty": {"e": "easy", "m": "medium", "h": "hard"}[q["d"]],
                     "type": q["type"], "text": q["text"], "options": q["options"], "answer": "ABCD".index(q["key"]), "explanation": q["explanation"]} for q in mine]})
        out.append({"id": pid, "exam": "uptet", "title": {"en": title[0], "hi": title[1]}, "kind": "pyq", "free": False, "status": "draft", "duration_minutes": 150, **MARKING, "marks": 150, "group": "pyq", "order": len(out) + 1, **({"choices": [{"sections": ["C", "D"], "choose": 1}, {"sections": ["E", "F"], "choose": 1}]} if pid.startswith("p2") else {}), "sections": secs, "assembly": {"tool": "pipeline/uptet.py"}})
        index.append({"id": pid, "year": 2026, "title": out[-1]["title"], "solved": True, "final": False, "key_pdf": False, "embedded": False, "answers": None, "source": f"UPESSC provisional answer key, July 2026. {PAST_LANG[pid[:2]]}", "play": pid})
    f = ROOT / "content/pyq_papers/index.json"
    d = json.loads(f.read_text(encoding="utf-8"))
    d["uptet"] = index
    dump(f, d)
    f = ROOT / "web/src/data/pyq-counts.json"
    d = json.loads(f.read_text(encoding="utf-8"))
    d["uptet"] = {"solved": len(index), "unsolved": 0}
    f.write_text(json.dumps(d, indent=2) + "\n", encoding="utf-8")
    return out


def dump(p: Path, v) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(v, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def build() -> None:
    P = pool.load(True)
    # The free set is picked first, from the topics the July 2026 papers asked most.
    free = []
    for sub, k, d in FREE_PICK:
        q = min((q for q in P[sub][k] if q["d"] == d and q["ex"] in ("uptet", "ctet") and q not in free), key=lambda q: (q["ex"] != "uptet", h("free", q["id"])))
        free.append(q)
        P[sub][k].remove(q)
    used: set[str] = {q["id"] for q in free}
    keys = [("mock", n, level(n)) for n in range(1, MOCKS + 1)] + [("probable", n, "real") for n in range(1, SETS + 1)]
    got: dict[tuple, dict[str, list[dict]]] = {(p, k, n): {} for p in (1, 2) for k, n, _ in keys}
    for sub in pool.TOPICS:
        both = sub in ("cdp", "hindi")
        size = 60 if sub == "sst" else 30
        slots = [Slot(sub, f"{sub}-{p}-{k}-{n}", m, size) for p in ((1, 2) if both else (0,)) for k, n, m in keys]
        fill(sub, slots, P[sub], used)
        for s in slots:
            _, p, k, n = s.key.split("-")
            for paper in ([int(p)] if both else [1, 2] if sub in LANGS else [1] if sub in ("p1maths", "evs") else [2]):
                got[(paper, k, int(n))][sub] = s.qs
    papers = []
    for (p, k, n), part in got.items():
        r, i = ("I", "II")[p - 1], n
        if k == "mock":
            en, hi = LEVEL_NAME[level(n)]
            papers.append(full(p, f"p{p}-mock-{n:02d}", (f"Paper {r} Mock {n} ({en})", f"प्रश्नपत्र {r} मॉक {n} ({hi})"), "mock", f"p{p}", n, part))
        else:
            papers.append(full(p, f"p{p}-probable-{n:02d}", (f"Most-probable Set {n}, Paper {r}", f"संभावित सेट {n}, प्रश्नपत्र {r}"), "probable", "sets", n, part))
    # revision papers: mock questions again, medium and hard first
    for p in (1, 2):
        for n in range(1, REVISION + 1):
            part = {}
            for sub in got[(p, "mock", 1)]:
                qs = [q for m in range(n, MOCKS + 1, REVISION) for q in got[(p, "mock", m)][sub]]
                size = 60 if sub == "sst" else 30
                gs = sorted({q["g"] for q in qs if q["g"]}, key=lambda g: h("rev", g))[:1]
                pick = [q for q in qs if q["g"] and q["g"] in gs]
                rest = sorted((q for q in qs if not q["g"]), key=lambda q: h("rev", q["id"]))
                for d, share in (("hard", 0.25), ("medium", 0.5), ("easy", 1)):
                    pick += [q for q in rest if q["d"] == d][: min(round(size * share), size - len(pick))]
                pick += [q for q in rest if q not in pick][: size - len(pick)]
                part[sub] = pick
            r = ("I", "II")[p - 1]
            papers.append(full(p, f"p{p}-revision-{n:02d}", (f"Paper {r} Revision {n}", f"प्रश्नपत्र {r} रिवीज़न {n}"), "sample", "sample", int(p) * 10 + n, part))
    # subject tests from what is left; at least 60 questions stay for practice in every subject
    order = collections.Counter()
    for prefix, sub, most in TESTS:
        size = 30
        for n in range(1, most + 1):
            rest = {k: [q for q in qs if q["id"] not in used and k != "passage"] for k, qs in P[sub].items()}
            if sum(map(len, rest.values())) < size + 60:
                break
            slot = Slot(sub, f"{prefix}-{n}", "exam")
            w = {k: x for k, _, _, x in pool.TOPICS[sub] if k != "passage" and rest[k]}
            slot.room = {k: 0 for k in rest}
            while sum(slot.room.values()) < size:
                k = max((k for k in w if slot.room[k] < len(rest[k])), key=lambda k: w[k] / (1 + slot.room[k]))
                slot.room[k] += 1
            for q in sorted((q for qs in rest.values() for q in qs), key=lambda q: h("test", q["id"])):
                if len(slot.qs) < size and slot.room[q["top"]] > 0 and slot.want[q["d"]] > 0 and not slot.clash(q):
                    slot.add(q)
            for q in sorted((q for qs in rest.values() for q in qs), key=lambda q: h("test", q["id"])):
                if len(slot.qs) < size and slot.room[q["top"]] > 0 and q not in slot.qs:
                    slot.add(q)
            used.update(q["id"] for q in slot.qs)
            pid = f"{prefix}-{n:02d}"
            nm = pool.SUBJECTS[sub]
            order[0] += 1
            papers.append({"id": pid, "exam": "uptet", "title": {"en": f"{nm[0]}: Test {n}", "hi": f"{nm[1]}: टेस्ट {n}"}, "kind": "topic", "free": False, "status": "draft", "duration_minutes": 30, **MARKING, "group": "topic", "order": order[0],
                           "sections": [section("A", nm, slot.qs, pid)], "assembly": {"tool": "pipeline/uptet.py"}})
    papers += past_papers()
    names = [("A", ("Child Development and Teaching Methods", "बाल विकास एवं शिक्षण विधि"), ("cdp",)), ("B", ("Hindi", "हिन्दी"), ("hindi",)), ("C", ("Mathematics", "गणित"), ("p1maths",)), ("D", ("Environment and Science", "पर्यावरण एवं विज्ञान"), ("evs", "sci"))]
    fp = {"id": "free-01", "exam": "uptet", "title": {"en": "Free Practice Set", "hi": "मुफ़्त अभ्यास सेट"}, "kind": "free", "free": True, "status": "draft", "duration_minutes": 20, "marks_per_question": 1, "negative_marking": 0,
          "sections": [section(i, nm, [q for q in free if q["sub"] in subs], "free" + i) for i, nm, subs in names]}
    # practice bank: everything else, other question types included
    bank = collections.defaultdict(list)
    A = pool.load(other=True)
    for sub, ks in A.items():
        for k, qs in ks.items():
            for q in sorted((q for q in qs if q["id"] not in used and not q["pool"].endswith("psychology")), key=lambda q: (LEVELS.index(q["d"]), h("bank", q["id"]))):
                bank[sub].append({"id": qid(q), "exam": "uptet", "subject": dict(zip(("en", "hi"), pool.SUBJECTS[sub])), "topic": topic(q), "difficulty": q["d"], "type": q["type"], "text": q["text"], "options": q["options"], "answer": q["answer"],
                                  "explanation": q["explanation"], "source": "generated", "pyq_ref": None, "variant_of": None, "time_sensitive": False, "facts_as_of": None, "status": "draft"})
    PAPERS.mkdir(parents=True, exist_ok=True)
    for f in PAPERS.glob("*.json"):  # this folder is written by this tool only
        f.unlink()
    for p in papers:
        dump(PAPERS / f"{p['id']}.json", p)
    dump(FREE, fp)
    for sub, qs in bank.items():
        dump(BANK / f"{sub}.json", qs)
    dump(ROOT / "output/exam-build/uptet/ids.json", dict(sorted((v, k) for k, v in IDS.items())))
    print("papers", len(papers), "practice", {k: len(v) for k, v in bank.items()}, sum(map(len, bank.values())))


# ------------------------------------------------------------------ checks
def questions(p: dict) -> list[dict]:
    return [q for s in p["sections"] for q in s["questions"]]


def check(show: bool = True) -> list[str]:
    errs: list[str] = []
    where: dict[str, str] = {}
    papers = [json.loads(f.read_text()) for f in sorted(PAPERS.glob("*.json"))]
    free = json.loads(FREE.read_text())
    texts: dict[str, str] = {}
    for p in [*papers, free]:
        qs, pid = questions(p), p["id"]
        sizes = [len(s["questions"]) for s in p["sections"]]
        if p["kind"] == "pyq":
            n = sum(sizes) - sum(sum(sorted(len(s["questions"]) for s in p["sections"] if s["id"] in c["sections"])[1:]) for c in p.get("choices", []))  # with the shortest choice
            if n < 145 or len({q["qid"] for q in qs}) != len(qs):
                errs.append(f"{pid}: only {n} questions, or a repeated id")
            continue
        want = [20] if p["free"] else [30] if p["kind"] == "topic" else [30] * 7 if pid.startswith("p1") else [30] * 5 + [60] * 2
        if (sizes if len(want) > 1 else [sum(sizes)]) != want or p["negative_marking"] != 0:
            errs.append(f"{pid}: sections {sizes}")
        for q in qs:
            if len(q["options"]) != 4 or not 0 <= q["answer"] < 4 or q["difficulty"] not in LEVELS or not all(q["text"][k].strip() and q["explanation"][k].strip() for k in ("en", "hi")):
                errs.append(f"{pid} {q['id']}: bad question")
            if len({(o["en"], o["hi"]) for o in q["options"]}) != 4 or any(len({o[k].strip() for o in q["options"]}) != 4 for k in ("en", "hi")):
                errs.append(f"{pid} {q['id']} {q['qid']}: repeated option")
        if len({q["qid"] for q in qs}) != len(qs):
            errs.append(f"{pid}: a question comes twice")
        if p["kind"] != "sample":
            for s in p["sections"]:
                for q in s["questions"]:
                    a = where.setdefault(q["qid"], pid)
                    if a != pid and not (s["name"]["en"].startswith("Language II") and a[2:] == pid[2:]):
                        errs.append(f"{pid} {q['id']}: also in {a}")
                    t = pool.norm(q["text"]["en"]) + "|".join(sorted(pool.norm(o["en"]) for o in q["options"]))
                    if texts.setdefault(t, q["qid"]) != q["qid"]:
                        errs.append(f"{pid} {q['id']}: same text as {texts[t]}")
        elif any(q["qid"] not in where for q in qs):
            errs.append(f"{pid}: a revision question is not in a mock")
        for s in p["sections"]:
            if len(s["questions"]) >= 30:
                c = collections.Counter(q["answer"] for q in s["questions"])
                n = len(s["questions"])
                if max(c.values()) > n * 0.45 or min(c[k] for k in range(4)) < n * 0.1:
                    errs.append(f"{pid} {s['id']}: right answers bunch on one letter {dict(c)}")
        if show and not p["free"]:
            d = collections.Counter(q["difficulty"][0] for q in qs)
            print(f"{pid:18} {len(qs):4} {dict(d)}")
    n = 0
    for f in BANK.glob("*.json"):
        for q in json.loads(f.read_text()):
            n += 1
            if q["id"] in where:
                errs.append(f"bank {q['id']} is also in {where[q['id']]}")
    c = collections.Counter((p["kind"], p["id"][:2]) for p in papers)
    ts = (ROOT / "web/src/lib/uptet.ts").read_text(encoding="utf-8")
    for key, have in {"mocks": c[("mock", "p1")], "probable": c[("probable", "p1")], "sectional": c[("topic", "p1")] + c[("topic", "p2")], "revision": c[("sample", "p1")] + c[("sample", "p2")], "practice": n // 50 * 50}.items():
        said = re.search(rf"{key}: ([\d_]+)", ts)
        if not said or int(said[1].replace("_", "")) != have:
            errs.append(f"web/src/lib/uptet.ts says {key} = {said and said[1]}, content has {have}")
    if c[("mock", "p1")] != c[("mock", "p2")] or c[("probable", "p1")] != c[("probable", "p2")]:
        errs.append(f"Paper I and II differ: {dict(c)}")
    return errs


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    if not ap.parse_args().check:
        build()
    bad = check()
    print("\n".join(bad[:60]) or "all checks passed")
    sys.exit(bool(bad))
