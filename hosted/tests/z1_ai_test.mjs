// z1-ai: connect / disconnect, backup order, resting after failures, Gemini blanking. No network: Deno, Supabase and the
// three AI APIs are stubbed. Run: node --experimental-strip-types hosted/tests/z1_ai_test.mjs
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const src = fs.readFileSync(new URL("../functions/z1-ai/index.ts", import.meta.url), "utf8")
  .replace(/^import \{ createClient \}.*$/m, "const createClient = (...a) => globalThis.__sb(...a);");
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "z1ai-")), "fn.mts"); fs.writeFileSync(tmp, src);
let handler, env = {}, cfg = {}, docs = [], calls = [], fails = 0;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
globalThis.__sb = () => ({
  rpc: async (n) => ({ data: true }),
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { data: cfg } }) }), like: async () => ({ data: docs }) }) }),
});
const behave = {}; // provider -> "ok" | {status, message}
globalThis.fetch = async (url, o) => {
  const p = /anthropic/.test(url) ? "anthropic" : /openai/.test(url) ? "openai" : "gemini";
  const body = JSON.parse(o.body); calls.push({ p, url, body });
  const b = behave[p] ?? "ok";
  if (b !== "ok") return new Response(JSON.stringify({ error: { message: b.message } }), { status: b.status });
  const text = "hi from " + p;
  const out = p === "anthropic" ? { content: [{ type: "text", text }] } : p === "openai" ? { choices: [{ message: { content: text } }] } : { candidates: [{ content: { parts: [{ text }] } }] };
  return new Response(JSON.stringify(out), { status: 200 });
};
await import(tmp);
const call = async (b) => { const r = await handler(new Request("http://x", { method: "POST", body: JSON.stringify(b) })); return { status: r.status, ...(await r.json()) }; };
const ok = (c, s) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", s); };

env = { OPENAI_API_KEY: "o", GEMINI_API_KEY: "g" };
// Paolo's live state: old pick ChatGPT (no credit), Gemini key added
cfg = { provider: "openai", models: {} };
behave.openai = { status: 429, message: "You exceeded your current quota, please check your plan and billing details." };
let r = await call({ op: "status" });
ok(r.provider === "openai" && r.chain.join() === "openai,gemini" && r.backup === true, "old setting: ChatGPT main, Gemini backup " + r.chain);
r = await call({ op: "ask", input: "Write to ana@x.com" });
ok(r.status === 200 && r.provider === "gemini" && r.tried[0].why === "no API credit", "ChatGPT out of credit -> Gemini answers: " + JSON.stringify(r.tried));
ok(calls.at(-1).body.contents[0].parts[0].text.includes("[email]"), "Gemini got the blanked text");
calls = []; r = await call({ op: "ask", input: "again" });
ok(r.provider === "gemini" && calls[0].p === "gemini", "ChatGPT rests after the failure: Gemini asked first");
r = await call({ op: "status" });
ok(r.resting.openai === "no API credit", "status shows ChatGPT resting");

// switch ChatGPT off, Gemini main
cfg = { order: ["gemini", "anthropic", "openai"], off: { openai: true }, backup: true, provider: "gemini" };
r = await call({ op: "status" });
ok(r.chain.join() === "gemini" && r.off.openai === true && r.provider === "gemini", "ChatGPT off: chain is Gemini only");
behave.gemini = { status: 429, message: "Resource exhausted" };
r = await call({ op: "ask", input: "x" });
ok(r.status === 429 && /Gemini: free daily limit used up/.test(r.error), "only Gemini on and limit used up -> clear error: " + r.error);
delete behave.gemini;
await call({ op: "ask", input: "x", provider: "gemini" }); // a good Test clears Gemini's rest

// Claude added and switched on as backup
env.ANTHROPIC_API_KEY = "a"; cfg = { order: ["gemini", "anthropic", "openai"], off: { openai: true } };
behave.gemini = { status: 403, message: "API key not valid" };
r = await call({ op: "ask", input: "x" });
ok(r.provider === "anthropic" && r.tried[0].why === "the key was refused", "Gemini key bad -> Claude answers");
ok(!calls.at(-1).body.messages[0].content.includes("[email]"), "Claude gets the original text (paid, no blanking needed)");
delete behave.gemini;

// backups off
cfg = { order: ["anthropic", "gemini"], backup: false };
behave.anthropic = { status: 400, message: "Your credit balance is too low" };
r = await call({ op: "ask", input: "x" });
ok(r.status === 502 && r.tried.length === 1 && /Claude: no API credit/.test(r.error), "backups off: no fallback");
delete behave.anthropic;

// everything off
cfg = { off: { anthropic: true, openai: true, gemini: true } };
r = await call({ op: "ask", input: "x" });
ok(r.status === 503 && /switched off/.test(r.error), "all off -> says switch one on");
delete behave.openai;
// Super Admin test of a switched-off AI still works
r = await call({ op: "ask", input: "x", provider: "openai" });
ok(r.status === 200 && r.provider === "openai", "Test works on a switched-off AI");
console.log(fails ? fails + " FAILED" : "ALL PASS"); process.exit(fails ? 1 : 0);
