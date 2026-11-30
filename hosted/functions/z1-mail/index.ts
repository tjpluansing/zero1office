// Zero1Office: billing emails from Karla's Maxicare Gmail -> Billing & SOA on app.ask-karla.com (Paolo, 2026-11-27:
// "Adjust the dashboard based on the available data in the emails of SOA and Billing to be more accurate").
// The Google Apps Script in hosted/gmail-sync/Code.gs runs inside karlaluansing.maxicare@gmail.com, finds the
// billing emails and posts them here with the MAIL_SYNC_KEY secret. This function reads each attached PDF, keeps
// only the billing fields below, and saves one document per statement, receipt or notice in app_docs
// "mailbill/<id>". The app merges them into the SOA tracker (prototype-addon/addon.js, "Billing emails").
// Kept: statement or receipt number, account number and name, dates, amounts, withholding tax, coverage and billing
// period, the Gmail link, and which Maxicare billing desk sent it (IFG, SME, Corporate). Not kept: the PDF, the email
// body, people's addresses, TINs or street addresses.
// Breakdowns ("Attachment for Billing Statement", an Excel member list) are counted only, for Client stats: billing
// mode, how many members (lives), principals and dependents, and members per plan. No member names, birthdays or IDs
// are kept (Paolo, 2026-11-30: "Make sure Client Stats is always updated").
// Commission payouts ("MAXICARE PAYMENT NOTIFICATION", with the Supplier's Analysis Sheet PDF) keep the voucher number,
// dates, amounts and, per line, the Maxicare receipt (AR) number and account it pays commission on (Paolo, 2026-11-30:
// "Check disbursement for commission"). Not kept: the payee or bank account digits.
// Deploy: Supabase > Edge Functions > Deploy a new function > name "z1-mail" > paste this file.
// Secrets: add MAIL_SYNC_KEY (any long random text; the same text goes in Code.gs). Turn off "Verify JWT".
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { extractText, getDocumentProxy } from "npm:unpdf@0.12.1";
import * as XLSX from "npm:xlsx@0.18.5";

