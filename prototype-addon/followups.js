/* zero1office add-on: Follow-ups, the daily list of pending requirements (Paolo, 2026-12-02:
   "Follow-ups: a daily list of pending requirements, with drafted emails for Karla to approve").
   - Karla or the assistant adds what is pending: a client's signed form, proof of payment, an insurer's reply...
   - Every morning Felix writes a follow-up email for each item due a chase today. The emails wait at the top of
     the page until a Super Admin (Karla or Paolo) approves them; "Approve all" clears the day in one go.
   - An approved email becomes a draft in karla@ask-karla.com Outlook Drafts (z1-outlook, which never sends by
     itself). Elsewhere it opens in the email app.
   - After each approved email the next chase is set 2 working days later. After 3 emails with no reply, or 2 days
     past the due date, the item goes to "Needs Karla": she calls, waives it or keeps chasing.
   Rows live in S.data.followups; the rules in S.data.fuCfg. Only a short description of what is missing is kept:
   ID, card, account and phone numbers are refused, and documents go straight to the insurer. */
(function () {
  if (typeof VIEWS !== "object" || !VIEWS || typeof NAV === "undefined" || window.Z1Follow) return;
  if (!Array.isArray(S.data.followups)) S.data.followups = [];

  /* ---------- rules ---------- */
  var DEF = { every: 2, tries: 3, late: 2 };
  function cfg() {
    var c = S.data.fuCfg && typeof S.data.fuCfg === "object" ? S.data.fuCfg : {};
    var n = function (v, lo, hi, d) { v = Math.round(+v); return v >= lo && v <= hi ? v : d; };
    return { every: n(c.every, 1, 30, DEF.every), tries: n(c.tries, 1, 10, DEF.tries), late: n(c.late, 0, 60, DEF.late) };
  }
  var KINDS = [["doc", "Document / requirement"], ["sign", "Signature"], ["pay", "Payment"], ["ins", "Insurer reply"], ["reply", "Client decision"], ["other", "Other"]];
  var KIND = {}; KINDS.forEach(function (k) { KIND[k[0]] = k[1]; });
  var QUICK = [
    ["Signed application form", "sign", "client"], ["Health declaration form", "doc", "client"], ["Proof of payment", "pay", "client"],
    ["Census / employee list for the group quote", "doc", "client"], ["Decision on the proposal", "reply", "client"],
    ["Reply on the application", "ins", "insurer"], ["Quote for our client", "ins", "insurer"], ["Official receipt", "ins", "insurer"],
    ["Member cards / policy contract", "ins", "insurer"],
  ];
  var ST = { open: "To chase", waiting: "Waiting on reply", karla: "Needs Karla", done: "Received", waived: "Waived" };
  var TONE = { open: "info", waiting: "off", karla: "warn", done: "ok", waived: "off" };
  var EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
  var LONG_NUM = /[0-9][0-9 -]{7,}[0-9]/, MINIMAL = "Leave out ID, card, account and phone numbers. Keep those with the insurer.";
  var SIGN = "Kind regards,\nKarla Luansing\nAsk Karla\nkarla@ask-karla.com";

  /* ---------- dates ---------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { return iso(new Date()); }
  function addWork(from, n) { var d = new Date(from + "T12:00:00"), k = 0; while (k < n) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) k++; } return iso(d); }
  function daysBetween(a, b) { return Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function nice(d) { return /^\d{4}-\d{2}-\d{2}/.test(d || "") ? MON[+d.slice(5, 7) - 1] + " " + (+d.slice(8, 10)) : ""; }
  function longD(d) { return /^\d{4}-\d{2}-\d{2}/.test(d || "") ? MONTHS[+d.slice(5, 7) - 1] + " " + (+d.slice(8, 10)) : ""; }

  /* ---------- people ---------- */
  function me() { var m = window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); return m || null; }
  function approver() { var m = me(); return !!m && m.role === "Super Admin"; }
  function myName() { var m = me(); return (m && (m.name || m.email)) || "Someone"; }
  function felix() { return typeof nn === "function" ? nn("felix") : "Felix"; }

  /* ---------- rows ---------- */
  function rows() { if (!Array.isArray(S.data.followups)) S.data.followups = []; S.data.followups.forEach(fix); return S.data.followups; }
  function fix(r) { if (!Array.isArray(r.mails)) r.mails = []; if (!Array.isArray(r.hist)) r.hist = []; if (!ST[r.st]) r.st = "open"; r.tries = +r.tries || 0; if (!r.next) r.next = today(); }
  function byId(id) { return rows().filter(function (r) { return r.id === id; })[0]; }
  function closed(r) { return r.st === "done" || r.st === "waived"; }
  function log(r, t) { r.hist.push({ d: new Date().toISOString(), t: t, by: myName() }); }
  function pending(r) { return r.mails.filter(function (m) { return m.st === "waiting"; })[0] || null; }
  function waiting() { var out = []; rows().forEach(function (r) { var m = pending(r); if (m && !closed(r)) out.push([r, m]); }); return out; }
  function late(r) { return r.due && !closed(r) ? daysBetween(r.due, today()) : -1; }
  function who(r) { return r.party === "insurer" ? (r.ins || "the insurer") : (r.name || "the client"); }

  /* ---------- Felix's email ---------- */
  function draft(r) {
    var n = r.tries + 1, item = String(r.what || "").trim(), low = item.charAt(0).toLowerCase() + item.slice(1);
    var ref = r.ref ? " (ref. " + r.ref + ")" : "", d = r.due ? longD(r.due) : "", past = r.due && r.due < today();
    var subject, body;
    if (r.party === "insurer") {
      var forC = r.name ? " for our client " + r.name : "";
      subject = (n > 1 ? "Follow-up: " : "Request for update: ") + item + ref;
      body = "Hi " + (r.ins ? r.ins + " team" : "team") + ",\n\n" +
        (n === 1 ? "May we ask for an update on the " + low + ref + forC + "?"
          : n === 2 ? "Following up on the " + low + ref + forC + ". Could you share an update or the expected date?"
          : "This is our follow-up no. " + n + " on the " + low + ref + forC + ". Could you please escalate it on your side so we can update our client today?") +
        (d ? (past ? " It was due on " + d + "." : " We hope to have it by " + d + ".") : "") + "\n\nThank you.\n\n" + SIGN;
    } else {
      var first = String(r.name || "").trim().split(/\s+/)[0] || "there";
      var need = r.kind === "sign" ? "your signature on the " + low.replace(/^signed\s+/, "") : r.kind === "reply" ? "your " + low : "the " + low;
      var app = r.ins ? " so we can move your " + r.ins + " application forward" : "";
      subject = (n > 1 ? "Follow-up: " : "Reminder: ") + item + (r.ins ? " for your " + r.ins + " application" : "");
      body = "Hi " + first + ",\n\n" +
        (n === 1 ? "I hope you're well. Just a friendly reminder that we still need " + need + app + "."
          : n === 2 ? "Following up on " + need + "." + (d ? (past ? " " + (r.ins || "The insurer") + " needed it by " + d + "." : " " + (r.ins || "The insurer") + " needs it by " + d + ".") : "")
          : "Checking in once more on " + need + ". We don't want your application to be held up. Is there anything I can help with?") +
        (n === 1 && d ? (past ? " It was due on " + d + "." : " The deadline is " + d + ".") : "") +
        "\n\nJust reply to this email if you have any questions.\n\n" + SIGN;
    }
    return { subject: subject, body: body };
  }
  function html(t) { return '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">' + esc(t).replace(/\n/g, "<br>") + "</div>"; }

  function write(r) {
    var e = draft(r);
    r.mails.push({ id: uid("fm"), n: r.tries + 1, to: r.to || "", subject: e.subject, body: e.body, st: "waiting", at: today(), by: felix() });
  }
  /* ---------- the daily run: escalate what is overdue, then Felix drafts today's emails ---------- */
  function daily() {
    var c = cfg(), t = today(), changed = false;
    rows().forEach(function (r) {
      if (closed(r) || r.st === "karla") return;
      if (late(r) >= c.late) { r.st = "karla"; r.why = late(r) + " days past the due date"; log(r, "Sent to Karla: " + r.why); changed = true; return; }
      if (r.next > t || pending(r) || r.mails.some(function (m) { return m.at === t; })) return;
      write(r); changed = true;
    });
    if (changed) save();
    return changed;
  }

  /* ---------- approving ---------- */
  function afterSent(r) {
    var c = cfg();
    r.tries += 1; r.last = today(); r.next = addWork(today(), c.every);
    if (r.tries >= c.tries) { r.st = "karla"; r.why = "No reply after " + r.tries + " emails"; log(r, "Sent to Karla: " + r.why); }
    else r.st = "waiting";
  }
  function approve(r, m, quiet) {
    if (!approver()) { toast("Only Karla or Paolo can approve follow-up emails."); return Promise.resolve(false); }
    if (!EMAIL_RE.test(m.to || "")) { if (!quiet) { F.mail = { id: r.id, mid: m.id, edit: true }; F.err = "Add the email address first."; render(); } return Promise.resolve(false); }
    m.st = "approved"; m.ok = today(); m.okBy = myName(); afterSent(r); log(r, "Email " + m.n + " approved by " + myName());
    if (F.mail && F.mail.mid === m.id) F.mail = null;
    save(); render();
    var OL = window.Z1Host && window.Z1Host.outlook;
    if (OL && OL.create) {
      return OL.create({ to: m.to, subject: m.subject, html: html(m.body) }).then(function (d) {
        m.st = "drafted"; m.link = d && d.webLink ? String(d.webLink) : ""; save(); render();
        if (!quiet) toast("Approved. It's in karla@ask-karla.com Drafts: open it in Outlook and press Send.");
        return true;
      }, function (e) { save(); render(); toast("Approved, but Outlook didn't save the draft (" + ((e && e.message) || "error") + "). Use Open in email app."); return false; });
    }
    if (!quiet) { toast("Approved. Your email app opens with the message ready to send."); mailto(m); }
    return Promise.resolve(true);
  }
  function approveAll() {
    var list = waiting().filter(function (x) { return EMAIL_RE.test(x[1].to || ""); });
    if (!list.length) { toast("Each email needs an address before it can be approved."); return; }
    var n = 0, chain = Promise.resolve();
    list.forEach(function (x) { chain = chain.then(function () { return approve(x[0], x[1], true).then(function (ok) { if (ok) n++; }); }); });
    chain.then(function () {
      var OL = window.Z1Host && window.Z1Host.outlook;
      toast(OL && OL.create ? n + " of " + list.length + " follow-up emails are in Outlook Drafts. Open Outlook and press Send on each." : "Approved " + n + ". Use Open in email app on each one.");
    });
  }
  function mailto(m) {
    var a = document.createElement("a");
    a.href = "mailto:" + encodeURIComponent(m.to) + "?subject=" + encodeURIComponent(m.subject) + "&body=" + encodeURIComponent(m.body);
    a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
  }
  function setSt(r, st, t) { r.st = st; if (st !== "karla") r.why = ""; if (closed(r)) { r.closed = today(); r.mails.forEach(function (m) { if (m.st === "waiting") { m.st = "declined"; m.why = "Item closed"; } }); } else r.closed = ""; log(r, t); }

  /* ---------- the page ---------- */
  var F = { open: null, edit: null, mail: null, rules: false, err: "", showClosed: false };
  function pill(st) { return '<span class="s s-' + TONE[st] + '">' + esc(ST[st]) + "</span>"; }
  function tile(label, n, tone, hint) { return '<div class="card pad z1f-tile"><div class="small muted">' + esc(label) + '</div><div class="z1f-num" style="color:var(--' + tone + ')">' + n + '</div><div class="small muted">' + esc(hint) + "</div></div>"; }

  VIEWS.followups = function () {
    daily();
    var all = rows(), c = cfg(), can = approver(), w = waiting(), t = today();
    var nk = all.filter(function (r) { return r.st === "karla"; }), open = all.filter(function (r) { return !closed(r); });
    var wait = open.filter(function (r) { return r.st === "waiting" && !pending(r); });
    var weekAgo = iso(new Date(Date.now() - 6 * 864e5)), got = all.filter(function (r) { return r.st === "done" && r.closed >= weekAgo; }).length;
    var head = '<div class="ph"><div><h2>Follow-ups</h2><p>Every requirement or reply we are waiting for. Each morning ' + esc(felix()) + " writes the follow-up emails due today. " +
      (can ? "Read them, then approve: each one lands in your Outlook Drafts, ready to send." : "Karla or Paolo approves them before they go out.") +
      " After " + c.tries + " emails with no reply it comes back to Karla.</p></div>" +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' + (can ? '<button class="btn" data-zf="rules">Chase rules</button>' : "") + '<button class="btn gold" data-zf="add">+ Add follow-up</button></div></div>';
    var tiles = '<div class="z1f-tiles">' + tile("Emails to approve today", w.length, w.length ? "warn" : "muted", can ? "Approve to save them in Outlook" : "Waiting for Karla") +
      tile("Needs Karla", nk.length, nk.length ? "bad" : "muted", "No reply or past due") + tile("Waiting on reply", wait.length, "ink", "Next chase is set") +
      tile("Received this week", got, "ok", "Closed as received") + "</div>";
    var today_ = w.length ? '<div class="card pad stack z1f-sec" style="border-color:var(--warn)"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><h3 style="margin:0">Today\'s follow-up emails <span class="pill">' + w.length + "</span></h3>" +
      (can && w.length > 1 ? '<button class="btn pri" data-zf="okall">Approve all ' + w.length + "</button>" : "") + "</div>" +
      w.map(function (x) {
        var r = x[0], m = x[1], noTo = !EMAIL_RE.test(m.to || "");
        return '<div class="row z1f-row"><span class="small"><b>' + esc(r.what) + "</b> · " + esc(who(r)) + ' <span class="muted">· email ' + m.n + " of " + c.tries + (r.due ? " · due " + esc(nice(r.due)) : "") + "</span><br>" +
          '<span class="muted">' + (noTo ? '<span style="color:var(--bad)">No email address yet</span>' : "To " + esc(m.to)) + " · " + esc(m.subject) + "</span></span>" +
          '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-zf="mview" data-id="' + r.id + '" data-m="' + m.id + '">Read / edit</button>' +
          (can ? '<button class="btn sm pri" data-zf="mok" data-id="' + r.id + '" data-m="' + m.id + '"' + (noTo ? ' title="Add the email address first"' : "") + ">Approve</button>" : "") + "</span></div>";
      }).join("") + "</div>"
      : open.length ? '<div class="card pad z1f-sec small muted">No follow-up emails to approve today. ' + esc(felix()) + " writes the next ones on their chase day.</div>" : "";
    var karla = nk.length ? '<div class="card pad stack z1f-sec" style="border-color:var(--bad)"><h3 style="margin:0">Needs Karla <span class="pill">' + nk.length + '</span></h3><p class="small muted" style="margin:0">' + esc(felix()) + " stopped emailing these. Call them, waive it, or keep chasing.</p>" +
      nk.map(function (r) {
        return '<div class="row z1f-row"><span class="small"><button class="z1f-name" data-zf="open" data-id="' + r.id + '">' + esc(r.what) + "</button> · " + esc(who(r)) + ' <span class="muted">· ' + esc(r.why || "") + "</span></span>" +
          '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-zf="again" data-id="' + r.id + '">Keep chasing</button><button class="btn sm" data-zf="got" data-id="' + r.id + '">Received</button>' +
          (can ? '<button class="btn sm" data-zf="waive" data-id="' + r.id + '">Waive</button>' : "") + "</span></div>";
      }).join("") + "</div>" : "";
    var list = open.slice().sort(function (a, b) { return (a.st === "karla" ? 0 : 1) - (b.st === "karla" ? 0 : 1) || String(a.next).localeCompare(String(b.next)); });
    var table = open.length ? '<div class="card pad"><h3 style="margin:0 0 8px">All open</h3><div class="tblwrap"><table class="t" style="min-width:760px"><tr><th>What is pending</th><th>Waiting on</th><th>Status</th><th>Due</th><th>Next email</th><th>Emails</th><th></th></tr>' +
      list.map(function (r) {
        var lt = late(r);
        return '<tr><td><button class="z1f-name" data-zf="open" data-id="' + r.id + '">' + esc(r.what) + '</button><div class="small muted">' + esc(KIND[r.kind] || "") + (r.ref ? " · " + esc(r.ref) : "") + "</div></td>" +
          "<td>" + esc(who(r)) + '<div class="small muted">' + (r.party === "insurer" ? "Insurer" + (r.name ? " · for " + esc(r.name) : "") : "Client" + (r.ins ? " · " + esc(r.ins) : "")) + "</div></td>" +
          "<td>" + pill(r.st) + "</td><td" + (lt > 0 ? ' style="color:var(--bad);font-weight:600"' : "") + ">" + esc(nice(r.due) || "—") + "</td>" +
          "<td>" + (r.st === "karla" ? "—" : pending(r) ? "Today" : r.next <= t ? "Today" : esc(nice(r.next))) + "</td><td>" + r.tries + "/" + c.tries + '</td><td style="text-align:right"><button class="btn sm" data-zf="open" data-id="' + r.id + '">Open</button></td></tr>';
      }).join("") + "</table></div></div>"
      : '<div class="card pad"><div class="empty">Nothing pending. Use <b>+ Add follow-up</b> for each requirement or reply you are waiting for, e.g. a client\'s signed application form or an insurer\'s reply. ' + esc(felix()) + " then writes the follow-up emails for you to approve.</div></div>";
    var shut = all.filter(closed);
    var done = shut.length ? '<div class="card pad" style="margin-top:12px"><button class="btn sm" data-zf="closed" aria-expanded="' + F.showClosed + '">' + (F.showClosed ? "Hide" : "Show") + " closed (" + shut.length + ")</button>" +
      (F.showClosed ? '<div class="stack" style="margin-top:8px">' + shut.slice().reverse().map(function (r) {
        return '<div class="row z1f-row"><span class="small"><button class="z1f-name" data-zf="open" data-id="' + r.id + '">' + esc(r.what) + "</button> · " + esc(who(r)) + " " + pill(r.st) + ' <span class="muted">' + esc(nice(r.closed)) + '</span></span><button class="btn sm" data-zf="reopen" data-id="' + r.id + '">Reopen</button></div>';
      }).join("") + "</div>" : "") + "</div>" : "";
    var pop = F.rules ? rulesBox() : F.mail ? mailBox() : F.edit ? form() : F.open && byId(F.open) ? detail(byId(F.open)) : "";
    return head + tiles + today_ + karla + table + done + pop;
  };

  /* ---------- windows ---------- */
  function modal(label, inner) {
    return '<div class="z1f-scrim" data-zf="scrim"><div class="z1f-modal card pad stack" role="dialog" aria-modal="true" aria-label="' + esc(label) + '"><button class="z1f-x" data-zf="x" aria-label="Close">×</button>' + inner + "</div></div>";
  }
  function detail(r) {
    var c = cfg(), can = approver(), cl = closed(r);
    var stTxt = { waiting: "Waiting for approval", approved: "Approved", drafted: "Approved · in Outlook Drafts", sent: "Sent", declined: "Not approved" };
    var mails = r.mails.length ? r.mails.slice().reverse().map(function (m) {
      return '<div class="row z1f-row"><span class="small"><b>Email ' + m.n + '</b> <span class="muted">· ' + esc(nice(m.at)) + " · " + esc(m.subject) + "</span><br>" +
        '<span style="color:var(--' + (m.st === "waiting" ? "warn" : m.st === "declined" ? "bad" : "ok") + ')">' + esc(stTxt[m.st] || m.st) + "</span>" + (m.okBy ? ' <span class="muted">by ' + esc(m.okBy) + "</span>" : "") + (m.why ? ' <span class="muted">· ' + esc(m.why) + "</span>" : "") + "</span>" +
        '<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-zf="mview" data-id="' + r.id + '" data-m="' + m.id + '">' + (m.st === "waiting" ? "Read / edit" : "Read") + "</button>" +
        (m.st === "drafted" && m.link ? '<a class="btn sm" href="' + esc(m.link) + '" target="_blank" rel="noopener">Open in Outlook</a>' : "") +
        (m.st === "approved" ? '<button class="btn sm" data-zf="mmail" data-id="' + r.id + '" data-m="' + m.id + '">Open in email app</button>' : "") + "</span></div>";
    }).join("") : '<p class="small muted" style="margin:0">No emails yet. ' + esc(felix()) + " writes the first one on " + esc(nice(r.next) || "the chase day") + ".</p>";
    var hist = r.hist.length ? '<details><summary class="small"><b>History</b></summary><ul class="small" style="margin:6px 0 0;padding-left:18px">' + r.hist.slice().reverse().map(function (h) {
      return "<li>" + esc(nice(h.d)) + " · " + esc(h.t) + ' <span class="muted">· ' + esc(h.by || "") + "</span></li>"; }).join("") + "</ul></details>" : "";
    var acts = cl ? '<button class="btn sm" data-zf="reopen" data-id="' + r.id + '">Reopen</button>'
      : '<button class="btn sm pri" data-zf="got" data-id="' + r.id + '">Received</button>' +
        (r.st === "karla" ? '<button class="btn sm" data-zf="again" data-id="' + r.id + '">Keep chasing</button>' : '<button class="btn sm" data-zf="tokarla" data-id="' + r.id + '">Send to Karla</button>') +
        (can ? '<button class="btn sm" data-zf="waive" data-id="' + r.id + '">Waive</button>' : "");
    return modal("Follow-up: " + r.what,
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap"><div><h2 style="margin:0">' + esc(r.what) + '</h2><div class="small muted">' + esc(KIND[r.kind] || "") + " · waiting on " + esc(who(r)) + " · " + pill(r.st) + "</div></div>" +
      '<div style="display:flex;gap:6px"><button class="btn sm" data-zf="edit" data-id="' + r.id + '">Edit details</button>' + (can ? '<button class="btn sm danger" data-zf="del" data-id="' + r.id + '">Delete</button>' : "") + "</div></div>" +
      '<div class="small z1f-kv"><span><b>Due</b> ' + esc(nice(r.due) || "No date") + "</span><span><b>Next email</b> " + (cl || r.st === "karla" ? "—" : esc(nice(r.next))) + "</span><span><b>Emails</b> " + r.tries + " of " + c.tries + "</span><span><b>Email to</b> " + esc(r.to || "not set") + "</span>" + (r.ref ? "<span><b>Ref.</b> " + esc(r.ref) + "</span>" : "") + "</div>" +
      (r.why && r.st === "karla" ? '<div class="z1f-now"><b>Needs Karla:</b> ' + esc(r.why) + "</div>" : "") +
      (r.note ? '<p class="small" style="margin:0">' + esc(r.note) + "</p>" : "") +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' + acts + "</div>" +
      '<div><h4 style="margin:0 0 4px">Emails</h4>' + mails + "</div>" + hist);
  }
  function form() {
    var r = F.edit !== "new" ? byId(F.edit) : null, src = F.draft || r;  // F.draft keeps what was typed when a check fails
    var v = function (k) { return esc(src && src[k] != null ? String(src[k]) : ""); };
    var party = src ? src.party : "client";
    var quick = r ? "" : '<div><div class="small muted" style="margin-bottom:4px">Common items</div><div style="display:flex;gap:6px;flex-wrap:wrap">' + QUICK.map(function (q, i) {
      return '<button type="button" class="btn sm" data-zf="quick" data-i="' + i + '">' + esc(q[0]) + "</button>"; }).join("") + "</div></div>";
    var ins = (typeof window.Z1Lists === "object" && window.Z1Lists && window.Z1Lists.insurers) ? window.Z1Lists.insurers() : ["Maxicare", "Medicard", "Intellicare", "IMS", "KHL", "FWD"];
    return modal(r ? "Edit follow-up" : "Add follow-up",
      '<form class="stack" data-form="z1fu"><h3 style="margin:0">' + (r ? "Edit follow-up" : "Add what we are waiting for") + "</h3>" + quick +
      '<label class="fld" for="zf-what">What is pending<input class="inp" id="zf-what" maxlength="140" value="' + v("what") + '" placeholder="e.g. Signed application form"><span class="muted small">Describe the item, not its contents. IDs, medical and payment papers go straight to the insurer.</span></label>' +
      '<div class="two"><label class="fld" for="zf-party">Waiting on<select class="inp" id="zf-party"><option value="client"' + (party !== "insurer" ? " selected" : "") + '>The client</option><option value="insurer"' + (party === "insurer" ? " selected" : "") + ">The insurer</option></select></label>" +
      '<label class="fld" for="zf-kind">Type<select class="inp" id="zf-kind">' + KINDS.map(function (k) { return '<option value="' + k[0] + '"' + ((src ? src.kind : "doc") === k[0] ? " selected" : "") + ">" + esc(k[1]) + "</option>"; }).join("") + "</select></label></div>" +
      '<div class="two"><label class="fld" for="zf-name">Client or company name<input class="inp" id="zf-name" maxlength="120" value="' + v("name") + '" placeholder="e.g. Ana Reyes"></label>' +
      '<label class="fld" for="zf-ins">Insurer<input class="inp" id="zf-ins" list="zf-insl" maxlength="60" value="' + v("ins") + '" placeholder="e.g. Maxicare"><datalist id="zf-insl">' + ins.map(function (x) { return '<option value="' + esc(x) + '">'; }).join("") + "</datalist></label></div>" +
      '<div class="two"><label class="fld" for="zf-to">Send the follow-up to (email)<input class="inp" id="zf-to" type="email" maxlength="160" value="' + v("to") + '" placeholder="client or insurer email"></label>' +
      '<label class="fld" for="zf-ref">Reference (optional)<input class="inp" id="zf-ref" maxlength="40" value="' + v("ref") + '" placeholder="Application, SOA or policy ref."></label></div>' +
      '<div class="two"><label class="fld" for="zf-due">Due date (optional)<input class="inp" id="zf-due" type="date" value="' + v("due") + '"></label>' +
      '<label class="fld" for="zf-next">First email on<input class="inp" id="zf-next" type="date" value="' + (src ? v("next") : today()) + '"></label></div>' +
      '<label class="fld" for="zf-note">Note (optional)<input class="inp" id="zf-note" maxlength="300" value="' + v("note") + '" placeholder="e.g. Client is abroad until Friday"></label>' +
      '<p class="small" style="color:var(--bad,#c0392b);margin:0" role="alert">' + esc(F.err) + "</p>" +
      '<div style="display:flex;gap:8px"><button class="btn pri" type="submit">' + (r ? "Save changes" : "Add follow-up") + '</button><button class="btn" type="button" data-zf="x">Cancel</button></div></form>');
  }
  function mailBox() {
    var M = F.mail, r = byId(M.id), m = r && r.mails.filter(function (x) { return x.id === M.mid; })[0]; if (!m) return "";
    var ed = m.st === "waiting", can = approver();
    return modal("Email to " + who(r),
      "<h3 style=\"margin:0\">Follow-up email " + m.n + " · " + esc(r.what) + "</h3>" +
      '<p class="small muted" style="margin:0">Written by ' + esc(m.by || felix()) + " on " + esc(nice(m.at)) + ". " + (ed ? "Change anything you like before approving." : "") + "</p>" +
      '<label class="fld">To<input class="inp" type="email" id="zf-mto" maxlength="160" value="' + esc(m.to || "") + '"' + (ed ? "" : " readonly") + ' placeholder="Email address"></label>' +
      '<label class="fld">Subject<input class="inp" id="zf-msub" maxlength="200" value="' + esc(m.subject) + '"' + (ed ? "" : " readonly") + "></label>" +
      '<label class="fld">Message<textarea class="inp" id="zf-mbody" rows="13" maxlength="6000"' + (ed ? "" : " readonly") + ">" + esc(m.body) + "</textarea></label>" +
      '<p class="small" style="color:var(--bad,#c0392b);margin:0" role="alert">' + esc(F.err) + "</p>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' + (ed ? (can ? '<button class="btn pri" data-zf="msaveok" data-id="' + r.id + '" data-m="' + m.id + '">Approve</button>' : "") +
        '<button class="btn" data-zf="msave" data-id="' + r.id + '" data-m="' + m.id + '">Save changes</button>' +
        (can ? '<button class="btn danger" data-zf="mno" data-id="' + r.id + '" data-m="' + m.id + '">Don\'t send</button>' : "") : "") +
      '<button class="btn" data-zf="x">Close</button></div>' +
      (ed && !can ? '<p class="muted small" style="margin:0">Nothing goes out until Karla or Paolo approves it.</p>' : ""));
  }
  function rulesBox() {
    var c = cfg();
    return modal("Chase rules", '<form class="stack" data-form="z1furules"><h3 style="margin:0">Chase rules</h3>' +
      '<label class="fld" for="zf-every">Working days between follow-up emails<input class="inp" id="zf-every" type="number" min="1" max="30" value="' + c.every + '"><span class="muted small">Weekends are skipped. Default 2.</span></label>' +
      '<label class="fld" for="zf-tries">Emails before it goes back to Karla<input class="inp" id="zf-tries" type="number" min="1" max="10" value="' + c.tries + '"><span class="muted small">Default 3.</span></label>' +
      '<label class="fld" for="zf-late">Days past the due date before it goes to Karla<input class="inp" id="zf-late" type="number" min="0" max="60" value="' + c.late + '"><span class="muted small">0 means on the due date. Default 2.</span></label>' +
      '<p class="small" style="color:var(--bad,#c0392b);margin:0" role="alert">' + esc(F.err) + "</p>" +
      '<div style="display:flex;gap:8px"><button class="btn pri" type="submit">Save</button><button class="btn" type="button" data-zf="x">Cancel</button></div></form>');
  }

  /* ---------- clicks ---------- */
  function closeTop() { if (F.rules) F.rules = false; else if (F.mail) F.mail = null; else if (F.edit) { F.edit = null; F.draft = null; } else F.open = null; F.err = ""; render(); }
  function mailFields(m) {
    var g = function (id) { var e = document.getElementById(id); return e ? String(e.value || "") : null; };
    var to = g("zf-mto"), s = g("zf-msub"), b = g("zf-mbody");
    if (to !== null) m.to = to.trim(); if (s !== null) m.subject = s.trim().slice(0, 200); if (b !== null) m.body = b.slice(0, 6000);
  }
  document.addEventListener("click", function (ev) {
    if (S.view !== "followups") return;
    var b = ev.target && ev.target.closest && ev.target.closest("[data-zf]"); if (!b) return;
    var k = b.getAttribute("data-zf");
    if (k === "scrim") { if (ev.target === b) closeTop(); return; }
    ev.preventDefault();
    var r = byId(b.getAttribute("data-id")), mid = b.getAttribute("data-m"), m = r && mid ? r.mails.filter(function (x) { return x.id === mid; })[0] : null;
    if (k === "x") closeTop();
    else if (k === "add") { F.edit = "new"; F.draft = null; F.err = ""; render(); }
    else if (k === "rules" && approver()) { F.rules = true; F.err = ""; render(); }
    else if (k === "closed") { F.showClosed = !F.showClosed; render(); }
    else if (k === "open" && r) { F.open = r.id; render(); }
    else if (k === "edit" && r) { F.edit = r.id; F.draft = null; F.err = ""; render(); }
    else if (k === "quick") {
      var q = QUICK[+b.getAttribute("data-i")]; if (!q) return;
      var w = document.getElementById("zf-what"), p = document.getElementById("zf-party"), kd = document.getElementById("zf-kind");
      if (w) w.value = q[0]; if (p) p.value = q[2]; if (kd) kd.value = q[1];
    }
    else if (k === "okall" && approver()) approveAll();
    else if (k === "mview" && r && m) { F.mail = { id: r.id, mid: m.id }; F.err = ""; render(); }
    else if ((k === "msave" || k === "msaveok") && r && m && m.st === "waiting") {
      mailFields(m);
      if (m.to && !EMAIL_RE.test(m.to)) { F.err = "Check the email address."; render(); return; }
      if (!r.to && m.to) r.to = m.to;
      if (k === "msaveok") { approve(r, m); return; }
      F.mail = null; save(); render(); toast("Saved. It still waits for approval.");
    }
    else if (k === "mok" && r && m && m.st === "waiting") approve(r, m);
    else if (k === "mno" && r && m && m.st === "waiting" && approver()) {
      m.st = "declined"; m.okBy = myName(); m.ok = today(); m.why = "Not sent"; r.next = addWork(today(), 1); log(r, "Email " + m.n + " not sent"); F.mail = null; save(); render(); toast("Not sent. " + felix() + " tries again on the next working day.");
    }
    else if (k === "mmail" && r && m) mailto(m);
    else if (k === "got" && r) { setSt(r, "done", "Marked received"); F.open = null; save(); render(); toast("Marked as received."); }
    else if (k === "waive" && r && approver()) { setSt(r, "waived", "Waived by " + myName()); F.open = null; save(); render(); toast("Waived. No more follow-ups."); }
    else if (k === "tokarla" && r) { r.st = "karla"; r.why = "Sent to Karla by " + myName(); r.mails.forEach(function (x) { if (x.st === "waiting") { x.st = "declined"; x.why = "Sent to Karla"; } }); log(r, r.why); save(); render(); toast("Sent to Karla."); }
    else if ((k === "again" || k === "reopen") && r) {
      if (k === "again") r.tries = 0;
      setSt(r, "open", k === "again" ? "Keep chasing (count starts again)" : "Reopened"); r.next = today(); if (r.due && late(r) >= cfg().late) r.due = "";
      if (!pending(r)) write(r);
      save(); render(); toast(felix() + " wrote a new follow-up email for approval.");
    }
    else if (k === "del" && r && approver()) {
      ask("Delete this follow-up?", "<b>" + esc(r.what) + "</b> and its emails will be removed. Drafts already in Outlook stay there.", "Delete", function () {
        S.data.followups = rows().filter(function (x) { return x.id !== r.id; }); F.open = null; save(); render(); toast("Deleted.");
      });
    }
  });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && S.view === "followups" && (F.rules || F.mail || F.edit || F.open)) { ev.stopPropagation(); closeTop(); } }, true);
  document.addEventListener("submit", function (ev) {
    var fm = ev.target, kind = fm && fm.getAttribute && fm.getAttribute("data-form"); if (kind !== "z1fu" && kind !== "z1furules") return;
    ev.preventDefault();
    var g = function (id) { var e = document.getElementById(id); return e ? String(e.value || "").trim() : ""; };
    if (kind === "z1furules") {
      if (!approver()) return;
      var c = { every: +g("zf-every"), tries: +g("zf-tries"), late: +g("zf-late") };
      F.err = !(c.every >= 1 && c.every <= 30 && c.every % 1 === 0) ? "Days between emails must be 1 to 30." : !(c.tries >= 1 && c.tries <= 10 && c.tries % 1 === 0) ? "Emails before Karla must be 1 to 10." : !(c.late >= 0 && c.late <= 60 && c.late % 1 === 0) ? "Days past due must be 0 to 60." : "";
      if (F.err) { render(); return; }
      S.data.fuCfg = c; F.rules = false; save(); render(); toast("Chase rules saved."); return;
    }
    var v = { what: g("zf-what").slice(0, 140), party: g("zf-party") === "insurer" ? "insurer" : "client", kind: KIND[g("zf-kind")] ? g("zf-kind") : "doc", name: g("zf-name").slice(0, 120),
      ins: g("zf-ins").slice(0, 60), to: g("zf-to").slice(0, 160), ref: g("zf-ref").slice(0, 40), due: g("zf-due"), next: g("zf-next") || today(), note: g("zf-note").slice(0, 300) };
    F.err = v.what.length < 3 ? "Say what is pending." : LONG_NUM.test(v.what) || LONG_NUM.test(v.note) ? MINIMAL : v.party === "insurer" && !v.ins ? "Fill in the insurer." :
      v.party === "client" && !v.name ? "Fill in the client or company name." : v.to && !EMAIL_RE.test(v.to) ? "Check the email address." : "";
    if (F.err) { F.draft = v; render(); return; }
    F.draft = null;
    if (F.edit === "new") {
      var r = { id: uid("fu"), at: today(), st: "open", tries: 0, mails: [], hist: [] };
      Object.keys(v).forEach(function (k) { r[k] = v[k]; }); log(r, "Added by " + myName());
      rows().push(r); F.edit = null; daily(); save(); render();
      toast(r.next <= today() ? "Added. " + felix() + "'s first email is waiting for approval." : "Added. " + felix() + " writes the first email on " + nice(r.next) + ".");
    } else {
      var x = byId(F.edit); if (!x) { F.edit = null; render(); return; }
      Object.keys(v).forEach(function (k) { x[k] = v[k]; }); log(x, "Details edited");
      var pm = pending(x); if (pm && !pm.edited) { var e = draft(x); pm.subject = e.subject; pm.body = e.body; pm.to = x.to; }
      F.edit = null; save(); render(); toast("Saved changes.");
    }
  });
  // remember that Karla changed the waiting email by hand, so editing the item does not overwrite it
  document.addEventListener("input", function (ev) {
    if (S.view !== "followups" || !F.mail || !ev.target || !/^zf-m(sub|body)$/.test(ev.target.id || "")) return;
    var r = byId(F.mail.id), m = r && r.mails.filter(function (x) { return x.id === F.mail.mid; })[0]; if (m) m.edited = true;
  });

  /* ---------- menu: under Today/Home, right after Approvals, with a badge for emails to approve ---------- */
  (function () {
    var g = NAV.filter(function (x) { return x[1].some(function (it) { return it[0] === "approvals"; }); })[0] || NAV[0];
    if (!g || g[1].some(function (it) { return it[0] === "followups"; })) return;
    var at = g[1].length; g[1].forEach(function (it, i) { if (it[0] === "approvals") at = i + 1; });
    g[1].splice(at, 0, ["followups", "Follow-ups", "fu"]);
  })();
  if (typeof badgeCount === "function") {
    var baseBadge = badgeCount;
    badgeCount = function (k) { if (k === "fu") { try { return waiting().length; } catch (e) { return 0; } } return baseBadge.apply(this, arguments); };
  }

  /* ---------- look ---------- */
  var css = document.createElement("style");
  css.textContent =
    ".z1f-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px}.z1f-num{font-size:26px;font-weight:700;line-height:1.2}" +
    ".z1f-sec{margin-bottom:12px}.z1f-row{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap}" +
    ".z1f-name{all:unset;cursor:pointer;font-weight:700;color:var(--brand);overflow-wrap:anywhere}.z1f-name:hover,.z1f-name:focus-visible{text-decoration:underline}" +
    ".z1f-kv{display:flex;gap:14px;flex-wrap:wrap}.z1f-now{background:var(--gold-soft);border-radius:10px;padding:10px 12px;font-size:13.5px}" +
    ".z1f-scrim{position:fixed;inset:0;background:rgba(10,20,40,.45);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow-y:auto}" +
    ".z1f-modal{position:relative;width:100%;max-width:760px;background:var(--card,var(--bg,#fff));box-shadow:0 20px 60px rgba(0,0,0,.3)}" +
    ".z1f-x{position:absolute;top:8px;right:10px;border:0;background:none;font-size:24px;line-height:1;cursor:pointer;color:var(--muted)}" +
    "@media (max-width:600px){.z1f-scrim{padding:8px}}";
  document.head.appendChild(css);

  // Felix writes the day's emails when the app opens, so Kara's briefing and the menu badge are current
  setTimeout(function () { try { if (daily() && typeof renderNav === "function") renderNav(); } catch (e) { /* first draw */ } }, 0);
  if (S.view === "followups") setTimeout(function () { try { render(); } catch (e) { /* first draw */ } }, 0);

  /* ---------- for Felix (agentlive.js) and Kara ---------- */
  window.Z1Follow = { rows: rows, waiting: waiting, daily: daily, cfg: cfg, draft: draft, karla: function () { return rows().filter(function (r) { return r.st === "karla"; }); } };
})();
