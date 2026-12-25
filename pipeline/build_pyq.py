"""Package previous-year papers for buyers: content/pyq_papers/<exam>/*.pdf, index.json
and web/src/data/pyq-counts.json (public: counts only).

    .venv/bin/python pipeline/build_pyq.py

Only original booklets are used. A paper is "solved" only if the commission's own
answer key for that exact booklet is included, as a PDF or as an answer list taken
from it. Left out on purpose: files with another company's watermark or cover page,
keys made by coaching companies, and the CTET July 2019 Paper 1 file (cbse hosts the
December 2018 booklet under that name). Run inside an environment with the
prashnottar-ocr image available (pdftotext).
"""
import json, re, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from scraper.pyq import parse  # noqa: E402

PDFS, TEXT, OUT = ROOT / "scraper/pdfs", ROOT / "scraper/text", ROOT / "content/pyq_papers"
EXAMS = ["bpsc-tre", "bpsc-cce", "mppsc", "ras", "bihar-stet", "ctet", "cg-tet", "uptet"]


def one(exam, pat):
    found = sorted((PDFS / exam).glob(pat))
    assert len(found) >= 1, (exam, pat)
    return found[0]


def pdftext(path):
    return subprocess.run(["docker", "run", "--rm", "-v", f"{path.parent}:/d:ro", "prashnottar-ocr", "pdftotext", "-layout",
                           f"/d/{path.name}", "-"], check=True, capture_output=True, text=True).stdout


def letters(n):
    return {"1": "A", "2": "B", "3": "C", "4": "D"}.get(n, n)


def ctet(pat, sets):
    """Booklet-set answers; the key has Q1-90 plus separate language sections."""
    key = one("ctet", pat)
    k = parse.read_key("ctet", TEXT / "ctet" / (key.stem + ".txt"))
    out = [{"name": "Q1-90", "answers": k[sets]}]
    for lang in ("ENGLISH", "HINDI"):
        if f"{sets}:{lang}" in k:
            out.append({"name": f"Q91-150 ({lang.title()})", "answers": k[f"{sets}:{lang}"]})
    for s in out:
        s["answers"] = {str(q): ("Deleted" if a == "*" else a.replace("&", ", ")) for q, a in sorted(s["answers"].items())}
    assert len(out[0]["answers"]) == 90, key
    return out


def bpsc71(setletter):
    text = pdftext(one("bpsc-cce", "*71st*key*.pdf"))
    block = re.split(r"Set ([E-H])\b", text)
    body = dict(zip(block[1::2], block[2::2]))[setletter]
    a = {int(q): v for q, v in re.findall(r"(?<!\d)(\d{1,3})\s+([A-E]|\*)(?![A-Za-z])", body)}
    a = {q: v for q, v in a.items() if 1 <= q <= 150}
    assert len(a) == 150, len(a)
    return [{"name": "Q1-150", "answers": {str(q): a[q] for q in sorted(a)}}]


def bpsc70(col):
    a = {}
    for line in pdftext(one("bpsc-cce", "*70th-prelims-2024*key*.pdf")).splitlines():
        m = re.findall(r"(\d{1,3})\s+([A-E*])\b", line)
        if len(m) == 4:
            a[int(m[col][0])] = m[col][1]
    assert len(a) == 150, len(a)
    return [{"name": "Q1-150", "answers": {str(q): a[q] for q in sorted(a)}}]


def tre2023():
    """Series A column of BPSC's final key (Advt 26/2023, 26.08.2023)."""
    a = {}
    for line in pdftext(OUT / "_src" / "tre-2023-key.pdf").splitlines():
        m = re.findall(r"((?:[HGEP]-)?\d{1,2})\s+([A-E*])(?=\s|$)", line)
        if len(m) >= 4:
            a[m[0][0]] = m[0][1]
    parts = [("General Studies", ""), ("History", "H-"), ("Geography", "G-"), ("Economics", "E-"), ("Political Science", "P-")]
    out = []
    for name, p in parts:
        ans = {f"{p}{i}": a[f"{p}{i}"] for i in range(1, 41) if f"{p}{i}" in a}
        print("  TRE 2023", name, len(ans))
        out.append({"name": name, "answers": ans})
    return out