/* z1-mail parse: start (pure functions, also run by hosted/tests/mail_parse_test.cjs) */
const MONTHS: Record<string, number> = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const DATE = "([A-Z][a-z]+\\.?\\s+\\d{1,2},?\\s+\\d{4})";
function iso(txt: string | undefined | null): string | null {
  const m = /([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(txt || "");
  if (!m) return null;
  const k = m[1].toLowerCase(), mo = MONTHS[k] || Object.keys(MONTHS).filter((x) => x.slice(0, 3) === k.slice(0, 3)).map((x) => MONTHS[x])[0];
  if (!mo) return null;
  return m[3] + "-" + String(mo).padStart(2, "0") + "-" + String(m[2]).padStart(2, "0");
}
function money(txt: string | undefined | null): number | null {
  if (txt == null) return null;
  const n = parseFloat(String(txt).replace(/,/g, ""));
  return isFinite(n) ? Math.round(n * 100) / 100 : null;
}
function flat(t: string): string { return String(t || "").replace(/\s+/g, " ").trim(); }
function pick(t: string, re: RegExp): string | null { const m = re.exec(t); return m ? m[1] : null; }
const AMT = "([\\d,]+\\.\\d{2})";

/** Account number and name from a billing subject, e.g. "... for Account 9700810995 - SIMPLY SOURCE PH OPC". */
function subjectAccount(subject: string): { no: string | null; name: string } {
  const s = flat(subject).replace(/\[\s*ref:.*$/i, "").trim();
  const m = /\b(\d{8,12})(?:\s*-\s*\d{8,12})*\s+[-–]\s+(.+)$/.exec(s);
  return m ? { no: m[1], name: m[2].trim().slice(0, 120) } : { no: null, name: "" };
}
function parseStatement(text: string, subject: string) {
  const t = flat(text), sub = flat(subject);
  const no = (pick(t, /Statement Number:?\s*(BS\d{6,})/i) || pick(sub, /(BS\d{6,})/i) || "").toUpperCase();
  if (!no) return null;
  const acct = subjectAccount(sub);
  const cwt = money(pick(t, new RegExp(AMT + "\\s*Less:\\s*Withholding Tax", "i")) || pick(t, new RegExp("Withholding Tax[^)]*\\)\\s*" + AMT, "i")));
  const range = (label: string) => {
    const m = new RegExp(label + "\\s+" + DATE + "\\s*-\\s*" + DATE, "i").exec(t);
    return m ? { from: iso(m[1]), to: iso(m[2]) } : null;
  };
  return {
    kind: "statement", no,
    account_no: acct.no || pick(t, /\b(\d{10})\s*-\s*[A-Z]/),
    account: acct.name,
    statement_on: iso(pick(t, new RegExp("Statement Date:?\\s*" + DATE, "i"))),
    due_on: iso(pick(t, new RegExp("Due Date:?\\s*" + DATE, "i")) || pick(sub, new RegExp("Due:?\\s*" + DATE, "i"))),
    total: money(pick(t, new RegExp("Total Amount Due\\s+PHP\\s*" + AMT, "i"))),
    cwt: cwt,
    net_of_cwt: money(pick(t, new RegExp("TOTAL AMOUNT DUE For Withholding Tax Agent\\s+PHP\\s*" + AMT, "i"))),
    coverage: range("Coverage Period"),
    billing: range("Billing Period"),
  };
}
function parseReceipt(body: string, subject: string, pdfText: string) {
  const b = flat(body), t = flat(pdfText);
  const no = (pick(flat(subject), /(AR\d{6,})/i) || pick(t, /(AR\d{6,})/i) || "").toUpperCase();
  if (!no) return null;
  // the PDF lists the form of payment; the AR number can sit between the label and its amount
  const form = (label: string) => money(pick(t, new RegExp("\\b" + label + "\\s+(?:AR\\d+\\s+)?" + AMT)));
  return {
    kind: "receipt", no,
    account: (pick(b, /To:\s*(.+?),\s*Attached/i) || pick(t, /Received From:\s*(.+?)\s+TIN:/i) || "").trim().slice(0, 120),
    paid_on: iso(pick(b, new RegExp("submitted on\\s+" + DATE, "i")) || pick(t, new RegExp("\\b" + DATE + "\\s+Received the sum", "i"))),
    amount: money(pick(b, new RegExp("amounting PHP\\s*" + AMT, "i")) || pick(t, new RegExp("\\(PHP\\s*" + AMT))),
    cash: form("Cash"), check: form("Check"), cwt: form("CWT"),
  };
}
/** Suspension notices and "Urgent Follow Up on Pending SOA" emails. */
function parseNotice(subject: string) {
  const s = flat(subject).replace(/^(?:re|fwd?):\s*/i, "");
  if (/SUSPENSION NOTICE/i.test(s)) {
    const no = pick(s, /(BS\d{6,})/i), acct = subjectAccount(s);
    return { kind: "suspension", no: no ? no.toUpperCase() : null, account_no: acct.no, account: acct.name };
  }
  const f = /^(.+?):\s*Urgent Follow Up on Pending SOA/i.exec(s);
  if (f) return { kind: "followup", no: null, account_no: null, account: f[1].trim().slice(0, 120) };
  return null;
}
/** Maxicare's member breakdown for one statement (rows of the Excel sheet), counted only. */
function parseBreakdown(rows: unknown[][], subject: string) {
  const sub = flat(subject), no = (pick(sub, /(BS\d{6,})/i) || "").toUpperCase();
  if (!no || !Array.isArray(rows)) return null;
  const cell = (v: unknown) => flat(v == null ? "" : String(v));
  let mode: string | null = null, period: { from: string | null; to: string | null } | null = null, head = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const line = (rows[i] || []).map(cell).join(" ");
    const m = /MODE:\s*([A-Za-z -]+)/i.exec(line); if (m && !mode) mode = m[1].trim().replace(/\s+/g, " ");
    const p = /Period\s+([A-Za-z]+\.?\s+\d{1,2},?\s+\d{4})\s*-\s*([A-Za-z]+\.?\s+\d{1,2},?\s+\d{4})/i.exec(line); if (p && !period) period = { from: iso(p[1]), to: iso(p[2]) };
    const up = (rows[i] || []).map((v) => cell(v).toUpperCase());
    if (head < 0 && up.indexOf("RELATION") > -1 && (up.indexOf("PLAN") > -1 || up.indexOf("LAST NAME") > -1)) { head = i; break; }
  }
  if (head < 0) return null;
  const H = (rows[head] || []).map((v) => cell(v).toUpperCase()), col = (n: string) => H.indexOf(n);
  const cRel = col("RELATION"), cPlan = col("PLAN"), cId = col("ID NUMBER"), cMove = col("MOVEMENT TYPE"), cNo = col("NO");
  const ids = new Set<string>(), plans: Record<string, number> = {};
  let principals = 0, dependents = 0, lives = 0;
  for (let i = head + 1; i < rows.length; i++) {
    const r = rows[i] || [], rel = cell(r[cRel]).toUpperCase();
    if (!rel || (cNo > -1 && !/^\d+$/.test(cell(r[cNo])))) continue;
    if (cMove > -1 && /delet|cancel|refund|terminat|credit/i.test(cell(r[cMove]))) continue;
    const id = cId > -1 ? cell(r[cId]) : "";
    if (id) { if (ids.has(id)) continue; ids.add(id); }
    lives++;
    if (/PRINCIPAL|EMPLOYEE|MEMBER/.test(rel)) principals++; else dependents++;
    const plan = cPlan > -1 ? cell(r[cPlan]).slice(0, 40) : "";
    if (plan) plans[plan] = (plans[plan] || 0) + 1;
  }
  if (!lives) return null;
  const acct = subjectAccount(sub);
  return { kind: "breakdown", no, account_no: acct.no, account: acct.name, mode, period, lives, principals, dependents, plans };
}
/** Maxicare commission payouts ("MAXICARE PAYMENT NOTIFICATION <voucher>"): the email says what was credited and when,
 * and the attached Supplier's Analysis Sheet lists each payment the commission is for. Each line's reference is the
 * Maxicare receipt (AR) number of the client's payment, so the app can tie the commission to that SOA. The payee
 * (Karla) and her bank account digits are not kept. */
function parseDisbursement(body: string, subject: string, sasText: string) {
  const b = flat(body), t = flat(sasText);
  const no = pick(flat(subject), /PAYMENT NOTIFICATION\s*(\d{6,})/i) || pick(t, /\b(\d{10})\b/) || "";
  if (!no) return null;
  const mdy = (v: string | null) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(v || ""); return m ? m[3] + "-" + m[1] + "-" + m[2] : null; };
  const N = "(-?[\\d,]+\\.\\d{2})", lines: { ref: string; account: string; amount: number | null; vat: number | null; ewt: number | null; net: number | null }[] = [];
  const re = new RegExp("\\b([A-Z]{1,3}\\d{5,})\\s+(.+?)\\s+" + N + "\\s+" + N + "\\s+" + N + "\\s+" + N + "(?=\\s|$)", "g");
  const part = t.replace(/^.*?Net Amount\s*/i, "");
  let m: RegExpExecArray | null;
  while ((m = re.exec(part)) && lines.length < 60) {
    const account = m[2].replace(/^[\d\s\/-]+/, "").replace(/^-+/, "").trim().slice(0, 120);
    lines.push({ ref: m[1].toUpperCase(), account, amount: money(m[3]), vat: money(m[4]), ewt: money(m[5]), net: money(m[6]) });
  }
  const sum = (k: "amount" | "vat" | "ewt" | "net") => Math.round(lines.reduce((x, l) => x + (l[k] || 0), 0) * 100) / 100;
  const credited = money(pick(b, /total amount of\s*(?:Php|PHP|P)\s*([\d,]+\.\d{2})/i));
  if (!lines.length && credited == null) return null;
  return {
    kind: "disbursement", no,
    voucher_on: mdy(pick(t, /Analysis Sheet\s+(\d{2}\/\d{2}\/\d{4})/i) || pick(t, /Voucher Date:?\s*(\d{2}\/\d{2}\/\d{4})/i)),
    credited_on: mdy(pick(b, /credited to your .*? on\s+(\d{2}\/\d{2}\/\d{4})/i)),
    credited, gross: lines.length ? sum("amount") : null, vat: lines.length ? sum("vat") : null, ewt: lines.length ? sum("ewt") : null,
    net: lines.length ? sum("net") : credited, lines,
  };
}
function classify(subject: string): "statement" | "receipt" | "notice" | "breakdown" | "disbursement" | null {
  const s = flat(subject);
  if (/PAYMENT NOTIFICATION\s*\d{6,}/i.test(s)) return "disbursement";
  if (/Maxicare Receipt\s*\(AR\d+/i.test(s)) return "receipt";
  if (/SUSPENSION NOTICE|Pending SOA/i.test(s)) return "notice";
  if (/Attachment for Billing Statement/i.test(s) && /BS\d{6,}/i.test(s)) return "breakdown";
  if (/billing statement/i.test(s) && /BS\d{6,}/i.test(s)) return "statement";
  return null;
}
/* z1-mail parse: end */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
function key(legacy: string, list: string): string {
  const v = Deno.env.get(legacy);
  if (v) return v;
  try { const o = JSON.parse(Deno.env.get(list) ?? "{}"); return o.default ?? Object.values(o)[0] ?? ""; } catch { return ""; }
}
async function pdfText(b64: string): Promise<string> {
  if (!b64) return "";
  try {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const { text } = await extractText(await getDocumentProxy(bin), { mergePages: true });
    return String(text || "");
  } catch { return ""; }
}
async function sheetRows(b64: string): Promise<unknown[][]> {
  if (!b64) return [];
  try {
    const wb = XLSX.read(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { type: "array" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return ws ? XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }) as unknown[][] : [];
  } catch { return []; }
}
type Item = { id?: string; subject?: string; date?: string; body?: string; pdf?: string; xlsx?: string; url?: string; desk?: string };
const DESKS = ["ifg", "sme", "corporate", "aso"];

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const secret = Deno.env.get("MAIL_SYNC_KEY") ?? "";
  if (secret.length < 20 || req.headers.get("x-z1-key") !== secret) return json({ error: "Not allowed" }, 403);
  let body: { items?: Item[]; done?: boolean; from?: string };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
  const db = createClient(Deno.env.get("SUPABASE_URL")!, key("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"), { auth: { persistSession: false } });
  const rows: { path: string; data: Record<string, unknown> }[] = [], skipped: string[] = [];
  for (const it of items) {
    const subject = String(it.subject ?? "").slice(0, 400), first = classify(subject);
    const url = /^https:\/\/mail\.google\.com\//.test(String(it.url ?? "")) ? String(it.url).slice(0, 400) : null;
    const seen = String(it.date ?? "").slice(0, 40) || null;
    const desk = DESKS.indexOf(String(it.desk ?? "")) > -1 ? String(it.desk) : null;
    // "Attachment for Billing Statement" emails carry the member list (Excel), and sometimes the statement PDF too
    const kinds = first === "breakdown" ? [it.xlsx ? "breakdown" : "", it.pdf || !it.xlsx ? "statement" : ""].filter(Boolean) : [first];
    let any = false;
    for (const kind of kinds) {
      let doc: Record<string, unknown> | null = null;
      if (kind === "statement") doc = parseStatement(await pdfText(String(it.pdf ?? "")), subject);
      else if (kind === "receipt") doc = parseReceipt(String(it.body ?? "").slice(0, 4000), subject, await pdfText(String(it.pdf ?? "")));
      else if (kind === "notice") doc = parseNotice(subject);
      else if (kind === "breakdown") doc = parseBreakdown(await sheetRows(String(it.xlsx ?? "")), subject);
      else if (kind === "disbursement") doc = parseDisbursement(String(it.body ?? "").slice(0, 4000), subject, await pdfText(String(it.pdf ?? "")));
      if (!doc) continue;
      const id = kind === "notice" ? "n_" + String(it.id ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40) : (kind === "statement" ? "bs_" : kind === "breakdown" ? "bd_" : kind === "disbursement" ? "dv_" : "ar_") + doc.no;
      if (id === "n_") continue;
      if (desk && (kind === "statement" || kind === "breakdown")) doc.desk = desk;
      // a statement read from a PDF wins over a forwarded copy without one
      if (kind === "statement" && doc.total == null) {
        const { data: had } = await db.from("app_docs").select("data").eq("path", "mailbill/" + id).maybeSingle();
        if (had && had.data && (had.data as Record<string, unknown>).total != null) { any = true; continue; }
      }
      rows.push({ path: "mailbill/" + id, data: { ...doc, id, url, seen, provider: "Maxicare", v: 1 } });
      any = true;
    }
    if (!any) skipped.push(subject.slice(0, 80));
  }
  // the same statement or receipt can come twice in one batch (forwarded or re-sent emails): keep one row per path,
  // preferring the copy with a total or amount, since Postgres refuses to upsert one row twice in one command
  const byPath = new Map<string, { path: string; data: Record<string, unknown> }>();
  for (const r of rows) {
    const had = byPath.get(r.path);
    if (!had || (had.data.total == null && had.data.amount == null && had.data.gross == null && (r.data.total != null || r.data.amount != null || r.data.gross != null)) || (r.data.lives as number) > ((had.data.lives as number) || 0)) byPath.set(r.path, r);
  }
  rows.length = 0; byPath.forEach((r) => rows.push(r));
  if (rows.length) {
    const { error } = await db.from("app_docs").upsert(rows);
    if (error) return json({ error: error.message }, 500);
  }
  const stamp: Record<string, unknown> = { at: new Date().toISOString(), saved: rows.length };
  if (body.from) stamp.from = String(body.from).slice(0, 40);
  if (body.done === true) stamp.caughtUp = true;
  await db.from("app_docs").upsert({ path: "meta/mailsync", data: stamp });
  return json({ saved: rows.length, skipped });
});
