// Zero1Office: Outlook drafts with the files attached, for the Proposal generator on app.ask-karla.com
// (Paolo, 2026-12-01: "yes" to saving the draft in karla@ with every file attached).
// The claude.ai Microsoft 365 connector can't attach files and isn't reachable from the hosted app, so this function
// talks to Microsoft Graph with an Entra app of its own. It only ever makes DRAFTS in one mailbox
// (OUTLOOK_MAILBOX, karla@ask-karla.com by default). It never sends: Karla opens the draft, checks it and presses Send.
// Actions (caller must be an active member, z1_member):
//   create  {to, cc?, subject, html}                  -> {id, webLink}   new draft in the mailbox's Drafts
//   attach  {id, name, type, b64, inline?, cid?}      -> {ok}            a file up to 3 MB, in one go
//   upload  {id, name, type, size}                    -> {uploadUrl}     starts a bigger file (up to 150 MB)
//   chunk   {uploadUrl, start, size, b64}             -> {ok}            one part of a bigger file (under 4 MB)
// Files go up one at a time so no request is large. Nothing is stored here; the function keeps no client data.
// Deploy: Supabase > Edge Functions > Deploy a new function > name "z1-outlook" > paste this file, "Verify JWT" off.
// Secrets: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET (the Entra app), optional OUTLOOK_MAILBOX.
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
const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
const MAILBOX = (Deno.env.get("OUTLOOK_MAILBOX") ?? "karla@ask-karla.com").trim().toLowerCase();
const GRAPH = "https://graph.microsoft.com/v1.0/users/" + encodeURIComponent(MAILBOX);
const SMALL = 3 * 1024 * 1024; // Graph takes files up to 3 MB in one request; bigger ones need an upload session
const CHUNK_MAX = 4 * 1024 * 1024; // each part of an upload session must be under 4 MB
const MAX_FILE = 150 * 1024 * 1024;
// Upload session URLs come back from Graph and point at Outlook; anything else is refused.
const UPLOAD_HOST = /^(outlook\.office\.com|outlook\.office365\.com|[a-z0-9-]+\.outlook\.office\.com)$/i;

