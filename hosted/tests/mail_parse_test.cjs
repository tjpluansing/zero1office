// Checks the billing-email parser in hosted/functions/z1-mail/index.ts (the block between the "z1-mail parse" markers).
// Fixtures follow the layout of Maxicare's PDFs as unpdf flattens them, with made-up names and numbers.
// node hosted/tests/mail_parse_test.cjs            (synthetic fixtures)
// node hosted/tests/mail_parse_test.cjs a.pdf ...  (also prints what real PDFs parse to; needs unpdf installed)
const fs = require('fs'), path = require('path'), { stripTypeScriptTypes } = require('module');
const src = fs.readFileSync(path.join(__dirname, '../functions/z1-mail/index.ts'), 'utf8');
const block = src.slice(src.indexOf('/* z1-mail parse: start'), src.indexOf('/* z1-mail parse: end'));
const P = new Function(stripTypeScriptTypes(block) + '; return { parseStatement, parseReceipt, parseNotice, parseBreakdown, parseDisbursement, classify, iso };')();
let fails = 0; const ok = (c, s, x) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s, c ? '' : JSON.stringify(x)); };

const BS = 'BILLING STATEMENT Maxicare Healthcare Corporation Maxicare Tower JUAN CRUZ 9700000001 - SAMPLE TRADING OPC MAKATI CITY AGENT/BROKER NAME: SOMEONE Statement Date: November 10, 2026 Statement Number: BS1000000001 BILLING DETAILS Payment Reference Number 10000000011 Total Amount Due PHP 12,345.67 Due Date December 10, 2026 Mode of Payment Coverage Period July 1, 2026 - June 30, 2027 Billing Period November 1, 2026 - November 30, 2026 BILL COMPUTATION SUMMARY Total Amount Due for Non withholding Tax Agent PHP 12,345.67 220.46Less: Withholding Tax, if Withholding Agent (ATC Code: WC160) TOTAL AMOUNT DUE For Withholding Tax Agent PHP 12,125.21 Please settle';
const s = P.parseStatement(BS, 'Billing Statement Number: BS1000000001 Due: December 10, 2026 for Account 9700000001 - SAMPLE TRADING OPC');
ok(s && s.no === 'BS1000000001' && s.account === 'SAMPLE TRADING OPC' && s.account_no === '9700000001', 'statement number and account', s);
ok(s.total === 12345.67 && s.cwt === 220.46 && s.net_of_cwt === 12125.21, 'total, withholding tax and net', s);
ok(s.statement_on === '2026-11-10' && s.due_on === '2026-12-10', 'statement and due dates', s);
ok(s.coverage.from === '2026-07-01' && s.coverage.to === '2027-06-30' && s.billing.from === '2026-11-01', 'coverage and billing period', s);
// pdftotext-style order (amount after the label) and no withholding tax
const s2 = P.parseStatement('Statement Date: March 3, 2026 Total Amount Due PHP 1,000.00 Due Date April 2, 2026 Less: Withholding Tax, if Withholding Agent (ATC Code: WC160) 0.00', 'Attachment for Billing Statement No. - BS1000000002 9700000002 - JUANA DELA CRUZ');
ok(s2.no === 'BS1000000002' && s2.account === 'JUANA DELA CRUZ' && s2.total === 1000 && s2.cwt === 0 && s2.due_on === '2026-04-02', 'forwarded-subject statement, tax after label', s2);
ok(P.parseStatement('no number here', 'Billing Statement') === null, 'no BS number: skipped');

const RB = 'To: SAMPLE TRADING OPC, Attached is the copy of the Acknowledgement Receipt for your payment/s made or CWT form submitted on November 24, 2026 amounting PHP 2,891.88 for Billing Statement/s';
const r = P.parseReceipt(RB, 'Maxicare Receipt (AR2000000001)', 'Received the sum of ... (PHP 2,891.88) ACKNOWLEDGEMENT RECEIPT NO. Cash 2,891.88 AR2000000001 Check CWT THIS');
ok(r.no === 'AR2000000001' && r.account === 'SAMPLE TRADING OPC' && r.paid_on === '2026-11-24' && r.amount === 2891.88, 'receipt basics', r);
ok(r.cash === 2891.88 && r.cwt === null && r.check === null, 'cash receipt', r);
const r2 = P.parseReceipt(RB.replace('2,891.88', '1,752.46'), 'Maxicare Receipt (AR2000000002)', 'Amount Cash AR2000000002 Check CWT 1,752.46 THIS');
ok(r2.cwt === 1752.46 && r2.cash === null, '2307 (CWT form) receipt', r2);

// member breakdown (Excel rows as SheetJS gives them with header: 1), made-up members
const HEAD = ['NO', 'EMPLOYEE NO', 'LAST NAME', 'FIRST NAME', 'MIDDLE NAME', 'EXTENSION', 'BIRTH DATE', 'AGE', 'EFFECTIVITY', 'EXPIRY', 'RELATION', 'ID NUMBER', 'PLAN', 'RANK CLASSIFICATION', 'MONTHS', 'PREMIUM', 'PHILHEALTH', 'VAT AMOUNT', 'TOTAL GROSS AMOUNT', 'MOVEMENT TYPE'];
const mem = (n, rel, id, plan, mv) => [String(n), 'E' + n, 'CRUZ', 'ANA', '', '', '01/01/1990', '36', '08/09/2026', '06/30/2027', rel, id, plan, 'ALL', '1', '2,628.98', '', '315.48', '2,944.46', mv || 'Bill Premium'];
const rows = [['Maxicare Healthcare Corporation'], ['9700000001 - SAMPLE TRADING OPC'], ['For the Period November 01, 2026 - November 30, 2026'], [''], ['MODE: Monthly'], [''], HEAD,
  mem(1, 'PRINCIPAL', '1001', 'Gold'), mem(2, 'PRINCIPAL', '1002', 'Gold'), mem(3, 'SPOUSE', '1003', 'Silver'), mem(4, 'PRINCIPAL', '1002', 'Gold'), mem(5, 'PRINCIPAL', '1005', 'Gold', 'Deletion'), ['', '', '', '', '', '', '', '', '', '', 'TOTAL']];
