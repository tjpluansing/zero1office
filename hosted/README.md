# Zero1Office on app.ask-karla.com

The same app that runs on claude.ai, hosted on our own domain. People sign in with their
@ask-karla.com account (Microsoft or a password). No Claude accounts are needed to use it.

| Part | What it does |
| --- | --- |
| `supabase.sql` | Shared data table `app_docs`, the rules for who can read and change it, the private `files` bucket, Paolo and Karla as Super Admins |
| `functions/z1-admin/index.ts` | Server function Super Admins use for temporary passwords, pause and remove |
| `functions/z1-firecrawl/index.ts` | Server function for Leads > Find businesses (Firecrawl search, website check, Maps), members only; needs the `FIRECRAWL_API_KEY` secret |
| `functions/z1-ai/index.ts` | The AI brain: Ask Kara and the AI-employee chats ask it; it calls Claude, ChatGPT or Gemini (picked in Settings > AI brain) with keys `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` from secrets |
| `supabase-ai.sql` | Only a Super Admin can change which AI is used (`meta/ai`) |
| `functions/z1-outlook/index.ts` | Proposal emails: saves the Outlook draft in karla@ask-karla.com with every file attached (never sends); needs `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` |
| `shim.js` | Sign-in screen, and the stand-in for claude.ai's database, file uploads and downloads |
| `sw.js` | Serves uploaded files (`/_blob/<id>`) from the private bucket to signed-in people only |
| `config.js` | Project URL and anon key (public values only) |
| `build.py` | Turns the published claude.ai page into the upload folder |

## One-time setup (Paolo)

Keep every password and key in Bitwarden. Never paste the `service_role` key into chat or into `config.js`.

1. **Supabase project.** Create one at supabase.com (Singapore region). Free plan is fine to start.
2. **Database.** SQL Editor > New query > paste `supabase.sql` > Run.
3. **Sign-in settings.** Authentication > Sign In / Providers: turn **off** "Allow new users to sign up".
   URL Configuration: Site URL `https://app.ask-karla.com`, add the same to Redirect URLs.