let tok = { value: "", until: 0 };
async function token(): Promise<string> {
  if (tok.value && Date.now() < tok.until) return tok.value;
  const tenant = Deno.env.get("MS_TENANT_ID"), id = Deno.env.get("MS_CLIENT_ID"), secret = Deno.env.get("MS_CLIENT_SECRET");
  if (!tenant || !id || !secret) throw { status: 503, error: "Outlook drafts aren't set up yet. Ask Paolo to add the Microsoft app's secrets in Supabase." };
  const r = await fetch("https://login.microsoftonline.com/" + encodeURIComponent(tenant) + "/oauth2/v2.0/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" }),
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.access_token) throw { status: 502, error: "Microsoft didn't accept the app's sign-in (" + (b.error_description || b.error || r.status) + ")." };
  tok = { value: b.access_token, until: Date.now() + (Number(b.expires_in) || 3000) * 1000 - 120000 };
  return tok.value;
}
async function graph(method: string, path: string, body?: unknown) {
  const r = await fetch(GRAPH + path, {
    method,
    headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = (b && b.error && b.error.message) || ("Outlook said no (" + r.status + ").");
    throw { status: r.status === 403 || r.status === 401 ? 403 : 502, error: r.status === 403 ? "The Microsoft app isn't allowed into " + MAILBOX + " yet (" + m + ")." : m };
  }
  return b;
}
// Only drafts made in this mailbox can get files.
async function draftOnly(id: string) {
  if (!/^[A-Za-z0-9_=+\/-]{20,400}$/.test(id)) throw { status: 400, error: "That draft id isn't valid." };
  const m = await graph("GET", "/messages/" + encodeURIComponent(id) + "?$select=isDraft");
  if (m.isDraft !== true) throw { status: 400, error: "That email isn't a draft." };
}
function b64Bytes(b: string): number { const s = b.replace(/=+$/, ""); return Math.floor(s.length * 3 / 4); }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, key("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS"),
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: ok, error } = await asCaller.rpc("z1_member");
  if (error || ok !== true) return json({ error: "Sign in again to make the draft." }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  try {
    const action = String(body.action ?? "");
    if (action === "status") {
      await token();
      return json({ ok: true, mailbox: MAILBOX });
    }
    if (action === "create") {
      const to = str(body.to, 200).trim(), cc = str(body.cc, 200).trim(), subject = str(body.subject, 300), html = str(body.html, 400000);
      if (!EMAIL.test(to)) return json({ error: "The client's email address doesn't look right." }, 400);
      if (cc && !EMAIL.test(cc)) return json({ error: "The CC address doesn't look right." }, 400);
      const msg: Record<string, unknown> = {
        subject, body: { contentType: "HTML", content: html },
        toRecipients: [{ emailAddress: { address: to } }],
      };
      if (cc) msg.ccRecipients = [{ emailAddress: { address: cc } }];
      const m = await graph("POST", "/messages", msg); // POST /messages saves to Drafts and never sends
      return json({ id: m.id, webLink: m.webLink || "", mailbox: MAILBOX });
    }
    if (action === "attach") {
      const id = str(body.id, 400), b64 = str(body.b64, SMALL * 2);
      await draftOnly(id);
      if (!b64 || b64Bytes(b64) > SMALL) return json({ error: "Files over 3 MB go up in parts." }, 400);
      const a: Record<string, unknown> = {
        "@odata.type": "#microsoft.graph.fileAttachment",
        name: str(body.name, 200) || "file", contentType: str(body.type, 100) || "application/octet-stream", contentBytes: b64,
      };
      if (body.inline === true && /^[A-Za-z0-9._-]{1,60}$/.test(str(body.cid, 60))) { a.isInline = true; a.contentId = str(body.cid, 60); }
      await graph("POST", "/messages/" + encodeURIComponent(id) + "/attachments", a);
      return json({ ok: true });
    }
    if (action === "upload") {
      const id = str(body.id, 400), size = Number(body.size);
      await draftOnly(id);
      if (!(size > 0 && size <= MAX_FILE)) return json({ error: "That file is too big for Outlook (150 MB at most)." }, 400);
      const s = await graph("POST", "/messages/" + encodeURIComponent(id) + "/attachments/createUploadSession",
        { AttachmentItem: { attachmentType: "file", name: str(body.name, 200) || "file", size, contentType: str(body.type, 100) || "application/octet-stream" } });
      return json({ uploadUrl: s.uploadUrl });
    }
    if (action === "chunk") {
      let u: URL;
      try { u = new URL(str(body.uploadUrl, 4000)); } catch { return json({ error: "That upload address isn't valid." }, 400); }
      if (u.protocol !== "https:" || !UPLOAD_HOST.test(u.hostname)) return json({ error: "That upload address isn't Outlook's." }, 400);
      const start = Number(body.start), size = Number(body.size), b64 = str(body.b64, CHUNK_MAX * 2);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      if (!(start >= 0 && size > 0 && bytes.length > 0 && bytes.length < CHUNK_MAX && start + bytes.length <= size)) return json({ error: "That part of the file isn't valid." }, 400);
      // The upload URL carries its own permission; Graph's token must not be sent with it.
      const r = await fetch(u.toString(), {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream", "Content-Range": "bytes " + start + "-" + (start + bytes.length - 1) + "/" + size },
        body: bytes,
      });
      if (!r.ok) { const t = await r.text().catch(() => ""); return json({ error: "Outlook didn't take that part of the file (" + r.status + ") " + t.slice(0, 200) }, 502); }
      return json({ ok: true, done: start + bytes.length >= size });
    }
    return json({ error: "That isn't allowed." }, 400);
  } catch (err) {
    const e = err as { status?: number; error?: string };
    return json({ error: e && e.error ? e.error : "The draft wasn't made. Try again." }, e && e.status ? e.status : 500);
  }
});