const bdSub = 'Attachment for Billing Statement No. BS1000000001 Due: December 10, 2026 for Account 9700000001 - SAMPLE TRADING OPC';
const bd = P.parseBreakdown(rows, bdSub);
ok(P.classify(bdSub) === 'breakdown', 'breakdown subject classified');
ok(bd && bd.no === 'BS1000000001' && bd.account_no === '9700000001' && bd.account === 'SAMPLE TRADING OPC', 'breakdown account', bd);
ok(bd && bd.mode === 'Monthly' && bd.period.from === '2026-11-01' && bd.period.to === '2026-11-30', 'breakdown mode and period', bd);
ok(bd && bd.lives === 3 && bd.principals === 2 && bd.dependents === 1 && bd.plans.Gold === 2 && bd.plans.Silver === 1, 'lives counted once each, deletions left out', bd);
ok(bd && !JSON.stringify(bd).includes('CRUZ') && !JSON.stringify(bd).includes('1001'), 'no member names or IDs kept', bd);
ok(P.parseBreakdown([['nothing']], bdSub) === null, 'no member table: skipped');

ok(P.parseNotice('SUSPENSION NOTICE (Account Level) : BS1000000003 9700000003 - SAMPLE CORP.').no === 'BS1000000003', 'suspension notice');
ok(P.parseNotice('Re: SAMPLE CORP: Urgent Follow Up on Pending SOA – Nov 1, 2026 Renewal Date').account === 'SAMPLE CORP', 'pending SOA follow-up');
ok(P.classify('Fwd: Billing Statement Number: BS1000000004 Due: x') === 'statement' && P.classify('Maxicare Receipt (AR2000000005)') === 'receipt' && P.classify('Time to renew your Maxicare coverage!') === null, 'classify');

// commission payout: email body + Supplier's Analysis Sheet as unpdf flattens it (made-up names and numbers)
const DVB = 'Please be informed that total amount of Php4,698.09 has been credited to your Bank account ending in 999 on 09/23/2026 00:00:00. Breakdown of credited amount is in the attached reports';
const SAS = "Supplier's Analysis Sheet 09/17/2026 2004000001 PAYEE NAME HERE Voucher Date: Voucher Number: Payee Name: Reference Number Description Amount VAT EWT Net Amount AR2000000001 SAMPLE TECH NOLOGIES INCORPORATED 3,256.25 0.00 162.81 3,093.44 MH400001 1000000001 / 2000000001 -JUANA DELA CRUZ 1,689.11 0.00 84.46 1,604.65 4,698.09247.270.004,945.36Total";
const dvSub = 'MAXICARE PAYMENT NOTIFICATION 2004000001';
const dv = P.parseDisbursement(DVB, dvSub, SAS);
ok(P.classify(dvSub) === 'disbursement', 'payout subject classified');
ok(dv && dv.no === '2004000001' && dv.voucher_on === '2026-09-17' && dv.credited_on === '2026-09-23' && dv.credited === 4698.09, 'payout voucher, dates and credited amount', dv);
ok(dv && dv.lines.length === 2 && dv.lines[0].ref === 'AR2000000001' && dv.lines[0].account === 'SAMPLE TECH NOLOGIES INCORPORATED' && dv.lines[0].amount === 3256.25 && dv.lines[0].ewt === 162.81 && dv.lines[0].net === 3093.44, 'payout line tied to a receipt', dv);
ok(dv && dv.lines[1].ref === 'MH400001' && dv.lines[1].account === 'JUANA DELA CRUZ', 'payout line for an individual plan', dv);
ok(dv && dv.gross === 4945.36 && dv.ewt === 247.27 && dv.net === 4698.09, 'payout totals', dv);
ok(dv && !JSON.stringify(dv).includes('PAYEE') && !JSON.stringify(dv).includes('999'), 'payee and bank digits not kept', dv);
const dv2 = P.parseDisbursement(DVB, dvSub, '');
ok(dv2 && dv2.lines.length === 0 && dv2.net === 4698.09 && dv2.credited_on === '2026-09-23', 'payout without its PDF still saved', dv2);

(async () => {
  const files = process.argv.slice(2);
  if (files.length) {
    const { extractText, getDocumentProxy } = await import('unpdf');
    for (const f of files) {
      const { text } = await extractText(await getDocumentProxy(new Uint8Array(fs.readFileSync(f))), { mergePages: true });
      const x = /Analysis Sheet/.test(text) ? P.parseDisbursement('', '', text) : /BILLING STATEMENT/.test(text) ? P.parseStatement(text, '') : P.parseReceipt('', '', text);
      console.log(path.basename(f), JSON.stringify(x));
    }
  }
  process.exit(fails ? 1 : 0);
})();
