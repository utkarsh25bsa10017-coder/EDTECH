"""Live exam feed for the chatbot: reads official notice pages and news headlines
and posts new ones to the API. Run every 3 hours by cron (see automation/README.md).

    .venv/bin/python automation/updates/exam_updates.py [--dry-run]

Uses the polite client in scraper/pyq/net.py: robots.txt is obeyed, hosts are
rate-limited, nothing is worked around. BPSC, MPPSC and CG Vyapam don't answer
this server, so those exams only get headlines and the owner's notes in /admin/.
"""
import html, json, os, re, subprocess, sys, tempfile, urllib.request
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import scraper.pyq.net as net  # noqa: E402

net.RETRY_WAIT, net.CONNECT_TIMEOUT, net.READ_TIMEOUT = 5, 15, 60

EXAMS = [
    ("bpsc-tre", r"\bTRE\b|BPSC (school )?teacher"),
    ("bpsc-cce", r"\bBPSC\b.*\b(CCE|7\dth|7\drd|7\dnd|prelim)|\b7\d(nd|rd|th) (BPSC|CCE)"),
    ("mppsc", r"\bMPPSC\b.*(state service|prelim|SSE|calendar|forest)"),
    ("ras", r"\bRAS\b|Raj\.? ?State and Sub|Rajasthan State and Sub|RPSC.*(calendar|prelim)"),
    ("bihar-stet", r"\b(Bihar|BSEB)\b.*\bSTET\b|\bSTET\b.*\b(Bihar|BSEB)\b"),
    ("ctet", r"\bCTET\b"),
    ("cg-tet", r"\bCG ?TET\b|(CG ?Vyapam|CGSSB).*(calendar|TET)"),
    ("uptet", r"\bUP ?TET\b|\bUPESSC\b.*(TET|calendar)"),
]
# (url, kind, exam if the whole page is about one exam, title must match)
SOURCES = [
    ("https://ctet.nic.in/", "official", "ctet", r"notice|CTET .*20\d\d|examination city|admit card|result|key challenge"),
    ("https://rpsc.rajasthan.gov.in/news", "official", None, r"\d\d/\d\d/20\d\d"),
    ("https://bsebstet.org/", "official", "bihar-stet", r"STET"),
    ("https://news.careers360.com/", "news", None, r"."),
    ("https://www.freejobalert.com/", "news", None, r"."),
]
SKIP = re.compile(r"syllabus|previous year|books?\b|mock test|coaching|javascript|accessibility|duplicate certificate|preamble|correction window|\blogin\b|^public notices?$", re.I)


def links(page, base):
    for m in re.finditer(r"<a\s[^>]*?href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", page, re.S | re.I):
        title = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", m.group(2)))).strip()
        yield title, urljoin(base, html.unescape(m.group(1)))


def old(title, url):
    """Commission pages keep superseded notices (and their old dates) for years, so a
    notice dated in its title or upload path must be from the last 90 days."""
    today = date.today()
    seen = [date(int(y), int(m), 28) for y, m in re.findall(r"/uploads/(20\d\d)/(0[1-9]|1[0-2])/", url)]
    for d, m, y in re.findall(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d)\b", title):
        try:
            seen.append(date(int(y), int(m), int(d)))
        except ValueError:
            pass
    if seen:
        return max(seen) < today - timedelta(days=90)
    years = [int(y) for y in re.findall(r"\b(20[12]\d)\b", title)]
    return bool(years) and max(years) < today.year


def pdf_text(client, url):
    """First lines of an English notice. Legacy-font Hindi PDFs give garbage and are skipped."""
    try:
        data = client.get(url).content
        if data[:4] != b"%PDF" or len(data) > 5_000_000:
            return ""
        with tempfile.TemporaryDirectory() as d:
            Path(d, "n.pdf").write_bytes(data)
            os.chmod(d, 0o755)
            t = subprocess.run(["docker", "run", "--rm", "--network", "none", "--memory", "256m", "-v", f"{d}:/d:ro", "prashnottar-ocr", "pdftotext", "-l", "1", "/d/n.pdf", "-"],
                               capture_output=True, text=True, timeout=60).stdout
    except Exception as e:  # noqa: BLE001 - the headline alone is still useful
        print("  no text:", type(e).__name__)
        return ""
    t = re.sub(r"\s+", " ", t).strip()
    words = re.findall(r"\b(the|of|and|will|be|examination|candidates?)\b", t, re.I)
    return t[:420] if len(words) >= 8 else ""


def main():
    client = net.Client(max_tries=2, log=lambda *a: None)
    found, failed = {}, []
    for url, kind, exam, must in SOURCES:
        try:
            page = client.get(url).text
        except net.FetchError as e:
            failed.append(f"{url}: {e.kind}")
            continue
        n = 0
        for title, href in links(page, url):
            if not (12 <= len(title) <= 220) or not href.startswith("http") or SKIP.search(title) or not re.search(must, title, re.I) or old(title, href):
                continue
            for e in [exam] if exam else [x for x, pat in EXAMS if re.search(pat, title, re.I)]:
                if (e, title) in found or n >= 40:
                    continue
                n += 1
                text = pdf_text(client, href) if kind == "official" and href.lower().endswith(".pdf") else ""
                found[(e, title)] = {"exam": e, "kind": kind, "title": f"{title}. {text}" if text else title, "url": href[:500]}
        print(f"{url}: {n}")
    items = list(found.values())
    if "--dry-run" in sys.argv:
        print(json.dumps(items, ensure_ascii=False, indent=1))
        return 0
    env = dict(l.split("=", 1) for l in (ROOT / "server/.env").read_text().splitlines() if "=" in l and not l.startswith("#"))
    req = urllib.request.Request(os.environ.get("PQ_API", "http://127.0.0.1:8787") + "/api/automation/exam-updates", data=json.dumps(items).encode(),
                                 headers={"Content-Type": "application/json", "X-Automation-Key": os.environ.get("PQ_KEY") or env["AUTOMATION_KEY"].strip()})
    print("posted", len(items), urllib.request.urlopen(req, timeout=60).read().decode(), "| failed:", failed or "none")
    return 1 if len(failed) == len(SOURCES) else 0


if __name__ == "__main__":
    sys.exit(main())
