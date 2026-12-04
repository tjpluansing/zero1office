// Zero1Office: the AI brain on app.ask-karla.com (Paolo, 2026-11-27: "I also want the option connect different AI's
// such as Chatgpt etc.").
// The app's AI features (Ask Kara, live chat replies with the AI employees) ask this function. It checks the caller
// is an active member (z1_member), reads which AI the office uses from app_docs meta/ai ({provider, models}, set by a
// Super Admin in Settings > AI brain), and calls that provider with its key. Keys are Supabase secrets and never
// reach the browser:
//   ANTHROPIC_API_KEY  Claude (Anthropic)
//   OPENAI_API_KEY     ChatGPT (OpenAI)
//   GEMINI_API_KEY     Gemini (Google)
// Add only the ones you use. Requests:
//   {op: "status"}                                   -> {providers: {anthropic: bool, openai: bool, gemini: bool}, provider, model}
//   {op: "ask", input: string | [{role, content}], tier?: "quick"|"default"|"complex", provider?, model?}
//                                                    -> {text, provider, model}
//   provider/model in a request are honoured only for a Super Admin (the "Test" button in Settings > AI brain).
// Gemini on Google's free tier (Paolo, 2026-12-02: "turn them on with Gemini's free tier, which costs nothing"): the
// free tier may let Google use what is sent, so for Gemini this function blanks client details first (scrub below):
// emails, phone numbers, long ID/card/policy numbers, names of people and accounts saved in the app, and the text of
// files given in a chat. Only the question and knowledge-base / insurer info go out. Set the secret GEMINI_PAID=1 only
// if the Gemini key is on a paid (billed) project, which turns the blanking off. If the free daily limit of one Gemini
// model is used up, the next free model is tried.
// Connect / disconnect and backups (Paolo, 2026-12-04: "Give me options on managing the AI Brain. Connect or
// disconnect."): meta/ai also holds {order: [providers, main first], off: {provider: true}, backup: bool}. An AI is
// used only if it has a key and isn't switched off. With backup on (the default) the next AI in the order answers
// when one fails (no credit, wrong key, limit reached, down); an AI that failed that way is skipped for 10 minutes.
// Deploy: Supabase > Edge Functions > Deploy a new function > name "z1-ai" > paste this file. Then Edge Functions >
// Secrets: add the key(s). Turn off "Verify JWT with legacy secret" as for z1-admin.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "https://app.ask-karla.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function key(legacy: string, list: string): string {
  const v = Deno.env.get(legacy);
  if (v) return v;
  try { const o = JSON.parse(Deno.env.get(list) ?? "{}"); return o.default ?? Object.values(o)[0] ?? ""; } catch { return ""; }
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Provider = "anthropic" | "openai" | "gemini";
type Msg = { role: "user" | "assistant"; content: string };
const SECRET: Record<Provider, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY" };
// Defaults when Settings > AI brain leaves the model empty. "quick" is the cheaper model for short jobs.
const DEFAULTS: Record<Provider, { default: string; quick: string }> = {
  anthropic: { default: "claude-sonnet-5-5", quick: "claude-haiku-5-5" },
  openai: { default: "gpt-5", quick: "gpt-5-mini" },
  // Free-tier Gemini models (Dec 2026: Pro models are paid only; 2.5 models may be closed to new projects).
  gemini: { default: "gemini-3.8-flash", quick: "gemini-3.5-flash-lite" },
};
// Tried in order after the chosen Gemini model when it is missing or its free limit is used up.
const GEMINI_FALLBACK = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest", "gemini-2.5-flash"];
const has = (p: Provider) => !!Deno.env.get(SECRET[p]);
const isProvider = (p: unknown): p is Provider => p === "anthropic" || p === "openai" || p === "gemini";

function messages(input: unknown): Msg[] | string {
  if (typeof input === "string") return input.trim() ? [{ role: "user", content: input.slice(0, 60000) }] : "Nothing to ask.";
  if (!Array.isArray(input) || !input.length) return "Nothing to ask.";
  const out: Msg[] = [];
  for (const m of input.slice(-40)) {
    const role = (m as Msg)?.role === "assistant" ? "assistant" : "user";
    out.push({ role, content: String((m as Msg)?.content ?? "").slice(0, 60000) });
  }
  if (out[out.length - 1].role !== "user") return "The last message must be the user's.";
  return out;
}

