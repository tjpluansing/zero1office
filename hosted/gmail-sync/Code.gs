/**
 * Zero1Office: Maxicare billing emails -> Billing & SOA on app.ask-karla.com
 * Runs inside karlaluansing.maxicare@gmail.com as a Google Apps Script (script.google.com, signed in as that Gmail).
 * Every 30 minutes it finds billing statements, Maxicare receipts, suspension notices and "Pending SOA" follow-ups,
 * starting from Jan 1, 2026 (Paolo, 2026-11-27), and sends each one with its PDF to the z1-mail function, which keeps
 * only the billing fields. It only reads Gmail: nothing is sent, labelled, moved or deleted.
 *
 * Setup (once): paste this file, put the same key as the MAIL_SYNC_KEY secret in KEY below, pick "setup" in the
 * toolbar and press Run, then allow access. "status" shows how far it has got.
 */
var URL_ = 'https://oebtcmkejanxobwxohee.supabase.co/functions/v1/z1-mail';
var KEY = 'PASTE-THE-MAIL_SYNC_KEY-HERE';
var START = '2026/01/01';
var QUERY = '(subject:"billing statement" OR subject:"Maxicare Receipt" OR subject:"SUSPENSION NOTICE" OR subject:"Pending SOA") -in:drafts';
var PER_RUN = 60, PER_POST = 5;

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(30).create();
  sync();
}

function status() {
  var p = PropertiesService.getScriptProperties();
  Logger.log('Checked up to: ' + (p.getProperty('after') ? new Date(+p.getProperty('after') * 1000) : 'not started') + ', sent so far: ' + (p.getProperty('sent') || 0));
}

function kindOf(subject) {
  if (/Maxicare Receipt\s*\(AR\d+/i.test(subject)) return 'receipt';
  if (/SUSPENSION NOTICE|Pending SOA/i.test(subject)) return 'notice';
  if (/billing statement/i.test(subject) && /BS\d{6,}/i.test(subject)) return 'statement';
  return '';
}

function sync() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var p = PropertiesService.getScriptProperties(), began = Date.now(), WEEKS2 = 14 * 86400;
    var after = +(p.getProperty('after') || Math.floor(new Date(START.replace(/\//g, '-') + 'T00:00:00+08:00').getTime() / 1000));
    var me = Session.getActiveUser().getEmail(), sent = 0, seenBs = {}, done = false;
    // two weeks at a time, oldest first, so a run that stops early carries on from the same place next time
    while (sent < PER_RUN && Date.now() - began < 4 * 60 * 1000) {
      var now = Math.floor(Date.now() / 1000), until = Math.min(after + WEEKS2, now + 86400);
      var msgs = [], start = 0, threads;
      do {
        threads = GmailApp.search(QUERY + ' after:' + after + ' before:' + until, start, 100);
        threads.forEach(function (t) {
          t.getMessages().forEach(function (m) {
            var at = Math.floor(m.getDate().getTime() / 1000);
            if (at > after && at <= until && kindOf(m.getSubject())) msgs.push({ m: m, at: at });
          });
        });
        start += 100;
      } while (threads.length === 100);
      msgs.sort(function (a, b) { return a.at - b.at; });
      var todo = msgs.slice(0, PER_RUN - sent), batch = [], last = after;
      todo.forEach(function (x) {
        var m = x.m, subject = m.getSubject(), kind = kindOf(subject), pdf = '';
        var bs = (/BS\d{6,}/i.exec(subject) || [''])[0].toUpperCase();
        last = x.at;
        if (kind === 'statement' && seenBs[bs]) return;
        if (kind !== 'notice') {
          var att = m.getAttachments({ includeInlineImages: false }).filter(function (a) {
            return /pdf/i.test(a.getContentType()) && (kind === 'receipt' ? /receipt|ar\d/i.test(a.getName()) : /billing|bs\d/i.test(a.getName()));
          })[0];
          if (att && att.getSize() < 4 * 1024 * 1024) pdf = Utilities.base64Encode(att.getBytes());
        }
        if (kind === 'statement' && pdf) seenBs[bs] = 1;
        batch.push({ id: m.getId(), subject: subject, date: m.getDate().toISOString(), pdf: pdf,
          body: kind === 'receipt' ? m.getPlainBody().slice(0, 4000) : '',
          url: 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(me) + '#all/' + m.getId() });
        if (batch.length >= PER_POST) { post(batch, false); batch = []; p.setProperty('after', String(last - 1)); }
      });
      sent += todo.length;
      var finished = todo.length === msgs.length; // everything in this window is sent
      done = finished && until >= now;
      post(batch, done);
      after = finished ? (until >= now ? Math.max(after, last) : until) : last - 1;
      p.setProperty('after', String(after));
      if (done) break;
    }
    p.setProperty('sent', String(+(p.getProperty('sent') || 0) + sent));
  } finally { lock.releaseLock(); }
}

function post(items, done) {
  if (!items.length && !done) return;
  var r = UrlFetchApp.fetch(URL_, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-z1-key': KEY }, payload: JSON.stringify({ items: items, done: done, from: 'gmail' }) });
  if (r.getResponseCode() !== 200) throw new Error('z1-mail said ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
}
