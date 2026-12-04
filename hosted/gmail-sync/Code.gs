/**
 * Zero1Office: Maxicare billing emails -> Billing & SOA on app.ask-karla.com
 * Runs inside karlaluansing.maxicare@gmail.com as a Google Apps Script (script.google.com, signed in as that Gmail).
 * Every 10 minutes it finds billing statements, Maxicare receipts, suspension notices and "Pending SOA" follow-ups,
 * starting from Jan 1, 2026 (Paolo, 2026-11-27), and sends each one with its PDF to the z1-mail function, which keeps
 * only the billing fields. It also sends Maxicare's member breakdowns ("Attachment for Billing Statement", an Excel
 * file), which z1-mail only counts (lives, plans, billing mode) for Client stats (Paolo, 2026-11-30), and which
 * Maxicare billing desk the email came from. Commission payouts ("MAXICARE PAYMENT NOTIFICATION") go too, with their
 * Supplier's Analysis Sheet PDF, so Billing & SOA can record the commission (Paolo, 2026-11-30). It only reads Gmail: nothing is sent, labelled, moved or deleted.
 *
 * Setup (once): paste this file, put the same key as the MAIL_SYNC_KEY secret in KEY below, pick "setup" in the
 * toolbar and press Run, then allow access. "status" shows how far it has got.
 * Updating from an older copy: paste this file over it, put your key in KEY (only needed once; setup remembers it),
 * pick "setup" and press Run.
 */
// the function's name in Supabase is quick-worker (Supabase picked it); change the end if yours differs
var URL_ = 'https://oebtcmkejanxobwxohee.supabase.co/functions/v1/quick-worker';
var KEY = 'PASTE-THE-MAIL_SYNC_KEY-HERE';
var START = '2026/01/01';
var QUERY = '(subject:"billing statement" OR subject:"Maxicare Receipt" OR subject:"SUSPENSION NOTICE" OR subject:"Pending SOA" OR subject:"PAYMENT NOTIFICATION") -in:drafts';
// member breakdowns from before this version came in are read once, in their own pass (property "afterBd")
var BD_QUERY = 'subject:"Attachment for Billing Statement" -in:drafts';
// commission payouts ("MAXICARE PAYMENT NOTIFICATION") from before this version came in are read once too (property "afterDv")
var DV_QUERY = 'subject:"PAYMENT NOTIFICATION" -in:drafts';
var PER_RUN = 60, PER_POST = 5;

function setup() {
  // the key is remembered after the first setup, so later updates can be pasted without it
  if (KEY && KEY.indexOf('PASTE') !== 0) PropertiesService.getScriptProperties().setProperty('key', KEY);
  if (!key_()) throw new Error('Put the MAIL_SYNC_KEY text in KEY at the top, then run setup again.');
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(10).create();
  sync();
}

function status() {
  var p = PropertiesService.getScriptProperties();
  Logger.log('Checked up to: ' + (p.getProperty('after') ? new Date(+p.getProperty('after') * 1000) : 'not started') + ', sent so far: ' + (p.getProperty('sent') || 0) +
    '. Member breakdowns checked up to: ' + (p.getProperty('afterBd') ? new Date(+p.getProperty('afterBd') * 1000) : 'not started') +
    '. Commission payouts checked up to: ' + (p.getProperty('afterDv') ? new Date(+p.getProperty('afterDv') * 1000) : 'not started'));
}

function kindOf(subject) {
  if (/PAYMENT NOTIFICATION\s*\d{6,}/i.test(subject)) return 'disbursement';
  if (/Maxicare Receipt\s*\(AR\d+/i.test(subject)) return 'receipt';
  if (/SUSPENSION NOTICE|Pending SOA/i.test(subject)) return 'notice';
  if (/Attachment for Billing Statement/i.test(subject) && /BS\d{6,}/i.test(subject)) return 'breakdown';
  if (/billing statement/i.test(subject) && /BS\d{6,}/i.test(subject)) return 'statement';
  return '';
}

/** Which Maxicare billing desk an email is from or copied to: MyMaxicare IFG, Maxicare Plus (SME) or Corporate. */
function deskOf(m) {
  var a = [m.getFrom(), m.getTo(), m.getCc()].join(' ').toLowerCase();
  if (/ifgbilling@/.test(a)) return 'ifg';
  if (/consumer_sme_billing@/.test(a)) return 'sme';
  if (/billingfullrisk@/.test(a)) return 'corporate';
  if (/aso-group@/.test(a)) return 'aso';
  return '';
}

function sync() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var began = Date.now(), sent = pass(QUERY, 'after', PER_RUN, began, null);
    // then the older member breakdowns, once, until they are all in
    var p = PropertiesService.getScriptProperties();
    [[BD_QUERY, 'afterBd', 'breakdown', 'bdDone'], [DV_QUERY, 'afterDv', 'disbursement', 'dvDone']].forEach(function (b) {
      if (p.getProperty(b[3]) !== '1' && Date.now() - began < 3 * 60 * 1000) sent += pass(b[0], b[1], PER_RUN - Math.min(sent, PER_RUN - 10), began, b[2], b[3]);
    });
    p.setProperty('sent', String(+(p.getProperty('sent') || 0) + sent));
  } finally { lock.releaseLock(); }
}

