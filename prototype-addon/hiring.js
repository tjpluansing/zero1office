/* zero1office add-on: the Applicants page as a hiring board (Paolo, 2026-12-01).
   "There should be status of application", "Make the applicants easy to understand and interactive",
   "Email should be separate from mobile", "a button to email a schedule for interview" (face to face and online
   templates), "Once status is Hired send congratulation email together with the pre-employment requirements",
   "All emails should seek approval before sending".
   Rows live in S.data.lists.applicants (lists.js keeps the menu entry and the resume upload). Each row:
   {id, name, role, email, mobile, date, st, hist [{st, d}], docs {key: date}, ivd, ivt, start, note, cv {id, name},
    mails [{id, kind, to, subject, body, st: waiting|approved|drafted|sent|declined, at, by, ok, okBy, link, why}]}.
   Emails wait in "Waiting for approval" until a Super Admin (Karla or Paolo) approves. On app.ask-karla.com the
   approved email becomes an Outlook draft in karla@ask-karla.com (z1-outlook, which never sends by itself);
   elsewhere it opens in the email app. Papers are ticks only, never ID numbers. */
(function () {
  if (typeof VIEWS !== "object" || !VIEWS || !window.Z1Lists || !window.Z1Lists.applicants || window.Z1Hire) return;
  var L = window.Z1Lists.applicants, nice = L.nice, today = L.today;

  /* ---------- the hiring process ---------- */
  /* [status, what it means, what to do now, next-step button, Leo's task verb] */
  var STEPS = [
    ["Applied", "We got their application.", "Read the resume and reply within 2 days.", "Start screening", "Read the resume of"],
    ["Screening", "Short phone call.", "Call them: availability, expected pay, work setup and start date. If it goes well, email the interview schedule.", "Set the interview", "Phone-screen"],
    ["Interview", "Meet Karla, in person or online.", "Hold the interview on the date set. Use Email interview schedule to send or change the schedule.", "Interview done", "Hold the interview with"],
    ["Assessment", "Short practical test.", "Give a short test, e.g. draft a follow-up email to an insurer and fix a messy schedule. For sales roles, a mock client call.", "Test done", "Give the practical test to"],
    ["Reference check", "Talk to past bosses.", "Call 2 references, the previous supervisor if possible.", "References OK", "Check the references of"],
    ["Job offer", "Offer in writing.", "Karla approves, then send the offer in writing: pay, start date, probation (up to 6 months), hours and benefits.", "Offer accepted", "Send the job offer to"],
    ["Pre-employment", "Papers and contract.", "Collect the papers below. Sign the contract and confidentiality agreement before day 1.", "Mark as hired", "Collect the pre-employment papers of"],
    ["Hired", "Welcome to the team!", "Set the start date. Report the new hire to SSS, PhilHealth and Pag-IBIG within 30 days (HR > Onboard).", "", ""],
  ];
  var NAMES = STEPS.map(function (x) { return x[0]; });
  var CLOSED = ["Not a fit", "Withdrew", "Declined the offer", "Kept on file"];
  var ROLES = ["Secretary", "Financial advisor", "Licensed agent", "Sub-agent"], SALES = ROLES.slice(1);
  /* pre-employment papers: [key, label, hint, inEmail] */
  var STAFF = [
    ["tin", "TIN", "Or BIR Form 1902 if this is your first job.", 1], ["sss", "SSS number", "", 1], ["ph", "PhilHealth number (PIN)", "", 1], ["hdmf", "Pag-IBIG MID number", "", 1],
    ["f2316", "BIR Form 2316 from your last employer this year", "Skip if you had no job this year.", 1], ["nbi", "NBI clearance", "", 1], ["ids", "Two valid government IDs", "", 1],
    ["psa", "PSA birth certificate", "", 1], ["school", "Diploma or transcript of records", "", 1], ["med", "Medical certificate", "From a pre-employment check-up.", 1],
    ["bank", "Payroll bank account details", "", 1], ["emer", "Emergency contact person and number", "", 1], ["sign", "Signed contract and confidentiality agreement", "Signed on or before day 1.", 0],
  ];
  var AGENT = [
    ["ic", "Insurance Commission agent license", "Or proof you passed the agent's qualifying exam and filed for the license.", 1], ["tin", "TIN", "", 1], ["nbi", "NBI clearance", "", 1],
    ["ids", "Two valid government IDs", "", 1], ["accr", "Insurer accreditation forms (e.g. Maxicare)", "We'll send you the forms.", 1], ["bank", "Bank account for commissions", "", 1],
    ["sign", "Signed agent agreement and confidentiality agreement", "Signed on or before day 1.", 0],
  ];
  var MAIL_KIND = { f2f: "Interview schedule (face to face)", online: "Interview schedule (online)", hired: "Congratulations and pre-employment papers" };
  var PLATFORMS = ["Google Meet", "Microsoft Teams", "Zoom"];

  function step(r) { return NAMES.indexOf(r.st); }
  function closed(r) { return CLOSED.indexOf(r.st) >= 0; }
  function papers(r) { return SALES.indexOf(r.role) >= 0 ? AGENT : STAFF; }
  function papersDone(r) { var d = r.docs || {}; return papers(r).filter(function (x) { return d[x[0]]; }).length; }
  function since(r) { var h = r.hist && r.hist.length ? r.hist[r.hist.length - 1].d : r.date || r.at; return h || ""; }
  function days(r) { var d = since(r); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? Math.max(0, Math.round((new Date(today() + "T00:00:00") - new Date(d + "T00:00:00")) / 864e5)) : 0; }
  function first(r) { return String(r.name || "").trim().split(/\s+/)[0] || "there"; }
  var EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
  function rows() { var a = L.rows(); a.forEach(fix); return a; }
  function byId(id) { return rows().filter(function (x) { return x.id === id; })[0]; }
  function fix(r) {
    if (!r.st || r.st === "New") r.st = "Applied";
    if (r.contact && r.email == null && r.mobile == null) { var c = String(r.contact).trim(); if (EMAIL_RE.test(c)) r.email = c; else r.mobile = c; }
    if (r.contact !== undefined && (r.email != null || r.mobile != null)) delete r.contact;
    if (!Array.isArray(r.hist)) r.hist = [{ st: r.st, d: r.date || r.at || today() }];
    if (!r.docs || typeof r.docs !== "object") r.docs = {};
    if (!Array.isArray(r.mails)) r.mails = [];
  }
  function setSt(r, st) {
    if (!st || r.st === st) return false;
    r.st = st; r.hist.push({ st: st, d: today() }); return true;
  }
  function me() { var m = window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); return m || null; }
  function approver() { var m = me(); return !!m && m.role === "Super Admin"; }
  function myName() { var m = me(); return (m && (m.name || m.email)) || "Someone"; }
  function waiting() { var out = []; rows().forEach(function (r) { r.mails.forEach(function (m) { if (m.st === "waiting") out.push([r, m]); }); }); return out; }

  /* ---------- dates ---------- */
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function longDate(d) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return ""; var x = new Date(d + "T00:00:00"); return DAYS[x.getDay()] + ", " + MONTHS[x.getMonth()] + " " + x.getDate() + ", " + x.getFullYear(); }
  function time12(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ""); if (!m) return ""; var h = +m[1]; return (h % 12 || 12) + ":" + m[2] + " " + (h < 12 ? "AM" : "PM"); }

  /* ---------- email templates ---------- */
  var SIGN = "Kind regards,\nKarla Luansing\nAsk Karla\nkarla@ask-karla.com";
  function tpl(kind, r, o) {
    var role = r.role || "the role";
    if (kind === "f2f") return {
      subject: "Interview invitation: " + role + " at Ask Karla",
      body: "Dear " + first(r) + ",\n\nThank you for applying for the " + role + " position at Ask Karla. We would like to invite you to a face-to-face interview.\n\n" +
        "Date: " + (longDate(o.date) || "[date]") + "\nTime: " + (time12(o.time) || "[time]") + "\nPlace: " + (o.place || "[address]") + "\n\n" +
        "Please bring:\n• A valid government ID\n• A printed copy of your resume\n\n" +
        "The interview takes about 45 minutes. Please reply to this email to confirm, or suggest another time if this schedule doesn't work for you.\n\n" + SIGN };
    if (kind === "online") return {
      subject: "Online interview invitation: " + role + " at Ask Karla",
      body: "Dear " + first(r) + ",\n\nThank you for applying for the " + role + " position at Ask Karla. We would like to invite you to an online interview on " + (o.platform || "Google Meet") + ".\n\n" +
        "Date: " + (longDate(o.date) || "[date]") + "\nTime: " + (time12(o.time) || "[time]") + " (Philippine time)\nJoin here: " + (o.link || "[meeting link]") + "\n\n" +
        "Please join 5 minutes early from a quiet place with a stable internet connection, keep your camera on, and have a valid government ID ready.\n\n" +
        "The interview takes about 45 minutes. Please reply to this email to confirm, or suggest another time if this schedule doesn't work for you.\n\n" + SIGN };
    var need = papers(r).filter(function (x) { return x[3] && !(r.docs && r.docs[x[0]]); });
    var sales = papers(r) === AGENT;
    return {
      subject: "Congratulations and welcome to Ask Karla!",
      body: "Dear " + first(r) + ",\n\nCongratulations! We are happy to welcome you to Ask Karla as our " + role + "." +
        (r.start ? " Your start date is " + longDate(r.start) + "." : "") + "\n\n" +
        (need.length ? "To complete your hiring, please send us the following" + (r.start ? " before your start date" : "") + ":\n" +
          need.map(function (x, i) { return (i + 1) + ". " + x[1] + (x[2] ? " (" + x[2] + ")" : ""); }).join("\n") + "\n\n" : "") +
        (sales ? "" : "If this is your first job, you can get your NBI clearance, police and barangay clearance, PSA birth certificate and TIN for free with a barangay certificate under the First Time Jobseekers Assistance Act (RA 11261).\n\n") +
        "We will sign your " + (sales ? "agent agreement" : "employment contract") + " and confidentiality agreement on or before your first day. Please reply to this email if you have any questions.\n\nWe look forward to working with you!\n\n" + SIGN };
  }
  function html(body) {
    return String(body || "").split(/\n{2,}/).map(function (p) { return "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>"; }).join("");
  }

  /* ---------- state ---------- */
  var H = { mode: "board", open: null, edit: null, err: "", mail: null, showClosed: false, focus: "" };
  try { if (localStorage.getItem("zero1office:hireView:v1") === "list") H.mode = "list"; } catch (e) { /* default */ }
  function setMode(m) { H.mode = m; try { localStorage.setItem("zero1office:hireView:v1", m); } catch (e) { /* this visit only */ } }

  function moveTo(r, st) {
    if (!setSt(r, st)) return;
    var msg = r.name + " moved to " + st + ".";
    if (st === "Hired") msg = hiredMail(r) || msg;
    save(); render(); toast(msg);
  }
  /* Hired: the congratulations email (with the papers still missing) goes to Waiting for approval */
  function hiredMail(r) {
    if (r.mails.some(function (m) { return m.kind === "hired" && m.st !== "declined"; })) return "";
    if (!EMAIL_RE.test(r.email || "")) { H.open = r.id; return r.name + " is hired. Add their email to send the congratulations email."; }
    var t = tpl("hired", r, {});
    r.mails.push({ id: uid("hm"), kind: "hired", to: r.email, subject: t.subject, body: t.body, st: "waiting", at: today(), by: myName() });
    return r.name + " is hired. The congratulations email is waiting for approval.";
  }

  /* ---------- drawing ---------- */
  function pill(st, small) {
    var i = NAMES.indexOf(st), tone = st === "Hired" ? "ok" : CLOSED.indexOf(st) >= 0 ? "" : i >= 5 ? "warn" : "info";
    return '<span class="pill" style="' + (tone ? "background:var(--" + tone + "-soft);color:var(--" + tone + ");border-color:transparent" : "") + (small ? ";font-size:10.5px;padding:2px 7px" : "") + '">' + esc(st) + "</span>";
  }
  function dayChip(r) {
    var d = days(r); if (closed(r) || r.st === "Hired") return "";
    return '<span class="small" style="' + (d > 5 ? "color:var(--warn);font-weight:600" : "color:var(--muted)") + '" title="Days in this step">' + (d ? d + "d" : "today") + "</span>";
  }
  function icons(r) {
    var w = r.mails.filter(function (m) { return m.st === "waiting"; }).length;
    return (r.cv ? '<span title="Resume saved" aria-label="Resume saved">📄</span>' : "") + (r.email ? '<span title="' + esc(r.email) + '" aria-label="Has email">✉️</span>' : "") +
      (w ? '<span class="pill" style="background:var(--warn-soft);color:var(--warn);border-color:transparent;font-size:10.5px;padding:1px 6px">Email waiting</span>' : "");
  }
  function card(r) {
    var i = step(r), nx = i >= 0 && i < NAMES.length - 1 ? STEPS[i][3] : "";
    var meta = [esc(r.role || "")];
    if (r.st === "Interview" && r.ivd) meta.push("Interview " + esc(nice(r.ivd).replace(/, \d{4}$/, "")) + (r.ivt ? " " + esc(time12(r.ivt)) : ""));
    if (r.st === "Pre-employment") meta.push(papersDone(r) + "/" + papers(r).length + " papers");
    if (r.st === "Hired" && r.start) meta.push("Starts " + esc(nice(r.start).replace(/, \d{4}$/, "")));
    return '<div class="z1h-card" draggable="true" data-zhid="' + r.id + '">' +
      '<button class="z1h-name" data-zh="open" data-id="' + r.id + '" title="Open ' + esc(r.name) + '">' + esc(r.name) + "</button>" +
      '<div class="small muted" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' + meta.join(" · ") + "</div>" +
      '<div style="display:flex;gap:6px;align-items:center;justify-content:space-between;margin-top:6px"><span style="display:flex;gap:4px;align-items:center">' + icons(r) + "</span>" + dayChip(r) + "</div>" +
      (nx ? '<button class="btn sm pri" style="width:100%;margin-top:8px" data-zh="' + (r.st === "Screening" ? "mail" : "next") + '" data-id="' + r.id + '"' + (r.st === "Screening" ? ' data-kind="f2f"' : "") + ">" + esc(nx) + " ›</button>" : "") +
      "</div>";
  }
  function board() {
    var all = rows(), open = all.filter(function (r) { return !closed(r); }), shut = all.filter(closed);
    var cols = STEPS.map(function (s, k) {
      var list = open.filter(function (r) { return r.st === s[0]; }).sort(function (a, b) { return days(b) - days(a); });
      return '<section class="z1h-col" data-zhcol="' + esc(s[0]) + '" aria-label="' + esc(s[0]) + '"><header><div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b><span class="z1h-num">' + (k + 1) + "</span>" + esc(s[0]) + '</b><span class="pill">' + list.length + '</span></div><div class="small muted">' + esc(s[1]) + "</div></header>" +
        (list.length ? list.map(card).join("") : '<div class="small muted z1h-empty">' + (k === 0 ? "New applicants land here." : "Drag a card here, or use its button.") + "</div>") + "</section>";
    }).join("");
    return '<div class="z1h-board" role="list">' + cols + "</div>" +
      (shut.length ? '<div class="card pad" style="margin-top:12px"><button class="btn sm" data-zh="closed" aria-expanded="' + H.showClosed + '">' + (H.showClosed ? "Hide" : "Show") + " closed (" + shut.length + ")</button>" +
        (H.showClosed ? '<div class="stack" style="margin-top:8px">' + shut.map(function (r) {
          return '<div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><span><button class="z1h-name" data-zh="open" data-id="' + r.id + '">' + esc(r.name) + '</button> <span class="muted small">' + esc(r.role || "") + "</span> " + pill(r.st, 1) + ' <span class="muted small">' + esc(nice(since(r))) + '</span></span><button class="btn sm" data-zh="reopen" data-id="' + r.id + '">Reopen</button></div>';
        }).join("") + "</div>" : "") + "</div>" : "");
  }
  function table() {
    var list = rows().slice().sort(function (a, b) { return (closed(a) - closed(b)) || (step(b) - step(a)) || String(b.date || "").localeCompare(String(a.date || "")); });
    return '<div class="card pad"><div class="tblwrap"><table class="t" style="min-width:820px"><tr><th>Applicant</th><th>Role</th><th>Status</th><th>Email</th><th>Mobile</th><th>Applied on</th><th></th></tr>' +
      list.map(function (r) {
        return "<tr" + (closed(r) ? ' class="muted"' : "") + '><td><button class="z1h-name" data-zh="open" data-id="' + r.id + '">' + esc(r.name) + "</button></td><td>" + esc(r.role || "") + "</td><td>" + pill(r.st, 1) + " " + dayChip(r) + "</td><td>" +
          (r.email ? '<a href="mailto:' + esc(r.email) + '">' + esc(r.email) + "</a>" : "") + "</td><td>" + (r.mobile ? '<a href="tel:' + esc(String(r.mobile).replace(/[^\d+]/g, "")) + '">' + esc(r.mobile) + "</a>" : "") + "</td><td>" + esc(nice(r.date)) +
          '</td><td style="text-align:right"><button class="btn sm" data-zh="open" data-id="' + r.id + '">Open</button></td></tr>';
      }).join("") + "</table></div></div>";
  }
  function approvals() {
    var w = waiting(); if (!w.length) return "";
    var can = approver();
    return '<div class="card pad stack" style="margin-bottom:12px;border-color:var(--warn)"><div><h3 style="margin:0">Emails waiting for approval <span class="pill" style="background:var(--warn-soft);color:var(--warn);border-color:transparent">' + w.length + "</span></h3>" +
      '<p class="small muted" style="margin:2px 0 0">' + (can ? "Read each email, then approve it. Nothing goes out before that." : "Karla or Paolo approves these before they go out.") + "</p></div>" +
      w.map(function (x) {
        var r = x[0], m = x[1];
        return '<div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><span class="small"><b>' + esc(MAIL_KIND[m.kind] || "Email") + "</b> to " + esc(r.name) + ' <span class="muted">· ' + esc(m.to) + " · by " + esc(m.by || "") + " · " + esc(nice(m.at)) + "</span></span>" +
          '<span style="display:flex;gap:6px"><button class="btn sm" data-zh="mview" data-id="' + r.id + '" data-m="' + m.id + '">Read</button>' +
          (can ? '<button class="btn sm pri" data-zh="mok" data-id="' + r.id + '" data-m="' + m.id + '">Approve</button>' : "") + "</span></div>";
      }).join("") + "</div>";
  }

  /* ---------- the applicant window ---------- */
  function mailList(r) {
    if (!r.mails.length) return '<p class="small muted" style="margin:0">No emails yet.</p>';
    var stTxt = { waiting: "Waiting for approval", approved: "Approved", drafted: "Approved · in Outlook Drafts", sent: "Sent", declined: "Not approved" };
    return r.mails.slice().reverse().map(function (m) {
      return '<div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><span class="small"><b>' + esc(MAIL_KIND[m.kind] || "Email") + '</b> <span class="muted">· ' + esc(nice(m.at)) + "</span><br>" +
        '<span style="color:var(--' + (m.st === "waiting" ? "warn" : m.st === "declined" ? "bad" : "ok") + ')">' + esc(stTxt[m.st] || m.st) + "</span>" + (m.okBy ? ' <span class="muted">by ' + esc(m.okBy) + "</span>" : "") + (m.why ? ' <span class="muted">· ' + esc(m.why) + "</span>" : "") + "</span>" +
        '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-zh="mview" data-id="' + r.id + '" data-m="' + m.id + '">' + (m.st === "waiting" ? "Read / edit" : "Read") + "</button>" +
        (m.st === "drafted" && m.link ? '<a class="btn sm" href="' + esc(m.link) + '" target="_blank" rel="noopener">Open in Outlook</a>' : "") +
        (m.st === "approved" || m.st === "drafted" ? '<button class="btn sm" data-zh="msent" data-id="' + r.id + '" data-m="' + m.id + '">Mark as sent</button>' : "") + "</span></div>";
    }).join("");
  }
  function detail(r) {
    var i = step(r), when = {};
    r.hist.forEach(function (h) { when[h.st] = h.d; });
    var track = '<ol class="z1h-track">' + STEPS.map(function (s, k) {
      var done = i >= 0 ? k < i : !!when[s[0]], cur = k === i;
      return '<li><button data-zh="jump" data-id="' + r.id + '" data-st="' + esc(s[0]) + '" class="' + (cur ? "on" : done ? "done" : "") + '" title="' + (cur ? "Current step" : "Move to " + esc(s[0])) + '"' + (cur ? ' aria-current="step"' : "") + ">" +
        '<span class="z1h-dot">' + (done ? "✓" : k + 1) + "</span><span>" + esc(s[0]) + "</span>" + (when[s[0]] ? '<small class="muted">' + esc(nice(when[s[0]]).replace(/, \d{4}$/, "")) + "</small>" : "") + "</button></li>";
    }).join("") + "</ol>";
    var nx = i >= 0 && i < NAMES.length - 1 ? STEPS[i][3] : "";
    var now = closed(r) ? '<div class="z1h-now"><b>Closed as "' + esc(r.st) + '"</b> on ' + esc(nice(since(r))) + '. <button class="btn sm" data-zh="reopen" data-id="' + r.id + '">Reopen</button></div>'
      : '<div class="z1h-now"><b>What to do now:</b> ' + esc(STEPS[i][2]) + '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">' +
        (nx ? '<button class="btn pri" data-zh="next" data-id="' + r.id + '">' + esc(nx) + " ›</button>" : "") +
        (i <= 2 ? '<button class="btn" data-zh="mail" data-id="' + r.id + '" data-kind="f2f">✉ Email interview schedule</button>' : "") +
        (r.st === "Hired" && !r.mails.some(function (m) { return m.kind === "hired" && m.st !== "declined"; }) ? '<button class="btn" data-zh="mail" data-id="' + r.id + '" data-kind="hired">✉ Congratulations email</button>' : "") +
        "</div></div>";
    var contact = '<div class="small" style="display:flex;gap:12px;flex-wrap:wrap">' +
      (r.email ? '<a href="mailto:' + esc(r.email) + '">✉ ' + esc(r.email) + "</a>" : '<span class="muted">No email yet</span>') +
      (r.mobile ? '<a href="tel:' + esc(String(r.mobile).replace(/[^\d+]/g, "")) + '">☎ ' + esc(r.mobile) + "</a>" : '<span class="muted">No mobile yet</span>') +
      '<span class="muted">Applied ' + esc(nice(r.date) || nice(r.at)) + "</span></div>";
    var cv = L.cv && L.cv.busy(r) ? '<span class="muted small">Uploading resume…</span>' : r.cv ? '<button class="btn sm" data-zh="cvview" data-id="' + r.id + '">📄 View resume</button> <button class="btn sm" data-zh="cvpick" data-id="' + r.id + '">Replace</button>'
      : '<button class="btn sm" data-zh="cvpick" data-id="' + r.id + '">📄 Upload resume</button>';
    var dates = '<div class="two"><label class="fld">Interview date<input class="inp" type="date" data-zhc="ivd" data-id="' + r.id + '" value="' + esc(r.ivd || "") + '"></label>' +
      '<label class="fld">Interview time<input class="inp" type="time" data-zhc="ivt" data-id="' + r.id + '" value="' + esc(r.ivt || "") + '"></label></div>' +
      '<div class="two"><label class="fld">Start date<input class="inp" type="date" data-zhc="start" data-id="' + r.id + '" value="' + esc(r.start || "") + '"></label><span></span></div>';
    var docs = papers(r), showDocs = i >= 5 || r.st === "Hired" || papersDone(r);
    var pap = '<details' + (showDocs ? " open" : "") + '><summary><b>Pre-employment papers</b> <span class="muted small">' + papersDone(r) + " of " + docs.length + " · " + (docs === AGENT ? "sales role" : "staff role") + "</span></summary>" +
      '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:4px 14px;margin-top:6px">' + docs.map(function (d) {
        var on = r.docs[d[0]];
        return '<label class="small" style="display:flex;gap:6px;align-items:flex-start"><input type="checkbox" data-zhc="doc" data-id="' + r.id + '" data-doc="' + d[0] + '"' + (on ? " checked" : "") + "><span>" + esc(d[1]) +
          (d[2] ? ' <span class="muted">' + esc(d[2]) + "</span>" : "") + (on ? ' <span class="muted">(' + esc(nice(on)) + ")</span>" : "") + "</span></label>";
      }).join("") + '</div><p class="muted small" style="margin:6px 0 0">Tick only. Keep ID numbers and copies in the employee file, not here.</p></details>';
    var close = closed(r) ? "" : '<div class="small" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><span class="muted">Close as</span>' + CLOSED.map(function (x) {
      return '<button class="btn sm" data-zh="close" data-id="' + r.id + '" data-st="' + esc(x) + '">' + esc(x) + "</button>"; }).join("") + "</div>";
    var note = '<label class="fld">Notes<textarea class="inp" rows="2" maxlength="500" data-zhc="note" data-id="' + r.id + '" placeholder="e.g. Expects ₱22k, can start Jan 5">' + esc(r.note || "") + "</textarea></label>";
    return modal("Applicant: " + r.name,
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap"><div><h2 style="margin:0">' + esc(r.name) + "</h2>" +
        '<div class="muted small">' + esc(r.role || "") + " · " + pill(r.st, 1) + "</div></div>" +
        '<div style="display:flex;gap:6px"><button class="btn sm" data-zh="edit" data-id="' + r.id + '">Edit details</button><button class="btn sm danger" data-zh="del" data-id="' + r.id + '">Delete</button></div></div>' +
        contact + '<div>' + cv + "</div>" + track + now + dates + pap +
        '<div><h4 style="margin:0 0 4px">Emails</h4>' + mailList(r) + "</div>" + note + close);
  }
  function modal(label, inner, wide) {
    return '<div class="z1h-scrim" data-zh="scrim"><div class="z1h-modal card pad stack" role="dialog" aria-modal="true" aria-label="' + esc(label) + '"' + (wide ? ' style="max-width:760px"' : "") + '>' +
      '<button class="z1h-x" data-zh="x" aria-label="Close">×</button>' + inner + "</div></div>";
  }

  /* ---------- add / edit form ---------- */
  function form() {
    var r = H.edit && H.edit !== "new" ? byId(H.edit) : null;
    var v = function (k) { return esc(r && r[k] != null ? String(r[k]) : ""); };
    var sel = '<select class="inp" id="zh-role">' + ROLES.map(function (o) { return "<option" + (r && r.role === o ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>";
    var stSel = '<select class="inp" id="zh-st">' + NAMES.concat(CLOSED).map(function (o) { return "<option" + ((r ? r.st : "Applied") === o ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select>";
    return modal(r ? "Edit applicant" : "Add applicant",
      '<form class="stack" data-form="z1hire"><h3 style="margin:0">' + (r ? "Edit " + esc(r.name) : "Add an applicant") + "</h3>" +
      '<div class="two"><label class="fld" for="zh-name">Name<input class="inp" id="zh-name" maxlength="120" value="' + v("name") + '" placeholder="e.g. Maria Santos"></label><label class="fld" for="zh-role">Role' + sel + "</label></div>" +
      '<div class="two"><label class="fld" for="zh-email">Email<input class="inp" id="zh-email" type="email" maxlength="160" value="' + v("email") + '" placeholder="e.g. maria@gmail.com"></label>' +
      '<label class="fld" for="zh-mobile">Mobile<input class="inp" id="zh-mobile" type="tel" maxlength="40" value="' + v("mobile") + '" placeholder="e.g. 0917 123 4567"></label></div>' +
      '<div class="two"><label class="fld" for="zh-date">Applied on<input class="inp" id="zh-date" type="date" value="' + (r ? v("date") : today()) + '"></label><label class="fld" for="zh-st">Status' + stSel + "</label></div>" +
      '<label class="fld" for="zh-cv">' + (r && r.cv ? "Replace resume (optional)" : "Resume (optional)") + '<input class="inp" type="file" id="zh-cv" accept="' + esc(L.cv ? L.cv.accept : "") + '"><span class="muted small">PDF, Word or a photo. Kept in Files &gt; Resumes.</span></label>' +
      '<p class="small" style="color:var(--bad,#c0392b);margin:0" role="alert">' + esc(H.err) + "</p>" +
      '<div style="display:flex;gap:8px"><button class="btn pri" type="submit">' + (r ? "Save changes" : "Add applicant") + '</button><button class="btn" type="button" data-zh="x">Cancel</button></div></form>');
  }

  /* ---------- email composer ---------- */
  function composer() {
    var M = H.mail, r = byId(M.id); if (!r) return "";
    var ro = M.mid && M.view;
    var iv = M.kind === "f2f" || M.kind === "online";
    var kinds = iv && !M.mid ? '<div role="radiogroup" aria-label="Interview type" style="display:flex;gap:6px;flex-wrap:wrap">' + [["f2f", "Face to face"], ["online", "Online"]].map(function (k) {
      return '<button type="button" class="btn sm' + (M.kind === k[0] ? " pri" : "") + '" role="radio" aria-checked="' + (M.kind === k[0]) + '" data-zh="mkind" data-kind="' + k[0] + '">' + k[1] + "</button>"; }).join("") + "</div>" : "";
    var fields = iv && !M.mid ? '<div class="two"><label class="fld">Date<input class="inp" type="date" data-zhm="date" value="' + esc(M.date || "") + '"></label><label class="fld">Time<input class="inp" type="time" data-zhm="time" value="' + esc(M.time || "") + '"></label></div>' +
      (M.kind === "f2f" ? '<label class="fld">Place<input class="inp" data-zhm="place" maxlength="200" value="' + esc(M.place || "") + '" placeholder="Office address"></label>'
        : '<div class="two"><label class="fld">Platform<select class="inp" data-zhm="platform">' + PLATFORMS.map(function (p) { return "<option" + (M.platform === p ? " selected" : "") + ">" + p + "</option>"; }).join("") + '</select></label><label class="fld">Meeting link<input class="inp" data-zhm="link" maxlength="300" value="' + esc(M.link || "") + '" placeholder="https://meet.google.com/…"></label></div>') : "";
    var can = approver(), m = M.mid ? r.mails.filter(function (x) { return x.id === M.mid; })[0] : null;
    var btns = ro ? (m && m.st === "waiting" ? (can ? '<button class="btn pri" data-zh="mok" data-id="' + r.id + '" data-m="' + m.id + '">Approve</button>' : "") +
        '<button class="btn" data-zh="medit" data-id="' + r.id + '" data-m="' + m.id + '">Edit</button>' + (can ? '<button class="btn danger" data-zh="mno" data-id="' + r.id + '" data-m="' + m.id + '">Don\'t approve</button>' : "") : "") + '<button class="btn" data-zh="x">Close</button>'
      : '<button class="btn pri" data-zh="msend">' + (M.mid ? "Save changes" : "Send for approval") + '</button><button class="btn" data-zh="x">Cancel</button>';
    return modal("Email to " + r.name,
      "<h3 style=\"margin:0\">" + esc(MAIL_KIND[M.kind] || "Email") + " to " + esc(r.name) + "</h3>" + kinds + fields +
      '<label class="fld">To<input class="inp" type="email" data-zhm="to" value="' + esc(M.to || "") + '"' + (ro ? " readonly" : "") + ' placeholder="Applicant email"></label>' +
      '<label class="fld">Subject<input class="inp" data-zhm="subject" maxlength="200" value="' + esc(M.subject || "") + '"' + (ro ? " readonly" : "") + "></label>" +
      '<label class="fld">Message<textarea class="inp" data-zhm="body" rows="14" maxlength="6000"' + (ro ? " readonly" : "") + ">" + esc(M.body || "") + "</textarea></label>" +
      '<p class="small" style="color:var(--bad,#c0392b);margin:0" role="alert">' + esc(H.err) + "</p>" +
      (ro ? "" : '<p class="muted small" style="margin:0">Nothing is sent yet. The email waits for Karla or Paolo to approve it.</p>') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' + btns + "</div>", 1);
  }
  function openMail(r, kind) {
    var M = { id: r.id, kind: kind, to: r.email || "", date: r.ivd || "", time: r.ivt || "10:00", place: (S.data.hireCfg && S.data.hireCfg.place) || "", platform: "Google Meet", link: "", dirty: false };
    var t = tpl(kind, r, M); M.subject = t.subject; M.body = t.body; H.mail = M; H.err = ""; H.focus = "[data-zhm=\"date\"],[data-zhm=\"to\"]";
  }
  function viewMail(r, m, edit) { H.mail = { id: r.id, mid: m.id, kind: m.kind, to: m.to, subject: m.subject, body: m.body, view: !edit }; H.err = ""; }
  function retemplate() {
    var M = H.mail; if (!M || M.mid) return;
    var r = byId(M.id), t = tpl(M.kind, r, M);
    if (!M.subjDirty) { M.subject = t.subject; var s = document.querySelector('[data-zhm="subject"]'); if (s) s.value = t.subject; }
    if (!M.dirty) { M.body = t.body; var b = document.querySelector('[data-zhm="body"]'); if (b) b.value = t.body; }
  }
  function sendForApproval() {
    var M = H.mail, r = byId(M.id); if (!r) return;
    M.to = String(M.to || "").trim();
    if (!EMAIL_RE.test(M.to)) { H.err = "Enter the applicant's email address."; render(); return; }
    var iv = M.kind === "f2f" || M.kind === "online";
    if (!M.mid && iv && (!M.date || !M.time)) { H.err = "Pick the interview date and time."; render(); return; }
    if (!M.mid && M.kind === "f2f" && !String(M.place || "").trim()) { H.err = "Enter where the interview is."; render(); return; }
    if (!M.mid && M.kind === "online" && !/^https:\/\//.test(String(M.link || "").trim())) { H.err = "Paste the meeting link (starting with https://)."; render(); return; }
    if (/\[(date|time|address|meeting link)\]/.test(M.body)) { H.err = "Fill in the [blanks] in the message first."; render(); return; }
    if (M.mid) {
      var m = r.mails.filter(function (x) { return x.id === M.mid; })[0];
      if (m && m.st === "waiting") { m.to = M.to; m.subject = String(M.subject || "").slice(0, 200); m.body = String(M.body || "").slice(0, 6000); m.by = myName(); }
      H.mail = null; save(); render(); toast("Email updated. Still waiting for approval."); return;
    }
    r.mails.push({ id: uid("hm"), kind: M.kind, to: M.to, subject: String(M.subject || "").slice(0, 200), body: String(M.body || "").slice(0, 6000), st: "waiting", at: today(), by: myName() });
    if (!r.email) r.email = M.to;
    if (iv) {
      r.ivd = M.date; r.ivt = M.time;
      if (M.kind === "f2f") { S.data.hireCfg = S.data.hireCfg || {}; S.data.hireCfg.place = String(M.place).trim().slice(0, 200); }
      if (step(r) >= 0 && step(r) < 2) setSt(r, "Interview");
    }
    H.mail = null; save(); render(); toast("Sent for approval. Karla or Paolo approves it before it goes out.");
  }
  function approve(r, m) {
    if (!approver()) { toast("Only Karla or Paolo can approve emails."); return; }
    m.st = "approved"; m.ok = today(); m.okBy = myName(); H.mail = null; save(); render();
    var OL = window.Z1Host && window.Z1Host.outlook;
    if (OL && OL.create) {
      toast("Approved. Saving it in Outlook Drafts…");
      OL.create({ to: m.to, subject: m.subject, html: html(m.body) }).then(function (d) {
        m.st = "drafted"; m.link = d && d.webLink ? String(d.webLink) : ""; save(); render();
        toast("Approved. It's in karla@ask-karla.com Drafts: open it in Outlook and press Send.");
      }, function (e) { save(); render(); toast("Approved, but Outlook didn't save the draft (" + ((e && e.message) || "error") + "). Use Open in email app."); mailto(m); });
    } else { toast("Approved. Your email app opens with the message ready to send."); mailto(m); }
  }
  function mailto(m) {
    var a = document.createElement("a");
    a.href = "mailto:" + encodeURIComponent(m.to) + "?subject=" + encodeURIComponent(m.subject) + "&body=" + encodeURIComponent(m.body);
    a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- the page ---------- */
  VIEWS.applicants = function () {
    var all = rows(), open = all.filter(function (r) { return !closed(r) && r.st !== "Hired"; }).length;
    var head = '<div class="ph"><div><h2>Applicants</h2><p>Everyone who applied to work with Ask Karla. Each card moves left to right through the 8 hiring steps. ' +
      "Tap a name to see everything about them, or use the card's button to do the next step. " + esc(typeof nn === "function" ? nn("leo") : "Leo") + " follows up each one." + (open ? " <b>" + open + " in progress.</b>" : "") + "</p></div>" +
      '<button class="btn gold" data-zh="add">+ Add applicant</button></div>';
    var tog = all.length ? '<div style="display:flex;gap:6px;margin-bottom:10px" role="tablist" aria-label="View">' + [["board", "Board"], ["list", "List"]].map(function (x) {
      return '<button class="btn sm' + (H.mode === x[0] ? " pri" : "") + '" role="tab" aria-selected="' + (H.mode === x[0]) + '" data-zh="mode" data-m="' + x[0] + '">' + x[1] + "</button>"; }).join("") + "</div>" : "";
    var body = all.length ? (H.mode === "list" ? table() : board()) :
      '<div class="card pad"><div class="empty">No applicants yet. Use <b>+ Add applicant</b> for the first one. They start in <b>1 Applied</b>, then you move them step by step: Screening, Interview, Assessment, Reference check, Job offer, Pre-employment and Hired.</div></div>';
    var pop = H.mail ? composer() : H.edit ? form() : H.open && byId(H.open) ? detail(byId(H.open)) : "";
    return head + approvals() + tog + body + pop;
  };
  if (S.view === "applicants") setTimeout(function () { try { render(); } catch (e) { /* first draw */ } }, 0);

  /* after each draw on this page: put focus inside an open window */
  var lastPop = "";
  new MutationObserver(function () {
    if (S.view !== "applicants") { lastPop = ""; return; }
    var dlg = document.querySelector(".z1h-modal"), key = dlg ? dlg.getAttribute("aria-label") : "";
    if (dlg && key !== lastPop) { var f = (H.focus && dlg.querySelector(H.focus)) || dlg.querySelector("input:not([readonly]),textarea:not([readonly]),button:not(.z1h-x)"); if (f) f.focus(); H.focus = ""; }
    lastPop = key;
  }).observe(document.getElementById("content") || document.body, { childList: true });

  /* ---------- clicks ---------- */
  function closeTop() { if (H.mail) H.mail = null; else if (H.edit) H.edit = null; else H.open = null; H.err = ""; render(); }
  document.addEventListener("click", function (ev) {
    if (S.view !== "applicants") return;
    var b = ev.target && ev.target.closest && ev.target.closest("[data-zh]"); if (!b) return;
    var k = b.getAttribute("data-zh");
    if (k === "scrim") { if (ev.target === b) closeTop(); return; }
    ev.preventDefault();
    var r = byId(b.getAttribute("data-id")), mid = b.getAttribute("data-m"), m = r && mid ? r.mails.filter(function (x) { return x.id === mid; })[0] : null;
    if (k === "x") closeTop();
    else if (k === "add") { H.edit = "new"; H.err = ""; render(); }
    else if (k === "mode") { setMode(b.getAttribute("data-m") === "list" ? "list" : "board"); render(); }
    else if (k === "closed") { H.showClosed = !H.showClosed; render(); }
    else if (k === "open" && r) { H.open = r.id; render(); }
    else if (k === "edit" && r) { H.edit = r.id; H.err = ""; render(); }
    else if (k === "next" && r) { var i = step(r); if (i >= 0 && i < NAMES.length - 1) moveTo(r, NAMES[i + 1]); }
    else if (k === "jump" && r) { var st = b.getAttribute("data-st"); if (NAMES.indexOf(st) >= 0 && st !== r.st) moveTo(r, st); }
    else if (k === "close" && r) { var cs = b.getAttribute("data-st"); if (CLOSED.indexOf(cs) >= 0) { moveTo(r, cs); } }
    else if (k === "reopen" && r) { var back = r.hist.slice().reverse().filter(function (h) { return NAMES.indexOf(h.st) >= 0 && h.st !== "Hired"; })[0]; moveTo(r, back ? back.st : "Applied"); }
    else if (k === "mail" && r) { openMail(r, b.getAttribute("data-kind") === "hired" ? "hired" : b.getAttribute("data-kind") === "online" ? "online" : "f2f"); render(); }
    else if (k === "mkind" && H.mail) { H.mail.kind = b.getAttribute("data-kind") === "online" ? "online" : "f2f"; H.mail.dirty = false; H.mail.subjDirty = false; var t = tpl(H.mail.kind, byId(H.mail.id), H.mail); H.mail.subject = t.subject; H.mail.body = t.body; render(); }
    else if (k === "msend" && H.mail) sendForApproval();
    else if (k === "mview" && r && m) { viewMail(r, m, false); render(); }
    else if (k === "medit" && r && m && m.st === "waiting") { viewMail(r, m, true); render(); }
    else if (k === "mok" && r && m && m.st === "waiting") approve(r, m);
    else if (k === "mno" && r && m && m.st === "waiting") {
      if (!approver()) return;
      m.st = "declined"; m.okBy = myName(); m.ok = today(); m.why = "Not approved"; H.mail = null; save(); render(); toast("Not approved. Nothing was sent.");
    }
    else if (k === "msent" && r && m) { m.st = "sent"; m.sent = today(); save(); render(); toast("Marked as sent."); }
    else if (k === "cvpick" && r && L.cv) L.cv.pick(r);
    else if (k === "cvview" && r && L.cv) L.cv.view(r);
    else if (k === "del" && r) {
      ask("Delete this applicant?", "<b>" + esc(r.name) + "</b> and their emails will be removed. Their resume stays in Files &gt; Resumes.", "Delete", function () {
        S.data.lists.applicants = rows().filter(function (x) { return x.id !== r.id; }); H.open = null; save(); render(); toast("Deleted.");
      });
    }
  });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && S.view === "applicants" && (H.mail || H.edit || H.open)) { ev.stopPropagation(); closeTop(); } }, true);

  /* ---------- form fields ---------- */
  document.addEventListener("input", function (ev) {
    var el = ev.target; if (S.view !== "applicants" || !H.mail || !el || !el.getAttribute) return;
    var k = el.getAttribute("data-zhm"); if (!k) return;
    H.mail[k] = el.value;
    if (k === "body") H.mail.dirty = true; else if (k === "subject") H.mail.subjDirty = true; else if (k !== "to") retemplate();
  });
  document.addEventListener("change", function (ev) {
    var el = ev.target; if (S.view !== "applicants" || !el || !el.getAttribute) return;
    if (el.getAttribute("data-zhm") && H.mail) { H.mail[el.getAttribute("data-zhm")] = el.value; if (["date", "time", "platform"].indexOf(el.getAttribute("data-zhm")) >= 0) retemplate(); return; }
    var k = el.getAttribute("data-zhc"); if (!k) return;
    var r = byId(el.getAttribute("data-id")); if (!r) return;
    if (k === "doc") { var dk = el.getAttribute("data-doc"); if (el.checked) r.docs[dk] = today(); else delete r.docs[dk]; save(); render(); return; }
    if (k === "ivd" || k === "start") { r[k] = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : ""; save(); render(); toast(k === "ivd" ? "Interview date saved." : "Start date saved."); return; }
    if (k === "ivt") { r.ivt = /^\d{2}:\d{2}/.test(el.value) ? el.value.slice(0, 5) : ""; save(); return; }
    if (k === "note") { r.note = String(el.value || "").slice(0, 500); save(); toast("Note saved."); }
  });
  document.addEventListener("submit", function (ev) {
    var fm = ev.target; if (!fm || fm.getAttribute("data-form") !== "z1hire") return;
    ev.preventDefault();
    var g = function (id) { var e = document.getElementById(id); return e ? String(e.value || "").trim() : ""; };
    var v = { name: g("zh-name").slice(0, 120), role: g("zh-role"), email: g("zh-email").slice(0, 160), mobile: g("zh-mobile").slice(0, 40), date: g("zh-date") }, st = g("zh-st");
    H.err = !v.name ? "Fill in the name." : v.email && !EMAIL_RE.test(v.email) ? "Check the email address." : v.mobile && !/^[+\d][\d\s()-]{6,}$/.test(v.mobile) ? "Check the mobile number." : "";
    if (H.err) { render(); return; }
    var cvIn = document.getElementById("zh-cv"), file = cvIn && cvIn.files && cvIn.files[0], r;
    if (H.edit === "new") {
      r = { id: uid("zl"), at: today(), name: v.name, role: v.role, email: v.email, mobile: v.mobile, date: v.date, st: NAMES.concat(CLOSED).indexOf(st) >= 0 ? st : "Applied" };
      r.hist = [{ st: r.st, d: v.date || r.at }]; r.docs = {}; r.mails = [];
      rows().push(r); H.edit = null; H.open = r.id; save(); render(); toast("Applicant added.");
    } else {
      r = byId(H.edit); if (!r) { H.edit = null; render(); return; }
      Object.keys(v).forEach(function (k) { r[k] = v[k]; }); H.edit = null;
      if (st !== r.st && NAMES.concat(CLOSED).indexOf(st) >= 0) { moveTo(r, st); } else { save(); render(); toast("Saved changes."); }
    }
    if (file && r && L.cv) L.cv.upload(r, file);
  });

  /* ---------- drag a card to another step ---------- */
  var dragId = null;
  document.addEventListener("dragstart", function (ev) { var c = ev.target && ev.target.closest && ev.target.closest(".z1h-card"); if (!c) return; dragId = c.getAttribute("data-zhid"); try { ev.dataTransfer.setData("text/plain", dragId); ev.dataTransfer.effectAllowed = "move"; } catch (e) { /* old browsers */ } });
  document.addEventListener("dragover", function (ev) { var col = dragId && ev.target && ev.target.closest && ev.target.closest(".z1h-col"); if (!col) return; ev.preventDefault(); document.querySelectorAll(".z1h-col.drop").forEach(function (x) { if (x !== col) x.classList.remove("drop"); }); col.classList.add("drop"); });
  document.addEventListener("drop", function (ev) {
    var col = dragId && ev.target && ev.target.closest && ev.target.closest(".z1h-col"); if (!col) return;
    ev.preventDefault(); var r = byId(dragId), st = col.getAttribute("data-zhcol"); dragId = null;
    if (r && st && st !== r.st) moveTo(r, st); else render();
  });
  document.addEventListener("dragend", function () { dragId = null; document.querySelectorAll(".z1h-col.drop").forEach(function (x) { x.classList.remove("drop"); }); });

  /* ---------- look ---------- */
  var css = document.createElement("style");
  css.textContent =
    ".z1h-board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(190px,1fr);gap:10px;overflow-x:auto;padding-bottom:6px;-webkit-overflow-scrolling:touch}" +
    ".z1h-col{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:8px;min-height:160px}" +
    ".z1h-col.drop{outline:2px dashed var(--gold);outline-offset:-2px}" +
    ".z1h-col header{padding:2px 2px 4px;border-bottom:1px solid var(--line)}" +
    ".z1h-num{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--brand-soft);color:var(--brand);font-size:11px;margin-right:6px}" +
    ".z1h-empty{padding:10px 4px;text-align:center}" +
    ".z1h-card{background:var(--card,var(--bg,#fff));border:1px solid var(--line);border-radius:10px;padding:9px;cursor:grab;box-shadow:0 1px 2px rgba(0,0,0,.05)}" +
    ".z1h-card:hover{border-color:var(--gold)}" +
    ".z1h-name{all:unset;cursor:pointer;font-weight:700;color:var(--brand);overflow-wrap:anywhere}.z1h-name:hover,.z1h-name:focus-visible{text-decoration:underline}" +
    ".z1h-scrim{position:fixed;inset:0;background:rgba(10,20,40,.45);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto}" +
    ".z1h-modal{position:relative;width:100%;max-width:820px;background:var(--card,var(--bg,#fff));box-shadow:0 20px 60px rgba(0,0,0,.3)}" +
    ".z1h-x{position:absolute;top:8px;right:10px;border:0;background:none;font-size:24px;line-height:1;cursor:pointer;color:var(--muted)}" +
    ".z1h-track{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:6px;list-style:none;padding:0;margin:0}" +
    ".z1h-track button{all:unset;box-sizing:border-box;width:100%;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center;font-size:11.5px;padding:6px 4px;border-radius:10px;border:1px solid var(--line);color:var(--muted)}" +
    ".z1h-track button:hover,.z1h-track button:focus-visible{border-color:var(--gold)}" +
    ".z1h-track button.done{color:var(--ink,inherit)}.z1h-track button.on{background:var(--brand-soft);border-color:var(--brand);color:var(--brand);font-weight:700}" +
    ".z1h-dot{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--line);font-size:11px;font-weight:700}" +
    ".z1h-track .done .z1h-dot{background:var(--ok-soft);color:var(--ok)}.z1h-track .on .z1h-dot{background:var(--brand);color:#fff}" +
    ".z1h-now{background:var(--gold-soft);border-radius:10px;padding:10px 12px;font-size:13.5px}" +
    "@media (max-width:600px){.z1h-board{grid-auto-columns:78%}.z1h-scrim{padding:8px}}";
  document.head.appendChild(css);

  /* ---------- for Leo (agentlive.js) and HR ---------- */
  window.Z1Hire = { steps: NAMES.slice(), closed: CLOSED.slice(), waiting: waiting };
  L.steps = NAMES.slice(); L.closed = CLOSED.slice();
  L.next = function (r) { fix(r); var i = step(r); return i >= 0 ? STEPS[i][2] : ""; };
  L.task = function (r) { fix(r); var i = step(r); return i >= 0 && STEPS[i][4] ? STEPS[i][4] + " " + r.name : ""; };
  L.days = function (r) { fix(r); return days(r); };
  L.waiting = function () { return waiting(); };
})();