async function ask(p: Provider, model: string, msgs: Msg[]): Promise<string> {
  const k = Deno.env.get(SECRET[p])!;
  if (p === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": k, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 2048, messages: msgs }),
    });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw { status: r.status, message: b?.error?.message || "Claude said no (" + r.status + ")." };
    return (b.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
  }
  if (p === "openai") {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + k, "content-type": "application/json" },
      body: JSON.stringify({ model, max_completion_tokens: 4096, messages: msgs }),
    });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw { status: r.status, message: b?.error?.message || "ChatGPT said no (" + r.status + ")." };
    return String(b.choices?.[0]?.message?.content ?? "");
  }
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
    method: "POST",
    headers: { "x-goog-api-key": k, "content-type": "application/json" },
    body: JSON.stringify({
      contents: msgs.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: 8192 },
    }),
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw { status: r.status, message: b?.error?.message || "Gemini said no (" + r.status + ")." };
  return (b.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? "").join("");
}

/* ---------- Gemini free tier: fallback across free models ---------- */
async function askGemini(model: string, msgs: Msg[]): Promise<{ text: string; model: string }> {
  const tries = [model, ...GEMINI_FALLBACK.filter((m) => m !== model)];
  let last: { status?: number; message?: string } = {};
  for (const m of tries) {
    try { return { text: await ask("gemini", m, msgs), model: m }; } catch (e) {
      last = e as { status?: number; message?: string };
      const msg = String(last.message ?? "");
      const moveOn = last.status === 404 || last.status === 429 ||
        (last.status === 400 && /not (found|supported|available)|free tier|quota|limit/i.test(msg)) ||
        (last.status === 403 && /free tier|quota|not available/i.test(msg));
      if (!moveOn) throw last;
    }
  }
  if (last.status === 429) last = { status: 429, message: "Gemini's free daily limit is used up. It resets at 3 PM Manila time; try again then." };
  throw last;
}

/* ---------- privacy for Gemini's free tier: blank client details before sending ---------- */
// Collections holding the team's own chats and settings: their names are agents and staff, not clients.
const SKIP_PATH = /\/data\/(chats|threads|settings|hireCfg|liveCfg|liveNums|accesses|posts|todos|health|vinceBack|inboxes|companies|lists|events|meetings)\b/i;
const NAME_KEY = /^(name|fullname|full_name|client|clientname|client_name|contact|contactname|first|firstname|last|lastname|member|membername|applicant|acct|account|accountname|person|insured|principal|dependent|patient|spouse|employee|holder|cname|company|companyname|employer|business|biz|org|who)$/i;
const KEEP = /\b(ask karla|karla luansing|paolo luansing|maxicare|medicard|intellicare|ims health|khl|fwd|insurance commission|zero1office|zero1 project)\b/i;
let namesCache: { at: number; list: string[] } | null = null;