4. **Microsoft sign-in (optional, recommended).** In Microsoft Entra admin center register an app
   (single tenant, redirect URI from Supabase's Azure provider page). In Supabase turn on the Azure
   provider with its client id, secret and `https://login.microsoftonline.com/<tenant id>` as the URL.
5. **Server function.** Edge Functions > Deploy a new function > name `z1-admin` > paste
   `functions/z1-admin/index.ts` > Deploy. Then in its Settings turn **off** "Verify JWT with legacy secret"
   (newer projects sign tokens with keys that check rejects; the function checks for a Super Admin itself).
5b. **AI brain (optional).** Deploy `functions/z1-ai/index.ts` the same way as `z1-admin` (name `z1-ai`, "Verify JWT"
   off), run `supabase-ai.sql` in the SQL Editor, and add at least one key under Edge Functions > Secrets:
   `OPENAI_API_KEY` (ChatGPT), `ANTHROPIC_API_KEY` (Claude) or `GEMINI_API_KEY` (Gemini). Then pick it in
   Settings > AI brain in the app.
   **Free option: Gemini.** A key from https://aistudio.google.com/apikey on a project with no billing costs nothing
   (Flash models, daily limits; when one model's limit runs out the next free one is tried). Because Google may use
   free-tier input, z1-ai blanks client details before anything goes to Gemini (emails, phones, ID/card numbers,
   saved client and account names, chat file contents). Add the secret `GEMINI_PAID` = `1` only if the key's project
   has billing on; that turns the blanking off.
   **Connect / disconnect and backups:** Settings > AI brain switches each AI on or off and orders them (top = main AI).
   With "Use backups" on, the next connected AI answers when one fails. Tests: `node --experimental-strip-types
   hosted/tests/z1_ai_test.mjs` (function, no network) and `node hosted/tests/aibrain_e2e.cjs` (page, fake Supabase).
6. **First password (only if not using Microsoft).** Authentication > Users > Add user >
   `paolo@ask-karla.com` with a password, "Auto confirm" on. After that, add everyone else from
   Settings > Users in the app.
7. **Subdomain.** In Hostinger, create `app.ask-karla.com` and turn on its free SSL.
8. **Send Claude** the Project URL and the anon public key (Project Settings > API). Nothing else.

## Build and upload

```
python3 hosted/build.py <app page .html> <artifact files folder> dist-hosted
# put the Project URL and anon key in dist-hosted/config.js
```

The live site does not follow claude.ai edits by itself. To update it, build into `hosted/site/` and merge to
`Primary`: the GitHub Action `deploy-hosted.yml` uploads the changed files to Hostinger by FTP. It needs the
repository secret `FTP_PASSWORD` for the Hostinger FTP account `u779592699.z1app` (server and username are in the workflow). It can also be run by hand from Actions > "Deploy app.ask-karla.com" > Run workflow.

Without the Action: zip the folder and upload its contents to `public_html/app` in Hostinger's File Manager
(keep `.htaccess`).

## DEMO | LIVE

app.ask-karla.com opens on a **demo**: the same app with sample clients, proposals, SOAs and tasks, and the label
"Sample activity. No real data." The demo keeps everything in the visitor's browser tab. It never reads or writes the
office's data in Supabase, and it never shows what that browser saved while someone was signed in.

- **LIVE** (top bar, or the switch on the sign-in card) goes to sign in. People already signed in open live.
- **Settings > Demo mode** (Super Admins only): turn the demo off, so everyone goes straight to sign in, and tick
  which pages the demo shows. Users and Company profile never show in it.
- One-time setup: run `supabase-demo.sql` in Supabase > SQL Editor. It lets visitors who aren't signed in read
  those two demo settings and nothing else. Until it runs, the demo shows every page.

## Billing emails from Karla's Maxicare Gmail

Billing & SOA fills itself from karlaluansing.maxicare@gmail.com (statements, receipts, suspension notices, "Pending SOA"
follow-ups) from Jan 1, 2026, then every 30 minutes. One-time setup:

1. Supabase > Edge Functions > Deploy a new function, name `z1-mail`, paste `functions/z1-mail/index.ts`. In its settings turn
   off "Verify JWT".
   Then in SQL Editor run `grant select, insert, update, delete on public.app_docs to service_role;` (in `supabase.sql` too).
2. Supabase > Edge Functions > Secrets: add `MAIL_SYNC_KEY` with a long random text (40+ characters).
3. Signed in as karlaluansing.maxicare@gmail.com, open script.google.com > New project, paste `gmail-sync/Code.gs`, put the same
   text in `KEY` (if the function got another name, such as quick-worker, change the end of `URL_` to match), pick `setup` and press Run, then allow access. Run `status` any time to see how far it got.

The script only reads Gmail. The function keeps billing fields only (no PDFs, email bodies, TINs or addresses).

## What to know

- Everyone signed in shares the same data. If two people edit the same record at the same time, the later save wins.
- Billing changes made by someone else show after a Refresh (a banner offers it).
- Files copied into the folder (signature images, PDFs, `doctors.json`) can be opened by anyone who has the link.
  Move anything sensitive into the app's file uploads, which are private.
- Leads search works here through `z1-firecrawl`. Found leads go onto the Leads list only; GoHighLevel isn't connected here yet.
- AI features (Ask Kara, drafting) and other connectors (GHL, Microsoft 365, Google) are switched off here until
  phases 2 and 3.

## Tests

- `tests/docs_test.sql`: database rules, run on Postgres after `supabase.sql`.
- `tests/e2e.cjs` with `tests/fake-supabase.js`: sign-in, users, staff pages, company profile, live sync, sign out.
- `tests/demo_settings_e2e.cjs` (same setup, also run with `NOFN=1`): demo page ticks save, survive a reload and shape the demo.
- `tests/mail_parse_test.cjs`: statement, receipt and notice parsing in `z1-mail` (pass PDFs as arguments to try real ones).
- `tests/billing_mail_e2e.cjs` (same setup): billing emails update the SOAs, receipts match, notices flag, edits stay.
- `tests/demo_e2e.cjs` (same setup): demo with sample data and no database calls, real data untouched, LIVE to sign in, Settings > Demo mode.

## Client stats from the same emails

Client stats (Numbers > Client stats) is built from those emails plus SOAs added by hand in Billing & SOA, and redraws
whenever a new email lands. **Refresh** on the page re-reads everything at once. Per account: renewal date (coverage
end + 1 day), premium per year (latest regular bill times bills a year) and type (Maxicare billing desk, else the name;
fix a wrong one with "Fix account types", saved in `meta/clienttypes`). Lives and plans come from Maxicare's
"Attachment for Billing Statement" Excel breakdowns, counted only (no member names, birthdays or IDs are kept).

To turn on lives and plans and the 10-minute check (once): paste the new `functions/z1-mail/index.ts` over the
`quick-worker` function and Deploy (Verify JWT stays off), then in the Maxicare Gmail's Apps Script paste the new
`gmail-sync/Code.gs`, put the key in `KEY` (setup remembers it from then on), pick `setup` and Run. Older breakdowns
are read once in the background, about 60 emails every 10 minutes.

## Commission payouts from the same Gmail

Maxicare's "MAXICARE PAYMENT NOTIFICATION <voucher>" emails become payouts in Billing & SOA > Payouts (id
`mxdv_<voucher>`): date credited, gross commission, withholding tax and net, read from the email and its Supplier's
Analysis Sheet PDF. Each line of the sheet names the Maxicare receipt (AR) number of the client's payment, so the
commission is tied to the SOA that got that receipt (or, failing that, the only paid SOA of that account still waiting
for commission). Lines that fit no SOA are shown on the payout as "Not linked" for linking by hand, and the payout
shows "Due" until Karla records her own official receipt to Maxicare. The payee name and bank digits are not kept.

To turn it on, paste the new `functions/z1-mail/index.ts` over `quick-worker` and Deploy, then paste the new
`gmail-sync/Code.gs` in the Maxicare Gmail's Apps Script, pick `setup` and Run (the key is already remembered).
Payouts since Jan 1, 2026 are read once in the background (property `afterDv`).

The old "INVOICE 3000…" emails from Maxicare's cashier stopped in mid-2025; payments since then come as
"Maxicare Receipt (AR…)" emails, which already mark SOAs paid.

## Proposal emails: Outlook drafts with every file attached

On app.ask-karla.com the Proposal generator saves the approved email in **karla@ask-karla.com's Outlook Drafts** with
Karla's signature image in place and every file attached (pubmat, the client's proposal PDF, primer, PCCs guide, or the
product's own list). The `z1-outlook` server function does it with a Microsoft app of its own. It only makes drafts in
that one mailbox and never sends: Karla opens the draft, checks it and presses Send. Until it's set up, the page says the
draft wasn't made and Karla can still use Save all files and Copy the email.

One-time setup (Paolo, as Microsoft 365 admin):

1. **Microsoft app.** entra.microsoft.com > Applications > App registrations > New registration. Name
   `Zero1Office Outlook drafts`, "Accounts in this organizational directory only", no redirect URI > Register.
   Copy the **Application (client) ID** and **Directory (tenant) ID** from its Overview.
2. **Secret.** Certificates & secrets > New client secret (24 months) > copy the **Value** right away (it shows once).
3. **Permission.** API permissions > Add a permission > Microsoft Graph > **Application permissions** > `Mail.ReadWrite` >
   Add. Then press **Grant admin consent for Ask Karla**.
4. **Supabase.** Edge Functions > Deploy a new function > name `z1-outlook` > paste `functions/z1-outlook/index.ts` > Deploy,
   then turn off "Verify JWT". Edge Functions > Secrets: add `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`
   (and `OUTLOOK_MAILBOX` only if drafts should go somewhere other than karla@ask-karla.com).
5. Put a calendar reminder for when the secret runs out (step 2); then make a new one and update `MS_CLIENT_SECRET`.

`Mail.ReadWrite` as an application permission reaches every mailbox in the tenant, though the function only ever uses
karla@. To lock the app to Karla's mailbox alone (optional), skip step 3's consent and in Exchange Online PowerShell run:

```
New-ServicePrincipal -AppId <client id> -ObjectId <Enterprise applications > this app > Object ID> -DisplayName "Zero1Office Outlook drafts"
New-ManagementScope -Name "Karla mailbox" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'karla@ask-karla.com'"
New-ManagementRoleAssignment -App <client id> -Role "Application Mail.ReadWrite" -CustomResourceScope "Karla mailbox"
```

Test: `node hosted/tests/outlook_draft_e2e.cjs` (same setup as `e2e.cjs`; Microsoft is mocked).
