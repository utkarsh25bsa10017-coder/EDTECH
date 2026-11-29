"""Apply reviewed corrections and push bank content into every copy of a question.

    .venv/bin/python pipeline/sync.py [patches.json ...]

Patches ({id, text, options, answer, explanation, topic?, difficulty?}) change the bank.
Then every shared copy (variant_of, *-shared.json) and every paper question (qid) is
made identical to its bank source, so a fix can't be missed in one place.
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK, PAPERS, FREE = ROOT / "content/bank", ROOT / "content/papers", ROOT / "web/src/data/papers"
NONE5 = {"en": "None of the above / More than one of the above", "hi": "उपर्युक्त में से कोई नहीं / उपर्युक्त में से एक से अधिक"}
FIELDS = ("text", "options", "answer", "explanation")


def dump(f, d, indent=1):
    f.write_text(json.dumps(d, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")


def main(files):
    patches = {p["id"]: p for f in files for p in json.loads(Path(f).read_text(encoding="utf-8"))}
    src, changed = {}, 0
    for f in sorted(BANK.glob("*/*.json")):
        if f.name.endswith("-shared.json"):
            continue
        d, dirty = json.loads(f.read_text(encoding="utf-8")), False
        for q in d:
            p = patches.pop(q["id"], None)
            if p:
                assert len(p["options"]) == len(q["options"]) and 0 <= p["answer"] < len(q["options"]), q["id"]
                for k in FIELDS + ("topic", "difficulty"):
                    if p.get(k) is not None:
                        q[k] = p[k]
                q["status"], dirty, changed = p.get("status", "draft"), True, changed + 1
            src[q["id"]] = q
        if dirty:
            dump(f, d)
    assert not patches, f"unknown ids: {list(patches)[:5]}"
    copies = 0
    for f in sorted(BANK.glob("*/*-shared.json")):
        d, dirty = json.loads(f.read_text(encoding="utf-8")), False
        for q in d:
            o = src[q["variant_of"]]
            opts = o["options"] + ([NONE5] if len(q["options"]) == 5 and len(o["options"]) == 4 else [])
            new = {"text": o["text"], "options": opts, "answer": o["answer"], "explanation": o["explanation"], "status": o["status"]}
            if any(q[k] != v for k, v in new.items()):
                q.update(new)
                dirty, copies = True, copies + 1
            src[q["id"]] = q
        if dirty:
            dump(f, d)
    papers = missing = 0
    held = {}
    for base, indent in ((PAPERS, 1), (FREE, 2)):
        for f in sorted(base.glob("*/*.json")):
            d, dirty = json.loads(f.read_text(encoding="utf-8")), False
            for s in d["sections"]:
                for q in s["questions"]:
                    o = src.get(q.get("qid"))
                    if not o:
                        missing += 1
                        continue
                    if o["status"] == "rejected":
                        held.setdefault(q["qid"], []).append(f"{f.parent.name}/{f.stem}")
                    # Free sets have their own option order: only touch them if the wording differs.
                    same = q["text"] == o["text"] and q["explanation"] == o["explanation"] and sorted(map(str, q["options"])) == sorted(map(str, o["options"])) and q["options"][q["answer"]] == o["options"][o["answer"]]
                    if not same:
                        for k in FIELDS:
                            q[k] = o[k]
                        dirty, papers = True, papers + 1
            if dirty:
                dump(f, d, indent)
    print(f"bank questions changed {changed}, shared copies updated {copies}, paper entries updated {papers}, paper entries without a bank source {missing}")
    if held:
        print("rejected questions still in papers:", held)
    return src


if __name__ == "__main__":
    main(sys.argv[1:])
