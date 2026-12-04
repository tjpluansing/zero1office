#!/usr/bin/env python3
"""Puts the Ask Karla look on a built app.ask-karla.com folder (Paolo approved, 2026-12-03).
Usage: python3 hosted/brand/apply.py <site dir>     (build.py runs it after every build)
- swaps the zero1office navy/gold palette for Ask Karla orange, lime and ink navy (index.html and shim.js)
- replaces the "01 zero1office" logo with the Ask Karla AK mark, and the page title
- orange selected menu item and main buttons, Poppins headings
Safe to run twice: it does nothing on a folder that already has the look.
"""
import base64, os, re, sys

here = os.path.dirname(os.path.abspath(__file__))
site = sys.argv[1]
MARK = "data:image/png;base64," + base64.b64encode(open(os.path.join(here, "askkarla-mark.png"), "rb").read()).decode()
PALETTE = {  # zero1office -> Ask Karla
    "#002C6C": "#22294C", "#1E5190": "#5B7A00", "#D3A13B": "#FF8210", "#E4C075": "#FFB36B",
    "#0B1220": "#14172B", "#16284A": "#262B4D", "#FBF3E2": "#FFF1E4", "#E6EDF7": "#F3F8D9",
    "#9DBDF0": "#C8DE55", "#EEF3FA": "#F4F8E4", "#F5D77A": "#FFB36B", "#2A2414": "#3A2A1C",
    "#111A2C": "#1B1F38", "#172238": "#20254A", "#24324B": "#2E3460",
}
MARKER = 'id="akbrand"'
WORD = ('<div class="word akword"><span class="ak-a">ask</span>'
        '<span class="ak-k">Karla</span> <span class="ak-o">Office</span></div>')
OLD_MENU = '<img class="akmark" src="' + MARK + '" alt="">' + WORD  # first version (Dec 3) also showed the AK mark

def tidy(s):
    """Paolo, 2026-12-03: no extra AK mark beside the company-profile logo; no Ask Kara button in the top bar,
    the floating Kara opens Ask Kara instead (and always shows)."""
    s = s.replace(OLD_MENU, WORD)
    s = s.replace('var show = pref("float", true) && !K.open && signedIn();', 'var show = !K.open && signedIn();')
    if 'id="akbrand3"' not in s:
        late = '<style id="akbrand3">.z1k-btn{display:none!important}</style>'
        i = s.rfind("</body>"); s = s[:i] + late + s[i:]
    # Paolo, 2026-12-03: the floating Kara sits in the upper right, where the Ask Kara button was.
    # New position key so earlier dragged spots don't keep her at the bottom; her card opens below her face when she is up top.
    s = s.replace('localStorage.getItem("ak-kara-pos2")', 'localStorage.getItem("ak-kara-pos3")')
    s = s.replace('localStorage.setItem("ak-kara-pos2"', 'localStorage.setItem("ak-kara-pos3"')
    s = s.replace('if (innerWidth < 560) { card.style.left = "16px"; card.style.right = "16px"; card.style.top = "auto"; card.style.bottom = Math.max(16, innerHeight - f.top + gap) + "px"; return; }\n    card.style.top = "auto"; card.style.bottom = Math.max(8, innerHeight - f.bottom) + "px";',
                  'var up = f.top + f.height / 2 < innerHeight / 2;\n    if (innerWidth < 560) { card.style.left = "16px"; card.style.right = "16px"; if (up) { card.style.bottom = "auto"; card.style.top = (f.bottom + gap) + "px"; } else { card.style.top = "auto"; card.style.bottom = Math.max(16, innerHeight - f.top + gap) + "px"; } return; }\n    if (up) { card.style.bottom = "auto"; card.style.top = Math.max(8, f.top) + "px"; } else { card.style.top = "auto"; card.style.bottom = Math.max(8, innerHeight - f.bottom) + "px"; }')
    if 'id="akbrand4"' not in s:
        late = ('<style id="akbrand4">.z1k-talk{top:calc(12px + env(safe-area-inset-top,0px))!important;bottom:auto!important;right:14px;align-items:flex-start}'
                '.z1k-talk .z1k-tcap{margin-bottom:0;margin-top:14px}'
                '#app .top{padding-right:104px}</style>')
        i = s.rfind("</body>"); s = s[:i] + late + s[i:]
    return s

def swap(s):
    for a, b in PALETTE.items():
        s = re.sub(re.escape(a) + r"(?![0-9A-Fa-f])", b, s, flags=re.I)
    return s

idx = os.path.join(site, "index.html")
s = open(idx, encoding="utf-8").read()
if MARKER in s:
    open(idx, "w", encoding="utf-8").write(tidy(s))
    print("Ask Karla look already applied; tidy-ups checked"); sys.exit(0)
s = swap(s)
old = '<div class="mark">0<b>1</b></div><div class="word">zero<span>1</span>office</div>'
new = WORD
n = s.count(old); s = s.replace(old, new)
s = s.replace("<title>zero1office</title>", "<title>Ask Karla Office</title>", 1)
css = ('<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700&display=swap" rel="stylesheet">'
       '<style ' + MARKER + '>.akmark{height:34px;width:auto;flex:none}'
       '.akword{font-family:Poppins,Inter,sans-serif!important;font-weight:600;letter-spacing:-.01em}'
       '.akword .ak-a{color:#FF8210}.akword .ak-k{color:var(--ink)}.akword .ak-o{color:var(--muted);font-weight:500}'
       'h1,h2,h3,.ttl,.title{font-family:Poppins,Inter,sans-serif}</style>')
s = s.replace("</head>", css + "</head>", 1)
late = ('<style id="akbrand2">#nav .nav.on,.nav.on{background:#F07300!important;color:#fff!important;font-weight:600}'
        '#nav .nav.on svg{color:#fff!important}'
        '.btn.pri,button.pri{background:#F07300!important;border-color:#F07300!important;color:#fff!important}</style>')
i = s.rfind("</body>"); s = s[:i] + late + s[i:]
open(idx, "w", encoding="utf-8").write(tidy(s))

sh = os.path.join(site, "shim.js")
t = open(sh, encoding="utf-8").read()
old2 = '<div class="mk">0<b>1</b></div><b style="font:800 16px Montserrat,sans-serif;color:#002C6C">zero1office</b>'
new2 = ('<img src="' + MARK + '" style="height:30px;width:auto" alt=""><b style="font:600 17px Poppins,Montserrat,sans-serif">'
        '<span style="color:#FF8210">ask</span><span style="color:#22294C">Karla</span> '
        '<span style="color:#5F6B7E;font-weight:500">Office</span></b>')
m = t.count(old2); t = swap(t.replace(old2, new2))
open(sh, "w", encoding="utf-8").write(t)
print(f"Ask Karla look applied: {n} menu logo(s), {m} sign-in logo(s)")