P = []


def add(exam, id, year, en, hi, qp, answers=None, key=None, source="", embedded=False, final=True):
    P.append(dict(exam=exam, id=id, year=year, title={"en": en, "hi": hi}, qp=one(exam, qp), answers=answers,
                  key=one(exam, key) if key else None, source=source, embedded=embedded, final=final))


def main():
    CB = "CBSE final answer key"
    for y, m, mh, p, qp, kp, st in [
        (2021, "January 2021", "जनवरी 2021", 1, "ctet-january-2021--paper-1-main*", "ctet-january-2021--paper-1-final*", "I"),
        (2021, "January 2021", "जनवरी 2021", 2, "ctet-january-2021--paper-2-main*", "ctet-january-2021--paper-2-final*", "M"),
        (2019, "December 2019", "दिसंबर 2019", 1, "ctet-december-2019--paper-1-main*", "ctet-december-2019--paper-1-final*", "A"),
        (2019, "December 2019", "दिसंबर 2019", 2, "ctet-december-2019--paper-2-main*", "ctet-december-2019--paper-2-final*", "E"),
        (2019, "July 2019", "जुलाई 2019", 2, "ctet-july-2019--paper-2-main*", "ctet-july-2019--paper-2-final*", "W"),
        (2018, "December 2018", "दिसंबर 2018", 1, "ctet-december-2018--paper-1-main*", "ctet-december-2018--paper-1-final*", "I"),
        (2018, "December 2018", "दिसंबर 2018", 2, "ctet-december-2018--paper-2-main*", "ctet-december-2018--paper-2-final*", "M"),
    ]:
        add("ctet", f"{m.split()[0].lower()}-{y}-p{p}", y, f"CTET {m}, Paper {p}", f"सीटीईटी {mh}, प्रश्नपत्र {p}", qp, answers=ctet(kp, st), source=f"{CB}, set {st}")
    for y, qp, k in [(2024, "*2024*qp*", "*2024*key*"), (2023, "*2023*qp*", "*2023*key*"), (2021, "*2021*qp*", "*2021*key*"),
                     (2018, "*2018*qp-22d72e*", "*2018*key-2e4717*"), (2016, "*2016*qp*", "*2016*key*")]:
        add("ras", f"prelims-{y}", y, f"RAS Prelims {y}", f"आरएएस प्रारंभिक {y}", qp, key=k, source="RPSC final answer key")
    add("ras", "prelims-2013-oct2015", 2013, "RAS Prelims 2013 (31 October 2015)", "आरएएस प्रारंभिक 2013 (31 अक्टूबर 2015)", "*2013*qp-7f069f*", key="*2013*key*", source="RPSC revised answer key")
    add("ras", "prelims-2013-nov", 2013, "RAS Prelims 2013 (19 November 2013)", "आरएएस प्रारंभिक 2013 (19 नवंबर 2013)", "*2013*qp-dd952b*")
    add("ras", "prelims-2013-oct", 2013, "RAS Prelims 2013 (26 October 2013)", "आरएएस प्रारंभिक 2013 (26 अक्टूबर 2013)", "*2013*qp-5eb378*")
    add("bpsc-cce", "71st-2025", 2025, "BPSC 71st Prelims 2025, Series H", "बीपीएससी 71वीं प्रारंभिक 2025, सीरीज़ H", "*71st*qp*", answers=bpsc71("H"), source="BPSC provisional answer key, set H", final=False)
    add("bpsc-cce", "70th-2024", 2024, "BPSC 70th Prelims 2024, Series G", "बीपीएससी 70वीं प्रारंभिक 2024, सीरीज़ G", "*70th*qp*", answers=bpsc70(2), source="BPSC provisional answer key, set G", final=False)
    add("bpsc-cce", "69th-2023", 2023, "BPSC 69th Prelims 2023, Series A", "बीपीएससी 69वीं प्रारंभिक 2023, सीरीज़ A", "*69th*qp*")
    add("mppsc", "prelims-2025", 2025, "MPPSC Prelims 2025, Paper I, Set A", "एमपीपीएससी प्रारंभिक 2025, प्रश्नपत्र I, सेट A", "mppsc-prelims-2025--gs*", key="mppsc-prelims-2025--final*", source="MPPSC final answer key (read the Set-A column)")
    add("mppsc", "prelims-2023", 2023, "MPPSC Prelims 2023, Paper I, Set A", "एमपीपीएससी प्रारंभिक 2023, प्रश्नपत्र I, सेट A", "mppsc-prelims-2023*")
    add("bihar-stet", "2023-p1-sanskrit", 2023, "Bihar STET 2023 Paper 1, Sanskrit", "बिहार एसटीईटी 2023 प्रश्नपत्र 1, संस्कृत", "*qp-26dbab*", embedded=True, source="Answers printed in the BSEB paper")
    add("bihar-stet", "2023-p2-sanskrit", 2023, "Bihar STET 2023 Paper 2, Sanskrit", "बिहार एसटीईटी 2023 प्रश्नपत्र 2, संस्कृत", "*qp-11dc69*", embedded=True, source="Answers printed in the BSEB paper")
    add("bpsc-tre", "2023-9-10-sst", 2023, "BPSC TRE 2023, Class 9-10, GS and Social Science, Series A", "बीपीएससी टीआरई 2023, कक्षा 9-10, जीएस एवं सामाजिक विज्ञान, सीरीज़ A", "bpsc-tre-2023*", answers=tre2023(), source="BPSC final answer key, series A")
    add("bpsc-tre", "2024-1-5", 2024, "BPSC TRE 3.0, Class 1-5, Language and GS, Series E", "बीपीएससी टीआरई 3.0, कक्षा 1-5, भाषा एवं जीएस, सीरीज़ E", "*class-1-5*digital*")
    add("bpsc-tre", "2024-6-8", 2024, "BPSC TRE 3.0, Class 6-8, Language, GS and Hindi, Series I", "बीपीएससी टीआरई 3.0, कक्षा 6-8, भाषा, जीएस एवं हिन्दी, सीरीज़ I", "*class-6-8*")
    add("bpsc-tre", "2024-11-12", 2024, "BPSC TRE 3.0, Class 11-12, Language, GS and Hindi, Series E", "बीपीएससी टीआरई 3.0, कक्षा 11-12, भाषा, जीएस एवं हिन्दी, सीरीज़ E", "*class-11-12*")
    for y, p, qp in [(2022, 1, "cg-tet-2022--paper-1*"), (2022, 2, "cg-tet-2022--paper-2*"), (2019, 1, "cg-tet-2019*"), (2017, 1, "cg-tet-2017*")]:
        add("cg-tet", f"{y}-p{p}", y, f"CG TET {y}, Paper {p}, Set A", f"सीजी टीईटी {y}, प्रश्नपत्र {p}, सेट A", qp)

    index, counts = {e: [] for e in EXAMS}, {}
    for p in P:
        d = OUT / p["exam"]
        d.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p["qp"], d / f"{p['id']}.pdf")
        if p["key"]:
            shutil.copyfile(p["key"], d / f"{p['id']}-key.pdf")
        index[p["exam"]].append({
            "id": p["id"], "year": p["year"], "title": p["title"], "solved": bool(p["answers"] or p["key"] or p["embedded"]),
            "final": p["final"], "key_pdf": bool(p["key"]), "embedded": p["embedded"], "answers": p["answers"], "source": p["source"],
        })
    for e, l in index.items():
        l.sort(key=lambda x: (not x["solved"], -x["year"], x["id"]))
        counts[e] = {"solved": sum(x["solved"] for x in l), "unsolved": sum(not x["solved"] for x in l)}
    old = OUT / "index.json"  # UPTET's typed papers are listed by pipeline/uptet.py
    if old.is_file():
        index["uptet"] = json.loads(old.read_text(encoding="utf-8")).get("uptet", [])
        counts["uptet"] = {"solved": len(index["uptet"]), "unsolved": 0}
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (ROOT / "web/src/data/pyq-counts.json").write_text(json.dumps(counts, indent=2) + "\n")
    print(counts)


if __name__ == "__main__":
    main()
