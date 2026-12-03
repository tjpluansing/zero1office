/* zero1office add-on: the insurer knowledge base (Paolo, 2026-11-30: "lets create a knowledge base for each company").
   Settings > Knowledge base keeps, for each insurer (Maxicare, Medicard, Intellicare, IMS, KHL, FWD and any company added
   under Companies), the files Ask Kara answers from: plans and benefits, rates, requirements, accredited providers,
   proposal templates, exclusions, claims/LOA, contacts and turnaround, commission and payment.

   - Built in (Maxicare): the text of Karla's MyMaxicare brochure, primer with rates, application form, supporting
     documents and dependent rules, PCCs guide, Corporate Standard Plan and PCAF (kb/maxicare.json, made by
     data-src/build_kb.py), plus the Proposal generator's MyMaxicare rate tables (window.Z1PG_DATA) and the Sep 2026
     accredited hospital, clinic, dental, PCC and physician lists (providers.json, doctors.json).
   - Uploaded: anyone who can open the page adds PDFs, Word, Excel, PowerPoint or text files per insurer and topic.
     The file goes to Settings > Files ("Knowledge base" folder); its text is read in the browser and saved next to it
     (an asset holding the passages), indexed in the shared db collection "kb". Short typed notes go in the same
     collection. Super Admins and the person who added an item can remove it.
   - Ask Kara (kara.js) sends insurer questions here: rates and plan fit are worked out from the rate tables, accredited
     providers from the lists, everything else from the best matching passages. With an AI connected (Settings > AI
     brain: Claude, ChatGPT or Gemini, any of them), the AI answers from those passages only and cites them; without
     one, Kara shows the passages. Nothing here depends on which AI is picked.
   Product, provider and process information only: client applications, IDs and medical records stay with the insurers
   and must not be uploaded here. */
