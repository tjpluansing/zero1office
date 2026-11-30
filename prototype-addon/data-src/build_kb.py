#!/usr/bin/env python3
"""Builds the insurer knowledge base that Ask Kara and Settings > Knowledge base read (kb/<insurer>.json).

Usage: python3 build_kb.py <folder with Karla's source files> <out dir>
       e.g. python3 prototype-addon/data-src/build_kb.py /mnt/project-files prototype-addon/data/kb

Each insurer file is {insurer, asOf, docs: [{id, title, cat, src, chunks: [{h, t}]}]}: the text of Karla's product files
cut into short passages, so the app can find the right passage for a question and quote its source. Only product,
provider and process information goes in here; client records never do (they stay with the insurers).
Rates, plans and accredited providers are not copied here: the app reads them from the Proposal generator's tables
and from providers.json / doctors.json, so there is one source for each.
Needs pdftotext (poppler-utils) and python-docx.
"""
import json, os, re, subprocess, sys

src, out = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(os.path.dirname(here))

LIG = {"ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl", "’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "}


def clean(t):
    for a, b in LIG.items():
        t = t.replace(a, b)
    lines = []
    for ln in t.splitlines():
        ln = re.sub(r"\s{3,}", " | ", ln.strip())  # table columns from the PDF layout
        ln = re.sub(r"\s+", " ", ln)
        lines.append(ln)
    t = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", t).strip()


def pdf(path):
    return clean(subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True).stdout)


def docx(path):
    import docx as d
    doc = d.Document(path)
    t = "\n".join(p.text for p in doc.paragraphs)
    for tb in doc.tables:
        t += "\n\n" + "\n".join(" | ".join(c.text.strip() for c in r.cells) for r in tb.rows)
    return clean(t)


def md(path):
    return clean(open(path, encoding="utf-8").read())


def is_head(ln):
    s = ln.strip("#| ").strip()
    if ln.startswith("#"):
        return True
    letters = re.sub(r"[^A-Za-z]", "", s)
    return 4 <= len(s) <= 70 and len(letters) >= 4 and s.upper() == s and "|" not in ln


def chunks(text, size=900):
    """Passages of about `size` characters, cut at blank lines, each with the nearest heading above it."""
    out, cur, head, cur_head = [], [], "", ""
    for block in re.split(r"\n\s*\n", text):
        block = block.strip()
        if not block:
            continue
        first = block.splitlines()[0]
        if is_head(first):
            head = first.strip("# ").strip()
        while len(block) > size * 1.6:  # a very long block: cut at a line end
            cut = block.rfind("\n", 0, size)
            cut = cut if cut > size // 3 else size
            piece, block = block[:cut], block[cut:].strip()
            if cur:
                out.append((cur_head, "\n".join(cur))); cur = []
            out.append((head, piece))
        if cur and sum(len(x) for x in cur) + len(block) > size:
            out.append((cur_head, "\n".join(cur))); cur = []
        if not cur:
            cur_head = head
        cur.append(block)
    if cur:
        out.append((cur_head, "\n".join(cur)))
    return [{"h": h[:80], "t": t} for h, t in out if len(re.sub(r"\W", "", t)) > 20]


def doc(id_, title, cat, srcname, text):
    return {"id": id_, "title": title, "cat": cat, "src": srcname, "chunks": chunks(text)}


P = lambda n: os.path.join(src, n)
KB = os.path.join(here, "kb")
CORP = os.path.join(root, "hosted", "site", "files", "corp")

maxicare = {
    "insurer": "Maxicare",
    "asOf": "Nov 2026",
    "docs": [
        doc("mx-brochure", "MyMaxicare 2026 Brochure", "Plans & benefits", "MyMaxicare_2026_Brochure.docx", docx(P("MyMaxicare_2026_Brochure.docx"))),
        doc("mx-primer", "MyMaxicare Primer with Rates", "Plans & benefits", "MyMaxicare_Primer with Rates.pdf", pdf(P("MyMaxicare_Primer with Rates.pdf"))),
        doc("mx-pcc", "Maxicare PCCs and Other Services", "Providers & services", "Maxicare_PCCs_and_Other_Services.pdf", pdf(P("Maxicare_PCCs_and_Other_Services.pdf"))),
        doc("mx-appform", "MyMaxicare Application Form 2026", "Requirements & enrollment", "MyMaxicare_Application Form_2026.pdf", pdf(P("MyMaxicare_Application Form_2026.pdf"))),
        doc("mx-enroll", "MyMaxicare supporting documents and dependent rules", "Requirements & enrollment", "IF_Supporting Documents.png, IF_Dependent Hierarchy.png", md(os.path.join(KB, "maxicare-enrollment.md"))),
        doc("mx-proposals", "Maxicare proposal templates and quoting rules", "Proposal templates", "Karla's proposal templates and the Proposal generator", md(os.path.join(KB, "maxicare-proposals.md"))),
        doc("mx-corp", "Maxicare Corporate Standard Plan", "Group plans", "Maxicare_Corporate_Standard Plan.pdf", pdf(os.path.join(CORP, "corporate-standard-plan.pdf"))),
        doc("mx-pcaf", "Maxicare Prospective Corporate Account Form (PCAF)", "Group plans", "Maxicare_Prospective Corporate Account Form (PCAF).pdf", pdf(os.path.join(CORP, "pcaf.pdf"))),
    ],
}
general = {
    "insurer": "Ask Karla",
    "asOf": "Nov 2026",
    "docs": [doc("ak-rules", "How Ask Karla works with insurers", "Ask Karla rules", "Paolo and Karla's rules", md(os.path.join(KB, "ask-karla.md")))],
}

os.makedirs(out, exist_ok=True)
for name, kb in (("maxicare", maxicare), ("ask-karla", general)):
    p = os.path.join(out, name + ".json")
    json.dump(kb, open(p, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    n = sum(len(d["chunks"]) for d in kb["docs"])
    print(f"{p}: {len(kb['docs'])} documents, {n} passages, {os.path.getsize(p) // 1024} KB")
