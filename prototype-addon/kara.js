/* zero1office add-on: Ask Kara, the Jarvis-like assistant (Paolo, 2026-11-26: "Yes"; 2026-11-27: "lets go back to
   making Kara like Jarvis"). Kara (id "aria", the Chief of Staff) grows into the assistant rather than a new agent.

   Ask her (top bar "Ask Kara", Ctrl+K / Cmd+K, or the microphone):
   - "What's pending?" / "Brief me": the whole office's picture. Every live agent's "needs you" items (the same rows as
     "From your trackers", through window.Z1Live), plus Approvals, Content approvals, Inbox, To do list and the
     calendar for today and tomorrow (office events plus Google through window.Z1GCal).
   - "How's the team?" / "Who's busy?" / "What is Nina doing?": answered from each agent's real work (S.team).
   - "Open billing", "Ask Maya to …", "Add to do: …". Kara shows the step and waits for Do it (Enter). A typed
     "open …" runs straight away.
   - Anything else goes to the office's AI (the sample capability: Claude on claude.ai; Claude, ChatGPT or Gemini on
     app.ask-karla.com, picked in Settings > AI brain) when it is there, with counts, page names and agent names
     and roles only: no client names, amounts or details leave the page.

   Kara also speaks up on her own:
   - Daily briefing: the first time each person opens the app each day, a small card says what needs them today.
   - Nudges: while the app is open, a new "needs you" item (a new approval, an overdue SOA, a payout waiting for
     Karla's receipt, …) gets a small card from Kara with an Open button.
   Both can be switched off in the bar. "Read replies aloud" speaks her answers (tts capability, else the browser).
   Voice: the dictation capability on claude.ai; on app.ask-karla.com, the browser's own speech recognition where it
   exists (Chrome, Edge).

   Guardrails: Kara never sends, posts or pays. Anything outbound becomes a task for the right agent and still waits in
   Approvals for Karla. Only Super Admins (and the old Agent demo account) can hand out any task; everyone else can
   hand out follow-ups only, and can only open pages they're allowed. Every action is logged (the Log tab, shared with
   the team on the hosted app) and in Kara's feed in the office. Personal settings use "ak-" keys so they stay on this
   browser and aren't shared. */