(function () {
  if (typeof VIEWS !== "object" || !VIEWS || typeof NAV === "undefined" || window.__z1KB) return;
  window.__z1KB = true;

  /* ---------- insurers and topics ---------- */
  var BASE = [["maxicare", "Maxicare"], ["medicard", "Medicard"], ["intellicare", "Intellicare"], ["ims", "IMS"], ["khl", "KHL"], ["fwd", "FWD"]];
  var ALIAS = { maxicare: ["maxicare", "mymaxicare", "maxi care", "maxicareplus", "maxicare plus", "mplus"], medicard: ["medicard", "medi card"], intellicare: ["intellicare", "intelli care"],
    ims: ["ims", "ims wellth", "wellth care"], khl: ["khl", "kaiser"], fwd: ["fwd"] };
  var GENERAL = "ask-karla", BUILT = { maxicare: "kb/maxicare.json", "ask-karla": "kb/ask-karla.json" };
  var CATS = [
    { id: "plans", n: "Plans & benefits", get: "Product brochure or primer for every plan (Individual, Family, SME, Corporate, Prepaid): benefits, MBL, room type." },
    { id: "rates", n: "Rates", get: "The current rate card for every product, by age bracket and payment mode (annual, semi-annual, quarterly)." },
    { id: "req", n: "Requirements & enrollment", get: "Application forms, the list of supporting documents, age limits, dependent rules and enrollment cut-offs." },
    { id: "prov", n: "Accredited providers", get: "Accredited hospitals, clinics, dental clinics and doctors. Excel lists work best." },
    { id: "tpl", n: "Proposal templates", get: "Karla's proposal and email templates for this insurer." },
    { id: "excl", n: "Exclusions & pre-existing conditions", get: "The exclusions list, pre-existing condition rules and waiting periods." },
    { id: "claims", n: "Claims, LOA & reimbursement", get: "How to get an LOA, reimbursement forms and deadlines, and the hotlines." },
    { id: "contact", n: "Contacts & turnaround", get: "Account manager, where to submit (emails, apps), turnaround times and cut-off dates." },
    { id: "comm", n: "Commission & payment", get: "Commission schedule, SOA and payment process, CWT/2307 rules." },
  ];
  var BUILT_COVER = { maxicare: { plans: 1, rates: 1, req: 1, prov: 1, tpl: 1, excl: 1 } };
  var BUILT_CAT = { "Plans & benefits": "plans", "Providers & services": "prov", "Requirements & enrollment": "req", "Proposal templates": "tpl", "Group plans": "plans" };
  function catName(id) { var c = CATS.filter(function (x) { return x.id === id; })[0]; return c ? c.n : id; }
  function slug(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40); }
  function insurers() {
    var out = BASE.map(function (x) { return { id: x[0], n: x[1] }; });
    (S.data && S.data.companies || []).forEach(function (c) {
      var id = slug(c.n); if (!id || out.some(function (x) { return x.id === id || norm(x.n) === norm(c.n); })) return;
      out.push({ id: id, n: c.n });
    });
    return out;
  }
  function insName(id) { if (id === GENERAL) return "Ask Karla"; var x = insurers().filter(function (i) { return i.id === id; })[0]; return x ? x.n : id; }

  /* ---------- small helpers ---------- */
  function h(s) { return esc(String(s == null ? "" : s)); }
  function norm(s) { return String(s || "").toLowerCase().replace(/ñ/g, "n").replace(/[’']/g, "").replace(/[^a-z0-9&.\s]/g, " ").replace(/\.(?!\w)/g, " ").replace(/\s+/g, " ").trim(); }
  function peso(n) { return "₱" + Math.round(n).toLocaleString("en-US"); }
  function who() { try { var m = window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); if (m) return m.name || m.email.split("@")[0]; } catch (err) { /* optional */ } return ""; }
  function meEmail() { try { var m = window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); return m ? m.email : ""; } catch (err) { return ""; } }
  function isAdmin() { try { var m = window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); return !m || m.role === "Super Admin" || m.role === "Agent"; } catch (err) { return false; } }
  function rer() { if (S.view === "kb") try { render(); } catch (err) { /* optional */ } }

  /* ---------- storage: db collection "kb" + assets ---------- */
  var A = { db: null, assets: null, rows: [], ready: false, err: "", built: {}, texts: {}, jobs: [], ins: "maxicare", q: "", res: null, busy: false, noteOpen: false };
  function copyRows(snap) {
    return (snap && snap.docs || []).map(function (d) {
      var raw = typeof d.data === "function" ? d.data() : d.data, o = {};
      for (var k in (raw || {})) o[k] = raw[k];
      o.id = d.id; return o;
    }).filter(function (o) { return o.ins && o.name; });
  }
  (function connect() {
    var cl = window.claude; if (!cl || !cl.use) { A.ready = true; return; }
    Promise.all([cl.use("db"), cl.use("assets")]).then(function (x) {
      A.db = x[0]; A.assets = x[1];
      if (!A.db) { A.ready = true; rer(); return; }
      var read = function () { return A.db.collection("kb").get().then(function (s) { A.rows = copyRows(s); A.ready = true; A.err = ""; rer(); }, function () { A.ready = true; A.err = "The uploaded knowledge didn't load. Reload the page."; rer(); }); };
      try { A.db.collection("kb").onSnapshot(function (s) { A.rows = copyRows(s); A.ready = true; A.err = ""; rer(); }, read); } catch (err) { read(); }
      setTimeout(function () { if (!A.ready) read(); }, 6000);
    }, function () { A.ready = true; rer(); });
  })();
  function loadBuilt(id) {
    if (!BUILT[id]) return Promise.resolve(null);
    if (A.built[id]) return A.built[id];
    A.built[id] = fetch(BUILT[id]).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { A.built[id] = null; return null; });
    return A.built[id];
  }
  function loadText(row) {
    if (row.kind === "note") return Promise.resolve(chunkText(row.text || ""));
    if (!row.text) return Promise.resolve([]);
    if (A.texts[row.text]) return A.texts[row.text];
    A.texts[row.text] = fetch(row.textUrl || "/_blob/" + row.text).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (t) { var j = JSON.parse(t); return Array.isArray(j.chunks) ? j.chunks : []; }).catch(function () { delete A.texts[row.text]; return []; });
    return A.texts[row.text];
  }
  // Every passage for these insurers: [{ins, title, cat, src, h, t}]
  function passages(ids) {
    var jobs = [];
    ids.forEach(function (id) {
      jobs.push(loadBuilt(id).then(function (kb) {
        var out = []; (kb && kb.docs || []).forEach(function (d) { d.chunks.forEach(function (c) { out.push({ ins: id, title: d.title, cat: BUILT_CAT[d.cat] || "", grp: d.cat === "Group plans", src: "Built in", h: c.h, t: c.t }); }); });
        return out;
      }));
      A.rows.filter(function (r) { return r.ins === id; }).forEach(function (r) {
        jobs.push(loadText(r).then(function (ch) { return ch.map(function (c) { return { ins: id, title: r.name, cat: r.cat, src: r.kind === "note" ? "Note by " + (r.by || "the team") : "Uploaded by " + (r.by || "the team"), h: c.h || "", t: c.t || "" }; }); }));
      });
    });
    return Promise.all(jobs).then(function (l) { return [].concat.apply([], l); });
  }

  /* ---------- reading uploaded files in the browser ---------- */
  var LIBS = { pdf: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", xlsx: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js", zip: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js" }, libP = {};
  function lib(k) {
    var g0 = k === "pdf" ? window.pdfjsLib : k === "xlsx" ? window.XLSX : window.JSZip; if (g0) return Promise.resolve(g0);
    return libP[k] || (libP[k] = new Promise(function (ok, no) {
      var sc = document.createElement("script"); sc.src = LIBS[k]; sc.async = true;
      sc.onload = function () { var g = k === "pdf" ? window.pdfjsLib : k === "xlsx" ? window.XLSX : window.JSZip; if (!g) return no(new Error(k)); if (k === "pdf") g.GlobalWorkerOptions.workerSrc = LIBS.pdf.replace("pdf.min.js", "pdf.worker.min.js"); ok(g); };
      sc.onerror = function () { libP[k] = null; no(new Error(k)); };
      document.head.appendChild(sc);
    }));
  }
  function ext(n) { var m = /\.([a-z0-9]+)$/i.exec(n || ""); return m ? m[1].toLowerCase() : ""; }
  function xmlText(xml) {
    return xml.replace(/<w:tab\/>/g, " ").replace(/<\/w:tc>/g, " | ").replace(/<\/w:tr>/g, "\n").replace(/<\/w:p>/g, "\n").replace(/<\/a:p>/g, "\n")
      .replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  }
  function extract(file) {
    var x = ext(file.name);
    if (x === "pdf") return lib("pdf").then(function (pdfjs) { return file.arrayBuffer().then(function (b) { return pdfjs.getDocument({ data: b }).promise; }); }).then(function (doc) {
      var pages = []; for (var i = 1; i <= Math.min(doc.numPages, 150); i++) pages.push(i);
      return Promise.all(pages.map(function (n) { return doc.getPage(n).then(function (p) { return p.getTextContent(); }).then(function (tc) {
        var out = "", lastY = null;
        tc.items.forEach(function (it) { var y = it.transform ? Math.round(it.transform[5]) : 0; if (lastY !== null && Math.abs(y - lastY) > 2) out += "\n"; else if (out && !/\s$/.test(out)) out += " "; out += it.str; lastY = y; });
        return out;
      }); })).then(function (l) { return l.join("\n\n"); });
    });
    if (/^(xlsx|xls|csv)$/.test(x)) return lib("xlsx").then(function (X) { return file.arrayBuffer().then(function (b) {
      var wb = X.read(b, { type: "array" });
      return wb.SheetNames.map(function (sn) {
        var rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, blankrows: false, defval: "" });
        return sn.toUpperCase() + "\n" + rows.slice(0, 20000).map(function (r) { return r.map(function (c) { return String(c).trim(); }).filter(Boolean).join(" | "); }).filter(Boolean).join("\n");
      }).join("\n\n");
    }); });
    if (x === "docx" || x === "pptx") return lib("zip").then(function (Z) { return Z.loadAsync(file); }).then(function (zip) {
      var names = Object.keys(zip.files).filter(function (n) { return x === "docx" ? /^word\/document\.xml$/.test(n) : /^ppt\/slides\/slide\d+\.xml$/.test(n); })
        .sort(function (a, b) { return (+(/(\d+)\.xml$/.exec(a) || [0, 0])[1]) - (+(/(\d+)\.xml$/.exec(b) || [0, 0])[1]); });
      return Promise.all(names.map(function (n) { return zip.file(n).async("string").then(xmlText); })).then(function (l) { return l.join("\n\n"); });
    });
    if (/^(txt|md|json|html?)$/.test(x)) return file.text().then(function (t) { return x.indexOf("htm") === 0 ? t.replace(/<[^>]+>/g, " ") : t; });
    return Promise.resolve("");
  }
  function isHead(l) {
    var s = l.replace(/^#+\s*/, "").trim(), letters = s.replace(/[^A-Za-z]/g, "");
    return /^#/.test(l) || (s.length >= 4 && s.length <= 70 && letters.length >= 4 && s.toUpperCase() === s && s.indexOf("|") < 0);
  }
  function chunkText(text, size) {
    size = size || 900;
    var blocks = String(text || "").replace(/\r/g, "").replace(/[ \t]{3,}/g, " | ").replace(/[ \t]+/g, " ").split(/\n\s*\n/), out = [], cur = [], len = 0, head = "", curHead = "";
    blocks.forEach(function (b) {
      b = b.trim(); if (!b) return;
      if (isHead(b.split("\n")[0])) head = b.split("\n")[0].replace(/^#+\s*/, "").trim().slice(0, 80);
      while (b.length > size * 1.6) {
        var cut = b.lastIndexOf("\n", size); if (cut < size / 3) cut = size;
        if (cur.length) { out.push({ h: curHead, t: cur.join("\n") }); cur = []; len = 0; }
        out.push({ h: head, t: b.slice(0, cut) }); b = b.slice(cut).trim();
      }
      if (cur.length && len + b.length > size) { out.push({ h: curHead, t: cur.join("\n") }); cur = []; len = 0; }
      if (!cur.length) curHead = head;
      cur.push(b); len += b.length;
    });
    if (cur.length) out.push({ h: curHead, t: cur.join("\n") });
    return out.filter(function (c) { return c.t.replace(/\W/g, "").length > 20; }).slice(0, 3000);
  }

  /* ---------- adding and removing ---------- */
  function canStore() { return !!(A.db && A.assets && window.Z1Files && window.Z1Files.ready && window.Z1Files.ready()); }
  function addFiles(list, ins, cat) {
    if (!canStore()) { toast("Adding files works on the live app after you sign in."); return; }
    var folder = window.Z1Files.folder("Knowledge base", "kb-files");
    Array.prototype.forEach.call(list, function (file) {
      var job = { name: file.name, state: "Reading the file…" }; A.jobs.push(job); rer();
      var fail = function (m) { job.state = m; job.bad = true; rer(); setTimeout(function () { A.jobs = A.jobs.filter(function (j) { return j !== job; }); rer(); }, 8000); };
      extract(file).catch(function () { return ""; }).then(function (text) {
        job.state = "Saving…"; rer();
        window.Z1Files.upload([file], { folder: folder, note: ("Knowledge base · " + insName(ins) + " · " + catName(cat)).slice(0, 200), failed: function (m) { fail(m || "Didn't upload. Try again."); }, done: function (row) {
          var ch = chunkText(text);
          var saved = ch.length ? A.assets.upload(new Blob([JSON.stringify({ chunks: ch })], { type: "text/plain" }), { type: "text/plain" }) : Promise.resolve(null);
          saved.then(function (r) {
            if (r) A.texts[r.id] = Promise.resolve(ch); // readable straight away, before the file store catches up
            return A.db.collection("kb").add({ ins: ins, cat: cat, kind: "file", name: file.name.slice(0, 180), file: row.id || "", asset: row.asset || "", text: r ? r.id : "", textUrl: r && r.url || "", chunks: ch.length, chars: text.length, at: new Date().toISOString(), by: who(), byEmail: meEmail() });
          }).then(function () {
            A.jobs = A.jobs.filter(function (j) { return j !== job; });
            toast(ch.length ? file.name + " added: Kara can read " + ch.length + " passages from it" : file.name + " added, but it has no readable text (a scan or a picture). Kara can't read it; a text PDF, Word or Excel copy works.");
            rer();
          }, function () { fail("Saved in Files, but not indexed. Remove it from Files and try again."); });
        } });
      });
    });
  }
  function addNote(ins, cat, title, text) {
    if (!A.db) { toast("Notes work on the live app after you sign in."); return; }
    text = String(text || "").trim().slice(0, 8000); title = String(title || "").trim().slice(0, 120) || text.split("\n")[0].slice(0, 60);
    if (!text) { toast("Write the note first."); return; }
    A.db.collection("kb").add({ ins: ins, cat: cat, kind: "note", name: title, text: text, chunks: chunkText(text).length, chars: text.length, at: new Date().toISOString(), by: who(), byEmail: meEmail() })
      .then(function () { A.noteOpen = false; toast("Note added to " + insName(ins) + "'s knowledge base"); rer(); }, function () { toast("Couldn't save the note. Try again."); });
  }
  function removeRow(id) {
    var r = A.rows.filter(function (x) { return x.id === id; })[0]; if (!r) return;
    if (!(isAdmin() || (r.byEmail && r.byEmail === meEmail()))) { toast("Only a Super Admin or the person who added it can remove it."); return; }
    var jobs = [A.db.collection("kb").doc(id).delete()];
    if (r.text && A.assets) jobs.push(A.assets.delete(r.text).catch(function () { /* already gone */ }));
    Promise.all(jobs).then(function () { delete A.texts[r.text]; toast("Removed from the knowledge base" + (r.kind === "file" ? ". The file itself stays in Settings > Files." : ".")); }, function () { toast("Couldn't remove it. Try again."); });
  }

  /* ---------- search: BM25 over the passages ---------- */
  var STOP = {}; ("the a an and or of to for in on at is are be with by from what whats which who how does do can i my me you your our we it this that there any about give show tell list please kara " +
    "ang ng sa po mga ba na yung may need want get much many have has").split(" ").forEach(function (w) { STOP[w] = 1; });
  function stem(w) { return w.length > 4 ? w.replace(/ies$/, "y").replace(/(es|s)$/, "") : w; }
  function toks(s) { return norm(s).replace(/\./g, " ").split(" ").filter(function (w) { return w.length > 1 && !STOP[w]; }).map(stem); }
  function search(q, list, n) {
    var qt = toks(q); if (!qt.length || !list.length) return [];
    var docs = list.map(function (p) { var t = toks(p.h + " " + p.h + " " + p.title + " " + p.t), tf = {}; t.forEach(function (w) { tf[w] = (tf[w] || 0) + 1; }); return { p: p, tf: tf, len: t.length }; });
    var avg = docs.reduce(function (a, d) { return a + d.len; }, 0) / docs.length, df = {};
    qt.forEach(function (w) { if (df[w] == null) df[w] = docs.filter(function (d) { return d.tf[w]; }).length; });
    var phrase = norm(q), grp = /\b(sme|corporate|corp|group|company|companies|employees?|pcaf|mplus)\b/.test(phrase);
    return docs.map(function (d) {
      var s = 0;
      qt.forEach(function (w) { var f = d.tf[w]; if (!f) return; var idf = Math.log(1 + (docs.length - df[w] + 0.5) / (df[w] + 0.5)); s += idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * d.len / avg)); });
      if (s && phrase.length > 8 && norm(d.p.t).indexOf(phrase) > -1) s *= 1.5;
      if (s && d.p.grp && !grp) s *= 0.6; // group contracts only lead when the question is about group plans
      if (s) { var tt = toks(d.p.title); s *= 1 + 0.35 * qt.filter(function (w) { return tt.indexOf(w) > -1; }).length; } // "MyMaxicare …" questions favour MyMaxicare files
      return { p: d.p, s: s };
    }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, n || 6);
  }

  /* ---------- which insurer, which kind of question ---------- */
  function mentioned(q) {
    var n = " " + norm(q) + " ", out = [];
    insurers().forEach(function (i) { var names = (ALIAS[i.id] || []).concat([norm(i.n)]); if (names.some(function (a) { return n.indexOf(" " + a + " ") > -1; })) out.push(i.id); });
    return out;
  }
  var RATE_RX = /\b(rates?|premiums?|price|prices|pricing|how much|magkano|fees?|cost|costs|quote|quotation|annual|semi annual|quarterly|budget|afford|cheapest)\b/;
  var FIT_RX = /\b(best plan|which plan|what plan|recommend|suitable|fit|budget|afford)\b/;
  var PROV_RX = /\b(hospitals?|clinics?|dental|dentists?|doctors?|physicians?|specialists?|pcc|pccs|primary care|accredited|ob|obgyn|gyne\w*|pedia\w*|cardio\w*|derma\w*|ortho\w*|ent|eent|surgeons?|psychiatr\w*|internists?|radiolog\w*|ophthalm\w*|urolog\w*|neurosurg\w*)\b/;
  var KB_RX = /\b(benefits?|coverage|covered|cover|covers|mbl|maximum benefit|pec|pre existing|preexisting|exclusions?|excluded|requirements?|documents?|application|enroll\w*|dependents?|plans?|loa|reimburs\w*|claims?|waiting period|maternity|annual check ?up|acu|room and board|rider|riders|dental|critical illness|template|templates|turnaround|contact|commission|sme|corporate|prepaid|primer|brochure|hmo|insurer|insurance|wellness)\b/;
  function wants(q) { var n = norm(q); return mentioned(q).length > 0 || RATE_RX.test(n) || PROV_RX.test(n) || KB_RX.test(n); }

  /* ---------- rates and plan fit (MyMaxicare, from the Proposal generator's tables) ---------- */
  function ages(q) {
    var n = norm(q), out = [], m, rx = /\b(\d{1,2})\s*(?:y\s?o|yo|yrs?|years?|year old|years old|anyos?)\b/g;
    while ((m = rx.exec(n))) out.push(+m[1]);
    if (/\b(baby|newborn|infant|\d{1,2} months?)\b/.test(n)) out.push(0);
    if (!out.length) { var l = /\bages?\s+((?:\d{1,2}(?:\s*(?:and|,|&)\s*)?)+)/.exec(n); if (l) l[1].split(/\D+/).forEach(function (x) { if (x !== "") out.push(+x); }); }
    if (!out.length) (n.match(/\b\d{1,2}\b/g) || []).forEach(function (x) { if (!new RegExp("\\b" + x + "\\s*(k|months?|days?|%)").test(n)) out.push(+x); });
    return out.slice(0, 8);
  }
  function budget(q) {
    var n = String(q).toLowerCase().replace(/,/g, ""), m = /(?:₱|php|p)\s?(\d+(?:\.\d+)?)\s*(k)?\b/.exec(n) || /\b(\d+(?:\.\d+)?)\s*(k|pesos|php)\b/.exec(n) || /\b(\d{4,6})\b/.exec(n);
    if (!m) return 0; var v = +m[1] * (m[2] === "k" ? 1000 : 1); return v >= 1000 ? v : 0;
  }
  function rateAnswer(q) {
    var D = window.Z1PG_DATA; if (!D) return null;
    var n = norm(q), ag = ages(q), bud = budget(q), fam = /\b(family|families|wife|husband|spouse|kids?|children|child|son|daughter|members|dependents?|mag anak)\b/.test(n) || ag.length > 1;
    var table = fam ? "family" : "individual", plans = D.plans.map(function (p, i) { return i; }).filter(function (i) { return n.indexOf(norm(D.plans[i].n)) > -1; });
    if (plans.indexOf(0) > -1 && n.indexOf("platinum plus") < 0) plans = plans.filter(function (i) { return i !== 0; }); // "platinum" alone isn't Platinum Plus
    if (n.indexOf("platinum plus") > -1 && plans.indexOf(1) > -1 && !/platinum(?! plus)/.test(n.replace(/platinum plus/g, ""))) plans = plans.filter(function (i) { return i !== 1; });
    if (!plans.length) plans = [0, 1, 2, 3];
    var src = [{ title: "MyMaxicare Primer with Rates", h: "2026 rates, inclusive of 12% VAT", src: "Built in" }];
    if (!ag.length) {
      var lo = Infinity, hi = 0, loAt = "", hiAt = "";
      D.rates.individual.forEach(function (row, b) { row.forEach(function (r, p) { if (r[0] < lo) { lo = r[0]; loAt = D.plans[p].n + ", " + D.brackets[b]; } if (r[0] > hi) { hi = r[0]; hiAt = D.plans[p].n + ", " + D.brackets[b]; } }); });
      var t0 = "MyMaxicare rates depend on age. A year costs from " + peso(lo) + " (" + loAt + ") to " + peso(hi) + " (" + hiAt + "), VAT inclusive. Tell me the age, like “Maxicare rates for a 35 year old”, or ages for a family.";
      return { text: t0, spoken: "MyMaxicare rates depend on age, from about " + peso(lo) + " to " + peso(hi) + " a year. Tell me the age and I'll give you the exact rates.", html: "", sources: src };
    }
    var people = ag.map(function (y) { return { y: y, b: y <= 5 ? 0 : Math.ceil((y - 5) / 5) }; }), over = people.filter(function (p) { return p.y > D.maxAge; });
    people = people.filter(function (p) { return p.y <= D.maxAge; });
    if (!people.length) return { text: "MyMaxicare takes new members up to " + D.maxAge + " years old, so " + over.map(function (p) { return p.y; }).join(" and ") + " can't join MyMaxicare. Ask Karla about other options.", html: "", sources: src };
    var tot = plans.map(function (pi) { return people.reduce(function (a, p) { return a + D.rates[table][p.b][pi][0]; }, 0); });
    var cols = plans.map(function (pi) { return D.plans[pi]; });
    var html = '<div class="tblwrap"><table class="t z1kb-t"><tr><th>' + (fam ? "Member" : "Age") + "</th>" + cols.map(function (p) { return "<th>" + h(p.n) + '<br><small class="muted">MBL ' + peso(p.mbl) + "</small></th>"; }).join("") + "</tr>" +
      people.map(function (p, i) { return "<tr><td>" + (fam ? "#" + (i + 1) + ", " : "") + (p.y === 0 ? "under 1" : p.y) + ' <small class="muted">(' + h(D.brackets[p.b]) + ")</small></td>" + plans.map(function (pi) { var r = D.rates[table][p.b][pi]; return '<td class="num"><b>' + peso(r[0]) + '</b><br><small class="muted">' + peso(r[1]) + " semi · " + peso(D.quarterly(r[0])) + " qtr</small></td>"; }).join("") + "</tr>"; }).join("") +
      (people.length > 1 ? "<tr><td><b>Total a year</b></td>" + tot.map(function (v) { return '<td class="num"><b>' + peso(v) + "</b></td>"; }).join("") + "</tr>" : "") + "</table></div>" +
      '<p class="small muted">MyMaxicare ' + table + " rates, annual (semi-annual and quarterly below each), VAT inclusive. Quarterly is subject for approval." + (over.length ? " Not included: age " + over.map(function (p) { return p.y; }).join(", ") + " (over " + D.maxAge + ")." : "") + "</p>";
    var who1 = fam ? "a family of " + people.length + " (ages " + people.map(function (p) { return p.y; }).join(", ") + ")" : "a " + (people[0].y === 0 ? "baby under one" : people[0].y + "-year-old");
    var list = cols.map(function (p, j) { return p.n + " " + peso(tot[j]); });
    var text = "MyMaxicare " + (fam ? "Family" : "Individual") + " for " + who1 + ": " + list.join(", ") + " a year, VAT inclusive.";
    var spoken = "For " + who1 + ", MyMaxicare " + (fam ? "Family" : "Individual") + " is " + (list.length > 1 ? list.slice(0, -1).join(", ") + " and " + list[list.length - 1] : list[0]) + " a year.";
    if (bud || FIT_RX.test(n)) {
      var fits = plans.map(function (pi, j) { return { p: D.plans[pi], v: tot[j] }; }).filter(function (x) { return !bud || x.v <= bud; }).sort(function (a, b) { return b.p.mbl - a.p.mbl; });
      var silver = people.reduce(function (t, p) { return t + D.rates[table][p.b][3][0]; }, 0); // Silver is the lowest plan
      if (bud && !fits.length) { text += " " + (plans.length < 4 ? "That doesn't" : "None of the plans") + " fit" + (plans.length < 4 ? "" : "s") + " a " + peso(bud) + " budget; the lowest plan, Silver, is " + peso(silver) + " a year."; spoken += " That's over the " + peso(bud) + " budget; the lowest plan, Silver, is " + peso(silver) + "."; }
      else if (bud) { var f = fits[0]; text += " Within " + peso(bud) + ", the highest cover is " + f.p.n + " (MBL " + peso(f.p.mbl) + ", " + f.p.room + " room) at " + peso(f.v) + "."; spoken += " With a " + peso(bud) + " budget, " + f.p.n + " gives the most cover at " + peso(f.v) + "."; }
      else { text += " Pick by budget and the room they want: higher plans add a bigger MBL and a better room. Tell me the budget and I'll match it."; }
      text += " Karla confirms the plan with the client before anything is sent.";
    }
    return { text: text, spoken: spoken, html: html, sources: src };
  }

  /* ---------- accredited providers (Maxicare, Sep 2026 lists) ---------- */
  var PD = null, DD = null;
  // The Proposal generator's lists, with any changes from Proposal setup > Accredited providers (2026-12-03).
  function viaPG(k) { return window.Z1PG && window.Z1PG.providers ? window.Z1PG.providers().then(function (x) { return x[k]; }) : null; }
  function loadPD() { var v = viaPG("PD"); if (v) return v; return PD ? Promise.resolve(PD) : fetch("providers.json").then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { PD = j; return j; }); }
  function loadDD() { var v = viaPG("DD"); if (v) return v; return DD ? Promise.resolve(DD) : fetch("doctors.json").then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { DD = j; return j; }); }
  var KIND = { H: "hospital", C: "clinic", D: "dental clinic", P: "Maxicare Primary Care Clinic" }, KINDS = { H: "hospitals", C: "clinics", D: "dental clinics", P: "Maxicare Primary Care Clinics (PCCs)" };
  var SPEC = [[/\b(ob|obgyn|ob gyn|gyne\w*|obstetric\w*|pregnan\w*)\b/, "OBSTETRICS"], [/\b(pedia\w*|child doctor|kids doctor)\b/, "PEDIATRICS"], [/\b(internist|internal medicine)\b/, "INTERNAL MEDICINE"],
    [/\b(eent|ent|ear|nose|throat|otolaryng\w*)\b/, "E.E.N.T.|OTOLARYNGOLOGY"], [/\b(eye|ophthalm\w*|optha\w*)\b/, "OPHTHALMOLOGY"], [/\b(derma\w*|skin)\b/, "DERMATOLOGY"], [/\b(psych\w*)\b/, "PSYCHIATRY"],
    [/\b(rehab\w*|physical therap\w*|physiatr\w*)\b/, "PHYSICAL MEDICINE"], [/\b(uro\w*)\b/, "UROLOGY"], [/\b(ortho\w*|bone)\b/, "ORTHOPEDIC"], [/\b(neurosurg\w*)\b/, "NEUROSURGERY"],
    [/\b(surgeon|surgery)\b/, "GENERAL SURGERY"], [/\b(family medicine|family doctor)\b/, "FAMILY MEDICINE"], [/\b(general medicine|gp|general practitioner)\b/, "GENERAL MEDICINE"], [/\b(radiolog\w*)\b/, "RADIOLOGY"],
    [/\b(dentist\w*)\b/, "DENTISTRY"], [/\b(anesthes\w*)\b/, "ANESTHESIOLOGY"], [/\b(emergency doctor|emergency medicine)\b/, "EMERGENCY MEDICINE"]];
  function place(q, P) {
    var n = " " + norm(q).replace(/\bqc\b/, "quezon city").replace(/\bbgc\b/, "taguig city").replace(/\bmetro manila\b/, "ncr") + " ", best = null;
    var seen = {};
    P.f.forEach(function (f) {
      [[f[4], "city"], [f[3], "prov"]].forEach(function (x) {
        if (!x[0] || seen[x[1] + x[0]]) return; seen[x[1] + x[0]] = 1;
        var full = norm(x[0]), short = full.replace(/ city$/, "").replace(/^city of /, "");
        [full, short].forEach(function (k) { if (k.length > 2 && n.indexOf(" " + k + " ") > -1 && (!best || k.length > best.k.length || (k.length === best.k.length && x[1] === "city"))) best = { k: k, type: x[1], v: x[0] }; });
      });
    });
    if (!best && / ncr /.test(n)) best = { type: "region", v: "NCR", k: "ncr" };
    return best;
  }
  function at(f, pl, P) { return !pl || (pl.type === "city" ? f[4] === pl.v : pl.type === "prov" ? f[3] === pl.v : P.regions[f[2]] === pl.v); }
  function title(s) { return String(s).toLowerCase().replace(/(^|[\s(\-\/.])([a-zñ])/g, function (m0, a, c) { return a + c.toUpperCase(); }).replace(/\b(Ncr|Pcc|Ob|Ent|Eent|Qc|Bgc)\b/g, function (x) { return x.toUpperCase(); }); }
  function providerAnswer(q) {
    var n = norm(q), src = [{ title: "Maxicare accredited providers", h: "Lists as of Sep 2026", src: "Built in" }];
    return loadPD().then(function (P) {
      var pl = place(q, P), open = function (f) { return !/temporarily closed|permanently closed/i.test(f[0]); };
      var spec = SPEC.filter(function (s) { return s[0].test(n); })[0], doc = spec || /\b(doctors?|physicians?|specialists?)\b/.test(n);
      // "Is <name> accredited?"
      var named = /\b(is|are)\b.*\b(accredited|affiliated|covered|partner)\b|\baccredited ba\b/.test(n) && !doc;
      if (named) {
        var qt = toks(q).filter(function (w) { return !/^(accredit|affiliat|cover|partner|maxicare|hospital|clinic|medical|center|centre)/.test(w); });
        if (qt.length) {
          var hits = P.f.filter(function (f) { var ft = toks(f[0]); return qt.filter(function (w) { return ft.indexOf(w) > -1; }).length >= Math.min(2, qt.length); }).filter(function (f) { return at(f, pl, P); }).slice(0, 8);
          if (hits.length) {
            var f0 = hits[0];
            return { text: "Yes. " + title(f0[0]) + " (" + KIND[f0[1]] + ", " + title(f0[4] || f0[3]) + ") is on Maxicare's accredited list as of Sep 2026" + (hits.length === 2 ? ". There's also one similar name below." : hits.length > 2 ? ". There are " + (hits.length - 1) + " similar names below." : "."),
              spoken: "Yes, " + title(f0[0]) + " is on Maxicare's accredited list.", html: provList(hits), sources: src };
          }
          return { text: "I can't find that name on Maxicare's Sep 2026 accredited list" + (pl ? " in " + title(pl.v) : "") + ". Check the spelling, or ask Maxicare to confirm.", html: "", sources: src };
        }
      }
      if (doc) {
        return loadDD().then(function (Dd) {
          var fac = {}; P.f.forEach(function (f, i) { if (open(f) && at(f, pl, P)) fac[i] = 1; });
          var sp = spec ? Dd.specs.map(function (s, i) { return new RegExp(spec[1]).test(s) ? i : -1; }).filter(function (i) { return i > -1; }) : null;
          var list = Dd.d.filter(function (d) { return (!sp || sp.indexOf(d[1]) > -1) && d[3].some(function (i) { return fac[i]; }); });
          var what = spec ? String(Dd.specs[sp[0]] || "specialist").toLowerCase().replace("e.e.n.t.", "EENT").replace(/ & /, " and ") + " doctors" : "doctors";
          if (!pl) return { text: "Maxicare has " + list.length.toLocaleString("en-US") + " accredited " + what + " nationwide. Tell me the city, like “" + (spec ? "pediatricians" : "doctors") + " in Makati”.", html: "", sources: src };
          var rows = list.slice(0, 12).map(function (d) { var fi = d[3].filter(function (i) { return fac[i]; })[0]; return "<li><b>" + h(title(d[0])) + '</b> <span class="muted small">' + h(title(Dd.specs[d[1]] || "")) + (d[2] ? ", " + h(title(d[2])) : "") + " · " + h(title(P.f[fi][0])) + "</span></li>"; });
          return { text: list.length ? list.length + " accredited " + what + " practise at Maxicare-accredited facilities in " + title(pl.v) + ". Here are the first " + Math.min(12, list.length) + "." : "I don't see accredited " + what + " in " + title(pl.v) + " on the Sep 2026 list. Try a nearby city.",
            spoken: list.length ? "There are " + list.length + " accredited " + what + " in " + title(pl.v) + ". I've put the first few on your screen." : "",
            html: rows.length ? '<ul class="z1kb-list">' + rows.join("") + "</ul>" : "", sources: src };
        });
      }
      var kinds = []; if (/\b(hospitals?)\b/.test(n)) kinds.push("H"); if (/\b(pcc|pccs|primary care)\b/.test(n)) kinds.push("P"); if (/\b(dental|dentists?)\b/.test(n)) kinds.push("D"); if (/\b(clinics?)\b/.test(n) && kinds.indexOf("P") < 0 && kinds.indexOf("D") < 0) kinds.push("C");
      if (!kinds.length) kinds = ["H", "C"];
      var found = P.f.filter(function (f) { return kinds.indexOf(f[1]) > -1 && open(f) && at(f, pl, P); });
      var what2 = kinds.map(function (k) { return KINDS[k]; }).join(" and ");
      if (!pl) {
        var cnt = kinds.map(function (k) { return P.f.filter(function (f) { return f[1] === k && open(f); }).length.toLocaleString("en-US") + " " + KINDS[k]; }).join(", ");
        return { text: "Maxicare's Sep 2026 list has " + cnt + " nationwide. Tell me the city or province, like “accredited hospitals in Makati”.", html: "", sources: src };
      }
      return { text: found.length ? found.length + " accredited " + what2 + " in " + title(pl.v) + (found.length > 15 ? ". Here are the first 15." : ".") : "I don't see accredited " + what2 + " in " + title(pl.v) + " on the Sep 2026 list. Try the province or a nearby city.",
        spoken: found.length ? "There are " + found.length + " accredited " + what2 + " in " + title(pl.v) + ", including " + found.slice(0, 2).map(function (f) { return title(f[0]); }).join(" and ") + "." : "",
        html: found.length ? provList(found.slice(0, 15)) : "", sources: src };
    }, function () { return { text: "The accredited provider list didn't load. Reload the page and ask again.", html: "", sources: [] }; });
  }
  function provList(fs) { return '<ul class="z1kb-list">' + fs.map(function (f) { return "<li><b>" + h(title(f[0])) + '</b> <span class="muted small">' + h(KIND[f[1]]) + " · " + h(title([f[4], f[3]].filter(Boolean).join(", "))) + "</span></li>"; }).join("") + "</ul>"; }

  /* ---------- everything else: best passages, then the AI (any provider) or the passages themselves ---------- */
  function hasContent(id) { return !!BUILT[id] || A.rows.some(function (r) { return r.ins === id; }); }
  function srcHtml(hits) {
    return '<ol class="z1kb-src">' + hits.map(function (x) { return "<li><b>" + h(x.p.title) + "</b>" + (x.p.h ? " · " + h(title(x.p.h)) : "") + ' <span class="muted small">(' + h(insName(x.p.ins)) + ", " + h(x.p.src) + ")</span></li>"; }).join("") + "</ol>";
  }
  function excerpt(t, q) {
    var s = String(t).replace(/\s*\|\s*/g, " · ").replace(/\s+/g, " ").trim(), qt = toks(q), best = 0, bi = 0, words = s.split(" ");
    for (var i = 0; i < words.length; i++) { var w = stem(norm(words[i])); if (qt.indexOf(w) > -1) { var c = 0; for (var j = i; j < Math.min(words.length, i + 40); j++) if (qt.indexOf(stem(norm(words[j]))) > -1) c++; if (c > best) { best = c; bi = i; } } }
    var from = Math.max(0, bi - 12), out = words.slice(from, from + 70).join(" ");
    return (from ? "… " : "") + out + (from + 70 < words.length ? " …" : "");
  }
  function lookup(q, ai, hist) {
    var ins = mentioned(q), ids = ins.length ? ins.slice() : insurers().map(function (i) { return i.id; }).filter(hasContent);
    var empty = ins.filter(function (id) { return !hasContent(id); });
    if (ids.indexOf(GENERAL) < 0) ids.push(GENERAL);
    return passages(ids.filter(hasContent)).then(function (all) {
      var hits = search(q, all, 6);
      var gap = empty.length ? "I don't have " + empty.map(insName).join(" or ") + "'s files yet. Add them in Settings > Knowledge base. " : "";
      if (!hits.length) return { text: gap + "I couldn't find that in the knowledge base. If it's in an insurer's file, add the file in Settings > Knowledge base and ask me again.", html: "", sources: [], gap: true };
      if (!ai) {
        var top = hits.slice(0, 3);
        return { text: gap + "Here's what the knowledge base says" + (top[0] ? ", from " + top[0].p.title : "") + ":", spoken: gap + "Here's what I found in the " + top[0].p.title + ". It's on your screen.",
          html: top.map(function (x, i) { return '<blockquote class="z1kb-q"><small class="muted">[' + (i + 1) + "] " + h(x.p.title) + (x.p.h ? " · " + h(title(x.p.h)) : "") + "</small><br>" + h(excerpt(x.p.t, q)) + "</blockquote>"; }).join(""), sources: top.map(function (x) { return x.p; }), hits: top };
      }
      var ctx = hits.map(function (x, i) { return "[" + (i + 1) + "] " + insName(x.p.ins) + " · " + x.p.title + (x.p.h ? " · " + x.p.h : "") + "\n" + String(x.p.t).slice(0, 1400); }).join("\n\n");
      var prompt = "You are Kara, Chief of Staff at Ask Karla, a Philippine HMO and insurance agency (Karla is the licensed agent and approves anything client-facing). Answer a teammate's question about an insurer's products, " +
        "providers, requirements or process, using ONLY the numbered passages from the insurer knowledge base below. If the passages don't answer it, say plainly that the knowledge base doesn't have it and name the document to add. " +
        "Never invent prices, benefits, limits, providers or rules. Quote amounts exactly as written. Talk like a helpful colleague: 1-4 short sentences, plain text, no markdown, no lists." +
        (empty.length ? " Note: there are no files yet for " + empty.map(insName).join(", ") + "; say so." : "") + "\n\n" +
        (hist && hist.length > 1 ? "Conversation so far (latest last):\n" + hist.slice(-6, -1).map(function (x) { return (x.w === "user" ? "Teammate" : "Kara") + ": " + x.t; }).join("\n") + "\n\n" : "") +
        "Passages:\n" + ctx + "\n\nQuestion: " + String(q).slice(0, 600) + "\n\n" +
        'Answer with JSON only: {"reply": string (cite passages like [1]), "spoken": string (the same answer to say out loud, no brackets), "used": [passage numbers you used]}';
      return ai.json(prompt, { modelTier: "default" }).then(function (v) {
        if (window.Z1AIUse) try { window.Z1AIUse.add("aria", 1); } catch (err) { /* optional */ }
        var used = (v && Array.isArray(v.used) ? v.used : []).map(Number).filter(function (i) { return i >= 1 && i <= hits.length; });
        var shown = (used.length ? used.map(function (i) { return hits[i - 1]; }) : hits.slice(0, 3));
        return { text: String(v && v.reply || "").replace(/\s+/g, " ").trim().slice(0, 900) || "I couldn't put that together. Here are the passages I found.", spoken: String(v && v.spoken || "").replace(/\s+/g, " ").trim().slice(0, 600),
          html: srcHtml(shown), sources: shown.map(function (x) { return x.p; }), hits: hits };
      }, function () {
        var top = hits.slice(0, 3);
        return { text: gap + "The AI didn't answer, so here's what the knowledge base says:", html: top.map(function (x, i) { return '<blockquote class="z1kb-q"><small class="muted">[' + (i + 1) + "] " + h(x.p.title) + "</small><br>" + h(excerpt(x.p.t, q)) + "</blockquote>"; }).join(""), sources: top.map(function (x) { return x.p; }) };
      });
    });
  }
  // Ask Kara's entry point: returns a Promise of {text, spoken?, html (safe HTML), sources}.
  function answer(q, ai, hist) {
    var n = norm(q), ins = mentioned(q), maxiOnly = !ins.length || (ins.length === 1 && ins[0] === "maxicare");
    var r = null;
    if (maxiOnly && (RATE_RX.test(n) || FIT_RX.test(n)) && !/\b(sme|corporate|group|prepaid|rider|riders|dental rider|critical illness|commission)\b/.test(n)) r = rateAnswer(q);
    if (r) return Promise.resolve(r);
    if (maxiOnly && PROV_RX.test(n) && !/\b(benefits?|cover|coverage|covered|limit|loa|reimburs\w*)\b/.test(n)) return providerAnswer(q);
    return lookup(q, ai, hist);
  }

  /* ---------- Settings > Knowledge base ---------- */
  (function () {
    var g = NAV.filter(function (x) { return x[0] === "Settings"; })[0];
    if (!g || g[1].some(function (it) { return it[0] === "kb"; })) return;
    var at2 = g[1].length; g[1].forEach(function (it, i) { if (it[0] === "companies") at2 = i + 1; });
    g[1].splice(at2, 0, ["kb", "Knowledge base"]);
  })();
  function rowsFor(id) { return A.rows.filter(function (r) { return r.ins === id; }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }); }
  function cover(id) {
    var c = {}; Object.keys(BUILT_COVER[id] || {}).forEach(function (k) { c[k] = { built: 1, n: 0 }; });
    rowsFor(id).forEach(function (r) { c[r.cat] = c[r.cat] || { built: 0, n: 0 }; c[r.cat].n++; });
    return c;
  }
  function score(id) { var c = cover(id); return CATS.filter(function (x) { return c[x.id]; }).length; }
  function builtDocs(id) {
    var p = A.built[id]; if (!p || !p.then) return null;
    if (!A.builtList) A.builtList = {};
    if (!A.builtList[id]) { A.builtList[id] = "loading"; p.then(function (kb) { A.builtList[id] = kb ? kb.docs.map(function (d) { return { title: d.title, cat: d.cat, src: d.src, n: d.chunks.length }; }) : []; rer(); }); }
    return A.builtList[id] === "loading" ? null : A.builtList[id];
  }
  var EXAMPLES = ["Maxicare rates for a 35 year old", "Best Maxicare plan for a family aged 38, 36 and 5 with a 60k budget", "Accredited hospitals in Makati", "Pediatricians in Quezon City", "Is St. Luke's Medical Center accredited?",
    "What documents does a married principal need for MyMaxicare Family?", "Does MyMaxicare cover pre-existing conditions?", "What does Medicard need for a corporate application?"];
  VIEWS.kb = function () {
    var list = insurers(); if (!list.some(function (i) { return i.id === A.ins; })) A.ins = list[0].id;
    loadBuilt(A.ins); loadBuilt(GENERAL);
    var cur = list.filter(function (i) { return i.id === A.ins; })[0], c = cover(A.ins), rows = rowsFor(A.ins), bd = BUILT[A.ins] ? builtDocs(A.ins) : [];
    var head = '<div class="ph"><div><h2>Knowledge base</h2><p>What Kara knows about each insurer. Ask Kara answers plan, rate, provider and requirement questions from these files, and says so when something isn\'t here.</p></div></div>';
    var tabs = '<div class="z1kb-tabs" role="tablist">' + list.map(function (i) { var s = score(i.id); return '<button class="chip" role="tab" data-zkb="ins" data-v="' + h(i.id) + '" aria-pressed="' + (i.id === A.ins) + '">' + h(i.n) + ' <small class="muted">' + s + "/" + CATS.length + "</small></button>"; }).join("") + "</div>";
    var ask = '<div class="card pad stack"><h3>Try a question</h3><form data-zkb="askf" class="z1kb-ask"><input class="inp" id="z1kbQ" placeholder="e.g. Maxicare rates for a 35 year old" value="' + h(A.q) + '" maxlength="300" aria-label="Ask the knowledge base"><button class="btn pri" type="submit"' + (A.busy ? " disabled" : "") + ">" + (A.busy ? "Looking…" : "Ask") + "</button></form>" +
      '<div class="z1k-ex">' + EXAMPLES.slice(0, 5).map(function (x) { return '<button class="chip" type="button" data-zkb="ex">' + h(x) + "</button>"; }).join("") + "</div>" +
      (A.res ? '<div class="z1kb-res"><p>' + h(A.res.text) + "</p>" + (A.res.html || "") + (A.res.sources && A.res.sources.length && !/z1kb-src/.test(A.res.html || "") && !/z1kb-q/.test(A.res.html || "") ? '<p class="small muted">Source: ' + A.res.sources.map(function (s) { return h(s.title) + (s.h ? " (" + h(s.h) + ")" : ""); }).join("; ") + "</p>" : "") + "</div>" : "") +
      '<p class="small muted">Same answers as Ask Kara. With an AI connected (Settings &gt; AI brain) she explains in her own words from these files; without one she shows the passages.</p></div>';
    var cov = '<div class="card pad stack"><h3>' + h(cur.n) + ": what Kara knows</h3><div class=\"z1kb-cov\">" + CATS.map(function (x) {
      var v = c[x.id], ok = !!v;
      return '<div class="z1kb-cat' + (ok ? " ok" : "") + '"><span class="z1kb-dot" aria-hidden="true">' + (ok ? "✓" : "") + "</span><div><b>" + h(x.n) + '</b><div class="small ' + (ok ? "muted" : "") + '">' +
        (ok ? (v.built ? "Built in" + (v.n ? " + " + v.n + " added" : "") : v.n + " added") : "Missing. Get: " + h(x.get)) + "</div></div></div>";
    }).join("") + "</div></div>";
    var docs = (bd === null ? '<p class="small muted">Loading the built-in files…</p>' : "") + ((bd || []).length || rows.length ? '<div class="tblwrap"><table class="t" style="min-width:640px"><tr><th>Document</th><th>Topic</th><th>Added</th><th>Passages</th><th></th></tr>' +
      (bd || []).map(function (d) { return "<tr><td><b>" + h(d.title) + '</b><div class="muted small">' + h(d.src) + "</div></td><td>" + h(d.cat) + '</td><td><span class="s s-info">Built in</span></td><td class="num">' + d.n + "</td><td></td></tr>"; }).join("") +
      rows.map(function (r) {
        var mine = isAdmin() || (r.byEmail && r.byEmail === meEmail());
        return "<tr><td><b>" + h(r.name) + "</b>" + (r.kind === "note" ? '<div class="muted small">Note: ' + h(String(r.text || "").slice(0, 140)) + (String(r.text || "").length > 140 ? "…" : "") + "</div>" : !r.chunks ? '<div class="small" style="color:var(--bad)">No readable text: Kara can\'t read this one. Add a text PDF, Word or Excel copy.</div>' : "") +
          "</td><td>" + h(catName(r.cat)) + '</td><td class="small">' + h((r.by || "") + (r.at ? ", " + new Date(r.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "")) + '</td><td class="num">' + (r.chunks || 0) + '</td><td style="white-space:nowrap;text-align:right">' +
          (r.file && window.Z1Files && window.Z1Files.view ? '<button class="btn sm" data-zkb="view" data-v="' + h(r.file) + '">View</button> ' : "") + (mine ? '<button class="btn sm danger" data-zkb="del" data-v="' + h(r.id) + '">Remove</button>' : "") + "</td></tr>";
      }).join("") + "</table></div>" : (bd === null ? "" : '<div class="empty">No files for ' + h(cur.n) + " yet. Add the first ones below; the checklist above says what to gather.</div>"));
    var can = canStore();
    var add = '<div class="card pad stack"><h3>Add to ' + h(cur.n) + "'s knowledge base</h3>" +
      (can ? '<div class="z1kb-add"><label class="fld">Topic <select class="inp" id="z1kbCat">' + CATS.map(function (x) { return '<option value="' + x.id + '"' + (!c[x.id] && !A.catPicked ? (A.catPicked = x.id, " selected") : x.id === A.catPicked ? " selected" : "") + ">" + h(x.n) + "</option>"; }).join("") + "</select></label>" +
        '<div class="actions" style="align-self:end"><button class="btn pri" type="button" data-zkb="pick">Upload files</button><button class="btn" type="button" data-zkb="note">Write a note</button><input type="file" id="z1kbPick" multiple hidden accept=".pdf,.docx,.pptx,.xlsx,.xls,.csv,.txt,.md"></div></div>' +
        (A.noteOpen ? '<form class="z1kb-note" data-zkb="notef"><input class="inp" id="z1kbNt" placeholder="Title, e.g. Medicard turnaround times" maxlength="120"><textarea class="inp" id="z1kbNx" rows="5" maxlength="8000" placeholder="e.g. Corporate quotes: reply in 2 business days. Submit applications to … Cut-off every 15th."></textarea><div class="actions"><button class="btn pri" type="submit">Save note</button><button class="btn" type="button" data-zkb="notex">Cancel</button></div></form>' : "") +
        (A.jobs.length ? '<div class="stack">' + A.jobs.map(function (j) { return '<div class="small"' + (j.bad ? ' style="color:var(--bad)"' : "") + "><b>" + h(j.name) + "</b>: " + h(j.state) + "</div>"; }).join("") + "</div>" : "") +
        '<p class="small muted">PDF (with text, not scans), Word, PowerPoint, Excel, CSV or text, up to 15 MB each. The file also goes to Settings &gt; Files &gt; Knowledge base. ' +
        "<b>Product, provider and process files only.</b> Don't add client applications, IDs, member lists or medical records; those stay with the insurer.</p>"
        : '<p class="small muted">Adding files works on the live app after you sign in. Everyone can still ask Kara about what\'s here.</p>') + "</div>";
    if (A.err) add += '<p class="err small" role="alert">' + h(A.err) + "</p>";
    return head + tabs + '<div class="z1kb-grid">' + cov + ask + "</div>" + '<div class="card pad stack"><h3>' + h(cur.n) + "'s documents</h3>" + docs + "</div>" + add;
  };
  function runAsk(q) {
    q = String(q || "").trim(); if (!q || A.busy) return; A.q = q; A.busy = true; A.res = null; rer();
    var cl = window.claude, aiP = cl && cl.use ? cl.use("sample").catch(function () { return null; }) : Promise.resolve(null);
    aiP.then(function (ai) { return answer(q, ai, []); }).then(function (r) { A.busy = false; A.res = r; rer(); }, function () { A.busy = false; A.res = { text: "That didn't work. Try again.", html: "" }; rer(); });
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("[data-zkb]"); if (!b || S.view !== "kb") return;
    var k = b.getAttribute("data-zkb"), v = b.getAttribute("data-v");
    if (k === "ins") { A.ins = v; A.res = null; A.catPicked = null; A.noteOpen = false; rer(); }
    else if (k === "ex") { runAsk(b.textContent); }
    else if (k === "pick") { var p = document.getElementById("z1kbPick"); if (p) p.click(); }
    else if (k === "note") { A.noteOpen = true; rer(); var t = document.getElementById("z1kbNt"); if (t) t.focus(); }
    else if (k === "notex") { A.noteOpen = false; rer(); }
    else if (k === "view") { window.Z1Files.view(v); }
    else if (k === "del") { removeRow(v); }
  });
  document.addEventListener("change", function (ev) {
    var t = ev.target; if (!t || S.view !== "kb") return;
    if (t.id === "z1kbCat") A.catPicked = t.value;
    if (t.id === "z1kbPick" && t.files && t.files.length) { var cat = (document.getElementById("z1kbCat") || {}).value || "plans"; addFiles(t.files, A.ins, cat); t.value = ""; }
  });
  document.addEventListener("submit", function (ev) {
    var f = ev.target; if (!f || !f.getAttribute || S.view !== "kb") return;
    var k = f.getAttribute("data-zkb"); if (!k) return; ev.preventDefault();
    if (k === "askf") runAsk((document.getElementById("z1kbQ") || {}).value);
    if (k === "notef") addNote(A.ins, (document.getElementById("z1kbCat") || {}).value || "contact", (document.getElementById("z1kbNt") || {}).value, (document.getElementById("z1kbNx") || {}).value);
  });

  var css = document.createElement("style");
  css.textContent = ".z1kb-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.z1kb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;margin-bottom:12px;align-items:start}" +
    ".z1kb-cov{display:grid;gap:8px}.z1kb-cat{display:flex;gap:10px;align-items:flex-start}.z1kb-dot{flex:none;width:20px;height:20px;border-radius:50%;border:2px solid var(--line,#ccd);display:grid;place-items:center;font-size:12px;font-weight:700}" +
    ".z1kb-cat.ok .z1kb-dot{background:var(--ok,#2F7D5B);border-color:var(--ok,#2F7D5B);color:#fff}.z1kb-ask{display:flex;gap:8px}.z1kb-ask .inp{flex:1;min-width:0}" +
    ".z1kb-res{border-top:1px solid var(--line,#e3e6ee);padding-top:10px;display:grid;gap:8px}.z1kb-t td,.z1kb-t th{vertical-align:top}.z1kb-list{margin:0;padding-left:18px;display:grid;gap:3px;font-size:13px}" +
    ".z1kb-src{margin:0;padding-left:20px;font-size:12px;display:grid;gap:2px}.z1kb-q{margin:0;padding:8px 10px;border-left:3px solid var(--brand,#2B579A);background:var(--sunken,#f4f6fa);border-radius:6px;font-size:13px;white-space:normal}" +
    ".z1kb-add{display:flex;flex-wrap:wrap;gap:10px;align-items:end}.z1kb-add .fld{min-width:240px}.z1kb-note{display:grid;gap:8px;background:var(--sunken,#f4f6fa);border-radius:10px;padding:12px}" +
    "@media (max-width:600px){.z1kb-grid{grid-template-columns:1fr}.z1kb-ask{flex-wrap:wrap}}";
  document.head.appendChild(css);

  window.Z1KB = { wants: wants, answer: answer, extract: extract, insurers: insurers, cats: CATS, search: function (q) { return passages(insurers().map(function (i) { return i.id; }).concat([GENERAL]).filter(hasContent)).then(function (all) { return search(q, all, 6); }); } };
  if (S.view === "kb") render(); else if (typeof renderNav === "function") try { renderNav(); } catch (err) { /* optional */ }
})();
