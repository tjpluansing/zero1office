/* zero1office add-on: on app.ask-karla.com, App health and Accesses check this app's own server, not Claude connectors.
   Paolo, 2026-12-04: "Why is it that whenever i click check now button in the app health, most of the connections
   return open in claude. Check everything under app health."
   Why: every connection check (liveTest) asked for window.claude.use("mcp"), the Claude connectors. Only the claude.ai
   copy has those, so on app.ask-karla.com each check failed with "unavailable_here" and showed "Open in Claude".
   Now, on the hosted LIVE app only:
   - Email (Outlook)  -> z1-outlook server function signs in to Microsoft (the mailbox proposal drafts go to)
   - Email (Gmail)    -> the last Gmail sync the Maxicare Gmail script sent to the server (meta/mailsync)
   - AI brain         -> z1-ai: which AI key is set, then one short real answer
   - new rows: Sign-in and shared data (read + save), Leads search (z1-firecrawl), Users admin (z1-admin)
   - Calendars, OneDrive, Google Drive, GoHighLevel, Messenger, Social, Canva have no server connection here yet:
     they say "claude.ai only" and don't count as failures.
   Nothing is sent, posted or charged by these checks. The claude.ai copy and the DEMO are unchanged. */
(function () {
  var H = window.Z1Host;
  if (!H || !H.sb || H.demo || window.__z1HostHealth) return;
  if (typeof liveTest !== "function" || typeof liveRows !== "function" || typeof LIVE_ACC === "undefined") return;
  window.__z1HostHealth = true;

  // Extra rows that only exist on the hosted app (they show in Accesses and App health).
  [{ id: "la_data", n: "Sign-in and shared data (Supabase)", srv: "Server", d: "Everyone's sign-in and the office's shared records on the app's server.", u: "Everyone" },
   { id: "la_leads", n: "Leads search (Firecrawl)", srv: "Server", d: "Leads finder searches websites, Facebook and Google Maps through the app's server.", u: "Owen, Marco" },
   { id: "la_admin", n: "Users admin (temporary passwords)", srv: "Server", d: "Settings > Users makes temporary passwords and pauses or removes sign-ins.", u: "Super Admins" }
  ].forEach(function (d) { if (!LIVE_ACC.some(function (x) { return x.id === d.id; })) LIVE_ACC.push(d); });

  var CLAUDE_ONLY = { la_cal: 1, la_gcal: 1, la_files: 1, la_gdrive: 1, la_crm: 1, la_msgr: 1, la_social: 1, la_canva: 1 };
  var AI_NAME = { anthropic: "Claude", openai: "ChatGPT", gemini: "Gemini" };

  function when(t) { try { return new Date(t).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } }
  function ago(ms) { var m = Math.round(ms / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 2880 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago"; }
  function fail(msg, code) { return { code: code || "server", message: msg }; }

  // Call a server function and always come back with {status, data}; status 0 means no answer at all.
  function fn(name, body) {
    return H.sb.functions.invoke(name, { body: body }).then(function (r) {
      if (!r.error) return { status: 200, data: r.data || {} };
      var ctx = r.error.context, st = (ctx && ctx.status) || 0;
      var p = ctx && typeof ctx.json === "function" ? ctx.json().catch(function () { return {}; }) : Promise.resolve({});
      return p.then(function (b) { return { status: st, data: b || {} }; });
    }, function () { return { status: 0, data: {} }; });
  }
  function fnMiss(name, res) {
    var m = String((res.data && (res.data.error || res.data.message)) || "");
    if (res.status === 0) return fail("No answer from the " + name + " server function. It may not be deployed, or the internet dropped. Try again in a minute.", "server_unavailable");
    if (res.status === 404) return fail("The " + name + " server function isn't deployed in Supabase.", "not_deployed");
    if (res.status === 401) return fail(name + " refused the request (" + (m || "401") + "). In Supabase, open this function's settings and turn off Verify JWT.", "server");
    if (res.status === 403 && /sign in/i.test(m)) return fail("Your sign-in wasn't accepted by " + name + ". Sign out and back in, then check again.", "server");
    return null;
  }

  var HT = {
    la_data: function () {
      return H.sb.auth.getSession().then(function (r) {
        var s = r && r.data && r.data.session; if (!s) throw fail("You're not signed in any more. Sign in again.", "needs_reauth");
        var t0 = Date.now();
        return H.sb.from("app_docs").upsert({ path: "meta/healthping", data: { at: new Date().toISOString(), by: H.email } }).then(function (w) {
          return H.sb.from("app_docs").select("path").eq("path", "meta/healthping").maybeSingle().then(function (q) {
            if (q.error) throw fail("Shared data can't be read: " + q.error.message);
            if (w.error) return { warn: true, msg: "Shared data reads, but saving failed: " + w.error.message, lines: [] };
            return { msg: "Signed in as " + H.email + ". Shared data reads and saves (" + (Date.now() - t0) + " ms).", lines: [] };
          });
        });
      });
    },
    la_mail: function () {
      return fn("z1-outlook", { action: "status" }).then(function (res) {
        var miss = fnMiss("z1-outlook", res); if (miss) throw miss;
        if (res.status !== 200) throw fail(String(res.data.error || "Outlook didn't answer (" + res.status + ")."), res.status === 503 ? "not_set_up" : "server");
        return { msg: "Microsoft accepts the app's sign-in. Proposal drafts go to " + (res.data.mailbox || "karla@ask-karla.com") + ".", lines: [] };
      });
    },
    la_gmail: function () {
      return H.sb.from("app_docs").select("data").eq("path", "meta/mailsync").maybeSingle().then(function (q) {
        if (q.error) throw fail("The Gmail sync record can't be read: " + q.error.message);
        var d = q.data && q.data.data; if (!d || !d.at) throw fail("No Gmail sync has reached the server yet. The script in karlaluansing.maxicare@gmail.com sends one every 10 minutes.", "not_set_up");
        var age = Date.now() - new Date(d.at).getTime(), line = [["Last sync", when(d.at) + " (" + ago(age) + ")"], ["Emails saved in that run", String(d.saved || 0)]];
        if (age > 864e5) throw fail("The last Gmail sync was " + ago(age) + " (" + when(d.at) + "). The script in karlaluansing.maxicare@gmail.com seems to have stopped. Open script.google.com and run sync.");
        if (age > 2 * 36e5) return { warn: true, msg: "The last Gmail sync was " + ago(age) + ". It normally runs every 10 minutes.", lines: line };
        return { msg: "Maxicare Gmail sync is running. Last sync " + ago(age) + ".", lines: line };
      });
    },
    la_ai: function () {
      if (!H.ai) return Promise.reject(fail("This version of the app has no AI connection."));
      return H.ai.status(true).then(function (st) {
        var keys = Object.keys((st && st.providers) || {}).filter(function (k) { return st.providers[k]; }).map(function (k) { return AI_NAME[k] || k; });
        var chain = (st && st.chain) || (st && st.provider ? [st.provider] : []);
        var off = Object.keys((st && st.off) || {}).filter(function (k) { return st.off[k] && st.providers && st.providers[k]; }).map(function (k) { return AI_NAME[k] || k; });
        if (!keys.length) throw fail("No AI key is added on the server yet (Supabase secrets ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY).", "not_set_up");
        if (!chain.length) throw fail("Every AI is disconnected. Connect one in Settings > AI brain.", "not_set_up");
        var lines = [["Order", chain.map(function (k) { return AI_NAME[k] || k; }).join(" → ") + (st && st.backup === false ? " (backups off)" : "")], ["AI keys on the server", keys.join(", ")]];
        if (off.length) lines.push(["Disconnected", off.join(", ")]);
        // ask through the normal path, so the backups are tested the way Kara uses them
        return H.ai.ask("Reply with exactly the word: Ready", { modelTier: "quick" }).then(function (a) {
          var who = AI_NAME[a && a.provider] || (a && a.provider) || "The AI", skipped = (a && a.tried) || [];
          skipped.forEach(function (t) { lines.push([AI_NAME[t.provider] || t.provider, "skipped: " + t.why]); });
          var msg = who + " (" + (a && a.model || "default model") + ") answered: " + String(a && a.text || "").trim().slice(0, 40);
          if (skipped.length) return { warn: true, msg: msg + ". " + skipped.map(function (t) { return (AI_NAME[t.provider] || t.provider) + " failed (" + t.why + ")"; }).join("; ") + ", so a backup answered. Add credit or disconnect it in Settings > AI brain.", lines: lines };
          return { msg: msg, lines: lines };
        }, function (e) {
          var m = String(e && e.message || "no answer");
          var hint = /credit/i.test(m) ? " Add API credit, or connect Gemini (free) in Settings > AI brain." : /key was refused|key|auth|401|403/i.test(m) ? " Replace the key in Supabase secrets." : /limit/i.test(m) ? " Gemini's free limit resets at 3 PM Manila." : "";
          throw fail("No AI answered. " + m.slice(0, 200) + hint, e && e.code === "rate_limited" ? "rate_limited" : "server");
        });
      }, function (e) {
        throw fail("The z1-ai server function didn't answer: " + String(e && e.message || "no answer") + " Check that z1-ai is deployed in Supabase.", "server_unavailable");
      });
    },
    la_leads: function () {
      // A tool name the function refuses: proves it is deployed, has its key and accepts this sign-in, without using credits.
      return fn("z1-firecrawl", { tool: "health_check", input: {} }).then(function (res) {
        var miss = fnMiss("z1-firecrawl", res); if (miss) throw miss;
        if (res.status === 503) throw fail("The Firecrawl key isn't added in Supabase (secret FIRECRAWL_API_KEY).", "not_set_up");
        if (res.status === 400 && /isn't allowed/i.test(String(res.data.error || ""))) return { msg: "The server answers and the Firecrawl key is set. (Credits aren't checked, so this costs nothing.)", lines: [] };
        throw fail("z1-firecrawl answered something unexpected (" + res.status + "): " + String(res.data.error || "").slice(0, 120));
      });
    },
    la_admin: function () {
      // An outside address is always refused after the Super Admin check, so nothing is changed.
      return fn("z1-admin", { action: "health_check", email: "health-check@example.com" }).then(function (res) {
        var miss = fnMiss("z1-admin", res); if (miss) throw miss;
        var m = String(res.data.error || "");
        if (res.status === 403 && /Super Admin/i.test(m)) return { na: true, label: "Admins only", msg: "Only a Super Admin can check this.", lines: [] };
        if (res.status === 400 && /ask-karla\.com/i.test(m)) return { msg: "The server answers and you can manage sign-ins.", lines: [] };
        throw fail("z1-admin answered something unexpected (" + res.status + "): " + m.slice(0, 120));
      });
    }
  };

  var NA_MSG = "Not connected on app.ask-karla.com. This uses Claude connectors, so it only works in the claude.ai copy of Zero1Office.";

  liveTest = function (id, quiet) {
    var row = liveRows().filter(function (x) { return x.id === id; })[0], def = liveDef(id);
    if (!row || !def || LIVE_BUSY[id]) return Promise.resolve();
    LIVE_BUSY[id] = 1; if (S.view === "accesses") render();
    var run = HT[id] ? HT[id]() : Promise.resolve({ na: true, label: "claude.ai only", msg: NA_MSG, lines: [] });
    return Promise.resolve(run).then(function (res) {
      LIVE_PREV[id] = res;
      row.st = res.na ? { ok: false, na: true, label: res.label, code: "na", msg: res.msg, at: Date.now() } : { ok: !res.warn, warn: !!res.warn, code: "", msg: res.msg, at: Date.now() };
      if (!quiet) toast(row.n + (res.na ? ": " + (res.label || "not on this app") + "." : res.warn ? ": connected, with a warning." : ": connected."));
    }, function (e) {
      delete LIVE_PREV[id];
      row.st = { ok: false, code: (e && e.code) || "server", msg: String((e && e.message) || "The check failed. Try again."), at: Date.now() };
      if (!quiet) toast(row.n + ": not connected.");
    }).then(function () { delete LIVE_BUSY[id]; save(); if (S.view === "accesses" || S.view === "health") render(); });
  };
  // keep window.liveTest in step for add-ons that read it from window
  try { window.liveTest = liveTest; } catch (e) { /* same binding */ }

  var baseBadge = liveBadge;
  liveBadge = function (x) {
    if (!LIVE_BUSY[x.id] && x.on && x.st && x.st.na) return '<span class="s s-off">' + esc(x.st.label || "claude.ai only") + '</span>';
    if (!LIVE_BUSY[x.id] && x.on && x.st && !x.st.ok && !x.st.warn && /not_set_up|not_deployed/.test(x.st.code)) return '<span class="s s-bad">Not set up</span>';
    return baseBadge.apply(this, arguments);
  };

  // Old results saved by the earlier checks ("Open in Claude") are cleared so they don't linger. The AI row is
  // renamed: here the AI brain can be Claude, ChatGPT or Gemini (Settings > AI brain).
  LIVE_ACC.forEach(function (d) { if (d.id === "la_ai") d.n = "AI brain"; });
  try {
    var changed = false;
    liveRows().forEach(function (x) { if (x.id === "la_ai" && x.n !== "AI brain") { x.n = "AI brain"; changed = true; } if (x.st && /unavailable_here|not_granted|capability/.test(x.st.code || "")) { x.st = null; changed = true; } });
    if (changed) save();
  } catch (e) { /* nothing saved yet */ }

  if (typeof VIEWS === "object" && VIEWS && typeof VIEWS.accesses === "function") {
    var baseAcc = VIEWS.accesses;
    VIEWS.accesses = function () {
      return String(baseAcc.apply(this, arguments))
        .replace("Each check is a live, read-only call through your Claude connectors.", "Each check is a live, read-only call to this app's server. Rows marked claude.ai only work in the claude.ai copy.")
        .replace("The first check of each tool asks you to allow it.", "Checks never send, post or pay for anything.");
    };
  }
  if (S.view === "health" || S.view === "accesses") render();
})();