(function () {
  if (typeof S === "undefined" || typeof VIEWS !== "object" || !VIEWS || window.__z1Kara) return;
  window.__z1Kara = true;
  var KARA = "aria", LOG_KEY = "zero1office:kara:log:v1";
  var PREF = { speak: "ak-kara-speak", float: "ak-kara-float", brief: "ak-kara-brief", nudge: "ak-kara-nudge", briefDay: "ak-kara-brief-day" };
  var AI = null, D = null, T = null, mine = false, listening = false, base = "";
  var K = { open: false, tab: "ask", busy: false, out: null, plan: null, offer: null, hist: [] };
  var convo = false; // hands-free conversation: Kara listens again after she answers (Paolo, 2026-11-27: "converse like a human being")
  function pref(k, def) { try { var v = localStorage.getItem(PREF[k]); return v == null ? def : v === "1"; } catch (err) { return def; } }
  function setPref(k, on) { try { localStorage.setItem(PREF[k], on ? "1" : "0"); } catch (err) { /* optional */ } }

  /* ---------- capabilities: Claude, voice in, voice out ---------- */
  function hookDictation(d) {
    D = d || null; if (!D) return;
    D.onPartial(function (p) { if (!mine) return; var i = inp(); if (i) i.value = (base ? base + " " : "") + (p && p.text || ""); });
    D.onFinal(function (p) { if (!mine) return; var t = p && p.text ? String(p.text).trim() : ""; if (t) base = (base ? base + " " : "") + t; var i = inp(); if (i) i.value = base; });
    D.onState(function (s) {
      if (!mine) return;
      listening = !!s && (s.state === "listening" || s.state === "starting");
      if (s && s.state === "idle") {
        mine = false; listening = false; paintMic();
        var i = inp(); if (i) { i.value = base; i.focus(); }
        if (base && s.reason !== "not_granted" && s.reason !== "dismissed") run(base, true); // a spoken command runs when you stop talking
        else if (convo) { convo = false; paint(); } // silence ends the conversation
        return;
      }
      paintMic();
    });
    paint();
  }
  // The browser's own speech recognition, shaped like the dictation capability (used where that capability is absent).
  function browserDictation() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return null;
    var cb = { p: [], f: [], s: [] }, rec = null, stopping = null;
    function emit(k, v) { cb[k].forEach(function (fn) { try { fn(v); } catch (err) { /* optional */ } }); }
    return {
      onPartial: function (fn) { cb.p.push(fn); }, onFinal: function (fn) { cb.f.push(fn); }, onState: function (fn) { cb.s.push(fn); },
      start: function () {
        try {
          rec = new SR(); rec.lang = "en-PH"; rec.interimResults = true; rec.continuous = false;
          rec.onresult = function (ev) {
            var interim = "";
            for (var i = ev.resultIndex; i < ev.results.length; i++) {
              var r = ev.results[i]; if (r.isFinal) emit("f", { text: r[0].transcript }); else interim += r[0].transcript;
            }
            if (interim) emit("p", { text: interim });
          };
          rec.onerror = function (ev) { stopping = ev && (ev.error === "not-allowed" || ev.error === "service-not-allowed") ? "not_granted" : "upstream_error"; };
          rec.onend = function () { emit("s", { state: "idle", reason: stopping || "stopped" }); rec = null; stopping = null; };
          rec.start(); emit("s", { state: "listening" });
          return Promise.resolve();
        } catch (err) { return Promise.reject({ code: "unavailable" }); }
      },
      stop: function () { if (rec) { stopping = "stopped"; rec.stop(); } return Promise.resolve(); },
    };
  }
  var cl = window.claude;
  if (cl && cl.use) {
    cl.use("sample").then(function (s) { AI = s || null; paint(); }, function () { AI = null; });
    cl.use("tts").then(function (t) { T = t || null; }, function () { T = null; });
    cl.use("dictation").then(function (d) { hookDictation(d || browserDictation()); }, function () { hookDictation(browserDictation()); });
  } else hookDictation(browserDictation());

  /* ---------- helpers ---------- */
  function h(s) { return esc(s); }
  function say(m) { try { toast(m); } catch (err) { /* optional */ } }
  function inp() { return document.getElementById("z1kIn"); }
  function kara() { return byId(KARA); }
  function me() { try { return window.Z1Auth && window.Z1Auth.me ? window.Z1Auth.me() : null; } catch (err) { return null; } }
  function whoName() { var m = me(); return m ? (m.name || m.email.split("@")[0]).split(" ")[0] : "there"; }
  function canAssignAny() { var m = me(); return !m || m.role === "Super Admin" || m.role === "Agent"; }
  function canOpen(v) { try { return !window.Z1Users || !window.Z1Users.allowed || window.Z1Users.allowed(v); } catch (err) { return true; } }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9&\s]/g, " ").replace(/\s+/g, " ").trim(); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function todayKey(off) { var d = new Date(); d.setDate(d.getDate() + (off || 0)); return dkey(d); }

  /* ---------- the log ---------- */
  function readLog() { try { var l = JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (err) { return []; } }
  function logIt(cmd, did) {
    var l = readLog(); l.unshift({ at: new Date().toISOString(), by: whoName(), cmd: String(cmd || "").slice(0, 200), did: String(did || "").slice(0, 240) });
    try { localStorage.setItem(LOG_KEY, JSON.stringify(l.slice(0, 200))); } catch (err) { /* optional */ }
    var k = kara(); if (k) { try { addFeed(k, did); save(); } catch (err) { /* optional */ } }
  }

  /* ---------- pages and people ---------- */
  var ALIAS = { billing: ["soa", "soas", "billing", "collections", "receipts", "2307", "payouts", "commission"], approvals: ["approval", "approvals", "approve"],
    content: ["content", "posts", "content approvals"], inbox: ["inbox", "messages", "emails", "mail"], todo: ["to do", "todo", "todos", "tasks list", "to do list"],
    calendar: ["calendar", "schedule", "events"], office: ["office", "home", "3d office"], agents: ["agents", "employees", "my agents"],
    propgen: ["proposal generator", "generator", "make a proposal", "new proposal"], proposals: ["proposals", "proposal pipeline"], clients: ["clients", "client stats"],
    leads: ["leads", "lead"], finder: ["leads finder", "finder", "find leads"], reports: ["reports", "report", "ads"], spend: ["subscriptions", "expenses", "spend"],
    files: ["files", "documents", "file repository"], companies: ["companies", "providers", "insurers"], accesses: ["accesses", "connectors", "connections"],
    health: ["app health", "health"], settings: ["settings"], kb: ["knowledge base", "kb", "insurer files", "knowledge"], meetings: ["meetings", "board room"], workflows: ["workflows"], renewals: ["renewals", "renewal"],
    licenses: ["licenses", "license"], hr: ["hr", "hiring", "recruitment", "applicants"], users: ["users", "user management"] };
  function pages() {
    var out = [];
    try { NAV.forEach(function (g) { g[1].forEach(function (it) { if (VIEWS[it[0]] && canOpen(it[0])) out.push({ id: it[0], label: it[1] }); }); }); } catch (err) { /* optional */ }
    return out;
  }
  function pageLabel(id) { var p = null; try { NAV.forEach(function (g) { g[1].forEach(function (it) { if (it[0] === id) p = it[1]; }); }); } catch (err) { /* optional */ } return p || id; }
  function findPage(q) {
    q = norm(q); if (!q) return null;
    var best = null, score = 0;
    pages().forEach(function (p) {
      var names = [norm(p.label), p.id].concat(ALIAS[p.id] || []), s = 0;
      names.forEach(function (n) { if (q === n) s = Math.max(s, 100); else if ((" " + q + " ").indexOf(" " + n + " ") > -1) s = Math.max(s, 40 + n.length); else if (n.indexOf(q) === 0 && q.length > 2) s = Math.max(s, 30 + q.length); });
      if (s > score) { score = s; best = p; }
    });
    return best;
  }
  function findAgent(q) {
    var words = " " + norm(q) + " ", hit = null;
    S.team.forEach(function (e) { if (!hit && e.id !== KARA && words.indexOf(" " + norm(e.n) + " ") > -1) hit = e; });
    return hit;
  }
  // "soa:<id>", "view:spend:exp", "billing" -> the page to open
  function pathView(p) { p = String(p || ""); if (/^soa:/.test(p)) return "billing"; if (/^view:/.test(p)) return p.split(":")[1]; return VIEWS[p] ? p : "office"; }

  /* ---------- the office's picture, from the app's own trackers ---------- */
  function live() { try { return window.Z1Live && window.Z1Live.build ? window.Z1Live.build() : null; } catch (err) { return null; } }
  function pending() {
    var d = S.data || {}, p = [], L = live();
    var ap = (d.approvals || []).filter(function (a) { return a.state === "waiting"; });
    var po = (d.posts || []).filter(function (x) { return x.state === "waiting"; });
    var th = (d.threads || []).filter(function (x) { return x.needs && !x.arch; });
    var td = (d.todos || []).filter(function (x) { return !x.done; });
    var urgent = td.filter(function (x) { return x.p === "urgent"; });
    if (ap.length) p.push({ key: "ap", go: "approvals", n: ap.length, t: plural(ap.length, "approval") + " waiting for you", sub: ap.slice(0, 3).map(function (a) { return a.title || ""; }).filter(Boolean).join(" · ") });
    if (po.length) p.push({ key: "po", go: "content", n: po.length, t: plural(po.length, "post") + " waiting in Content approvals", sub: "" });
    if (th.length) p.push({ key: "in", go: "inbox", n: th.length, t: plural(th.length, "inbox thread") + " need your OK", sub: th.slice(0, 3).map(function (x) { return x.title || ""; }).filter(Boolean).join(" · ") });
    // Every live agent's "needs you" rows (SOAs, payouts, renewals, licenses, leads, …), grouped by agent.
    var needs = L ? L.items.filter(function (x) { return x.tone === "need"; }) : [];
    var byWho = {};
    needs.forEach(function (x) { (byWho[x.who] = byWho[x.who] || []).push(x); });
    Object.keys(byWho).forEach(function (id) {
      var xs = byWho[id], e = byId(id);
      p.push({ key: "lv:" + id, go: pathView(xs[0].path), n: xs.length, who: id, t: (e ? e.n + ": " : "") + (xs.length === 1 ? xs[0].title : plural(xs.length, "item") + " need you"), sub: xs.slice(0, 3).map(function (x) { return xs.length === 1 ? x.sub || "" : x.title; }).filter(Boolean).join(" · ") });
    });
    if (td.length) p.push({ key: "td", go: "todo", n: td.length, t: plural(td.length, "open to-do") + (urgent.length ? ", " + urgent.length + " urgent" : ""), sub: (urgent.length ? urgent : td).slice(0, 3).map(function (x) { return x.x; }).join(" · ") });
    var t0 = todayKey(0), t1 = todayKey(1), seen = {};
    var g = []; try { g = window.Z1GCal && window.Z1GCal.upcoming ? window.Z1GCal.upcoming() || [] : []; } catch (err) { /* optional */ }
    var ev = (d.events || []).concat(g).filter(function (e) { var k = e.d + e.tm + e.t; if (seen[k] || (e.d !== t0 && e.d !== t1)) return false; seen[k] = 1; return true; })
      .sort(function (a, b) { return (a.d + (a.tm || "")).localeCompare(b.d + (b.tm || "")); })
      .map(function (e) { return { d: e.d, tm: e.allDay ? "All day" : e.tm ? fmtTime(e.tm) : "", t: String(e.t).replace(/ \(all day\)$/, "") }; });
    var needIds = needs.map(function (x) { return x.who + "|" + x.title; });
    return { items: p, ev: ev, t0: t0, needIds: needIds, apIds: ap.map(function (a) { return a.id; }), needs: needs, ap: ap,
      counts: { approvals: ap.length, posts: po.length, inbox: th.length, todos: td.length, urgentTodos: urgent.length, agentNeeds: needs.length, eventsTodayTomorrow: ev.length } };
  }
  function pendingText(P, lead) {
    var line = !P.items.length ? "Nothing is waiting on you right now." : "Here's what's waiting: " + P.items.map(function (x) { return x.t; }).join("; ") + ".";
    var today = P.ev.filter(function (e) { return e.d === P.t0; });
    if (today.length) line += " Today: " + today.slice(0, 3).map(function (e) { return e.t + (e.tm ? " at " + e.tm : ""); }).join(", ") + (today.length > 3 ? ", and more" : "") + ".";
    return (lead ? lead + " " : "") + line;
  }
  function pendingOut(lead) { var P = pending(); return { kind: "pending", text: pendingText(P, lead), P: P }; }

  /* ---------- the team ---------- */
  function teamOut(q) {
    var e = findAgent(q);
    if (e) {
      var st = e.s === "active" ? "working" : e.s === "idle" ? "free" : "offline";
      var t = e.n + " (" + e.r + ") is " + st + (e.now ? ": " + e.now : "") + ".";
      var nx = (e.queue || []).slice(0, 3);
      if (nx.length) t += " Next up: " + nx.join("; ") + ".";
      return { kind: "agent", text: t, agent: e.id };
    }
    var act = S.team.filter(function (x) { return x.s === "active"; }), idle = S.team.filter(function (x) { return x.s === "idle"; }), off = S.team.filter(function (x) { return x.s === "offline"; });
    return { kind: "team", text: plural(S.team.length, "AI employee") + ": " + act.length + " working on real work, " + idle.length + " free" + (off.length ? ", " + off.length + " offline" : "") + "." + (idle.length ? " Free now: " + idle.slice(0, 8).map(function (x) { return x.n; }).join(", ") + (idle.length > 8 ? " and more" : "") + "." : ""), act: act };
  }

  /* ---------- talking like a person ---------- */
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function remember(w, t) { K.hist.push({ w: w, t: String(t || "").slice(0, 300) }); if (K.hist.length > 12) K.hist.shift(); }
  function hello() { var hr = hour(); return hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening"; }
  var YES = /^(yes|yeah|yep|yup|sure|ok|okay|alright|go ahead|do it|please|please do|go for it|sounds good|sige|oo|opo)\b/,
    NO = /^(no|nope|nah|cancel|never mind|nevermind|don t|dont|not now|hindi|wag)\b/;
  function short(n) { return n.split(" ").length <= 5; }
  function chatKind(n) {
    n = n.replace(/^(hey|hi|ok|okay) kara /, "").replace(/ (kara|po)$/, "");
    if (/^(hi|hello|hey|yo|hiya|good (morning|afternoon|evening|day)|kumusta|kamusta|musta)( kara| there| po)?$/.test(n)) return "hello";
    if (/\b(how are you|how r u|how s it going|hows it going|how are things|how s your day|hows your day|how is your day|kumusta ka|how you doing)\b/.test(n)) return "how";
    if (/^(i m|im|i am|i feel|feeling|i m feeling|im feeling)\s+(so so|tired|busy|stressed|bad|sick|exhausted|not (so )?(good|great)|sleepy|overwhelmed)/.test(n)) return "low";
    if (/^(i m|im|i am|i feel|feeling|doing|all)\s+(good|fine|great|ok|okay|alright|well|doing well|not bad|awesome|good thanks)/.test(n) || /^(good|fine|great|not bad)( thanks| thank you)?$/.test(n)) return "good";
    if (/^(who are you|what are you|what s your name|whats your name|introduce yourself|tell me about yourself)\b/.test(n)) return "who";
    if (/^(what can you do|help|help me|how do you work|what do you do|what can i ask)\b/.test(n)) return "help";
    if (/^(bye|goodbye|good bye|see you|see ya|that s all|thats all|that s it|thats it|i m done|im done|nothing else|no that s all|stop listening|ok bye|good night)\b/.test(n)) return "bye";
    if (short(n) && /^(thanks|thank you|salamat|ty|thx|great thanks|perfect|cool|nice|awesome|great)( kara| po| so much| a lot)?( thanks| thank you)?$/.test(n)) return "thanks";
    return null;
  }
  function chatOut(k) {
    var nm = whoName(), act = S.team.filter(function (x) { return x.s === "active"; }).length;
    if (k === "hello") return pick([hello() + ", " + nm + "! What can I do for you?", "Hi " + nm + "! How can I help?", hello() + ", " + nm + ". What's on your mind?"]);
    if (k === "how") { K.offer = { brief: 1 }; return pick(["I'm doing great, thanks for asking! ", "Pretty good, thank you! "]) + (act ? act + " of the team are busy on real work right now. " : "") + "How about you?"; }
    if (k === "good") { K.offer = { brief: 1 }; return pick(["Glad to hear it! ", "Love that. "]) + "Want me to catch you up on what's waiting?"; }
    if (k === "low") { K.offer = { brief: 1 }; return "Sorry to hear that, " + nm + ". Let me take something off your plate. Want a quick rundown of what's waiting?"; }
    if (k === "who") return "I'm Kara, your Chief of Staff here at Ask Karla. I keep an eye on the whole team and everything that needs you. I can hand out tasks, open pages and add to-dos. Just talk to me.";
    if (k === "help") return "Quite a lot! Ask me what's waiting, who's free, or what someone is working on. I can open any page, give one of the team a task, or add a to-do." + (AI ? " And you can ask me anything else in your own words." : "");
    if (k === "bye") return pick(["Bye " + nm + "! I'll be right here if you need me.", "Okay, talk soon, " + nm + "!"]);
    return pick(["Anytime, " + nm + ". Anything else?", "You're welcome! Anything else I can do?", "Happy to help. What else?"]);
  }
  function spokenPending(P) {
    var nm = whoName(), it = P.items, s;
    function line(t) { return String(t).replace(/^([^:]{1,24}): /, function (_, w) { return "from " + w + ", "; }); }
    if (!it.length) s = pick(["You're all clear, " + nm + ". Nothing's waiting on you right now.", "Good news, " + nm + ": nothing needs you at the moment."]);
    else {
      s = it.length === 1 ? "Just one thing for you, " + nm + ". " : pick(["Okay " + nm + ", you've got " + it.length + " things on your plate. ", "Alright " + nm + ", " + it.length + " things need you. "]);
      var ord = ["First", "Then", "And"];
      s += it.slice(0, 3).map(function (x, i) { return (it.length === 1 ? line(x.t).charAt(0).toUpperCase() + line(x.t).slice(1) : ord[i] + ", " + line(x.t)) + "."; }).join(" ");
      if (it.length > 3) s += " There are a few more on your screen.";
    }
    var today = P.ev.filter(function (e) { return e.d === P.t0; });
    if (today.length) s += " On the calendar today: " + today.slice(0, 2).map(function (e) { return e.t + (e.tm && e.tm !== "All day" ? " at " + e.tm : ""); }).join(", and ") + ".";
    if (it.length && canOpen(it[0].go)) { K.offer = { view: it[0].go }; s += " Want me to open the first one?"; }
    return s;
  }
  function spokenTeam(o) {
    if (o.kind === "agent") {
      var e = byId(o.agent); if (!e) return o.text;
      var now = e.now ? e.now.charAt(0).toLowerCase() + e.now.slice(1) : "";
      return e.s === "active" ? e.n + "'s busy right now" + (now ? ", working on " + now : "") + "." : e.s === "idle" ? e.n + " is free at the moment, so I can give " + e.n + " something if you like." : e.n + " is offline right now.";
    }
    var idle = S.team.filter(function (x) { return x.s === "idle"; });
    var names = idle.slice(0, 3).map(function (x) { return x.n; });
    return "Right now " + o.act.length + " of the team are on real work and " + idle.length + " are free" + (names.length ? ", like " + (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0]) : "") + ".";
  }
  function role(e) { return String(e.r || "").split(" · ")[0]; }
  function spokenPlan(pl) {
    var a = pl.a;
    if (a.type === "open") return "Want me to open " + pageLabel(a.view) + "?";
    if (a.type === "todo") return "Sure. Should I add that to your to-do list?";
    var e = byId(a.id);
    return "I can hand that to " + e.n + ", our " + role(e) + ". Should I go ahead?" + (pl.guard ? " Don't worry, nothing goes out until Karla approves it." : "");
  }
  function answer(o, spoken) { K.out = o; clearInput(); paint(); var t = spoken || o.text; remember("kara", t); speak(t); }

  /* ---------- understanding a command ---------- */
  var OUTBOUND = /\b(send|email|e-mail|mail|post|publish|reply|message|text|viber|messenger|call|pay|transfer|submit)\b/;
  function parse(raw) {
    var c = chatKind(norm(raw)); if (c) return { type: "chat", k: c };
    var q = String(raw || "").trim().replace(/^(hey|hi|ok|okay)?\s*kara[,!.:]?\s*/i, ""), n = norm(q);
    if (!n) return { type: "pending" };
    if (/^(what s|whats|what is|anything|show|give me|any)?\s*(pending|waiting|on my plate|need me|needs me|my day|brief|briefing|status|update|summary)\b/.test(n) || /\b(what s pending|whats pending|what needs me|what do i need|morning brief|catch me up|brief me|plan my day|prep my day)\b/.test(n))
      return { type: "pending" };
    if (/\b(team|everyone|who s busy|whos busy|who is busy|who s free|whos free|who is free|agents doing|who s working|whos working)\b/.test(n) && !/^(ask|tell|have|open|go to)\b/.test(n)) return { type: "team" };
    var ag0 = findAgent(q);
    if (ag0 && /^(what s|whats|what is|how s|hows|how is|where s|wheres|status of|check on)\b/.test(n)) return { type: "team", q: q };
    var m = n.match(/^(open|go to|goto|show me|show|take me to|navigate to)\s+(the\s+)?(.+?)( page)?$/);
    if (m) { var pg = findPage(m[3]); if (pg) return { type: "open", view: pg.id }; }
    m = q.match(/^(?:add|put|remind me)\s+(?:to\s+(?:my\s+)?(?:to ?do(?: list)?)\s*[:,-]?\s*|a to ?do\s*[:,-]?\s*|to ?do\s*[:,-]?\s*|to\s+)?(.+)$/i);
    if (m && /^(add|put|remind me)/i.test(q) && /to ?do|remind me/i.test(q)) return { type: "todo", text: m[1].replace(/\s+to (my )?to ?do( list)?$/i, "").trim(), urgent: /\burgent\b/i.test(q) };
    if (ag0 && /^(ask|tell|have|get|let|assign|give)\b/i.test(q)) {
      var rx = new RegExp("^(ask|tell|have|get|let|assign|give)\\s+" + ag0.n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*(to\\s+|a task\\s*:?\\s*|:|,)?\\s*", "i");
      var txt = q.replace(rx, "").trim();
      if (txt) return { type: "task", id: ag0.id, text: txt.charAt(0).toUpperCase() + txt.slice(1) };
    }
    if (n.split(" ").length <= 3) { var p2 = findPage(n); if (p2) return { type: "open", view: p2.id }; }
    return null;
  }
  // What Kara will do, shown before she does it.
  function planFor(a, cmd) {
    if (!a) return null;
    if (a.type === "open") return canOpen(a.view) ? { a: a, cmd: cmd, label: "Open " + pageLabel(a.view), auto: true } : { a: a, cmd: cmd, blocked: "Your account can't open " + pageLabel(a.view) + ". A Super Admin can add it in Settings > Users." };
    if (a.type === "todo") return a.text ? { a: a, cmd: cmd, label: "Add to your to do list: “" + a.text + "”" + (a.urgent ? " (urgent)" : "") } : null;
    if (a.type === "task") {
      var e = byId(a.id); if (!e) return null;
      if (!canAssignAny() && !/\b(follow|remind|chase|check on|ask for)\b/i.test(a.text))
        return { a: a, cmd: cmd, blocked: "Your account can hand out follow-ups on pending items and requirements. Ask Paolo or Karla for anything else." };
      var guard = OUTBOUND.test(norm(a.text)) ? "Nothing goes out from here. " + e.n + " prepares it, and it waits in Approvals for Karla before anything is sent." : "";
      return { a: a, cmd: cmd, label: "Give " + e.n + " (" + e.r + ") this task: “" + a.text + "”", guard: guard };
    }
    return null;
  }
  function doPlan(pl) {
    var a = pl.a, did = "";
    if (a.type === "open") { did = "Opened " + pageLabel(a.view) + " for " + whoName(); logIt(pl.cmd, did); close(); go(a.view); return; }
    if (a.type === "todo") {
      S.data.todos = S.data.todos || [];
      S.data.todos.unshift({ id: uid("td"), x: a.text.slice(0, 200), p: a.urgent ? "urgent" : "medium", done: false });
      did = "Added a to-do: " + a.text.slice(0, 120);
    }
    if (a.type === "task") { var e = byId(a.id); if (!e) return; giveTask(e, a.text.slice(0, 160)); did = "Gave " + e.n + " a task: " + a.text.slice(0, 120); }
    logIt(pl.cmd, did);
    try { save(); } catch (err) { /* optional */ }
    try { render(); } catch (err) { /* optional */ }
    K.plan = null;
    var e2 = a.type === "task" ? byId(a.id) : null;
    answer({ kind: "done", text: "Done. " + did + "." }, a.type === "todo" ? pick(["Got it. It's on your to-do list.", "Done, I've added that to your to-do list."]) :
      e2 ? pick(["Done. " + e2.n + " is on it.", "All set, " + e2.n + " has it now."]) + (OUTBOUND.test(norm(a.text)) ? " It'll wait for Karla's approval before anything goes out." : "") : "");
  }

  /* ---------- Claude for everything else ---------- */
  function askClaude(cmd) {
    if (!AI) { answer({ kind: "help", text: "I didn't catch that. Try “Brief me”, “Who's free?”, “What is Nina doing?”, “Open billing”, “Ask Maya to compare Maxicare and Medicard for a family of 4” or “Add to do: call Maxicare”." },
      "Sorry, I didn't quite get that. You can ask me what's waiting, who's free, or ask me to open a page or give someone a task."); return; }
    K.busy = true; paint();
    var P = pending();
    var prompt = "You are Kara, Chief of Staff at Ask Karla (a Philippine HMO and insurance agency; Karla is the licensed agent and the only one who approves anything client-facing). " +
      "You run the voice assistant inside the Zero1Office app, like Jarvis, and you talk with people out loud. The user is " + whoName() + (canAssignAny() ? "" : " (may only hand out follow-ups)") + ". " +
      "Today is " + new Date().toLocaleString("en-US", { timeZone: "Asia/Manila", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) + " in Manila.\n" +
      "Counts from the app's trackers right now: " + JSON.stringify(P.counts) + "\n" +
      "Pages the user can open (id: label): " + pages().map(function (p) { return p.id + ": " + p.label; }).join("; ") + "\n" +
      "AI employees (id: name, role, status): " + S.team.map(function (e) { return e.id + ": " + e.n + ", " + e.r + ", " + (e.s === "active" ? "busy" : e.s === "idle" ? "free" : "offline"); }).join("; ") + "\n\n" +
      (K.hist.length > 1 ? "Conversation so far (latest last):\n" + K.hist.slice(0, -1).map(function (x) { return (x.w === "user" ? whoName() : "Kara") + ": " + x.t; }).join("\n") + "\n\n" : "") +
      "Rules: talk like a warm, natural person in a spoken conversation: contractions, 1-3 short sentences, no lists, no markdown, no emoji; use the user's first name now and then; you may end with a short follow-up question; answer small talk like a friendly colleague. Never claim you sent, posted, paid or emailed anything; you cannot. Client-facing work is a task for the right employee and waits for Karla's approval. " +
      "Never invent numbers, prices, clients or events; use only the counts above. If the request is real work, pick the one best employee (prefer a free one with the right role) and write a short imperative task (max 14 words).\n\n" +
      "Request: " + String(cmd).slice(0, 600) + "\n\n" +
      'Answer with JSON only: {"reply": string, "action": {"type": "open", "view": page id} | {"type": "task", "id": employee id, "text": string} | {"type": "todo", "text": string} | {"type": "pending"} | null}';
    AI.json(prompt, { modelTier: "default" }).then(function (v) {
      K.busy = false;
      if (window.Z1AIUse) try { window.Z1AIUse.add(KARA, 1); } catch (err) { /* optional */ }
      var reply = String(v && v.reply || "").replace(/\s+/g, " ").trim().slice(0, 600), act = v && v.action, a = null;
      if (act && act.type === "open" && VIEWS[act.view]) a = { type: "open", view: act.view };
      else if (act && act.type === "task" && byId(act.id) && act.text) a = { type: "task", id: act.id, text: String(act.text).slice(0, 160) };
      else if (act && act.type === "todo" && act.text) a = { type: "todo", text: String(act.text).slice(0, 200) };
      else if (act && act.type === "pending") { var o2 = pendingOut(reply); answer(o2, (reply ? reply + " " : "") + spokenPending(o2.P)); return; }
      var pl = planFor(a, cmd);
      if (pl && pl.auto) pl.auto = false; // from Claude, even opening a page waits for Do it
      K.plan = pl && !pl.blocked ? pl : null;
      var r2 = reply || (pl ? "Here's what I'd do." : "I'm not sure. Try rephrasing.");
      answer({ kind: "ai", text: r2, blocked: pl && pl.blocked }, K.plan && !/\?\s*$/.test(r2) ? r2 + " Should I go ahead?" : r2);
    }).catch(function (err) {
      K.busy = false;
      var c = err && err.code;
      if (c === "not_granted") AI = null;
      answer({ kind: "help", text: c === "rate_limited" ? "Give me a moment, then ask again." : c === "not_granted" ? "The AI is switched off for this page, so I can only do the built-in commands: brief you, the team, open a page, give a task, add a to-do." : "I couldn't think that through just now. The built-in commands still work." });
    });
  }

  /* ---------- insurer questions: the knowledge base (kb.js) ----------
     Plans, rates, accredited providers, requirements and templates per insurer come from Karla's real files, not
     guesswork (Paolo, 2026-11-30). Works with or without an AI; with one, any provider (Settings > AI brain). */
  function askKB(cmd) {
    K.busy = true; paint();
    window.Z1KB.answer(cmd, AI, K.hist).then(function (r) {
      K.busy = false; r = r || {};
      logIt(cmd, "Answered from the knowledge base" + (r.sources && r.sources[0] ? " (" + r.sources[0].title + ")" : ""));
      answer({ kind: "kb", text: r.text || "I couldn't find that in the knowledge base.", html: r.html || "", sources: r.sources || [] }, r.spoken || r.text);
    }, function () { K.busy = false; answer({ kind: "help", text: "I couldn't read the knowledge base just now. Try again in a moment." }); });
  }

  /* ---------- run ---------- */
  function run(cmd, voiced) {
    cmd = String(cmd || "").trim(); if (!cmd || K.busy) return;
    base = ""; remember("user", cmd);
    var n = norm(cmd).replace(/^(hey |hi |ok |okay )?kara /, "");
    // answering Kara's own question ("Should I go ahead?", "Want me to open it?")
    if ((K.plan || K.offer) && short(n) && YES.test(n)) {
      if (K.plan) { doPlan(K.plan); return; }
      var of = K.offer; K.offer = null;
      if (of.view) { logIt(cmd, "Opened " + pageLabel(of.view) + " for " + whoName()); convo = false; close(); go(of.view); return; }
      if (of.brief) { var o0 = pendingOut(); logIt(cmd, "Briefed " + whoName() + " on what's pending"); answer(o0, spokenPending(o0.P)); return; }
    }
    if ((K.plan || K.offer) && short(n) && NO.test(n)) { K.plan = null; K.offer = null; answer({ kind: "help", text: "Okay, nothing done." }, pick(["Okay, no problem.", "Sure, I'll leave it."]) + (convo ? " Anything else?" : "")); return; }
    K.plan = null; K.out = null; K.offer = null;
    var a = parse(cmd);
    if (a && a.type === "chat") { if (a.k === "bye") convo = false; answer({ kind: "chat", text: chatOut(a.k) }); return; }
    if (a && a.type === "pending") { var o = pendingOut(); logIt(cmd, "Briefed " + whoName() + " on what's pending"); answer(o, spokenPending(o.P)); return; }
    if (a && a.type === "team") { var o1 = teamOut(a.q || ""); answer(o1, spokenTeam(o1)); return; }
    var pl = planFor(a, cmd);
    if (pl && pl.blocked) { answer({ kind: "help", text: pl.blocked }); return; }
    if (pl && pl.auto && !voiced) { doPlan(pl); return; }
    if (pl) { K.plan = pl; answer({ kind: "plan", text: "Here's what I'll do. Press Enter or Do it, or just say yes." }, spokenPlan(pl)); return; }
    if (window.Z1KB && window.Z1KB.wants(cmd)) { askKB(cmd); return; }
    askClaude(cmd);
  }
  function clearInput() { var i = inp(); if (i) i.value = ""; }

  /* ---------- speaking (on by default since 2026-11-27: "I can't hear Kara") ----------
     Uses the tts capability where a page has it, else the browser's voice: the most natural English voice the
     device has (Natural/Neural/Online voices first, a Philippine English one if there is one), said sentence by
     sentence. Browsers only allow sound after the person has clicked the page, so a briefing that pops up before
     that is said on the first click. */
  var VOICE = null, sayGen = 0, sayLater = null;
  function pickVoice() {
    try {
      var vs = speechSynthesis.getVoices() || [];
      var score = function (v) {
        var n = v.name + " " + v.lang, s2 = 0;
        if (!/^en/i.test(v.lang)) return -99;
        if (/natural|neural|online|premium|enhanced/i.test(n)) s2 += 40;
        if (/en[-_]PH|Philippines/i.test(n)) s2 += 25;
        if (/female|Rosa|Aria|Jenny|Ava|Emma|Michelle|Sonia|Libby|Natasha|Samantha|Karen|Moira|Tessa|Serena|Zira|Google US English|Google UK English Female/i.test(n)) s2 += 20;
        if (/\bmale\b|David|Mark|Guy|Daniel|Fred|Alex|Rishi|James|William|Ryan|Christopher|Eric|Andrew|Brian/i.test(n) && !/female/i.test(n)) s2 -= 30;
        if (/Google/i.test(n)) s2 += 8;
        if (/en[-_]US/i.test(v.lang)) s2 += 5;
        return s2;
      };
      return vs.filter(function (v) { return score(v) > -99; }).sort(function (a, b) { return score(b) - score(a); })[0] || null;
    } catch (err) { return null; }
  }
  try { VOICE = pickVoice(); speechSynthesis.addEventListener("voiceschanged", function () { VOICE = pickVoice(); }); } catch (err) { /* no browser voice */ }
  function sentences(t) {
    var out = [], cur = "";
    (String(t).replace(/\s+/g, " ").match(/[^.!?]+[.!?]*["”']?\s*/g) || [t]).forEach(function (x) { x = x.trim(); if (!x) return; if (cur && (cur + " " + x).length > 180) { out.push(cur); cur = x; } else cur = cur ? cur + " " + x : x; });
    if (cur) out.push(cur); return out;
  }
  function activated() { try { return !navigator.userActivation || navigator.userActivation.hasBeenActive; } catch (err) { return true; } }
  function spokeDone() {
    if (!convo || !K.open || listening || K.busy) return;
    setTimeout(function () { if (convo && K.open && !listening && !K.busy) listen(); }, 450);
  }
  function speak(text, caption) {
    var said = String(text || ""); if (!said) return;
    var voice = pref("speak", true), gen = ++sayGen;
    if (voice && !T && !activated()) { sayLater = { said: said, caption: caption, at: Date.now() }; voice = false; }
    talk(caption || said, voice);
    if (!voice) { if (convo) setTimeout(function () { if (gen === sayGen) spokeDone(); }, Math.min(5000, 900 + said.length * 25)); return; }
    var fin = function () { if (gen !== sayGen) return; talkDone(); spokeDone(); };
    if (T) {
      T.speak(said.slice(0, 1900)).then(fin, function (err) { if (err && err.code === "not_granted") T = null; fin(); });
      return;
    }
    try {
      speechSynthesis.cancel();
      if (!VOICE) VOICE = pickVoice();
      var parts = sentences(said.slice(0, 1500)), left = parts.length;
      parts.forEach(function (x) {
        var u = new SpeechSynthesisUtterance(x);
        if (VOICE) { u.voice = VOICE; u.lang = VOICE.lang; } else u.lang = "en-US";
        u.rate = 1.02; u.pitch = 1.05;
        u.onboundary = function () { if (gen === sayGen) beat(); };
        u.onend = u.onerror = function () { if (--left === 0) fin(); };
        speechSynthesis.speak(u);
      });
    } catch (err) { talkDone(); }
  }
  // the first click on the page lets the browser speak: say the briefing or nudge that is still on screen
  document.addEventListener("click", function firstClick() {
    if (!activated()) return;
    document.removeEventListener("click", firstClick, true);
    setTimeout(function () { var x = sayLater; sayLater = null; if (x && Date.now() - x.at < 180000 && !card.hidden && pref("speak", true)) speak(x.said, x.caption); }, 0);
  }, true);

  /* ---------- the floating talking Kara (Paolo, 2026-11-27: "Create a floating talking Kara when she is talking") ----------
     Whenever Kara says something (an answer, the daily briefing, a nudge), her avatar floats up in the corner with a
     caption that types out, and her rings and sound bars move while she talks. With "Read replies aloud" on, she moves
     in time with the voice; otherwise for as long as the caption takes to type. Drag her anywhere (remembered on this
     browser), click her to open Ask Kara, or switch her off with "Floating Kara" in the bar. */
  var tk = { el: null, timer: null, hide: null, voice: false, typing: false, hover: false };
  function talker() {
    if (tk.el) return tk.el;
    var el = document.createElement("div"); el.className = "z1k-talk flip"; el.hidden = true; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
    el.innerHTML = '<div class="z1k-tface" data-z1k="talkopen" title="Ask Kara"><span class="z1k-ring"></span><span class="z1k-ring r2"></span><span class="z1k-tav"></span>' +
      '<span class="z1k-tname" aria-hidden="true">Kara</span><span class="z1k-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span></div>' +
      '<div class="z1k-tcap"><b>Kara</b><span class="z1k-ttext"></span></div><button class="z1k-tx" data-z1k="talkx" aria-label="Stop Kara talking">✕</button>';
    document.body.appendChild(el);
    el.addEventListener("mouseenter", function () { tk.hover = true; });
    el.addEventListener("mouseleave", function () { tk.hover = false; schedHide(); });
    el.addEventListener("click", onClick);
    // drag by the face
    var face = el.querySelector(".z1k-tface"), drag = null;
    face.addEventListener("pointerdown", function (ev) { var r = face.getBoundingClientRect(); drag = { dx: ev.clientX - r.left, dy: ev.clientY - r.top, moved: false }; face.setPointerCapture(ev.pointerId); });
    face.addEventListener("pointermove", function (ev) {
      if (!drag) return; var x = ev.clientX - drag.dx, y = ev.clientY - drag.dy;
      var f = face.getBoundingClientRect();
      if (!drag.moved && Math.abs(x - f.left) + Math.abs(y - f.top) < 4) return;
      drag.moved = true; setPos(el, x, y); placeCard();
    });
    face.addEventListener("pointerup", function () {
      if (drag && drag.moved) { var r = face.getBoundingClientRect(); try { localStorage.setItem("ak-kara-pos2", JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) })); } catch (err) { /* optional */ } face.__dragged = true; setTimeout(function () { face.__dragged = false; }, 0); }
      drag = null; placeCard();
    });
    tk.el = el; return el;
  }
  // Where she was dragged to, kept on screen when the window is smaller (or a phone).
  function place(el) {
    var pos = null; try { pos = JSON.parse(localStorage.getItem("ak-kara-pos2") || "null"); } catch (err) { /* optional */ }
    if (!pos || !(pos.x >= 0) || !(pos.y >= 0)) { el.classList.add("flip"); ["left", "right", "top", "bottom"].forEach(function (k) { el.style[k] = ""; }); }
    else setPos(el, pos.x, pos.y);
    placeCard();
  }
  /* Her pop-up card sits beside her face (Paolo, 2026-11-30: "Kara Popup window should be beside the floating Kara"):
     to her left when she is on the right half of the screen, else to her right, bottom-aligned with her face.
     While the card is up her caption bubble steps aside, since the card says the same thing. */
  function placeCard() {
    var el = tk.el;
    if (typeof card === "undefined" || !card) return;
    if (!el || el.hidden || card.hidden) { card.style.left = card.style.right = card.style.top = card.style.bottom = ""; if (el) el.classList.remove("carded"); return; }
    var f = el.querySelector(".z1k-tface").getBoundingClientRect(), cw = Math.min(340, innerWidth - 32), gap = 12;
    el.classList.add("carded");
    var right = f.left + f.width / 2 > innerWidth / 2;
    if (innerWidth < 560) { card.style.left = "16px"; card.style.right = "16px"; card.style.top = "auto"; card.style.bottom = Math.max(16, innerHeight - f.top + gap) + "px"; return; }
    card.style.top = "auto"; card.style.bottom = Math.max(8, innerHeight - f.bottom) + "px";
    if (right) { card.style.left = "auto"; card.style.right = Math.max(8, innerWidth - f.left + gap) + "px"; }
    else { card.style.right = "auto"; card.style.left = Math.min(innerWidth - cw - 8, f.right + gap) + "px"; }
  }
  // x, y = top-left of her face. On the right half of the screen the caption goes to her left so it stays on screen.
  function setPos(el, x, y) {
    var fw = el.querySelector(".z1k-tface").offsetWidth || 80;
    x = Math.max(0, Math.min(innerWidth - fw, x)); y = Math.max(0, Math.min(innerHeight - fw, y));
    var flip = x + fw / 2 > innerWidth / 2; el.classList.toggle("flip", flip);
    el.style.left = flip ? "auto" : x + "px"; el.style.right = flip ? Math.max(0, innerWidth - x - fw) + "px" : "auto";
    el.style.top = y + "px"; el.style.bottom = "auto";
  }
  addEventListener("resize", function () { if (tk.el) place(tk.el); });
  function talk(text, voice) {
    if (!pref("float", true)) return;
    var t = String(text).replace(/\s+/g, " ").trim(); if (t.length > 220) t = t.slice(0, 217) + "…";
    // With the Ask Kara bar open her answer is already on screen: animate her face in the bar instead.
    if (K.open) {
      talkHide(); scrim.classList.add("z1k-speaking"); clearTimeout(tk.bar); tk.voice = !!voice;
      if (!voice) tk.bar = setTimeout(barDone, Math.min(6000, 900 + t.length * 30));
      return;
    }
    var el = talker(), k = kara(), box = el.querySelector(".z1k-tav"), cap = el.querySelector(".z1k-ttext");
    box.innerHTML = k ? av(k, 64) : ""; mouth(box); if (el.hidden) place(el);
    clearInterval(tk.timer); clearTimeout(tk.hide);
    el.hidden = false; el.classList.add("talking", "said"); tk.voice = !!voice; tk.typing = true;
    var reduce = false; try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (err) { /* optional */ }
    if (reduce) { cap.textContent = t; tk.typing = false; if (!voice) talkDone(); return; }
    var i = 0; cap.textContent = "";
    tk.timer = setInterval(function () {
      i = Math.min(t.length, i + 2); cap.textContent = t.slice(0, i);
      if (!voice && /\s/.test(t.charAt(i))) beat();
      if (i >= t.length) { clearInterval(tk.timer); tk.typing = false; if (!tk.voice) talkDone(); }
    }, 33);
  }
  // A mouth drawn over her lips that opens and closes while she talks (Paolo, 2026-11-30). Only on a picture
  // avatar, where the lips sit at about the middle of the face; hidden while she is quiet.
  function mouth(box) { var a = box && box.querySelector(".av"); if (a && a.querySelector("img") && !a.querySelector(".z1k-mouth")) { var m = document.createElement("i"); m.className = "z1k-mouth"; m.setAttribute("aria-hidden", "true"); a.appendChild(m); } }
  function avMouth(html) { return /<img/.test(html) ? html.replace(/<\/span>$/, '<i class="z1k-mouth" aria-hidden="true"></i></span>') : html; }
  function beat() { var el = tk.el; if (!el) return; el.classList.remove("beat"); void el.offsetWidth; el.classList.add("beat"); }
  function barDone() { clearTimeout(tk.bar); scrim.classList.remove("z1k-speaking"); }
  function talkDone() { barDone(); if (!tk.el) return; if (tk.voice && tk.typing) { tk.voice = false; return; } tk.el.classList.remove("talking"); schedHide(); }
  function schedHide() { clearTimeout(tk.hide); tk.hide = setTimeout(function () { if (tk.hover || !tk.el || tk.el.classList.contains("talking")) return; tk.el.classList.remove("said"); dock(); }, 7000); }
  function talkHide() { clearInterval(tk.timer); clearTimeout(tk.hide); if (tk.el) { tk.el.hidden = true; tk.el.classList.remove("talking", "said"); } placeCard(); }
  // Always on screen (Paolo, 2026-11-30: "always show floating Kara"): when she isn't talking she waits in her corner
  // with her name under her face; click to open Ask Kara. Hidden only while the bar is open, before sign-in, or when
  // "Floating Kara" is switched off.
  function dock() {
    var show = pref("float", true) && !K.open && signedIn();
    if (!show) { if (tk.el && !tk.el.classList.contains("talking")) talkHide(); return; }
    var el = talker();
    if (el.hidden) { var k = kara(), box = el.querySelector(".z1k-tav"); box.innerHTML = k ? av(k, 64) : ""; mouth(box); place(el); el.hidden = false; }
  }
  setTimeout(dock, 1500); setInterval(dock, 2000);

  function hush() { sayGen++; try { if (T) T.stop(); else speechSynthesis.cancel(); } catch (err) { /* optional */ } if (tk.el) { tk.voice = false; talkDone(); } }

  /* ---------- UI ---------- */
  var css = document.createElement("style");
  css.textContent =
    ".z1k-btn{gap:6px}.z1k-btn kbd{font:600 10px var(--body);border:1px solid currentColor;opacity:.75;border-radius:5px;padding:0 4px}" +
    ".z1k-scrim{position:fixed;inset:0;z-index:150;background:var(--scrim);display:flex;justify-content:center;align-items:flex-start;padding:min(12vh,90px) 16px 16px}" +
    ".z1k{width:min(640px,100%);max-height:100%;overflow:auto;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:16px;box-shadow:0 30px 80px -30px rgb(0 0 0 / .55);display:flex;flex-direction:column}" +
    ".z1k-hd{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--line)}" +
    ".z1k-hd form{flex:1;display:flex;gap:6px;min-width:0}.z1k-hd .inp{flex:1;font-size:15px;padding:9px 11px;min-width:0}" +
    ".z1k-mic{width:38px;flex:none;border:1px solid var(--line);border-radius:9px;background:var(--surface);color:var(--ink);cursor:pointer;display:grid;place-items:center}" +
    ".z1k-mic svg{width:17px;height:17px}.z1k-mic.on{background:var(--bad);border-color:var(--bad);color:#fff}" +
    ".z1k-kb{max-height:46vh;overflow:auto;display:grid;gap:8px}.z1k-tabs{display:flex;gap:4px;padding:8px 14px 0}.z1k-bd{padding:12px 14px 14px;display:grid;gap:10px}" +
    ".z1k-say{font-size:14px;line-height:1.5}.z1k-live{font-size:12px;font-weight:600;color:var(--ok)}" +
    ".z1k-row{display:flex;gap:10px;align-items:center;width:100%;text-align:left;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:10px;padding:9px 11px;cursor:pointer;font:inherit}" +
    ".z1k-row:hover{border-color:var(--gold)}.z1k-row .t{display:grid;gap:1px;min-width:0}.z1k-row small{color:var(--muted);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".z1k-n{min-width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font:800 12px var(--display);background:var(--bad-soft);color:var(--bad);flex:none}" +
    ".z1k-plan{border:1px solid var(--gold);background:var(--gold-soft);border-radius:12px;padding:11px 12px;display:grid;gap:8px;font-size:13px}" +
    ".z1k-guard{font-size:12px;color:var(--muted)}.z1k-ex{display:flex;flex-wrap:wrap;gap:6px}" +
    ".z1k-ft{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:9px 14px;border-top:1px solid var(--line);font-size:11.5px;color:var(--muted)}" +
    ".z1k-ft label{display:flex;gap:5px;align-items:center;cursor:pointer}.z1k-ft .z1k-rule{flex-basis:100%}" +
    ".z1k-log{display:grid;gap:6px;font-size:12px}.z1k-log div{border-bottom:1px solid var(--line);padding-bottom:6px}.z1k-log small{color:var(--muted)}" +
    ".z1k-ev{display:flex;gap:8px;font-size:12.5px;padding:3px 0}.z1k-ev span{color:var(--muted);min-width:110px}" +
    ".z1k-team{display:flex;flex-wrap:wrap;gap:6px}.z1k-team button{display:flex;gap:6px;align-items:center;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:3px 10px 3px 3px;font:600 12px var(--body);cursor:pointer}" +
    ".z1k-card{position:fixed;right:16px;bottom:80px;z-index:140;width:min(340px,calc(100% - 32px));background:var(--surface);color:var(--ink);border:1px solid var(--gold);border-radius:14px;box-shadow:0 20px 50px -20px rgb(0 0 0 / .5);padding:12px;display:grid;gap:8px;font-size:13px}" +
    ".z1k-card .hd{display:flex;gap:8px;align-items:center}.z1k-card .hd b{flex:1}.z1k-card p{margin:0;line-height:1.45}" +
    "@media (prefers-reduced-motion:no-preference){.z1k-card{animation:z1kIn .2s ease-out}@keyframes z1kIn{from{opacity:0;translate:0 8px}to{opacity:1;translate:0 0}}}" +
    ".z1k-talk{position:fixed;right:16px;bottom:76px;z-index:160;display:flex;align-items:flex-end;gap:10px;max-width:min(420px,calc(100% - 32px));pointer-events:none}" +
    ".z1k-talk>*{pointer-events:auto}.z1k-tface{position:relative;width:76px;height:76px;flex:none;cursor:grab;touch-action:none;display:grid;place-items:center;border-radius:50%;background:radial-gradient(circle at 50% 40%,var(--gold-soft),var(--surface));box-shadow:0 14px 34px -12px rgb(0 0 0 / .5);border:2px solid var(--gold)}" +
    ".z1k-tface:active{cursor:grabbing}.z1k-tav .av{width:64px;height:64px;border-radius:50%}.z1k-tav .av img{border-radius:50%}.z1k-tav .av .st{display:none}" +
    ".z1k-ring{position:absolute;inset:-6px;border-radius:50%;border:2px solid var(--gold);opacity:0}" +
    ".z1k-bars{position:absolute;bottom:-6px;left:50%;translate:-50% 0;display:flex;gap:2px;align-items:flex-end;height:14px;padding:2px 5px;border-radius:999px;background:var(--surface);border:1px solid var(--line);opacity:0;transition:opacity .2s}" +
    ".z1k-bars i{width:3px;height:30%;border-radius:2px;background:var(--gold)}" +
    ".z1k-tcap{background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:14px 14px 14px 4px;padding:8px 11px;font-size:13px;line-height:1.45;box-shadow:0 14px 34px -14px rgb(0 0 0 / .45);margin-bottom:22px;min-width:0}" +
    ".z1k-tcap b{display:block;font:700 11px var(--body);color:var(--brand);letter-spacing:.04em;text-transform:uppercase;margin-bottom:1px}" +
    ".z1k-tx{align-self:flex-start;border:0;background:var(--surface);color:var(--muted);border-radius:50%;width:22px;height:22px;cursor:pointer;box-shadow:0 4px 12px -6px rgb(0 0 0 / .4);font-size:11px;flex:none}" +
    ".z1k-talk.flip{flex-direction:row-reverse}.z1k-talk.carded .z1k-tcap,.z1k-talk.carded .z1k-tx{display:none}.z1k-talk.flip .z1k-tcap{border-radius:14px 14px 4px 14px}.z1k-talk:not(.said) .z1k-tcap,.z1k-talk:not(.said) .z1k-tx{display:none}" +
    ".z1k-tname{position:absolute;bottom:-8px;left:50%;translate:-50% 0;font:700 10px var(--body);letter-spacing:.04em;padding:1px 8px;border-radius:999px;background:var(--brand);color:var(--surface);transition:opacity .2s}" +
    ".z1k-talk.talking .z1k-tname{opacity:0}.z1k-tface:hover{box-shadow:0 0 0 3px var(--gold-soft),0 14px 34px -12px rgb(0 0 0 / .5)}" +
    ".z1k-mouth{position:absolute;left:50%;top:52.5%;width:13%;height:8%;translate:-50% -50%;border-radius:40% 40% 50% 50%/30% 30% 70% 70%;background:radial-gradient(ellipse at 50% 85%,#e0707a 0 38%,#5b1a22 42%);box-shadow:0 0 0 1px #b86a5e;opacity:0;scale:1 .2;pointer-events:none;transition:opacity .15s}" +
    ".z1k-talk.talking .z1k-mouth,.z1k-speaking .z1k-hav .z1k-mouth{opacity:1}" +
    "@media (prefers-reduced-motion:no-preference){.z1k-talk.talking .z1k-mouth,.z1k-speaking .z1k-hav .z1k-mouth{animation:z1kMouth .5s linear infinite}}" +
    "@keyframes z1kMouth{0%{scale:1 .25}18%{scale:1 .95}34%{scale:.92 .4}52%{scale:1 .8}70%{scale:.95 .3}86%{scale:1 .7}100%{scale:1 .25}}" +
    "@media (prefers-reduced-motion:reduce){.z1k-talk.talking .z1k-mouth,.z1k-speaking .z1k-hav .z1k-mouth{scale:1 .55}}" +
    ".z1k-hav{display:inline-flex;border-radius:50%;flex:none}.z1k-speaking .z1k-hav{box-shadow:0 0 0 3px var(--gold)}" +
    "@media (prefers-reduced-motion:no-preference){.z1k-speaking .z1k-hav{animation:z1kTalk .45s ease-in-out infinite alternate}}" +
    "@media (prefers-reduced-motion:no-preference){.z1k-talk:not([hidden]){animation:z1kFloat .3s ease-out}@keyframes z1kFloat{from{opacity:0;translate:0 12px}to{opacity:1;translate:0 0}}" +
    ".z1k-talk .z1k-tface{animation:z1kBob 4s ease-in-out infinite}@keyframes z1kBob{50%{translate:0 -4px}}" +
    ".z1k-talk.talking .z1k-ring{animation:z1kRing 1.4s ease-out infinite}.z1k-talk.talking .z1k-ring.r2{animation-delay:.7s}@keyframes z1kRing{0%{opacity:.7;scale:.95}100%{opacity:0;scale:1.35}}" +
    ".z1k-talk.talking .z1k-bars{opacity:1}.z1k-talk.talking .z1k-bars i{animation:z1kBar .5s ease-in-out infinite alternate}.z1k-talk.talking .z1k-bars i:nth-child(2){animation-delay:.12s}.z1k-talk.talking .z1k-bars i:nth-child(3){animation-delay:.24s}.z1k-talk.talking .z1k-bars i:nth-child(4){animation-delay:.08s}@keyframes z1kBar{to{height:100%}}" +
    ".z1k-talk.talking .z1k-tav{animation:z1kTalk .28s ease-in-out infinite alternate}@keyframes z1kTalk{to{scale:1.04}}.z1k-talk.beat .z1k-tav{animation:z1kBeat .18s ease-out}@keyframes z1kBeat{50%{scale:1.07}}}" +
    "@media (prefers-reduced-motion:reduce){.z1k-talk.talking .z1k-bars{opacity:1}}" +
    "@media (max-width:760px){.z1k-btn kbd{display:none}.z1k-scrim{padding-top:16px}.z1k-card{bottom:76px}.z1k-tface{width:60px;height:60px}.z1k-tav .av{width:50px;height:50px}.z1k-tcap{font-size:12px}}";
  document.head.appendChild(css);

  var MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>';
  var scrim = document.createElement("div");
  scrim.className = "z1k-scrim"; scrim.hidden = true;
  scrim.innerHTML = '<div class="z1k" role="dialog" aria-modal="true" aria-label="Ask Kara" id="z1k"></div>';
  document.body.appendChild(scrim);
  var card = document.createElement("div");
  card.className = "z1k-card"; card.hidden = true; card.setAttribute("role", "status"); card.setAttribute("aria-live", "polite");
  document.body.appendChild(card);

  // The button sits in the top bar, right after the spacer.
  function addButton() {
    var top = document.querySelector("#app .top"); if (!top || top.querySelector(".z1k-btn")) return;
    var b = document.createElement("button"); b.type = "button"; b.className = "btn pri z1k-btn"; b.setAttribute("data-z1k", "open");
    b.innerHTML = "Ask Kara <kbd>" + (/Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘K" : "Ctrl K") + "</kbd>";
    b.title = "Ask Kara: brief me, the team, open a page, or give someone a task";
    var sp = top.querySelector(".sp"); if (sp && sp.nextSibling) top.insertBefore(b, sp.nextSibling); else top.appendChild(b);
  }
  addButton();

  var lastFocus = null;
  function open(prefill) {
    hideCard(); talkHide();
    if (K.open) { var i0 = inp(); if (i0) i0.focus(); return; }
    lastFocus = document.activeElement; K.open = true; K.tab = "ask"; scrim.hidden = false;
    if (!K.out) K.out = pendingOut(greet());
    paint();
    var i = inp(); if (i) { if (prefill) i.value = prefill; i.focus(); }
  }
  function close() {
    if (mine && D) { try { D.stop().catch(function () {}); } catch (err) { /* optional */ } }
    mine = false; listening = false; convo = false; K.open = false; K.plan = null; K.out = null; base = ""; clearInput(); scrim.hidden = true; hush();
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (err) { /* optional */ }
  }
  function hour() { return +new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Manila" }); }
  function greet() { var hr = hour(); return (hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening") + ", " + whoName() + "."; }

  function paintMic() {
    var b = document.querySelector("#z1k [data-z1k=mic]"); if (!b) return;
    b.classList.toggle("on", listening); b.setAttribute("aria-pressed", String(listening));
    b.setAttribute("aria-label", listening ? "Stop listening" : "Speak to Kara"); b.title = listening ? "Listening… press to stop, and Kara runs it" : "Speak to Kara";
  }
  function paint() {
    if (!K.open) return;
    var box = document.getElementById("z1k"), i = inp(), keep = i ? i.value : "";
    var k = kara(), hd = '<div class="z1k-hd">' + (k ? '<span class="z1k-hav">' + avMouth(av(k, 30)) + "</span>" : "") +
      '<form data-z1k="form" autocomplete="off"><input class="inp" id="z1kIn" placeholder="Ask Kara… “Brief me”, “Who\'s free?”, “Ask Maya to…”" aria-label="Ask Kara">' +
      (D ? '<button type="button" class="z1k-mic" data-z1k="mic">' + MIC + "</button>" : "") + '<button class="btn pri" type="submit">Go</button></form>' +
      '<button type="button" class="dots" data-z1k="close" aria-label="Close">✕</button></div>';
    var tabs = '<div class="z1k-tabs"><button class="chip" data-z1k="tab" data-v="ask" aria-pressed="' + (K.tab === "ask") + '">Kara</button><button class="chip" data-z1k="tab" data-v="log" aria-pressed="' + (K.tab === "log") + '">Log</button></div>';
    var bd = '<div class="z1k-bd">' + (K.tab === "log" ? logHtml() : askHtml()) + "</div>";
    var sw = function (k2, label, def) { return '<label><input type="checkbox" data-z1k="pref" data-v="' + k2 + '"' + (pref(k2, def) ? " checked" : "") + "> " + label + "</label>"; };
    var ft = '<div class="z1k-ft"><span class="z1k-rule">Kara never sends, posts or pays. Client-facing work waits in Approvals for Karla. Every action is logged.</span>' +
      sw("brief", "Daily briefing", true) + sw("float", "Floating Kara", true) + sw("nudge", "Tell me when something new needs me", true) + sw("speak", "Kara's voice", true) + "</div>";
    box.innerHTML = hd + tabs + bd + ft;
    var ni = inp(); if (ni) ni.value = keep;
    paintMic();
  }
  function askHtml() {
    var live1 = convo ? '<p class="z1k-live">● Talking with Kara. She listens again after each answer. Say “bye” to stop.</p>' : "";
    if (K.busy) return live1 + '<p class="z1k-say muted">Kara is thinking…</p>';
    var o = K.out, h1 = live1;
    if (o) h1 += '<p class="z1k-say">' + h(o.text) + "</p>";
    if (o && o.blocked) h1 += '<p class="z1k-guard">' + h(o.blocked) + "</p>";
    if (K.plan) h1 += '<div class="z1k-plan"><b>' + h(K.plan.label) + "</b>" + (K.plan.guard ? '<span class="z1k-guard">' + h(K.plan.guard) + "</span>" : "") +
      '<div class="actions"><button class="btn pri" data-z1k="do">Do it</button><button class="btn" data-z1k="cancel">Cancel</button></div></div>';
    if (o && o.kind === "pending") {
      o.P.items.forEach(function (x) { h1 += '<button class="z1k-row" data-z1k="go" data-v="' + h(x.go) + '"><span class="z1k-n">' + x.n + '</span><span class="t"><b>' + h(x.t) + "</b>" + (x.sub ? "<small>" + h(x.sub) + "</small>" : "") + "</span></button>"; });
      if (o.P.ev.length) h1 += '<div class="card pad"><div class="secth">Today and tomorrow</div>' + o.P.ev.slice(0, 8).map(function (e) { return '<div class="z1k-ev"><span>' + (e.d === o.P.t0 ? "Today" : "Tomorrow") + (e.tm ? ", " + h(e.tm) : "") + "</span><b>" + h(e.t) + "</b></div>"; }).join("") + "</div>";
    }
    if (o && o.kind === "kb") {
      h1 += o.html ? '<div class="z1k-kb">' + o.html + "</div>" : ""; // built by kb.js from escaped text
      if (o.sources.length && !/z1kb-src|z1kb-q/.test(o.html)) h1 += '<p class="small muted">Source: ' + o.sources.map(function (s) { return h(s.title) + (s.h ? " (" + h(s.h) + ")" : ""); }).join("; ") + "</p>";
      h1 += '<div class="actions"><button class="btn sm" data-z1k="go" data-v="kb">Open the knowledge base</button></div>';
    }
    if (o && o.kind === "team" && o.act.length) h1 += '<div class="z1k-team">' + o.act.slice(0, 18).map(function (e) { return '<button data-z1k="agent" data-v="' + h(e.id) + '" title="' + h(e.now || "") + '">' + av(e, 22, "xs") + h(e.n) + "</button>"; }).join("") + "</div>";
    if (o && o.kind === "agent") h1 += '<div class="actions"><button class="btn sm" data-z1k="ex" data-v="Ask ' + h(byId(o.agent).n) + ' to ">Give ' + h(byId(o.agent).n) + ' a task</button><button class="btn sm" data-z1k="go" data-v="agents">Open My agents</button></div>';
    if (!K.plan) h1 += '<div class="z1k-ex">' + ["Brief me", "Who's free?", "Maxicare rates for a 35 year old", "Accredited hospitals in Makati", "What is Nina doing?", "Ask Felix to follow up pending requirements"].map(function (x) { return '<button class="chip" data-z1k="ex">' + h(x) + "</button>"; }).join("") + "</div>";
    if (!AI) h1 += '<p class="z1k-guard">Built-in commands for now. For questions in your own words, connect an AI (Claude, ChatGPT or Gemini) in Settings &gt; AI brain.</p>';
    return h1;
  }
  function logHtml() {
    var l = readLog();
    if (!l.length) return '<p class="muted small">Nothing yet. Everything Kara does for you shows here.</p>';
    return '<div class="z1k-log">' + l.slice(0, 60).map(function (x) {
      var t = new Date(x.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
      return "<div><b>" + h(x.did) + "</b><br><small>" + h(t) + " · " + h(x.by) + " asked: “" + h(x.cmd) + "”</small></div>";
    }).join("") + "</div>";
  }

  /* ---------- Kara speaks up: daily briefing and nudges ---------- */
  var cardFor = null, seenNeeds = null, seenAp = null;
  function hideCard() { card.hidden = true; cardFor = null; placeCard(); }
  function showCard(title, text, go2, kind, spoken) {
    if (K.open) return;
    var k = kara();
    card.innerHTML = '<div class="hd">' + (k ? av(k, 26, "xs") : "") + "<b>" + h(title) + '</b><button class="dots" data-z1k="cardx" aria-label="Dismiss">✕</button></div><p>' + h(text) + '</p><div class="actions">' +
      (go2 ? '<button class="btn pri sm" data-z1k="cardgo" data-v="' + h(go2) + '">Open</button>' : "") + '<button class="btn sm" data-z1k="cardopen">Ask Kara</button></div>';
    card.hidden = false; cardFor = kind; dock(); placeCard();
    speak(spoken || title + ". " + text, title);
  }
  function signedIn() { return !!me() && !document.body.classList.contains("z1-locked"); }
  function briefing() {
    if (!signedIn() || !pref("brief", true)) return false;
    var day = todayKey(0), who = (me() || {}).email || "", key = day + "|" + who, last = "";
    try { last = localStorage.getItem(PREF.briefDay) || ""; } catch (err) { /* optional */ }
    if (last === key) return false;
    try { localStorage.setItem(PREF.briefDay, key); } catch (err) { /* optional */ }
    var P = pending(), n = P.items.reduce(function (t, x) { return t + x.n; }, 0), today = P.ev.filter(function (e) { return e.d === P.t0; });
    var txt = (n ? (n === 1 ? "1 thing needs" : n + " things need") + " you: " + P.items.slice(0, 3).map(function (x) { return x.t; }).join("; ") + (P.items.length > 3 ? "; and more" : "") + "." : "Nothing needs you right now.") +
      (today.length ? " " + plural(today.length, "event") + " today, first " + today[0].t + (today[0].tm ? " at " + today[0].tm : "") + "." : "");
    var sp = hello() + "! " + spokenPending(P).replace(" Want me to open the first one?", ""); K.offer = null;
    showCard(greet() + " Here's your day", txt, null, "brief", sp);
    logIt("(daily briefing)", "Gave " + whoName() + " the daily briefing");
    return true;
  }
  function watch() {
    if (!signedIn()) { seenNeeds = null; seenAp = null; return; }
    var P = pending();
    if (seenNeeds === null) { seenNeeds = P.needIds; seenAp = P.apIds; return; } // the first look only sets the baseline
    var newAp = P.ap.filter(function (a) { return seenAp.indexOf(a.id) < 0; });
    var newNeeds = P.needs.filter(function (x) { return seenNeeds.indexOf(x.who + "|" + x.title) < 0; });
    seenNeeds = P.needIds; seenAp = P.apIds;
    if (!pref("nudge", true) || K.open || (cardFor === "brief" && !card.hidden)) return;
    if (newAp.length) { var a = newAp[0], e = byId(a.who); showCard("New approval" + (e ? " from " + e.n : ""), (a.title || "Something is waiting for your OK.") + (newAp.length > 1 ? " (+" + (newAp.length - 1) + " more)" : ""), "approvals", "nudge",
      "Heads up, " + whoName() + ". " + (e ? e.n + " just sent" : "There's") + " something for your approval: " + (a.title || "a new item") + "."); return; }
    if (newNeeds.length) { var x = newNeeds[0], e2 = byId(x.who); showCard((e2 ? e2.n : "Kara") + " needs you", x.title + (x.sub ? " · " + x.sub : "") + (newNeeds.length > 1 ? " (+" + (newNeeds.length - 1) + " more)" : ""), pathView(x.path), "nudge",
      "Heads up, " + whoName() + ". " + (e2 ? e2.n + " needs you: " : "") + x.title + "."); }
  }
  setTimeout(function () { briefing(); watch(); }, 4000);
  setInterval(function () { if (!briefing()) watch(); }, 30000);

  /* ---------- events ---------- */
  function onClick(ev) {
    var b = ev.target.closest("[data-z1k]"); if (!b) return;
    var a = b.getAttribute("data-z1k");
    if (a === "open") open();
    else if (a === "close") close();
    else if (a === "tab") { K.tab = b.getAttribute("data-v"); paint(); }
    else if (a === "go") { var v = b.getAttribute("data-v"); logIt("Briefing → " + pageLabel(v), "Opened " + pageLabel(v) + " for " + whoName()); close(); go(v); }
    else if (a === "agent") { K.out = teamOut(byId(b.getAttribute("data-v")).n); paint(); }
    else if (a === "do") { if (K.plan) doPlan(K.plan); }
    else if (a === "cancel") { K.plan = null; K.out = { kind: "help", text: "Okay, nothing done." }; paint(); }
    else if (a === "ex") { var i = inp(), t = b.getAttribute("data-v"); if (t) { if (i) { i.value = t; i.focus(); } return; } if (i) i.value = b.textContent; run(b.textContent); }
    else if (a === "pref") { var k2 = b.getAttribute("data-v"); setPref(k2, b.checked); if (k2 === "speak" && !b.checked) hush(); if (k2 === "float") { if (b.checked) dock(); else talkHide(); } }
    else if (a === "talkx") { hush(); clearInterval(tk.timer); if (tk.el) tk.el.classList.remove("talking", "said"); }
    else if (a === "talkopen") { if (!b.__dragged) open(); }
    else if (a === "cardx") hideCard();
    else if (a === "cardgo") { var v2 = b.getAttribute("data-v"); hideCard(); hush(); go(v2); }
    else if (a === "cardopen") { hideCard(); open(); }
    else if (a === "mic") {
      if (!D) return;
      if (listening) { D.stop().catch(function () { /* already stopped */ }); return; }
      convo = true; listen();
    }
  }
  function listen() {
    if (!D || listening) return;
    var i2 = inp(); base = i2 ? i2.value.trim() : ""; mine = true; listening = true; paintMic(); hush();
    if (convo) paint();
    D.start().catch(function (err) {
      mine = false; listening = false; convo = false; paint();
      var c = err && err.code;
      say(c === "not_granted" ? "Voice is off for this page. Type instead." : c === "no_gesture" ? "Press the microphone to keep talking." : "Voice isn't available right now. Type instead.");
    });
  }
  scrim.addEventListener("click", function (ev) { if (ev.target === scrim) { close(); return; } onClick(ev); });
  card.addEventListener("click", onClick);
  scrim.addEventListener("submit", function (ev) { ev.preventDefault(); convo = false; var i = inp(); if (K.plan && i && !i.value.trim()) { doPlan(K.plan); return; } run(i ? i.value : ""); });
  document.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest("[data-z1k=open]"); if (b && !scrim.contains(b) && !card.contains(b)) open(); });
  document.addEventListener("keydown", function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && (ev.key === "k" || ev.key === "K")) { if (!signedIn() && window.Z1Auth) return; ev.preventDefault(); if (K.open) close(); else open(); return; }
    if (!K.open) return;
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); return; }
    if (ev.key === "Enter" && K.plan && ev.target === inp() && !inp().value.trim()) { ev.preventDefault(); doPlan(K.plan); }
  }, true);

  window.Z1Kara = { open: open, run: function (c) { open(); run(c); }, pending: function () { return pending().counts; }, brief: function () { try { localStorage.removeItem(PREF.briefDay); } catch (err) { /* optional */ } return briefing(); } };
})();