/** Sends the emails matching query after the time saved in property prop, oldest first. Returns how many were sent. */
function pass(query, prop, limit, began, only, doneProp) {
  var isBackfill = !!doneProp;
  var p = PropertiesService.getScriptProperties(), WEEKS2 = 14 * 86400;
  var after = +(p.getProperty(prop) || Math.floor(new Date(START.replace(/\//g, '-') + 'T00:00:00+08:00').getTime() / 1000));
  var me = Session.getActiveUser().getEmail(), sent = 0, seenBs = {}, done = false;
  // two weeks at a time, oldest first, so a run that stops early carries on from the same place next time
  while (sent < limit && Date.now() - began < 4 * 60 * 1000) {
    var now = Math.floor(Date.now() / 1000), until = Math.min(after + WEEKS2, now + 86400);
    var msgs = [], start = 0, threads;
    do {
      threads = GmailApp.search(query + ' after:' + after + ' before:' + until, start, 100);
      threads.forEach(function (t) {
        t.getMessages().forEach(function (m) {
          var at = Math.floor(m.getDate().getTime() / 1000), k = kindOf(m.getSubject());
          if (at > after && at <= until && k && (!only || k === only)) msgs.push({ m: m, at: at });
        });
      });
      start += 100;
    } while (threads.length === 100);
    msgs.sort(function (a, b) { return a.at - b.at; });
    var todo = msgs.slice(0, limit - sent), batch = [], last = after;
    todo.forEach(function (x) {
      var m = x.m, subject = m.getSubject(), kind = kindOf(subject), pdf = '', xlsx = '';
      var bs = (/BS\d{6,}/i.exec(subject) || [''])[0].toUpperCase();
      last = x.at;
      if (kind === 'statement' && seenBs[bs]) return;
      if (kind !== 'notice') {
        var atts = m.getAttachments({ includeInlineImages: false });
        var att = atts.filter(function (a) {
          return /pdf/i.test(a.getContentType()) && (kind === 'receipt' ? /receipt|ar\d/i.test(a.getName()) : kind === 'disbursement' ? /_SAS\.pdf$/i.test(a.getName()) : /billing|bs\d/i.test(a.getName()));
        })[0];
        if (att && att.getSize() < 4 * 1024 * 1024) pdf = Utilities.base64Encode(att.getBytes());
        if (kind === 'breakdown') {
          var xl = atts.filter(function (a) { return /\.xlsx?$/i.test(a.getName()) || /spreadsheet|excel/i.test(a.getContentType()); })[0];
          if (xl && xl.getSize() < 4 * 1024 * 1024) xlsx = Utilities.base64Encode(xl.getBytes());
        }
      }
      if (kind === 'statement' && pdf) seenBs[bs] = 1;
      batch.push({ id: m.getId(), subject: subject, date: m.getDate().toISOString(), pdf: pdf, xlsx: xlsx, desk: deskOf(m),
        body: kind === 'receipt' || kind === 'disbursement' ? m.getPlainBody().slice(0, 4000) : '',
        url: 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(me) + '#all/' + m.getId() });
      if (batch.length >= PER_POST) { post(batch, false); batch = []; p.setProperty(prop, String(last - 1)); }
    });
    sent += todo.length;
    var finished = todo.length === msgs.length; // everything in this window is sent
    done = finished && until >= now;
    // the backfill pass never marks the main sync as caught up
    post(batch, isBackfill ? false : done);
    after = finished ? (until >= now ? Math.max(after, last) : until) : last - 1;
    p.setProperty(prop, String(after));
    if (done) { if (isBackfill) p.setProperty(doneProp, '1'); break; }
  }
  return sent;
}

function key_() { return KEY && KEY.indexOf('PASTE') !== 0 ? KEY : (PropertiesService.getScriptProperties().getProperty('key') || ''); }

function post(items, done) {
  if (!items.length && !done) return;
  var r = UrlFetchApp.fetch(URL_, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-z1-key': key_() }, payload: JSON.stringify({ items: items, done: done, from: 'gmail' }) });
  if (r.getResponseCode() !== 200) throw new Error('z1-mail said ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
}