function collect(v: unknown, out: Set<string>, depth: number, keyName = "") {
  if (depth > 6 || v == null) return;
  if (typeof v === "string") {
    const t = v.trim();
    // full names and account names: two words or more, so single common words never get blanked everywhere
    if (keyName && NAME_KEY.test(keyName) && t.length >= 5 && t.length <= 80 && /\p{L}{2,}\s+\p{L}{2,}/u.test(t) && !KEEP.test(t) && !/^https?:|@/.test(t)) out.add(t);
    return;
  }
  if (Array.isArray(v)) { for (const x of v.slice(0, 5000)) collect(x, out, depth + 1, keyName); return; }
  if (typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) collect(x, out, depth + 1, k);
}
// deno-lint-ignore no-explicit-any
async function savedNames(db: any): Promise<string[]> {
  if (namesCache && Date.now() - namesCache.at < 5 * 60 * 1000) return namesCache.list;
  const out = new Set<string>();
  const { data } = await db.from("app_docs").select("path,data").like("path", "ls/%");
  for (const row of (data ?? []) as { path: string; data: { v?: unknown } }[]) {
    if (SKIP_PATH.test(row.path)) continue;
    collect(row.data?.v ?? row.data, out, 0);
  }
  const list = [...out].sort((a, b) => b.length - a.length).slice(0, 8000);
  namesCache = { at: Date.now(), list };
  return list;
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function scrub(text: string, names: string[]): string {
  let t = text;
  // file contents given in an AI-employee chat (chatai.js) stay home: only the file names go
  t = t.replace(/\n\nFiles Paolo gave in this chat:\n[\s\S]*?(?=\n\n(?:Write your next reply|Choose the 1 to 3 people)|$)/,
    "\n\n(Paolo gave files in this chat. Their contents were held back for privacy; ask him what you need from them.)");
  t = t.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]");
  t = t.replace(/(\+?63|\b0)\s*-?\(?9\d{2}\)?[\s-]*\d{3}[\s-]*\d{4}\b/g, "[phone]");
  t = t.replace(/\(?\b0?2\)?[\s-]*8\d{3}[\s-]*\d{4}\b/g, "[phone]");
  t = t.replace(/\b\d(?:[\s-]?\d){7,}\b/g, (m) => /^\d{4}-\d{2}-\d{2}$/.test(m) ? m : "[number]");
  t = t.replace(/\b[A-Z]{1,4}-?\d{6,}\b/g, "[number]");
  for (const n of names) {
    if (t.length < n.length) continue;
    t = t.replace(new RegExp("(?<![\\p{L}])" + esc(n).replace(/\s+/g, "\\s+") + "(?![\\p{L}])", "giu"), "[client]");
  }
  return t;
}

type Cfg = { provider?: string; models?: Record<string, string>; order?: unknown; off?: Record<string, boolean>; backup?: boolean };
const ALL: Provider[] = ["gemini", "anthropic", "openai"];
// An AI that just failed for lack of credit, a bad key or a used-up limit is skipped for a while, so answers stay fast.
const resting = new Map<Provider, { until: number; why: string }>();
const REST_MS = 10 * 60 * 1000;
const isResting = (p: Provider, now: number) => (resting.get(p)?.until ?? 0) > now;

