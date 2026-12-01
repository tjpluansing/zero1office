/* zero1office add-on: small work lists (Paolo, 2026-11-27: "Small lists in the app" for the last agents).
   Each list is a simple table Karla or the assistant fills in, like Renewals. Only names, counts and dates
   are kept, never member details. The agents that work each list live in agentlive.js.
   Enrollments (Gia), LOA requests (Rina), Referral partners (Carlo), Applicants (Leo), Market notes (Rex).
   Saved in S.data.lists[key].
   Applicants also keep a resume (Paolo, 2026-11-27: "Add upload resume under applicants"): the file goes to
   Files > Resumes through window.Z1Files, and the row keeps only {id, name} of that file.
   Applicants follow a hiring process (Paolo, 2026-12-01: "There should be status of application"):
   Applied, Screening, Interview, Assessment, Reference check, Job offer, Pre-employment, Hired, or closed as
   Not a fit, Withdrew, Declined the offer or Kept on file. Each row keeps r.hist [{st, d}] (the date each
   status was set), r.docs {key: date} (pre-employment papers ticked, never the ID numbers), r.ivd (interview
   date), r.start (start date) and a short r.note. Old "New" rows read as "Applied". */
(function () {
  if (typeof VIEWS !== "object" || !VIEWS || typeof NAV === "undefined" || window.Z1Lists) return;
  if (!S.data.lists || typeof S.data.lists !== "object") S.data.lists = {};

  function pad(n) { return String(n).padStart(2, "0"); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function nice(d) { return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? MON[+d.slice(5, 7) - 1] + " " + (+d.slice(8, 10)) + ", " + d.slice(0, 4) : ""; }
  function insurers() {
    var n = (S.data.companies || []).map(function (c) { return c.n; });
    ["Maxicare", "Medicard", "Intellicare", "IMS", "KHL", "FWD"].forEach(function (x) { if (n.indexOf(x) < 0) n.push(x); });
    return n;
  }
  function who(id, fb) { return typeof nn === "function" ? nn(id) : fb; }

  /* ---------- hiring process (applicants) ---------- */
  var HIRE = {
    /* [status, what to do now, Leo's task verb] */
    steps: [
      ["Applied", "Read the resume and reply within 2 days.", "Read the resume of"],
      ["Screening", "Short phone call: availability, expected pay, work setup and start date.", "Phone-screen"],
      ["Interview", "Interview with Karla. Set the interview date below.", "Set up and hold the interview with"],
      ["Assessment", "Short practical test, e.g. draft a follow-up email to an insurer and fix a messy schedule. For sales roles, a mock client call.", "Give the practical test to"],
      ["Reference check", "Call 2 references, the previous supervisor if possible.", "Check the references of"],
      ["Job offer", "Karla approves, then send the offer in writing: pay, start date, probation (up to 6 months), hours and benefits.", "Send the job offer to"],
      ["Pre-employment", "Collect the papers below and sign the contract and confidentiality agreement before day 1.", "Collect the pre-employment papers of"],
      ["Hired", "Set the start date. Report the new hire to SSS, PhilHealth and Pag-IBIG within 30 days (HR > Onboard).", ""],
    ],
    closed: ["Not a fit", "Withdrew", "Declined the offer", "Kept on file"],
    sales: ["Financial advisor", "Licensed agent", "Sub-agent"],
    /* pre-employment papers: [key, label, hint] */
    staff: [
      ["tin", "TIN", "Or BIR Form 1902 if this is their first job."], ["sss", "SSS number", ""], ["ph", "PhilHealth number (PIN)", ""], ["hdmf", "Pag-IBIG MID number", ""],
      ["f2316", "BIR Form 2316 from their last employer this year", "Skip if they had no job this year."], ["nbi", "NBI clearance", ""], ["ids", "Two valid government IDs", ""],
      ["psa", "PSA birth certificate", ""], ["school", "Diploma or transcript", ""], ["med", "Medical certificate", "Pre-employment check-up."],
      ["bank", "Payroll bank account", ""], ["emer", "Emergency contact", ""], ["sign", "Signed contract and confidentiality agreement", "Probation standards written in the contract."],
    ],
    agent: [
      ["ic", "Insurance Commission agent license", "Or proof they passed the agent's qualifying exam and filed for the license."], ["tin", "TIN", ""], ["nbi", "NBI clearance", ""],
      ["ids", "Two valid government IDs", ""], ["accr", "Insurer accreditation forms (e.g. Maxicare)", ""], ["bank", "Bank account for commissions", ""],
      ["sign", "Signed agent agreement and confidentiality agreement", ""],
    ],
  };
  var STEP_NAMES = HIRE.steps.map(function (x) { return x[0]; });
  function hStep(r) { return STEP_NAMES.indexOf(r.st); }
  function hClosed(r) { return HIRE.closed.indexOf(r.st) >= 0; }
  function hDocs(r) { return HIRE.sales.indexOf(r.role) >= 0 ? HIRE.agent : HIRE.staff; }
  function hDocsDone(r) { var d = r.docs || {}; return hDocs(r).filter(function (x) { return d[x[0]]; }).length; }
  function hSince(r) { var h = r.hist && r.hist.length ? r.hist[r.hist.length - 1].d : r.date || r.at; return h || ""; }
  function hDays(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? Math.max(0, Math.round((new Date(today() + "T00:00:00") - new Date(d + "T00:00:00")) / 864e5)) : 0; }
  function hNext(r) { var i = hStep(r); return i >= 0 ? HIRE.steps[i][1] : ""; }
  function hFix(r) {
    if (r.st === "New" || !r.st) r.st = "Applied";
    if (!Array.isArray(r.hist)) r.hist = [{ st: r.st, d: r.date || r.at || today() }];
    if (!r.docs || typeof r.docs !== "object") r.docs = {};
  }
  function hSet(r, st) {
    if (!st || r.st === st) return false;
    r.st = st; if (!Array.isArray(r.hist)) r.hist = []; r.hist.push({ st: st, d: today() }); return true;
  }

  /* f: [key, label, type, options|placeholder, required]. type: text, num, date, sel, ins (insurer select). */
  var CFG = [
    { key: "enrollments", nav: "Numbers", after: "renewals", label: "Enrollments", agent: "gia", agentName: "Gia", one: "enrollment",
      intro: "Member additions and removals to send to each insurer. Keep counts only.",
      works: "follows up anything not done",
      f: [["acct", "Client account", "text", "e.g. Northpoint Logistics", 1], ["ins", "Insurer", "ins"], ["chg", "Change", "sel", ["Additions", "Removals", "Additions and removals"]],
        ["heads", "Number of members", "num", "e.g. 6"], ["date", "Date sent to insurer", "date"], ["st", "Status", "sel", ["To send", "Sent, waiting", "Done"]]],
      done: function (r) { return r.st === "Done"; } },
    { key: "loa", nav: "Numbers", after: "enrollments", label: "LOA requests", agent: "rina", agentName: "Rina", one: "LOA request",
      intro: "Letters of Authorization members asked for. Use the account and the procedure only, no member names.",
      works: "chases each open request",
      f: [["acct", "Client account", "text", "e.g. Northpoint Logistics", 1], ["ins", "Insurer", "ins"], ["what", "Procedure and hospital", "text", "e.g. MRI at St. Luke's BGC", 1],
        ["date", "Date asked", "date"], ["st", "Status", "sel", ["Open", "Sent to insurer", "Approved", "Denied"]]],
      done: function (r) { return r.st === "Approved" || r.st === "Denied"; } },
    { key: "partners", nav: "Numbers", after: "loa", label: "Referral partners", agent: "carlo", agentName: "Carlo", one: "partner",
      intro: "Referral partners and sub-agents, the leads they send and when they last got a statement.",
      works: "sends each partner a monthly statement",
      f: [["name", "Partner name", "text", "e.g. Juan Dela Cruz", 1], ["type", "Type", "sel", ["Referral partner", "Sub-agent"]], ["leads", "Leads this month", "num", "e.g. 3"],
        ["date", "Last statement sent", "date"], ["st", "Status", "sel", ["Active", "Paused"]]],
      done: function (r) { return r.st === "Paused"; } },
    { key: "applicants", nav: "Team", after: "agents", label: "Applicants", agent: "leo", agentName: "Leo", one: "applicant",
      intro: "People who applied to work with Ask Karla, staff or sales, and where each one is in the hiring process.", files: "Resumes", pipe: 1,
      works: "screens and follows up each open applicant",
      f: [["name", "Applicant name", "text", "e.g. Maria Santos", 1], ["role", "Role", "sel", ["Secretary", "Financial advisor", "Licensed agent", "Sub-agent"]],
        ["contact", "Email or mobile", "text", "e.g. 0917 123 4567"], ["date", "Applied on", "date"],
        ["st", "Status", "sel", STEP_NAMES.concat(HIRE.closed)]],
      done: function (r) { return r.st === "Hired" || HIRE.closed.indexOf(r.st) >= 0; } },
    { key: "market", nav: "Numbers", after: "partners", label: "Market notes", agent: "rex", agentName: "Rex", one: "market note",
      intro: "New plans, price changes, IC circulars and questions clients keep asking.",
      works: "looks into each open note",
      f: [["what", "What to look into", "text", "e.g. Maxicare 2027 rate changes", 1], ["src", "Insurer or source", "text", "e.g. Maxicare, IC circular"], ["date", "Date noted", "date"],
        ["st", "Status", "sel", ["Open", "Looked into"]]],
      done: function (r) { return r.st === "Looked into"; } },
  ];

  var E = { key: null, edit: null, err: "", open: null, flt: "" };
  function rows(c) {
    if (!Array.isArray(S.data.lists[c.key])) S.data.lists[c.key] = [];
    if (c.pipe) S.data.lists[c.key].forEach(hFix);
    return S.data.lists[c.key];
  }
  function byKey(k) { return CFG.filter(function (c) { return c.key === k; })[0]; }

  CFG.forEach(function (c) {
    var g = NAV.filter(function (x) { return x[0] === c.nav; })[0];
    if (!g || g[1].some(function (it) { return it[0] === c.key; })) return;
    var at = g[1].length; g[1].forEach(function (it, i) { if (it[0] === c.after) at = i + 1; });
    g[1].splice(at, 0, [c.key, c.label]);
  });

  function cell(c, r, f) {
    var v = r[f[0]];
    if (c.pipe && f[0] === "st") return pipeCell(r);
    if (f[2] === "date") return esc(nice(v));
    return esc(v == null ? "" : String(v));
  }
  function input(f, r) {
    var id = "zl-" + f[0], v = r ? r[f[0]] : "";
    if (f[2] === "sel" || f[2] === "ins") {
      var opts = f[2] === "ins" ? insurers() : f[3];
      return '<select class="inp" id="' + id + '">' + opts.map(function (o) { return "<option" + (v === o ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>";
    }
    return '<input class="inp" id="' + id + '"' + (f[2] === "date" ? ' type="date"' : f[2] === "num" ? ' type="number" min="0" step="1"' : ' maxlength="120"') +
      ' value="' + esc(v == null ? "" : String(v)) + '"' + (f[3] && typeof f[3] === "string" ? ' placeholder="' + esc(f[3]) + '"' : "") + ">";
  }
  /* ---------- resumes (applicants) ---------- */
  var CV_ACCEPT = ".pdf,.doc,.docx,.jpg,.jpeg,.png";
  var CV = { busy: {} };
  function filesOn() { return !!(window.Z1Files && window.Z1Files.upload && window.Z1Files.ready && window.Z1Files.ready()); }
  function cvCell(c, r) {
    if (CV.busy[r.id]) return '<span class="muted small">Uploading…</span>';
    if (r.cv && r.cv.id) return '<button class="btn sm" data-zli="cv-view" data-id="' + r.id + '" title="Open ' + esc(r.cv.name || "resume") + '">View</button> ' +
      '<button class="btn sm" data-zli="cv-pick" data-id="' + r.id + '" title="Upload a newer resume">Replace</button>';
    return '<button class="btn sm" data-zli="cv-pick" data-id="' + r.id + '">Upload</button>';
  }
  function uploadCv(c, r, file) {
    if (!file) return;
    if (!filesOn()) { toast("Uploading works when Zero1Office is opened on claude.ai by its owner or an editor."); return; }
    if (!/\.(pdf|docx?|jpe?g|png)$/i.test(file.name)) { toast("Use a PDF, Word file or photo of the resume."); return; }
    CV.busy[r.id] = true; render();
    var folder = window.Z1Files.folder ? window.Z1Files.folder(c.files, "resumes") : "";
    window.Z1Files.upload([file], { folder: folder, note: "Resume of " + String(r.name || "an applicant").slice(0, 80),
      done: function (row) {
        delete CV.busy[r.id];
        var cur = rows(c).filter(function (x) { return x.id === r.id; })[0];
        if (cur) { cur.cv = { id: row.id, name: String(row.name || file.name).slice(0, 180) }; save(); }
        render(); toast("Resume saved for " + (r.name || "the applicant") + ".");
      },
      failed: function (m) { delete CV.busy[r.id]; render(); toast("Resume not uploaded: " + m); } });
  }
  function pickCv(c, r) {
    var inp = document.createElement("input"); inp.type = "file"; inp.accept = CV_ACCEPT; inp.style.display = "none";
    inp.addEventListener("change", function () { uploadCv(c, r, inp.files && inp.files[0]); inp.remove(); });
    document.body.appendChild(inp); inp.click();
  }

  /* ---------- hiring process UI ---------- */
  function pill(r) {
    var i = hStep(r), tone = r.st === "Hired" ? "ok" : hClosed(r) ? "" : i >= 5 ? "warn" : "info";
    var st = tone ? "background:var(--" + tone + "-soft);color:var(--" + tone + ");border-color:transparent" : "";
    return '<span class="pill" style="' + st + '">' + esc(r.st) + "</span>";
  }
  function pipeCell(r) {
    var i = hStep(r), days = hDays(hSince(r));
    if (hClosed(r)) return pill(r) + '<div class="muted small">Closed ' + esc(nice(hSince(r))) + "</div>";
    if (r.st === "Hired") return pill(r) + '<div class="muted small">' + (r.start ? "Starts " + esc(nice(r.start)) : "Set the start date") + "</div>";
    var bar = '<span aria-hidden="true" style="display:inline-flex;gap:2px;vertical-align:middle;margin-left:6px">' + STEP_NAMES.map(function (n, k) {
      return '<i style="display:inline-block;width:9px;height:5px;border-radius:2px;background:' + (k <= i ? "var(--gold)" : "var(--line)") + '"></i>'; }).join("") + "</span>";
    return pill(r) + bar + '<div class="muted small">Step ' + (i + 1) + " of " + STEP_NAMES.length +
      (days ? ' · <span' + (days > 5 ? ' style="color:var(--warn);font-weight:600"' : "") + ">" + days + " day" + (days === 1 ? "" : "s") + " here</span>" : "") +
      (r.st === "Interview" && r.ivd ? " · on " + esc(nice(r.ivd)) : "") + (r.st === "Pre-employment" ? " · " + hDocsDone(r) + "/" + hDocs(r).length + " papers" : "") + "</div>";
  }
  function pipeStrip(c) {
    var all = rows(c), chips = STEP_NAMES.map(function (n) { return [n, all.filter(function (r) { return r.st === n; }).length]; });
    chips.push(["Closed", all.filter(hClosed).length]);
    var b = function (key, label, n) {
      var on = E.flt === key;
      return '<button class="btn sm' + (on ? " pri" : "") + '" data-zli="flt" data-id="' + esc(key) + '" aria-pressed="' + on + '">' + esc(label) + (n == null ? "" : ' <b>' + n + "</b>") + "</button>";
    };
    return '<div class="card pad" style="margin-bottom:12px"><div class="small muted" style="margin-bottom:6px">Hiring process · tap a step to see only those applicants</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' + b("", "All", all.length) +
      chips.map(function (x, k) { return (k && k < STEP_NAMES.length ? '<span class="muted" aria-hidden="true">›</span>' : "") + b(x[0], x[0], x[1]); }).join("") + "</div></div>";
  }
  function pipeDetail(c, r, span) {
    var i = hStep(r), when = {};
    (r.hist || []).forEach(function (h) { when[h.st] = h.d; });
    var steps = '<ol style="display:flex;flex-wrap:wrap;gap:4px 14px;list-style:none;padding:0;margin:0">' + STEP_NAMES.map(function (n, k) {
      var done = i >= 0 ? k < i : !!when[n], cur = k === i;
      return '<li class="small" style="' + (cur ? "font-weight:700;color:var(--brand)" : done ? "" : "color:var(--muted)") + '">' + (done ? "✓ " : cur ? "● " : "○ ") + esc(n) +
        (when[n] ? ' <span class="muted">' + esc(nice(when[n]).replace(/, \d{4}$/, "")) + "</span>" : "") + "</li>"; }).join("") + "</ol>";
    var next = hClosed(r) ? '<p class="small" style="margin:0"><b>Closed as "' + esc(r.st) + '"</b> on ' + esc(nice(hSince(r))) + ".</p>"
      : '<p class="small" style="margin:0"><b>Now:</b> ' + esc(hNext(r)) + "</p>";
    var acts = hClosed(r) ? '<button class="btn sm" data-zli="reopen" data-id="' + r.id + '">Reopen</button>'
      : (i < STEP_NAMES.length - 1 ? '<button class="btn sm pri" data-zli="next" data-id="' + r.id + '">Move to ' + esc(STEP_NAMES[i + 1]) + " ›</button>" : "") +
        (i > 0 ? ' <button class="btn sm" data-zli="back" data-id="' + r.id + '">‹ Back to ' + esc(STEP_NAMES[i - 1]) + "</button>" : "") +
        ' <span class="muted small" style="margin:0 4px">Close as</span>' + HIRE.closed.map(function (x) { return '<button class="btn sm" data-zli="close" data-id="' + r.id + '" data-st="' + esc(x) + '">' + esc(x) + "</button>"; }).join(" ");
    var dates = '<div class="two"><label class="fld">Interview date<input class="inp" type="date" data-zlc="ivd" data-id="' + r.id + '" value="' + esc(r.ivd || "") + '"></label>' +
      '<label class="fld">Start date<input class="inp" type="date" data-zlc="start" data-id="' + r.id + '" value="' + esc(r.start || "") + '"></label></div>';
    var docs = hDocs(r), sales = docs === HIRE.agent;
    var papers = '<div><h4 style="margin:0 0 4px">Pre-employment papers <span class="muted small">' + hDocsDone(r) + " of " + docs.length + " · " + (sales ? "sales role" : "staff role") + "</span></h4>" +
      '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:4px 14px">' + docs.map(function (d) {
        var on = r.docs && r.docs[d[0]];
        return '<label class="small" style="display:flex;gap:6px;align-items:flex-start"><input type="checkbox" data-zlc="doc" data-id="' + r.id + '" data-doc="' + d[0] + '"' + (on ? " checked" : "") + '><span>' + esc(d[1]) +
          (d[2] ? ' <span class="muted">' + esc(d[2]) + "</span>" : "") + (on ? ' <span class="muted">(' + esc(nice(on)) + ")</span>" : "") + "</span></label>"; }).join("") + "</div>" +
      '<p class="muted small" style="margin:6px 0 0">Tick only. Keep ID numbers and copies in the employee file, not here. First-time jobseekers get NBI, police and barangay clearance, PSA certificate and TIN for free with a barangay certificate (RA 11261).</p></div>';
    var note = '<label class="fld">Notes<textarea class="inp" rows="2" maxlength="500" data-zlc="note" data-id="' + r.id + '" placeholder="e.g. Expects ₱22k, can start Jan 5">' + esc(r.note || "") + "</textarea></label>";
    return '<tr class="z1hire-d"><td colspan="' + span + '" style="background:var(--surface)"><div class="stack" style="padding:6px 2px">' + steps + next +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' + acts + "</div>" + dates + papers + note + "</div></td></tr>";
  }
  function moveTo(c, r, st) {
    if (!hSet(r, st)) return;
    if (st === "Hired") { var miss = hDocs(r).length - hDocsDone(r); toast(r.name + " is hired." + (miss ? " " + miss + " pre-employment paper" + (miss === 1 ? " is" : "s are") + " still missing." : "")); }
    else toast(r.name + ": " + st + ".");
    save(); render();
  }

  function form(c) {
    var r = E.edit && E.edit !== "new" ? rows(c).filter(function (x) { return x.id === E.edit; })[0] : null;
    var flds = c.f.map(function (f) { return '<label class="fld" for="zl-' + f[0] + '">' + esc(f[1]) + input(f, r) + "</label>"; });
    if (c.files) flds.push('<label class="fld" for="zl-cv">' + (r && r.cv ? "Replace resume (optional)" : "Resume (optional)") +
      '<input class="inp" type="file" id="zl-cv" accept="' + CV_ACCEPT + '"><span class="muted small">PDF, Word or a photo. Kept in Files &gt; ' + esc(c.files) + '.</span></label>');
    var pairs = []; for (var i = 0; i < flds.length; i += 2) pairs.push('<div class="two">' + flds[i] + (flds[i + 1] || "") + "</div>");
    return '<form class="card pad stack" data-form="z1list" style="margin-bottom:12px"><h3 style="margin:0">' + (r ? "Edit " : "Add ") + esc(c.one) + "</h3>" + pairs.join("") +
      '<p class="small" style="color:var(--bad,#c0392b);margin:0" role="alert">' + esc(E.err) + '</p>' +
      '<div style="display:flex;gap:8px"><button class="btn pri" type="submit">' + (r ? "Save changes" : "Add " + esc(c.one)) + '</button><button class="btn" type="button" data-zli="cancel">Cancel</button></div></form>';
  }

  CFG.forEach(function (c) {
    VIEWS[c.key] = function () {
      if (E.key !== c.key) { E.key = c.key; E.edit = null; E.err = ""; }
      var list = rows(c).slice().sort(function (a, b) { return (c.done(a) - c.done(b)) || String(b.date || "").localeCompare(String(a.date || "")); });
      if (c.pipe && E.flt) list = list.filter(function (r) { return E.flt === "Closed" ? hClosed(r) : r.st === E.flt; });
      var span = c.f.length + (c.files ? 1 : 0) + 1;
      var open = list.filter(function (r) { return !c.done(r); }).length;
      var head = "<tr>" + c.f.map(function (f) { return "<th>" + esc(f[1]) + "</th>"; }).join("") + (c.files ? "<th>Resume</th>" : "") + "<th></th></tr>";
      var body = list.map(function (r) {
        return '<tr' + (c.done(r) ? ' class="muted"' : "") + ">" + c.f.map(function (f, i) { return "<td>" + (i === 0 ? "<b>" + cell(c, r, f) + "</b>" : cell(c, r, f)) + "</td>"; }).join("") +
          (c.files ? '<td style="white-space:nowrap">' + cvCell(c, r) + "</td>" : "") +
          '<td style="white-space:nowrap;text-align:right">' + (c.pipe ? '<button class="btn sm' + (E.open === r.id ? " pri" : "") + '" data-zli="open" data-id="' + r.id + '" aria-expanded="' + (E.open === r.id) + '">' + (E.open === r.id ? "Hide steps" : "Steps") + "</button> " : "") +
          '<button class="btn sm" data-zli="edit" data-id="' + r.id + '">Edit</button> <button class="btn sm danger" data-zli="del" data-id="' + r.id + '">Delete</button></td></tr>' +
          (c.pipe && E.open === r.id ? pipeDetail(c, r, span) : "");
      }).join("");
      return '<div class="ph"><div><h2>' + esc(c.label) + "</h2><p>" + esc(c.intro) + " " + esc(who(c.agent, c.agentName)) + " " + esc(c.works) + "." + (open ? " <b>" + open + " open.</b>" : "") + "</p></div>" +
        (E.edit ? "" : '<button class="btn gold" data-zli="add">+ Add ' + esc(c.one) + "</button>") + "</div>" + (E.edit ? form(c) : "") +
        (c.pipe && rows(c).length ? pipeStrip(c) : "") +
        '<div class="card pad">' + (list.length ? '<div class="tblwrap"><table class="t" style="min-width:' + (c.pipe ? 900 : 700) + 'px">' + head + body + "</table></div>"
          : '<div class="empty">' + (c.pipe && E.flt ? "No applicants in " + esc(E.flt) + ' right now. <button class="btn sm" data-zli="flt" data-id="">Show all</button>' : "Nothing here yet. Use + Add " + esc(c.one) + " to add the first one.") + "</div>") + "</div>";
    };
  });

  window.Z1Lists = {};
  CFG.forEach(function (c) { window.Z1Lists[c.key] = { rows: function () { return rows(c); }, open: function () { return rows(c).filter(function (r) { return !c.done(r); }); }, nice: nice, today: today }; });
  window.Z1Lists.applicants.steps = STEP_NAMES.slice();
  window.Z1Lists.applicants.closed = HIRE.closed.slice();
  window.Z1Lists.applicants.next = hNext;
  window.Z1Lists.applicants.task = function (r) { var i = hStep(r); return i >= 0 && HIRE.steps[i][2] ? HIRE.steps[i][2] + " " + r.name : ""; };
  window.Z1Lists.applicants.days = function (r) { return hDays(hSince(r)); };

  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("[data-zli]"); if (!b) return;
    var c = byKey(S.view); if (!c) return;
    ev.preventDefault();
    var k = b.getAttribute("data-zli"), id = b.getAttribute("data-id"), r = rows(c).filter(function (x) { return x.id === id; })[0];
    if (k === "add") { E.edit = "new"; E.err = ""; render(); var f = document.getElementById("zl-" + c.f[0][0]); if (f) f.focus(); }
    else if (k === "cancel") { E.edit = null; render(); }
    else if (k === "cv-pick" && r && c.files) pickCv(c, r);
    else if (k === "cv-view" && r && r.cv) { if (window.Z1Files && window.Z1Files.view) window.Z1Files.view(r.cv.id); }
    else if (k === "edit" && r) { E.edit = id; E.err = ""; render(); }
    else if (k === "flt" && c.pipe) { E.flt = id || ""; render(); }
    else if (k === "open" && r) { E.open = E.open === id ? null : id; render(); }
    else if (k === "next" && r) { var ni = hStep(r); if (ni >= 0 && ni < STEP_NAMES.length - 1) moveTo(c, r, STEP_NAMES[ni + 1]); }
    else if (k === "back" && r) { var bi = hStep(r); if (bi > 0) moveTo(c, r, STEP_NAMES[bi - 1]); }
    else if (k === "close" && r) { var cs = b.getAttribute("data-st"); if (HIRE.closed.indexOf(cs) >= 0) moveTo(c, r, cs); }
    else if (k === "reopen" && r) {
      var back = (r.hist || []).slice().reverse().filter(function (h) { return STEP_NAMES.indexOf(h.st) >= 0 && h.st !== "Hired"; })[0];
      moveTo(c, r, back ? back.st : "Applied");
    }
    else if (k === "del" && r) {
      ask("Delete this " + c.one + "?", "<b>" + esc(String(r[c.f[0][0]] || "")) + "</b> will be removed.", "Delete", function () {
        S.data.lists[c.key] = rows(c).filter(function (x) { return x.id !== id; }); save(); render(); toast("Deleted.");
      });
    }
  });
  document.addEventListener("submit", function (ev) {
    var fm = ev.target; if (!fm || fm.getAttribute("data-form") !== "z1list") return;
    var c = byKey(S.view); if (!c) return;
    ev.preventDefault();
    var v = {};
    c.f.forEach(function (f) { var el = document.getElementById("zl-" + f[0]); var x = el ? el.value.trim() : ""; v[f[0]] = f[2] === "num" ? (x === "" ? "" : Math.max(0, Math.round(+x) || 0)) : x; });
    var miss = c.f.filter(function (f) { return f[4] && !v[f[0]]; })[0];
    E.err = miss ? "Fill in " + miss[1].toLowerCase() + "." : "";
    if (E.err) { render(); return; }
    var cvIn = c.files ? document.getElementById("zl-cv") : null, cvFile = cvIn && cvIn.files && cvIn.files[0], row;
    if (E.edit === "new") { v.id = uid("zl"); v.at = today(); if (c.pipe) { v.hist = [{ st: v.st, d: v.date || v.at }]; v.docs = {}; } rows(c).push(v); row = v; toast(c.one.charAt(0).toUpperCase() + c.one.slice(1) + " added."); }
    else {
      row = rows(c).filter(function (x) { return x.id === E.edit; })[0];
      if (row) { var newSt = v.st; if (c.pipe) delete v.st; Object.keys(v).forEach(function (k) { row[k] = v[k]; }); if (c.pipe) hSet(row, newSt); }
      toast("Saved changes.");
    }
    E.edit = null; save(); render();
    if (cvFile && row) uploadCv(c, row, cvFile);
  });
  /* hiring details: dates, papers and notes save as they change */
  document.addEventListener("change", function (ev) {
    var el = ev.target && ev.target.closest && ev.target.closest("[data-zlc]"); if (!el) return;
    var c = byKey(S.view); if (!c || !c.pipe) return;
    var r = rows(c).filter(function (x) { return x.id === el.getAttribute("data-id"); })[0]; if (!r) return;
    var k = el.getAttribute("data-zlc");
    if (k === "doc") { var dk = el.getAttribute("data-doc"); if (el.checked) r.docs[dk] = today(); else delete r.docs[dk]; save(); render(); return; }
    if (k === "ivd" || k === "start") { r[k] = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : ""; save(); render(); toast(k === "ivd" ? "Interview date saved." : "Start date saved."); return; }
    if (k === "note") { r.note = String(el.value || "").slice(0, 500); save(); toast("Note saved."); }
  });
  if (byKey(S.view)) render();
})();