// The office's order: Settings > AI brain's list (main first), else the old single pick first; then the rest.
export function orderOf(cfg: Cfg): Provider[] {
  const list: Provider[] = [];
  const add = (p: unknown) => { if (isProvider(p) && !list.includes(p)) list.push(p); };
  if (Array.isArray(cfg.order)) cfg.order.forEach(add);
  add(cfg.provider);
  ALL.forEach(add);
  return list;
}
export function chainOf(cfg: Cfg, hasKey: (p: Provider) => boolean): Provider[] {
  const on = orderOf(cfg).filter((p) => hasKey(p) && !cfg.off?.[p]);
  return cfg.backup === false ? on.slice(0, 1) : on;
}
function friendly(p: Provider, err: { status?: number; message?: string }): string {
  const m = String(err.message ?? "");
  if (p === "gemini" && err.status === 429) return "free daily limit used up";
  // OpenAI answers "out of credit" with a 429 too, so the wording decides
  if (/quota|billing|credit|insufficient|payment/i.test(m)) return "no API credit";
  if (err.status === 401 || err.status === 403 || /api key|invalid.*key|unauthori/i.test(m)) return "the key was refused";
  if (err.status === 429) return "too many requests right now";
  return (m || "no answer").slice(0, 120);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, key("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS"),
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: ok, error } = await asCaller.rpc("z1_member");
  if (error || ok !== true) return json({ error: "Sign in again to use the AI." }, 403);

  let body: { op?: string; input?: unknown; tier?: string; provider?: unknown; model?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  const { data: row } = await asCaller.from("app_docs").select("data").eq("path", "meta/ai").maybeSingle();
  const cfg = (row?.data ?? {}) as Cfg;
  const chain = chainOf(cfg, has);
  // A model picked in Settings > AI brain is used for everything; otherwise the default, or the quick one for short jobs.
  const pick = (p: Provider, tier: string) => (cfg.models?.[p] ?? "").trim() || DEFAULTS[p][tier === "quick" ? "quick" : "default"];
  const privacyFor = (p: Provider | null) => p === "gemini" && !Deno.env.get("GEMINI_PAID") ? "client details are blanked before sending (Gemini free tier)" : null;

  if (body.op === "status") {
    const provider = chain[0] ?? null, now = Date.now();
    const rest: Record<string, string> = {};
    resting.forEach((v, p) => { if (v.until > now) rest[p] = v.why; });
    return json({
      providers: { anthropic: has("anthropic"), openai: has("openai"), gemini: has("gemini") },
      off: Object.fromEntries(ALL.map((p) => [p, !!cfg.off?.[p]])), order: orderOf(cfg), backup: cfg.backup !== false,
      chain, resting: rest, provider, model: provider ? pick(provider, "default") : null,
      privacy: chain.some((p) => p === "gemini") ? privacyFor("gemini") : null,
    });
  }
  if (body.op !== "ask") return json({ error: "That isn't allowed." }, 400);

  let msgs = messages(body.input);
  if (typeof msgs === "string") return json({ error: msgs }, 400);
  const raw = msgs;
  let scrubbed: Msg[] | null = null;
  const forGemini = async () => {
    if (Deno.env.get("GEMINI_PAID")) return raw;
    if (!scrubbed) { const names = await savedNames(asCaller).catch(() => [] as string[]); scrubbed = raw.map((m) => ({ role: m.role, content: scrub(m.content, names) })); }
    return scrubbed;
  };
  const once = async (p: Provider, model: string) => {
    if (p === "gemini") { const g = await askGemini(model, await forGemini()); return { text: g.text, model: g.model }; }
    return { text: await ask(p, model, raw), model };
  };
  const fail = (err: { status?: number; message?: string }, extra: Record<string, unknown> = {}) => {
    const code = err.status === 429 ? "rate_limited" : err.status === 401 || err.status === 403 ? "bad_key" : "upstream_error";
    return json({ error: err.message ?? "The AI didn't answer.", code, ...extra }, err.status === 429 ? 429 : 502);
  };

  // A Super Admin may test one AI (even a switched-off one) or another model before switching to it. No backups here.
  if (body.provider !== undefined || body.model !== undefined) {
    const { data: admin } = await asCaller.rpc("z1_admin");
    if (admin !== true) return json({ error: "Only a Super Admin can test another AI." }, 403);
    if (!isProvider(body.provider) || !has(body.provider)) return json({ error: "That AI has no key yet. Add it in Supabase > Edge Functions > Secrets." }, 400);
    const p = body.provider;
    const model = typeof body.model === "string" && body.model.trim() ? body.model.trim().slice(0, 80) : pick(p, String(body.tier ?? "default"));
    try { const r = await once(p, model); resting.delete(p); return json({ text: r.text, provider: p, model: r.model }); }
    catch (e) { return fail(e as { status?: number; message?: string }); }
  }

  if (!chain.length) {
    const anyKey = ALL.some(has);
    return json({ error: anyKey ? "Every AI is switched off. Switch one on in Settings > AI brain." : "No AI is connected yet. Add an API key in Supabase, then switch it on in Settings > AI brain.", code: "unavailable" }, 503);
  }
  // Main AI first, then the backups. AIs resting after a recent failure go last, so they still get a chance.
  const now = Date.now();
  const tryOrder = [...chain.filter((p) => !isResting(p, now)), ...chain.filter((p) => isResting(p, now))];
  const tried: { provider: Provider; why: string }[] = [];
  let last: { status?: number; message?: string } = {};
  for (const p of tryOrder) {
    try {
      const r = await once(p, pick(p, String(body.tier ?? "default")));
      resting.delete(p);
      return json({ text: r.text, provider: p, model: r.model, tried });
    } catch (e) {
      last = e as { status?: number; message?: string };
      const why = friendly(p, last);
      tried.push({ provider: p, why });
      if (last.status === 400 && !/credit|quota|billing|model|not found|not supported/i.test(String(last.message))) break; // our request was bad; another AI won't help
      resting.set(p, { until: Date.now() + REST_MS, why });
    }
  }
  const names: Record<Provider, string> = { anthropic: "Claude", openai: "ChatGPT", gemini: "Gemini" };
  return fail({ status: last.status, message: tried.map((t) => names[t.provider] + ": " + t.why).join("; ") || last.message }, { tried });
});
