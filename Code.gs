/**
 * SIS – Marketing Cold Email Automation
 * Google Apps Script, bound to the "SIS – Marketing Outreach" spreadsheet.
 *
 * Files in this project:
 *   Code.gs          – everything below
 *   Templates.gs     – default email templates used by "Set up sheet"
 *   appsscript.json  – project settings (time zone, Gmail API service)
 *
 * Install and run it while signed in as the sender inbox
 * (bd@systematicitsolutions.com). See the setup guide.
 */

// ───────────────────────────── Constants ─────────────────────────────

const TABS = {
  LEADS: 'Leads',
  TEMPLATES: 'Templates',
  SETTINGS: 'Settings',
  DNC: 'Do Not Contact',
  LOG: 'Log',
};

const STATUS = {
  NEW: 'New',
  NEEDS_INFO: 'Needs Info',
  READY: 'Ready',
  SENT: 'Sent',
  FU1: 'Follow-up 1 Sent',
  FU2: 'Follow-up 2 Sent',
  REPLIED: 'Replied',
  INTERESTED: 'Interested',
  NOT_INTERESTED: 'Not Interested',
  BOOKED: 'Booked Call',
  CLOSED: 'Closed – No Reply',
  BOUNCED: 'Bounced',
  DNC: 'Do Not Contact',
};
const STATUS_LIST = Object.keys(STATUS).map(function (k) { return STATUS[k]; });
// Rows whose threads are still watched for replies and bounces.
const WATCHED_STATUSES = [STATUS.SENT, STATUS.FU1, STATUS.FU2, STATUS.CLOSED];

const LEAD_HEADERS = [
  'Lead ID', 'Date Added', 'Business Name', 'First Name', 'Email', 'Phone', 'Website',
  'City', 'Time Zone', 'Niche', 'Main Keyword', 'Google Rating', 'Review Count', 'Map Rank',
  'Competitor 1', 'Competitor 1 Rating', 'Competitor 1 Reviews',
  'Competitor 2', 'Competitor 2 Rating', 'Competitor 2 Reviews',
  'Issue 1', 'Issue 2', 'Issue 3', 'Issues Found', 'Personal Line',
  'Template', 'Subject Line', 'Subject Variant', 'Offer', 'Approved', 'Sender', 'Status',
  'Sent Date', 'Thread ID', 'Follow-up 1 Date', 'Follow-up 2 Date', 'Replied', 'Reply Date',
  'Outcome', 'Notes', 'Automation Note',
];

// Merge tag -> Leads column. These are the fields research fills in.
const MERGE_COLUMNS = {
  business_name: 'Business Name',
  first_name: 'First Name',
  website_domain: 'Website',
  city: 'City',
  niche: 'Niche',
  main_keyword: 'Main Keyword',
  rating: 'Google Rating',
  review_count: 'Review Count',
  map_rank: 'Map Rank',
  competitor_1: 'Competitor 1',
  competitor_1_rating: 'Competitor 1 Rating',
  competitor_1_reviews: 'Competitor 1 Reviews',
  competitor_2: 'Competitor 2',
  competitor_2_rating: 'Competitor 2 Rating',
  competitor_2_reviews: 'Competitor 2 Reviews',
  issue_1: 'Issue 1',
  issue_2: 'Issue 2',
  issue_3: 'Issue 3',
  issues_found: 'Issues Found',
  personal_line: 'Personal Line',
};
// Tags the automation fills itself.
const AUTO_TAGS = ['subject', 'offer', 'sender_email', 'sender_name', 'business_name_url',
  'company_address', 'portfolio_url'];

const TEMPLATE_HEADERS = ['Template', 'Name', 'Offer', 'Subject 1', 'Subject 2', 'HTML Body',
  'Plain Text', 'Follow-up 1', 'Follow-up 2'];
const DNC_HEADERS = ['Email or Domain', 'Reason', 'Date Added', 'Lead ID'];
const LOG_HEADERS = ['Timestamp', 'Lead ID', 'Business Name', 'Email', 'Event', 'Details',
  'Thread ID', 'Test Mode'];

// [key, label in Settings tab, default, note]
const SETTINGS_DEF = [
  ['dailyLimit', 'Daily limit per inbox', 25, 'New first emails per day (max 50). Raise by about 10 per week. Follow-ups go out on top of this.'],
  ['sendDays', 'Sending days', 'Tue, Wed, Thu', 'Days first emails go out, in the lead\'s time zone.'],
  ['followUpDays', 'Follow-up sending days', 'Mon, Tue, Wed, Thu, Fri', 'Days follow-ups may go out. If set to Tue–Thu only, a day-3 follow-up can slip by most of a week.'],
  ['windowStart', 'Sending window start (hour)', 8, '24-hour clock, lead\'s time zone. 8 = 8:00 AM.'],
  ['windowEnd', 'Sending window end (hour)', 11, 'Sending stops at this hour. 11 = 11:00 AM.'],
  ['gapMin', 'Gap between emails – min (minutes)', 2, ''],
  ['gapMax', 'Gap between emails – max (minutes)', 4, ''],
  ['fu1Days', 'Follow-up 1 (days after first email)', 3, ''],
  ['fu2Days', 'Follow-up 2 (days after first email)', 7, ''],
  ['closeDays', 'Close as No Reply (days after follow-up 2)', 3, 'Late replies are still caught for 30 days after the first email.'],
  ['senderName', 'Sender name', 'Russel Brandon', ''],
  ['senderInbox', 'Sender inbox', 'bd@systematicitsolutions.com', 'The triggers must be installed while signed in as this account.'],
  ['cc', 'CC (first email only)', 'info@systematicitsolutions.com', 'Leave blank for no CC. Never used in test mode.'],
  ['testMode', 'Test mode', 'ON', 'ON = every email goes to the Test recipient only. Turn OFF only after Isha approves the test batch.'],
  ['testRecipient', 'Test recipient', 'isha@systematicitsolutions.com', ''],
  ['testPrefix', 'Test subject prefix', '[TEST] ', 'Added to subjects in test mode.'],
  ['companyAddress', 'Company address (footer)', '', 'REQUIRED before Test mode is turned OFF: the postal address shown in every email footer.'],
  ['portfolioUrl', 'Portfolio link', 'https://systematicitsolutions.com', 'The "See our work" link. Keep each email to 2 links or fewer.'],
  ['chatWebhook', 'Google Chat webhook URL', '', 'For reply alerts and the daily summary. If blank, they are emailed to the Summary email below.'],
  ['summaryEmail', 'Summary email (if no Chat webhook)', 'isha@systematicitsolutions.com', ''],
  ['summaryHour', 'Daily summary time (hour)', 17, 'Script time zone. Run "Install triggers" again after changing it.'],
  ['stopWords', 'Stop words', 'stop, unsubscribe, remove me, opt out, take me off', 'Comma-separated. A reply containing any of these puts the lead on Do Not Contact.'],
];

const DAY_MS = 24 * 60 * 60 * 1000;
const IDLE_MS = 5 * 60 * 1000;          // wait when there is nothing to send
const MAX_RUN_MS = 4.5 * 60 * 1000;     // stay under the 6-minute run limit
const WATCH_DAYS = 30;                  // keep checking a thread for replies this long
const HARD_DAILY_CAP = 50;
const TEST_MARK = 'TEST send';
const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[A-Za-z]{2,}$/;
const FREE_MAIL = ['gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'hotmail.com',
  'outlook.com', 'live.com', 'msn.com', 'aol.com', 'icloud.com', 'me.com', 'mac.com',
  'comcast.net', 'att.net', 'sbcglobal.net', 'verizon.net', 'bellsouth.net', 'cox.net',
  'charter.net', 'protonmail.com', 'proton.me', 'gmx.com', 'mail.com'];
const PROP = { NEXT_SEND: 'NEXT_SEND_AT', PROBLEM: 'LAST_PROBLEM' };

// ─────────────────────────────── Menu ────────────────────────────────

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Outreach')
    .addItem('Check leads now', 'menuCheckLeads')
    .addItem('Preview email for selected row', 'menuPreview')
    .addSeparator()
    .addItem('Send test batch (up to 5)', 'menuSendTestBatch')
    .addItem('Send next follow-up now (test, selected row)', 'menuSendTestFollowUp')
    .addItem('Reset test sends', 'menuResetTestSends')
    .addSeparator()
    .addItem('Check replies and bounces now', 'menuCheckReplies')
    .addItem('Send daily summary now', 'runDailySummary')
    .addSeparator()
    .addItem('Set up sheet', 'setupSheet')
    .addItem('Install triggers (start automation)', 'installTriggers')
    .addItem('Remove triggers (stop automation)', 'removeTriggers')
    .addToUi();
}

// ───────────────────────────── Triggers ──────────────────────────────

/** Every minute: sends at most one email (a due follow-up first, else a new lead). */
function runSender() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) return;
  const props = PropertiesService.getScriptProperties();
  try {
    if (Date.now() < Number(props.getProperty(PROP.NEXT_SEND) || 0)) return;
    const ctx = loadContext_();
    const problem = identityProblem_(ctx) || sendingProblem_(ctx);
    if (problem) {
      reportProblem_(ctx, problem);
      props.setProperty(PROP.NEXT_SEND, String(Date.now() + 30 * 60 * 1000));
      return;
    }
    const sent = sendNext_(ctx);
    props.setProperty(PROP.NEXT_SEND, String(Date.now() + (sent ? randomGapMs_(ctx.settings) : IDLE_MS)));
  } catch (e) {
    recordError_(e, 'runSender');
    props.setProperty(PROP.NEXT_SEND, String(Date.now() + 10 * 60 * 1000));
  } finally {
    lock.releaseLock();
  }
}

/** Every hour: lead IDs, checks, replies, bounces, closing finished rows. */
function runChecks() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(60 * 1000)) return;
  try {
    const ctx = loadContext_();
    const problem = identityProblem_(ctx);
    if (problem) { reportProblem_(ctx, problem); return; }
    checkLeads_(ctx);
    checkResponses_(ctx);
    closeFinished_(ctx);
  } catch (e) {
    recordError_(e, 'runChecks');
  } finally {
    lock.releaseLock();
  }
}

/** Daily: summary to Google Chat (or email). */
function runDailySummary() {
  try {
    const ctx = loadContext_();
    const text = buildSummary_(ctx);
    notify_(ctx, text, 'Outreach daily summary');
  } catch (e) {
    recordError_(e, 'runDailySummary');
  }
}

function installTriggers() {
  const ctx = loadContext_();
  const ui = SpreadsheetApp.getUi();
  const problem = identityProblem_(ctx);
  if (problem) { ui.alert('Triggers not installed', problem, ui.ButtonSet.OK); return; }
  removeTriggers_();
  ScriptApp.newTrigger('runSender').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('runChecks').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('runDailySummary').timeBased()
    .atHour(Math.max(0, Math.min(23, ctx.settings.summaryHour))).everyDays(1).create();
  ui.alert('Automation started',
    'Triggers installed for ' + ctx.me + '.\n\n' +
    '• Sender: every minute (one email at a time, inside the sending window)\n' +
    '• Replies, bounces, lead checks: every hour\n' +
    '• Daily summary: around ' + ctx.settings.summaryHour + ':00 (' + ctx.tz + ')\n\n' +
    'Test mode is ' + (ctx.settings.testMode ? 'ON – all emails go to ' + ctx.settings.testRecipient : 'OFF – emails go to real leads') + '.',
    ui.ButtonSet.OK);
}

function removeTriggers() {
  removeTriggers_();
  SpreadsheetApp.getUi().alert('Automation stopped. No emails will be sent until you install the triggers again.');
}

function removeTriggers_() {
  const names = ['runSender', 'runChecks', 'runDailySummary'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (names.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
}

// ───────────────────────────── Context ───────────────────────────────

function loadContext_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ctx = {
    ss: ss,
    tz: Session.getScriptTimeZone(),
    me: String(Session.getEffectiveUser().getEmail() || '').toLowerCase(),
    started: Date.now(),
  };
  ctx.settings = readSettings_(ss);
  ctx.templates = readTemplates_(ss);
  ctx.leads = readLeads_(ss, ctx.tz);
  ctx.dnc = readDnc_(ss);
  return ctx;
}

function mustSheet_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('The "' + name + '" tab is missing. Run Outreach > Set up sheet.');
  return sh;
}

function readSettings_(ss) {
  const sh = mustSheet_(ss, TABS.SETTINGS);
  const byLabel = {};
  sh.getDataRange().getValues().forEach(function (r) {
    byLabel[String(r[0]).trim().toLowerCase()] = r[1];
  });
  const s = {};
  SETTINGS_DEF.forEach(function (d) {
    const label = d[1].toLowerCase();
    const v = Object.prototype.hasOwnProperty.call(byLabel, label) ? byLabel[label] : d[2];
    s[d[0]] = (typeof d[2] === 'number')
      ? (v === '' || isNaN(Number(v)) ? d[2] : Number(v))
      : String(v == null ? '' : v).trim();
  });
  s.testMode = String(s.testMode).toUpperCase() !== 'OFF';   // anything but OFF counts as ON
  s.dailyLimit = Math.max(0, Math.min(HARD_DAILY_CAP, Math.floor(s.dailyLimit)));
  s.gapMax = Math.max(s.gapMin, s.gapMax);
  s.sendDays = parseDays_(s.sendDays);
  s.followUpDays = parseDays_(s.followUpDays);
  s.stopWords = s.stopWords.split(',').map(function (w) { return w.trim().toLowerCase(); }).filter(String);
  s.testPrefix = s.testPrefix ? s.testPrefix.replace(/\s*$/, ' ') : '';
  s.senderInbox = s.senderInbox.toLowerCase();
  s.testRecipient = s.testRecipient.toLowerCase();
  s.senderDomain = s.senderInbox.split('@')[1] || '';
  return s;
}

function readTemplates_(ss) {
  const sh = mustSheet_(ss, TABS.TEMPLATES);
  const values = sh.getDataRange().getValues();
  const head = values[0].map(function (h) { return String(h).trim(); });
  const idx = {};
  TEMPLATE_HEADERS.forEach(function (h) { idx[h] = head.indexOf(h); });
  const out = {};
  values.slice(1).forEach(function (r) {
    const get = function (h) { return idx[h] >= 0 ? String(r[idx[h]] == null ? '' : r[idx[h]]) : ''; };
    const code = get('Template').trim().toUpperCase();
    if (!code) return;
    const t = {
      code: code,
      name: get('Name'),
      offer: get('Offer').trim(),
      subject1: get('Subject 1').trim(),
      subject2: get('Subject 2').trim(),
      html: get('HTML Body'),
      text: get('Plain Text'),
      followup1: get('Follow-up 1'),
      followup2: get('Follow-up 2'),
    };
    const tags = findTags_([t.subject1, t.subject2, t.html, t.text, t.followup1, t.followup2].join('\n'));
    t.requiredTags = tags.filter(function (x) { return MERGE_COLUMNS[x]; });
    t.unknownTags = tags.filter(function (x) { return !MERGE_COLUMNS[x] && AUTO_TAGS.indexOf(x) < 0; });
    t.problem = !t.subject1 ? 'Subject 1 is empty'
      : !t.html.trim() ? 'HTML Body is empty'
      : !t.text.trim() ? 'Plain Text is empty'
      : !t.followup1.trim() || !t.followup2.trim() ? 'a follow-up is empty'
      : t.unknownTags.length ? 'unknown merge tags: ' + t.unknownTags.map(function (x) { return '{{' + x + '}}'; }).join(', ')
      : '';
    out[code] = t;
  });
  return out;
}

function readDnc_(ss) {
  const sh = mustSheet_(ss, TABS.DNC);
  const emails = {}, domains = {};
  sh.getDataRange().getValues().slice(1).forEach(function (r) {
    let v = String(r[0] || '').trim().toLowerCase().replace(/^mailto:/, '');
    if (!v) return;
    if (v.charAt(0) === '@') v = v.slice(1);
    if (v.indexOf('@') >= 0) emails[v] = true;
    else domains[cleanDomain_(v)] = true;
  });
  return { sheet: sh, emails: emails, domains: domains };
}

function readLeads_(ss, tz) {
  const sh = mustSheet_(ss, TABS.LEADS);
  const lastRow = sh.getLastRow(), lastCol = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  const col = {};
  headers.forEach(function (h, i) { if (h && !(h in col)) col[h] = i; });
  const missing = LEAD_HEADERS.filter(function (h) { return !(h in col); });
  if (missing.length) throw new Error('The Leads tab is missing columns: ' + missing.join(', ') + '. Run Outreach > Set up sheet.');
  let values = [], display = [];
  if (lastRow > 1) {
    const range = sh.getRange(2, 1, lastRow - 1, lastCol);
    values = range.getValues();
    display = range.getDisplayValues();
  }
  const rows = values.map(function (v, i) { return new Lead_(sh, col, i + 2, v, display[i], tz); });
  return { sheet: sh, col: col, rows: rows };
}

/** One row of the Leads tab. */
function Lead_(sheet, col, row, values, display, tz) {
  this.sheet = sheet; this.col = col; this.row = row;
  this.values = values; this.display = display; this.tz = tz;
}
Lead_.prototype.text = function (h) { return String(this.display[this.col[h]] == null ? '' : this.display[this.col[h]]).trim(); };
Lead_.prototype.raw = function (h) { return this.values[this.col[h]]; };
Lead_.prototype.date = function (h) { return toDate_(this.raw(h)); };
Lead_.prototype.id = function () { return this.text('Lead ID'); };
Lead_.prototype.email = function () { return this.text('Email').toLowerCase().replace(/^mailto:/, ''); };
Lead_.prototype.status = function () { return this.text('Status'); };
Lead_.prototype.code = function () { return this.text('Template').toUpperCase().charAt(0); };
Lead_.prototype.threadId = function () { return this.text('Thread ID'); };
Lead_.prototype.isEmpty = function () { return !this.text('Business Name') && !this.text('Email'); };
Lead_.prototype.isTest = function () { return this.text('Automation Note').indexOf(TEST_MARK) === 0; };
Lead_.prototype.approved = function () {
  const v = this.raw('Approved');
  return v === true || /^(true|yes|y|✔|✓|x)$/i.test(String(v).trim());
};
Lead_.prototype.set = function (h, val) {
  const c = this.col[h];
  this.sheet.getRange(this.row, c + 1).setValue(val);
  this.values[c] = val;
  this.display[c] = val instanceof Date ? Utilities.formatDate(val, this.tz, 'yyyy-MM-dd HH:mm')
    : (val === true ? 'TRUE' : val === false ? 'FALSE' : String(val));
};
/** Writes the Automation Note, keeping the test marker on test rows. */
Lead_.prototype.note = function (text) {
  if (this.isTest()) {
    const mark = this.text('Automation Note').split(' | ')[0];
    this.set('Automation Note', text ? mark + ' | ' + text : mark);
  } else {
    this.set('Automation Note', text || '');
  }
};

function findLeadByRow_(ctx, row) {
  for (let i = 0; i < ctx.leads.rows.length; i++) if (ctx.leads.rows[i].row === row) return ctx.leads.rows[i];
  return null;
}

// ──────────────────────── Lead checks (validation) ───────────────────

/** Assigns IDs, fills subject/offer/sender, and sets New / Needs Info / Ready. */
function checkLeads_(ctx) {
  assignLeadIds_(ctx);
  const result = { ready: 0, needsInfo: 0 };
  ctx.leads.rows.forEach(function (lead) {
    if (lead.isEmpty()) return;
    let status = lead.status();
    if (!status) { lead.set('Status', STATUS.NEW); status = STATUS.NEW; }
    if ([STATUS.NEW, STATUS.NEEDS_INFO, STATUS.READY].indexOf(status) < 0) return;
    const problems = validateLead_(ctx, lead);
    if (problems.length) {
      markNeedsInfo_(ctx, lead, problems);
      result.needsInfo++;
    } else {
      prepareLead_(ctx, lead);
      if (status !== STATUS.READY) lead.set('Status', STATUS.READY);
      if (/^Needs info/.test(lead.text('Automation Note').replace(/^TEST send[^|]*\| /, ''))) lead.note('');
      result.ready++;
    }
  });
  return result;
}

function markNeedsInfo_(ctx, lead, problems) {
  const note = 'Needs info: ' + problems.join('; ');
  const changed = lead.status() !== STATUS.NEEDS_INFO;
  if (changed) lead.set('Status', STATUS.NEEDS_INFO);
  if (lead.text('Automation Note').indexOf(note) < 0) lead.note(note);
  if (changed) log_(ctx, lead, 'NEEDS INFO', problems.join('; '));
}

function assignLeadIds_(ctx) {
  let max = 0;
  ctx.leads.rows.forEach(function (l) {
    const m = /MKT-(\d+)/i.exec(l.id());
    if (m) max = Math.max(max, Number(m[1]));
  });
  ctx.leads.rows.forEach(function (l) {
    if (!l.isEmpty() && !l.id()) {
      max++;
      l.set('Lead ID', 'MKT-' + ('000' + max).slice(-4));
    }
  });
}

/** Returns a list of problems; empty list = safe to send. */
function validateLead_(ctx, lead) {
  const p = [];
  const code = lead.code();
  const tpl = ctx.templates[code];
  if (!code) p.push('Template (A, B or C) is empty');
  else if (!tpl) p.push('Template "' + code + '" is not in the Templates tab');
  else if (tpl.problem) p.push('Template ' + code + ' has a problem: ' + tpl.problem);

  const email = lead.email();
  if (!email) p.push('Email is empty');
  else if (!EMAIL_RE.test(email)) p.push('Email looks invalid');
  else if (isBlocked_(ctx, email)) p.push('Email or domain is on Do Not Contact');
  else {
    const dup = ctx.leads.rows.filter(function (o) {
      return o !== lead && o.email() === email && (o.threadId() || WATCHED_STATUSES.indexOf(o.status()) >= 0 ||
        [STATUS.REPLIED, STATUS.INTERESTED, STATUS.NOT_INTERESTED, STATUS.BOOKED, STATUS.BOUNCED, STATUS.DNC].indexOf(o.status()) >= 0);
    })[0];
    if (dup) p.push('Already emailed (' + (dup.id() || 'row ' + dup.row) + ')');
  }
  if (!normalizeTz_(lead.text('Time Zone'))) p.push('Time Zone is empty or not recognised (use e.g. America/Chicago or Central)');

  if (tpl) {
    const missing = tpl.requiredTags.filter(function (t) { return !leadValue_(lead, t); })
      .map(function (t) { return MERGE_COLUMNS[t]; })
      .sort(function (a, b) { return LEAD_HEADERS.indexOf(a) - LEAD_HEADERS.indexOf(b); });
    if (missing.length) p.push('Empty: ' + missing.join(', '));
  }
  return p;
}

function isBlocked_(ctx, email) {
  email = String(email).toLowerCase();
  return !!(ctx.dnc.emails[email] || ctx.dnc.domains[email.split('@')[1]]);
}

/** Fills Subject Line (50/50 rotation), Offer and Sender for an unsent row. */
function prepareLead_(ctx, lead) {
  const tpl = ctx.templates[lead.code()];
  let variant = lead.text('Subject Variant');
  const wanted = /^[A-Z][12]$/.test(variant) && variant.charAt(0) === tpl.code &&
    !(variant.charAt(1) === '2' && !tpl.subject2);
  if (!wanted) {
    variant = tpl.code + chooseVariant_(ctx, tpl);
    lead.set('Subject Variant', variant);
  }
  const subject = fillTags_(variant.charAt(1) === '2' ? tpl.subject2 : tpl.subject1, buildVals_(ctx, lead, tpl), false);
  if (lead.text('Subject Line') !== subject) lead.set('Subject Line', subject);
  if (lead.text('Offer') !== tpl.offer) lead.set('Offer', tpl.offer);
  if (lead.text('Sender') !== ctx.settings.senderInbox) lead.set('Sender', ctx.settings.senderInbox);
}

/** Picks subject 1 or 2, keeping the two options as even as possible. */
function chooseVariant_(ctx, tpl) {
  if (!tpl.subject2) return 1;
  let one = 0, two = 0;
  ctx.leads.rows.forEach(function (l) {
    const v = l.text('Subject Variant');
    if (v === tpl.code + '1') one++;
    if (v === tpl.code + '2') two++;
  });
  if (one === two) return Math.random() < 0.5 ? 1 : 2;
  return one < two ? 1 : 2;
}

// ───────────────────────────── Sending ───────────────────────────────

/** Sends one email if anything is due. Returns true if an email was sent (or attempted). */
function sendNext_(ctx) {
  const now = new Date();

  // 1) Follow-ups that are due (checked for replies right before sending).
  const due = followUpsDue_(ctx, now);
  for (let i = 0; i < due.length; i++) {
    const item = due[i];
    const response = inspectThread_(ctx, item.lead);
    if (response) { handleResponse_(ctx, item.lead, response); continue; }
    sendFollowUpSafe_(ctx, item.lead, item.n);
    return true;
  }

  // 2) New leads.
  if (sentToday_(ctx, now) >= ctx.settings.dailyLimit) return false;
  const candidates = ctx.leads.rows.filter(function (l) {
    return l.status() === STATUS.READY && l.approved() && inWindow_(ctx, l, ctx.settings.sendDays, now);
  }).sort(byOldest_);
  for (let j = 0; j < candidates.length; j++) {
    const lead = candidates[j];
    const problems = validateLead_(ctx, lead);
    if (problems.length) { markNeedsInfo_(ctx, lead, problems); continue; }
    prepareLead_(ctx, lead);
    sendFirstSafe_(ctx, lead);
    return true;
  }
  return false;
}

function followUpsDue_(ctx, now) {
  const s = ctx.settings;
  const out = [];
  ctx.leads.rows.forEach(function (l) {
    if (!l.threadId()) return;
    if (/Follow-up failed/.test(l.text('Automation Note'))) return;
    if (s.testMode && !l.isTest()) return;          // live threads pause while test mode is ON
    const sent = l.date('Sent Date');
    if (!sent) return;
    let n = 0;
    if (l.status() === STATUS.SENT && now - sent >= s.fu1Days * DAY_MS) n = 1;
    if (l.status() === STATUS.FU1) {
      const fu1 = l.date('Follow-up 1 Date') || sent;
      if (now - sent >= s.fu2Days * DAY_MS && now - fu1 >= Math.max(1, s.fu2Days - s.fu1Days) * DAY_MS) n = 2;
    }
    if (n && inWindow_(ctx, l, s.followUpDays, now)) out.push({ lead: l, n: n });
  });
  return out.sort(function (a, b) { return byOldest_(a.lead, b.lead); });
}

function sentToday_(ctx, now) {
  const today = Utilities.formatDate(now, ctx.tz, 'yyyy-MM-dd');
  return ctx.leads.rows.filter(function (l) {
    const d = l.date('Sent Date');
    return d && Utilities.formatDate(d, ctx.tz, 'yyyy-MM-dd') === today;
  }).length;
}

function sendFirstSafe_(ctx, lead) {
  try {
    sendFirst_(ctx, lead);
  } catch (e) {
    lead.set('Status', STATUS.NEEDS_INFO);
    lead.note('Send failed: ' + e.message);
    log_(ctx, lead, 'ERROR', 'First email failed: ' + e.message);
  }
}

function sendFirst_(ctx, lead) {
  const s = ctx.settings;
  const tpl = ctx.templates[lead.code()];
  const mail = buildEmail_(ctx, lead, tpl, 0);
  const test = s.testMode;
  const to = test ? s.testRecipient : lead.email();
  const res = gmailSend_(ctx, {
    to: to,
    cc: test ? '' : s.cc,
    subject: (test ? s.testPrefix : '') + mail.subject,
    text: mail.text,
    html: mail.html,
  });
  lead.set('Thread ID', res.threadId);
  lead.set('Sent Date', new Date());
  lead.set('Status', STATUS.SENT);
  lead.set('Sender', s.senderInbox);
  lead.set('Replied', 'No');
  lead.set('Automation Note', test ? TEST_MARK + ' to ' + to : '');
  log_(ctx, lead, 'SENT', 'Template ' + tpl.code + ', subject ' + lead.text('Subject Variant') + ': ' +
    mail.subject + (test ? ' (test → ' + to + ')' : ''), res.threadId);
}

function sendFollowUpSafe_(ctx, lead, n) {
  try {
    sendFollowUp_(ctx, lead, n);
  } catch (e) {
    lead.note('Follow-up failed: ' + e.message + ' (clear this note to retry)');
    log_(ctx, lead, 'ERROR', 'Follow-up ' + n + ' failed: ' + e.message);
  }
}

function sendFollowUp_(ctx, lead, n) {
  const s = ctx.settings;
  const tpl = ctx.templates[lead.code()];
  if (!tpl) throw new Error('Template "' + lead.code() + '" not found');
  const mail = buildEmail_(ctx, lead, tpl, n);
  const meta = threadHeaders_(lead.threadId());
  const to = lead.isTest() ? s.testRecipient : lead.email();
  gmailSend_(ctx, {
    to: to,
    subject: meta.subject,
    text: mail.text,
    threadId: lead.threadId(),
    inReplyTo: meta.inReplyTo,
    references: meta.references,
  });
  lead.set(n === 1 ? 'Follow-up 1 Date' : 'Follow-up 2 Date', new Date());
  lead.set('Status', n === 1 ? STATUS.FU1 : STATUS.FU2);
  log_(ctx, lead, 'FOLLOW-UP ' + n, 'Sent in thread to ' + to);
}

/** kind: 0 = first email, 1 = follow-up 1, 2 = follow-up 2 */
function buildEmail_(ctx, lead, tpl, kind) {
  const vals = buildVals_(ctx, lead, tpl);
  let out;
  if (kind === 0) {
    out = {
      subject: vals.subject || fillTags_(tpl.subject1, vals, false),
      html: fillTags_(tpl.html, vals, true),
      text: fillTags_(tpl.text, vals, false),
    };
  } else {
    out = { subject: '', html: '', text: fillTags_(kind === 1 ? tpl.followup1 : tpl.followup2, vals, false) };
  }
  [out.subject, out.html, out.text].forEach(function (part) {
    const left = /\{\{[^}]*\}\}/.exec(part);
    if (left) throw new Error('Unfilled merge tag ' + left[0] + ' – email not sent');
  });
  return out;
}

function buildVals_(ctx, lead, tpl) {
  const s = ctx.settings;
  const v = {};
  Object.keys(MERGE_COLUMNS).forEach(function (t) { v[t] = leadValue_(lead, t); });
  v.offer = tpl.offer;
  v.sender_email = s.senderInbox;
  v.sender_name = s.senderName;
  v.company_address = s.companyAddress || '[Company address – add it in Settings]';
  v.portfolio_url = s.portfolioUrl;
  v.business_name_url = encodeURIComponent(v.business_name);
  v.subject = lead.text('Subject Line');
  return v;
}

function leadValue_(lead, tag) {
  const v = lead.text(MERGE_COLUMNS[tag]);
  return tag === 'website_domain' ? cleanDomain_(v) : v;
}

function gmailSend_(ctx, o) {
  const s = ctx.settings;
  const mime = buildMime_({
    fromName: s.senderName, fromEmail: s.senderInbox, to: o.to, cc: o.cc, subject: o.subject,
    text: o.text, html: o.html, inReplyTo: o.inReplyTo, references: o.references,
  });
  const resource = { raw: Utilities.base64EncodeWebSafe(mime) };
  if (o.threadId) resource.threadId = o.threadId;
  const res = Gmail.Users.Messages.send(resource, 'me');
  return { id: res.id, threadId: res.threadId };
}

/** Builds a MIME message: plain text + HTML (multipart/alternative), or plain text only. */
function buildMime_(o) {
  const crlf = '\r\n';
  const h = [];
  h.push('From: ' + encodeName_(o.fromName) + ' <' + o.fromEmail + '>');
  h.push('To: ' + o.to);
  if (o.cc) h.push('Cc: ' + o.cc);
  h.push('Subject: ' + encodeHeader_(o.subject));
  if (o.inReplyTo) h.push('In-Reply-To: ' + o.inReplyTo);
  if (o.references) h.push('References: ' + o.references);
  h.push('List-Unsubscribe: <mailto:' + o.fromEmail + '?subject=unsubscribe>');
  h.push('MIME-Version: 1.0');
  let body;
  if (o.html) {
    const b = 'sis_' + Utilities.getUuid().replace(/-/g, '');
    h.push('Content-Type: multipart/alternative; boundary="' + b + '"');
    body = '--' + b + crlf + part_('text/plain', o.text) + crlf +
      '--' + b + crlf + part_('text/html', o.html) + crlf +
      '--' + b + '--';
  } else {
    h.push('Content-Type: text/plain; charset=UTF-8');
    h.push('Content-Transfer-Encoding: base64');
    body = b64Lines_(o.text);
  }
  return h.join(crlf) + crlf + crlf + body + crlf;
}

function part_(type, content) {
  return 'Content-Type: ' + type + '; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + b64Lines_(content);
}

function b64Lines_(s) {
  return Utilities.base64Encode(String(s || ''), Utilities.Charset.UTF_8).replace(/(.{76})/g, '$1\r\n');
}

function encodeHeader_(s) {
  s = String(s || '').replace(/[\r\n]+/g, ' ');
  return /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Utilities.base64Encode(s, Utilities.Charset.UTF_8) + '?=';
}

function encodeName_(name) {
  name = String(name || '').replace(/["\\\r\n]/g, '');
  return /^[\x20-\x7e]*$/.test(name) ? '"' + name + '"' : encodeHeader_(name);
}

/** Subject and Message-IDs of a thread, so a follow-up lands in the same thread. */
function threadHeaders_(threadId) {
  const t = Gmail.Users.Threads.get('me', threadId, {
    format: 'metadata', metadataHeaders: ['Subject', 'Message-ID', 'Message-Id'],
  });
  const msgs = t.messages || [];
  if (!msgs.length) throw new Error('Thread ' + threadId + ' not found');
  const ids = msgs.map(function (m) { return header_(m, 'Message-ID'); }).filter(String);
  let subject = header_(msgs[0], 'Subject');
  if (!/^re:/i.test(subject)) subject = 'Re: ' + subject;
  return { subject: subject, inReplyTo: ids[ids.length - 1] || '', references: ids.join(' ') };
}

function header_(msg, name) {
  const hs = (msg.payload && msg.payload.headers) || [];
  for (let i = 0; i < hs.length; i++) if (hs[i].name.toLowerCase() === name.toLowerCase()) return hs[i].value;
  return '';
}

// ──────────────────────── Replies and bounces ────────────────────────

function checkResponses_(ctx) {
  scanInbox_(ctx);
  const watched = ctx.leads.rows.filter(function (l) { return isWatched_(ctx, l); });
  for (let i = 0; i < watched.length; i++) {
    if (Date.now() - ctx.started > MAX_RUN_MS) break;
    const r = inspectThread_(ctx, watched[i]);
    if (r) handleResponse_(ctx, watched[i], r);
  }
}

function isWatched_(ctx, lead) {
  if (!lead.threadId() || WATCHED_STATUSES.indexOf(lead.status()) < 0) return false;
  const sent = lead.date('Sent Date');
  return !sent || Date.now() - sent < WATCH_DAYS * DAY_MS;
}

/** Looks at a lead's thread. Returns {type:'reply'|'bounce', message} or null. */
function inspectThread_(ctx, lead) {
  let thread;
  try { thread = GmailApp.getThreadById(lead.threadId()); } catch (e) { return null; }
  if (!thread) return null;
  const ours = 1 + (lead.date('Follow-up 1 Date') ? 1 : 0) + (lead.date('Follow-up 2 Date') ? 1 : 0);
  if (thread.getMessageCount() <= ours) return null;
  let auto = null;
  const msgs = thread.getMessages();
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const from = emailOf_(m.getFrom());
    if (isOwnAddress_(ctx, from, lead)) continue;
    if (isBounceSender_(from)) return { type: 'bounce', message: m };
    if (!isStopMessage_(ctx, m) && isAutoReply_(m)) { auto = m; continue; }
    return { type: 'reply', message: m };
  }
  if (auto) noteAutoReply_(ctx, lead, auto);
  return null;
}

/** Catches replies sent as new emails (e.g. from the button) and bounces outside the thread. */
function scanInbox_(ctx) {
  const s = ctx.settings;
  const since = Date.now() - 2 * DAY_MS;
  const byEmail = {}, byDomain = {};
  ctx.leads.rows.forEach(function (l) {
    if (!isWatched_(ctx, l)) return;
    byEmail[l.email()] = l;
    const d = l.email().split('@')[1];
    if (d && FREE_MAIL.indexOf(d) < 0) (byDomain[d] = byDomain[d] || []).push(l);
  });
  const threads = GmailApp.search('newer_than:2d -in:sent -in:drafts -in:chats -in:trash -in:spam', 0, 200);
  for (let i = 0; i < threads.length; i++) {
    if (Date.now() - ctx.started > MAX_RUN_MS / 2) break;
    const thread = threads[i];
    const msgs = thread.getMessages();
    for (let j = 0; j < msgs.length; j++) {
      const m = msgs[j];
      if (m.getDate().getTime() < since) continue;
      const from = emailOf_(m.getFrom());

      if (isBounceSender_(from)) {
        failedRecipients_(m).forEach(function (addr) {
          const l = byEmail[addr];
          if (l && isWatched_(ctx, l) && afterSent_(l, m)) handleResponse_(ctx, l, { type: 'bounce', message: m });
        });
        continue;
      }

      let lead = null;
      if (s.testMode && from === s.testRecipient) {
        // Test replies made with the button: match the business name in the subject.
        const subj = String(m.getSubject() || '').toLowerCase();
        lead = ctx.leads.rows.filter(function (l) {
          return l.isTest() && isWatched_(ctx, l) && l.text('Business Name') &&
            subj.indexOf(l.text('Business Name').toLowerCase()) >= 0;
        })[0] || null;
      } else if (!isOwnAddress_(ctx, from, null)) {
        lead = byEmail[from] || null;
        if (!lead) {
          const list = byDomain[from.split('@')[1]];
          if (list && list.length === 1) lead = list[0];
        }
      }
      if (!lead || !isWatched_(ctx, lead) || !afterSent_(lead, m)) continue;
      if (thread.getId() === lead.threadId()) continue;          // the thread check handles these
      if (!isStopMessage_(ctx, m) && isAutoReply_(m)) { noteAutoReply_(ctx, lead, m); continue; }
      handleResponse_(ctx, lead, { type: 'reply', message: m });
    }
  }
}

function handleResponse_(ctx, lead, r) {
  if (!isWatched_(ctx, lead)) return;                // already handled
  const m = r.message;
  const test = lead.isTest();
  const when = m.getDate();

  if (r.type === 'bounce') {
    lead.set('Status', STATUS.BOUNCED);
    lead.note('Bounced ' + fmt_(ctx, when) + ': ' + m.getSubject());
    if (!test) addDnc_(ctx, lead.email(), 'Bounced', lead.id());
    log_(ctx, lead, 'BOUNCE', m.getSubject());
    return;
  }

  const body = newText_(m.getPlainBody());
  const stop = isStopMessage_(ctx, m);
  lead.set('Replied', 'Yes');
  lead.set('Reply Date', when);
  lead.set('Status', stop ? STATUS.DNC : STATUS.REPLIED);
  lead.note(stop ? 'Asked to stop – follow-ups stopped' : 'Replied – follow-ups stopped');
  if (stop && !test) addDnc_(ctx, lead.email(), 'Replied "stop"', lead.id());
  const snippet = body.replace(/\s+/g, ' ').trim().slice(0, 300);
  log_(ctx, lead, stop ? 'STOP' : 'REPLY', snippet);

  const link = 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(ctx.settings.senderInbox) + '#all/' + m.getThread().getId();
  const rowLink = ctx.ss.getUrl() + '#gid=' + ctx.leads.sheet.getSheetId() + '&range=A' + lead.row;
  const head = stop
    ? '🛑 ' + lead.text('Business Name') + ' asked to stop' + (test ? ' (test – not added to Do Not Contact)' : ' – added to Do Not Contact')
    : '💬 New reply from ' + lead.text('Business Name');
  notify_(ctx,
    head + (test ? ' [TEST]' : '') + '\n' +
    lead.id() + ' · ' + lead.email() + ' · Template ' + lead.code() + '\n' +
    (snippet ? '"' + snippet + '"\n' : '') +
    'Open in Gmail: ' + link + '\nLead row: ' + rowLink,
    'Reply from ' + lead.text('Business Name'));
}

function noteAutoReply_(ctx, lead, m) {
  if (lead.text('Automation Note').indexOf('Auto-reply') >= 0) return;
  lead.note('Auto-reply received ' + fmt_(ctx, m.getDate()) + ' – follow-ups continue');
  log_(ctx, lead, 'AUTO-REPLY', m.getSubject());
}

function closeFinished_(ctx) {
  const s = ctx.settings, now = Date.now();
  ctx.leads.rows.forEach(function (l) {
    if (l.status() !== STATUS.FU2) return;
    const fu2 = l.date('Follow-up 2 Date');
    if (fu2 && now - fu2 >= s.closeDays * DAY_MS) {
      l.set('Status', STATUS.CLOSED);
      log_(ctx, l, 'CLOSED', 'No reply after follow-up 2');
    }
  });
}

function addDnc_(ctx, value, reason, leadId) {
  value = String(value || '').toLowerCase();
  if (!value || ctx.dnc.emails[value]) return;
  ctx.dnc.sheet.appendRow([value, reason, new Date(), leadId || '']);
  ctx.dnc.emails[value] = true;
}

function isOwnAddress_(ctx, from, lead) {
  const s = ctx.settings;
  if (!from) return true;
  // On test rows, the test recipient plays the lead.
  if (lead && lead.isTest() && from === s.testRecipient) return false;
  return from === ctx.me || from === s.senderInbox || (s.senderDomain && from.split('@')[1] === s.senderDomain);
}

function isBounceSender_(from) {
  return /^(mailer-daemon|postmaster|mail-daemon)@/i.test(from) || /mailer-daemon/i.test(from);
}

function isAutoReply_(m) {
  try {
    const auto = String(m.getHeader('Auto-Submitted') || '').toLowerCase();
    if (auto && auto !== 'no') return true;
    if (m.getHeader('X-Autoreply') || m.getHeader('X-Autorespond')) return true;
  } catch (e) { /* header not available */ }
  return /(automatic reply|auto[- ]?reply|autoreply|out of (the )?office|away from (the |my )?office|\bOOO\b|on vacation)/i
    .test(String(m.getSubject() || ''));
}

function isStopMessage_(ctx, m) {
  const text = String(m.getSubject() || '') + '\n' + newText_(m.getPlainBody());
  return containsStopWord_(ctx.settings.stopWords, text);
}

function containsStopWord_(words, text) {
  text = String(text || '').toLowerCase();
  return words.some(function (w) {
    return new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z])').test(text);
  });
}

/** The new part of a reply, without the quoted earlier emails. */
function newText_(body) {
  const out = [];
  const lines = String(body || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*On .+wrote:\s*$/i.test(line) || /^\s*-{2,}\s*Original Message/i.test(line) ||
        /^\s*From:\s.+/i.test(line) || /^\s*_{5,}\s*$/.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    if (/won.t email you again|reply .stop./i.test(line)) continue;   // our own footer, if quoted without ">"
    out.push(line);
  }
  return out.join('\n').trim();
}

function failedRecipients_(m) {
  let list = [];
  try {
    const h = m.getHeader('X-Failed-Recipients');
    if (h) list = h.split(/[,\s]+/);
  } catch (e) { /* ignore */ }
  if (!list.length) list = String(m.getPlainBody() || '').match(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  const seen = {};
  return list.map(function (x) { return x.toLowerCase().trim(); })
    .filter(function (x) { return x && !seen[x] && (seen[x] = true) && !isBounceSender_(x); });
}

function afterSent_(lead, m) {
  const sent = lead.date('Sent Date');
  return !sent || m.getDate().getTime() > sent.getTime() - 60 * 1000;
}

// ─────────────────────────── Summary, alerts, log ────────────────────

function buildSummary_(ctx) {
  const today = Utilities.formatDate(new Date(), ctx.tz, 'yyyy-MM-dd');
  const counts = {};
  const logSheet = mustSheet_(ctx.ss, TABS.LOG);
  if (logSheet.getLastRow() > 1) {
    logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 5).getValues().forEach(function (r) {
      const d = toDate_(r[0]);
      if (d && Utilities.formatDate(d, ctx.tz, 'yyyy-MM-dd') === today) counts[r[4]] = (counts[r[4]] || 0) + 1;
    });
  }
  const rows = ctx.leads.rows.filter(function (l) { return !l.isEmpty(); });
  const by = function (fn) { return rows.filter(fn).length; };
  const readyApproved = by(function (l) { return l.status() === STATUS.READY && l.approved(); });
  const readyWaiting = by(function (l) { return l.status() === STATUS.READY && !l.approved(); });
  const needsInfo = by(function (l) { return l.status() === STATUS.NEEDS_INFO; });
  const inSequence = by(function (l) { return [STATUS.SENT, STATUS.FU1, STATUS.FU2].indexOf(l.status()) >= 0; });
  const c = function (k) { return counts[k] || 0; };
  return [
    '📊 Outreach summary – ' + today + (ctx.settings.testMode ? ' (TEST MODE ON)' : ''),
    'Sent today: ' + c('SENT') + ' new · ' + c('FOLLOW-UP 1') + ' follow-up 1 · ' + c('FOLLOW-UP 2') + ' follow-up 2',
    'Replies: ' + c('REPLY') + ' · Stop requests: ' + c('STOP') + ' · Bounces: ' + c('BOUNCE') + ' · Errors: ' + c('ERROR'),
    'Remaining: ' + readyApproved + ' ready and approved · ' + readyWaiting + ' waiting for approval · ' + needsInfo + ' need info',
    'In follow-up sequence: ' + inSequence + ' · Daily limit: ' + ctx.settings.dailyLimit,
    'Sheet: ' + ctx.ss.getUrl(),
  ].join('\n');
}

function notify_(ctx, text, subject) {
  const s = ctx.settings;
  if (s.chatWebhook) {
    try {
      const res = UrlFetchApp.fetch(s.chatWebhook, {
        method: 'post',
        contentType: 'application/json; charset=UTF-8',
        payload: JSON.stringify({ text: text }),
        muteHttpExceptions: true,
      });
      if (res.getResponseCode() < 300) return;
      log_(ctx, null, 'ERROR', 'Google Chat webhook returned ' + res.getResponseCode());
    } catch (e) {
      log_(ctx, null, 'ERROR', 'Google Chat webhook failed: ' + e.message);
    }
  }
  if (s.summaryEmail && EMAIL_RE.test(s.summaryEmail)) {
    GmailApp.sendEmail(s.summaryEmail, subject || 'Outreach', text, { name: 'Outreach automation' });
  }
}

function log_(ctx, lead, event, details, threadId) {
  const sh = ctx.ss.getSheetByName(TABS.LOG);
  if (!sh) return;
  sh.appendRow([
    new Date(),
    lead ? lead.id() : '',
    lead ? lead.text('Business Name') : '',
    lead ? lead.email() : '',
    event,
    String(details || '').slice(0, 1000),
    threadId || (lead ? lead.threadId() : ''),
    ctx.settings && ctx.settings.testMode ? 'ON' : 'OFF',
  ]);
}

function recordError_(e, where) {
  console.error(where + ': ' + (e && e.stack || e));
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss && ss.getSheetByName(TABS.LOG);
    if (sh) sh.appendRow([new Date(), '', '', '', 'ERROR', where + ': ' + (e && e.message || e), '', '']);
  } catch (ignore) { /* nothing else to do */ }
}

/** Logs and alerts a setup problem, at most once every 6 hours per problem. */
function reportProblem_(ctx, problem) {
  const props = PropertiesService.getScriptProperties();
  const last = JSON.parse(props.getProperty(PROP.PROBLEM) || '{}');
  if (last.text === problem && Date.now() - last.at < 6 * 60 * 60 * 1000) return;
  props.setProperty(PROP.PROBLEM, JSON.stringify({ text: problem, at: Date.now() }));
  log_(ctx, null, 'ERROR', 'Sending paused: ' + problem);
  notify_(ctx, '⚠️ Outreach automation paused: ' + problem, 'Outreach automation paused');
}

// ─────────────────────────── Safety checks ───────────────────────────

function identityProblem_(ctx) {
  const s = ctx.settings;
  if (!EMAIL_RE.test(s.senderInbox)) return 'Sender inbox in Settings is not a valid email address.';
  if (ctx.me === s.senderInbox) return '';
  let aliases = [];
  try { aliases = GmailApp.getAliases().map(function (a) { return a.toLowerCase(); }); } catch (e) { /* ignore */ }
  if (aliases.indexOf(s.senderInbox) >= 0) return '';
  return 'The script is running as ' + (ctx.me || 'an unknown account') + ', but the Sender inbox is ' +
    s.senderInbox + '. Sign in as ' + s.senderInbox + ' and install the triggers from that account.';
}

function sendingProblem_(ctx) {
  const s = ctx.settings;
  const codes = Object.keys(ctx.templates);
  if (!codes.length) return 'There are no templates in the Templates tab.';
  if (s.testMode) {
    if (!EMAIL_RE.test(s.testRecipient)) return 'Test recipient in Settings is not a valid email address.';
    return '';
  }
  if (!s.companyAddress) return 'Add the Company address in Settings before turning Test mode OFF (every email footer needs it).';
  if (ctx.leads.rows.some(function (l) { return l.isTest(); })) {
    return 'Test sends are still in the Leads tab. Run Outreach > Reset test sends before turning Test mode OFF.';
  }
  if (s.cc && !EMAIL_RE.test(s.cc)) return 'CC in Settings is not a valid email address.';
  return '';
}

// ───────────────────────────── Menu actions ──────────────────────────

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) {
    SpreadsheetApp.getUi().alert('The automation is busy right now. Try again in a minute.');
    return;
  }
  try { fn(); } finally { lock.releaseLock(); }
}

function menuCheckLeads() {
  withLock_(function () {
    const ctx = loadContext_();
    const r = checkLeads_(ctx);
    SpreadsheetApp.getUi().alert('Leads checked',
      r.ready + ' row(s) are Ready.\n' + r.needsInfo + ' row(s) need info (see the Automation Note column).\n\n' +
      'Only rows with Status = Ready and Approved ✔ are sent.', SpreadsheetApp.getUi().ButtonSet.OK);
  });
}

function menuCheckReplies() {
  withLock_(function () {
    const ctx = loadContext_();
    const problem = identityProblem_(ctx);
    if (problem) { SpreadsheetApp.getUi().alert(problem); return; }
    const before = ctx.leads.rows.map(function (l) { return l.status(); });
    checkResponses_(ctx);
    closeFinished_(ctx);
    const changed = ctx.leads.rows.filter(function (l, i) { return l.status() !== before[i]; });
    SpreadsheetApp.getUi().alert(changed.length
      ? 'Updated ' + changed.length + ' row(s):\n' + changed.map(function (l) { return l.id() + ' → ' + l.status(); }).join('\n')
      : 'No new replies or bounces.');
  });
}

function menuSendTestBatch() {
  const ui = SpreadsheetApp.getUi();
  withLock_(function () {
    const ctx = loadContext_();
    const s = ctx.settings;
    if (!s.testMode) { ui.alert('Test mode is OFF. Turn it ON in Settings to send a test batch.'); return; }
    const problem = identityProblem_(ctx) || sendingProblem_(ctx);
    if (problem) { ui.alert('Cannot send', problem, ui.ButtonSet.OK); return; }
    checkLeads_(ctx);
    const picks = ctx.leads.rows.filter(function (l) {
      return l.status() === STATUS.READY && l.approved();
    }).sort(byOldest_).slice(0, 5);
    if (!picks.length) { ui.alert('No rows with Status = Ready and Approved ✔. Tick Approved on up to 5 Ready rows first.'); return; }
    const ok = ui.alert('Send test batch',
      'Send ' + picks.length + ' test email(s) to ' + s.testRecipient + ' now?\n\n' +
      picks.map(function (l) { return l.id() + ' – ' + l.text('Business Name') + ' (Template ' + l.code() + ')'; }).join('\n'),
      ui.ButtonSet.OK_CANCEL);
    if (ok !== ui.Button.OK) return;
    picks.forEach(function (l) { sendFirstSafe_(ctx, l); });
    const sent = picks.filter(function (l) { return l.status() === STATUS.SENT; }).length;
    ui.alert(sent + ' of ' + picks.length + ' test email(s) sent to ' + s.testRecipient + '.' +
      (sent < picks.length ? '\nSee the Automation Note column and the Log tab for the failures.' : '') +
      '\n\nTo test follow-ups, select a sent row and use "Send next follow-up now".');
  });
}

function menuSendTestFollowUp() {
  const ui = SpreadsheetApp.getUi();
  withLock_(function () {
    const ctx = loadContext_();
    if (!ctx.settings.testMode) { ui.alert('This only works in test mode.'); return; }
    const lead = selectedLead_(ctx);
    if (!lead) return;
    if (!lead.isTest() || !lead.threadId()) { ui.alert('Select a row that was sent as part of the test batch.'); return; }
    const n = lead.status() === STATUS.SENT ? 1 : lead.status() === STATUS.FU1 ? 2 : 0;
    if (!n) { ui.alert('Nothing to send: status is "' + lead.status() + '". Follow-ups stop after a reply or after follow-up 2.'); return; }
    const r = inspectThread_(ctx, lead);
    if (r) {
      handleResponse_(ctx, lead, r);
      ui.alert('Follow-up NOT sent: a ' + r.type + ' was found in the thread, so the row is now "' + lead.status() + '". This is the stop logic working.');
      return;
    }
    sendFollowUp_(ctx, lead, n);
    ui.alert('Follow-up ' + n + ' sent to ' + ctx.settings.testRecipient + ' in the same thread.');
  });
}

function menuResetTestSends() {
  const ui = SpreadsheetApp.getUi();
  withLock_(function () {
    const ctx = loadContext_();
    const rows = ctx.leads.rows.filter(function (l) { return l.isTest(); });
    if (!rows.length) { ui.alert('There are no test sends to reset.'); return; }
    const ok = ui.alert('Reset test sends',
      'Clear the sending columns on ' + rows.length + ' test row(s) so they can be sent for real later?\n\n' +
      'Approved will be unticked, so Isha approves them again before the live send.',
      ui.ButtonSet.OK_CANCEL);
    if (ok !== ui.Button.OK) return;
    rows.forEach(function (l) {
      ['Sent Date', 'Thread ID', 'Follow-up 1 Date', 'Follow-up 2 Date', 'Replied', 'Reply Date', 'Automation Note']
        .forEach(function (h) { l.set(h, ''); });
      l.set('Approved', false);
      l.set('Status', STATUS.NEW);
    });
    checkLeads_(ctx);
    ui.alert(rows.length + ' row(s) reset.');
  });
}

function menuPreview() {
  const ui = SpreadsheetApp.getUi();
  const ctx = loadContext_();
  const lead = selectedLead_(ctx);
  if (!lead) return;
  const tpl = ctx.templates[lead.code()];
  if (!tpl) { ui.alert('This row has no valid Template (A, B or C).'); return; }
  const problems = validateLead_(ctx, lead).filter(function (p) { return !/^Already emailed/.test(p); });
  const vals = buildVals_(ctx, lead, tpl);
  if (!vals.subject) vals.subject = fillTags_(tpl.subject1, vals, false);
  const fill = function (t, html) { return fillTags_(t, vals, html); };
  const s = ctx.settings;
  const page =
    '<div style="font-family:Arial,sans-serif;font-size:13px;">' +
    (problems.length ? '<div style="background:#fff4e5;border:1px solid #f5a623;padding:8px 10px;margin-bottom:10px;"><b>Not ready to send:</b><br>' +
      problems.map(escapeHtml_).join('<br>') + '</div>' : '') +
    '<div><b>To:</b> ' + escapeHtml_(s.testMode ? s.testRecipient + ' (test mode; lead: ' + lead.email() + ')' : lead.email()) + '</div>' +
    '<div><b>Subject:</b> ' + escapeHtml_((s.testMode ? s.testPrefix : '') + vals.subject) + '</div>' +
    '<iframe style="width:100%;height:440px;border:1px solid #ccc;margin:8px 0;" srcdoc="' +
    escapeHtml_(fill(tpl.html, true)) + '"></iframe>' +
    '<details><summary><b>Plain-text version</b></summary><pre style="white-space:pre-wrap;">' + escapeHtml_(fill(tpl.text, false)) + '</pre></details>' +
    '<details><summary><b>Follow-up 1 (day ' + s.fu1Days + ')</b></summary><pre style="white-space:pre-wrap;">' + escapeHtml_(fill(tpl.followup1, false)) + '</pre></details>' +
    '<details><summary><b>Follow-up 2 (day ' + s.fu2Days + ')</b></summary><pre style="white-space:pre-wrap;">' + escapeHtml_(fill(tpl.followup2, false)) + '</pre></details>' +
    '</div>';
  ui.showModalDialog(HtmlService.createHtmlOutput(page).setWidth(820).setHeight(700),
    'Preview – ' + (lead.id() || 'row ' + lead.row) + ' – Template ' + tpl.code);
}

function selectedLead_(ctx) {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  if (sheet.getName() !== TABS.LEADS) { ui.alert('Select a row in the Leads tab first.'); return null; }
  const lead = findLeadByRow_(ctx, sheet.getActiveRange().getRow());
  if (!lead || lead.isEmpty()) { ui.alert('Select a lead row (not the header or an empty row).'); return null; }
  return lead;
}

// ───────────────────────────── Setup ─────────────────────────────────

/** Creates or repairs all 5 tabs. Safe to run again: it never deletes data. */
function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // Leads
  const leadsExisted = !!ss.getSheetByName(TABS.LEADS) && ss.getSheetByName(TABS.LEADS).getLastRow() > 1;
  const leads = ensureSheet_(ss, TABS.LEADS, LEAD_HEADERS);
  const col = function (h) { return leads.getRange(1, 1, 1, leads.getLastColumn()).getValues()[0].indexOf(h) + 1; };
  const maxRows = Math.max(leads.getMaxRows(), 1000);
  if (leads.getMaxRows() < maxRows) leads.insertRowsAfter(leads.getMaxRows(), maxRows - leads.getMaxRows());
  const colRange = function (h) { return leads.getRange(2, col(h), maxRows - 1, 1); };
  const list = function (items) {
    return SpreadsheetApp.newDataValidation().requireValueInList(items, true).setAllowInvalid(false).build();
  };
  colRange('Status').setDataValidation(list(STATUS_LIST));
  colRange('Template').setDataValidation(list(['A', 'B', 'C']));
  colRange('Replied').setDataValidation(list(['Yes', 'No']));
  colRange('Outcome').setDataValidation(list(['Interested', 'Not interested', 'Booked call', 'Client']));
  colRange('Approved').setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  colRange('Date Added').setNumberFormat('yyyy-mm-dd');
  ['Sent Date', 'Follow-up 1 Date', 'Follow-up 2 Date', 'Reply Date'].forEach(function (h) {
    colRange(h).setNumberFormat('yyyy-mm-dd hh:mm');
  });
  ['Thread ID', 'Lead ID', 'Phone'].forEach(function (h) { colRange(h).setNumberFormat('@'); });
  leads.setFrozenRows(1);
  leads.setFrozenColumns(3);
  // Colour the columns the automation fills, so research knows not to type there.
  ['Lead ID', 'Subject Line', 'Subject Variant', 'Offer', 'Sender', 'Status', 'Sent Date', 'Thread ID',
    'Follow-up 1 Date', 'Follow-up 2 Date', 'Replied', 'Reply Date', 'Automation Note'].forEach(function (h) {
    leads.getRange(1, col(h)).setBackground('#dbe7ff');
  });
  leads.getRange(1, col('Approved')).setBackground('#d9f2d9');
  addStatusColours_(leads, col('Status'), maxRows);

  // Templates
  const templates = ensureSheet_(ss, TABS.TEMPLATES, TEMPLATE_HEADERS);
  if (templates.getLastRow() < 2) {
    const rows = DEFAULT_TEMPLATES.map(function (t) {
      return [t.code, t.name, t.offer, t.subject1, t.subject2, t.html, t.text, t.followup1, t.followup2];
    });
    templates.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
  templates.getRange(2, 1, Math.max(1, templates.getLastRow() - 1), TEMPLATE_HEADERS.length)
    .setWrap(false).setVerticalAlignment('top');
  templates.setColumnWidths(4, 2, 260);
  templates.setColumnWidths(6, 4, 220);
  templates.setFrozenRows(1);

  // Settings
  const settings = ensureSheet_(ss, TABS.SETTINGS, ['Setting', 'Value', 'Notes']);
  const existing = settings.getDataRange().getValues().map(function (r) { return String(r[0]).trim().toLowerCase(); });
  SETTINGS_DEF.forEach(function (d) {
    if (existing.indexOf(d[1].toLowerCase()) < 0) settings.appendRow([d[1], d[2], d[3]]);
  });
  const testRow = settings.getDataRange().getValues().map(function (r) { return String(r[0]).trim(); }).indexOf('Test mode') + 1;
  if (testRow > 0) settings.getRange(testRow, 2).setDataValidation(list(['ON', 'OFF']));
  settings.setColumnWidth(1, 300).setColumnWidth(2, 320).setColumnWidth(3, 520);
  settings.setFrozenRows(1);

  // Do Not Contact and Log
  ensureSheet_(ss, TABS.DNC, DNC_HEADERS).setFrozenRows(1);
  const log = ensureSheet_(ss, TABS.LOG, LOG_HEADERS);
  log.setFrozenRows(1);
  log.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm:ss');

  // Sample leads (only into an empty Leads tab)
  if (!leadsExisted) addSampleLeads_(leads);

  // Remove the default empty tab
  ['Sheet1', 'Sheet 1'].forEach(function (n) {
    const sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  ss.setActiveSheet(leads);

  const ctx = loadContext_();
  checkLeads_(ctx);
  SpreadsheetApp.getUi().alert('Sheet ready',
    'All 5 tabs are set up, with 3 draft templates and 3 sample leads.\n\n' +
    'Next:\n1. Fill in Settings (Company address, Google Chat webhook).\n' +
    '2. Select a sample lead and use Outreach > Preview email.\n' +
    '3. Tick Approved on Ready rows and use Outreach > Send test batch.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  const lastCol = sh.getLastColumn();
  const current = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
  const missing = headers.filter(function (h) { return current.indexOf(h) < 0; });
  if (missing.length) {
    const start = current.filter(String).length ? lastCol + 1 : 1;
    sh.getRange(1, start, 1, missing.length).setValues([missing]);
  }
  sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground(null);
  return sh;
}

function addStatusColours_(sheet, statusCol, maxRows) {
  const range = sheet.getRange(2, statusCol, maxRows - 1, 1);
  const rule = function (text, colour) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(text).setBackground(colour).setRanges([range]).build();
  };
  const keep = sheet.getConditionalFormatRules().filter(function (r) {
    return !r.getRanges().some(function (rg) { return rg.getColumn() === statusCol; });
  });
  sheet.setConditionalFormatRules(keep.concat([
    rule(STATUS.NEEDS_INFO, '#ffe0b2'),
    rule(STATUS.READY, '#e3f2fd'),
    rule(STATUS.REPLIED, '#c8e6c9'),
    rule(STATUS.INTERESTED, '#a5d6a7'),
    rule(STATUS.BOOKED, '#81c784'),
    rule(STATUS.BOUNCED, '#ffcdd2'),
    rule(STATUS.DNC, '#ef9a9a'),
    rule(STATUS.CLOSED, '#eeeeee'),
  ]));
}

function addSampleLeads_(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const today = new Date();
  const samples = [
    {
      'Date Added': today, 'Business Name': 'Lone Star Auto Care', 'First Name': 'Mike',
      'Email': 'mike@lonestarautocare.example.com', 'Phone': '(972) 555-0142', 'Website': 'lonestarautocare.example.com',
      'City': 'Garland, TX', 'Time Zone': 'America/Chicago', 'Niche': 'auto repair', 'Main Keyword': 'auto repair',
      'Google Rating': 4.8, 'Review Count': 312, 'Map Rank': 7,
      'Competitor 1': 'Northside Auto Works', 'Competitor 1 Rating': 4.3, 'Competitor 1 Reviews': 186,
      'Competitor 2': 'QuickFix Garage', 'Competitor 2 Rating': 4.5, 'Competitor 2 Reviews': 97,
      'Issue 1': 'Your Google profile lists no services, so Google can\'t match you to searches like "brake repair".',
      'Issue 2': 'Your homepage takes about 6 seconds to load on a phone, and most people leave before it does.',
      'Issues Found': 2, 'Template': 'A', 'Notes': 'SAMPLE – delete before going live',
    },
    {
      'Date Added': today, 'Business Name': 'Bright Peak Roofing', 'First Name': 'Sarah',
      'Email': 'sarah@brightpeakroofing.example.com', 'Phone': '(303) 555-0187', 'Website': 'https://www.brightpeakroofing.example.com/',
      'City': 'Denver, CO', 'Time Zone': 'Mountain', 'Niche': 'roofing', 'Main Keyword': 'roofer',
      'Google Rating': 4.9, 'Review Count': 214,
      'Issue 1': 'Your website has no page for "roof repair", the service people search for most.',
      'Issue 2': 'Your Google profile hasn\'t had a new photo or post in over a year.',
      'Issue 3': 'Your phone number isn\'t clickable on mobile, so calling takes extra steps.',
      'Issues Found': 3,
      'Personal Line': 'The before-and-after photos of your storm repairs are some of the clearest I\'ve seen from a roofer.',
      'Template': 'B', 'Notes': 'SAMPLE – delete before going live',
    },
    {
      'Date Added': today, 'Business Name': 'Sparkle & Shine Cleaning', 'First Name': 'there',
      'Email': 'hello@sparkleshine.example.com', 'Phone': '(813) 555-0110', 'Website': 'sparkleshine.example.com',
      'City': 'Tampa, FL', 'Time Zone': 'Eastern', 'Niche': 'cleaning', 'Main Keyword': 'house cleaning',
      'Google Rating': 4.7, 'Review Count': 58,
      'Personal Line': 'It\'s clear from your reviews that customers trust you with their homes, which is the hardest part of this business.',
      'Template': 'C', 'Notes': 'SAMPLE – delete before going live',
    },
  ];
  const rows = samples.map(function (o) {
    return headers.map(function (h) { return Object.prototype.hasOwnProperty.call(o, h) ? o[h] : (h === 'Approved' ? false : ''); });
  });
  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

// ───────────────────────────── Helpers ───────────────────────────────

function findTags_(text) {
  const re = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
  const seen = {}, out = [];
  let m;
  while ((m = re.exec(String(text || '')))) {
    const t = m[1].toLowerCase();
    if (!seen[t]) { seen[t] = true; out.push(t); }
  }
  return out;
}

function fillTags_(text, vals, html) {
  return String(text || '').replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, function (all, tag) {
    const k = tag.toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(vals, k)) return all;
    const v = String(vals[k] == null ? '' : vals[k]);
    return html ? escapeHtml_(v) : v;
  });
}

function escapeHtml_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function cleanDomain_(v) {
  return String(v || '').trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[\/?#\s]/)[0].replace(/\.$/, '');
}

function emailOf_(from) {
  const m = /<([^>]+)>/.exec(String(from || ''));
  return (m ? m[1] : String(from || '')).trim().toLowerCase();
}

function toDate_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (v === '' || v == null) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function fmt_(ctx, d) {
  return Utilities.formatDate(d, ctx.tz, 'yyyy-MM-dd HH:mm');
}

function byOldest_(a, b) {
  const da = a.date('Date Added'), db = b.date('Date Added');
  const ta = da ? da.getTime() : 0, tb = db ? db.getTime() : 0;
  return ta - tb || a.row - b.row;
}

function randomGapMs_(s) {
  return Math.round((s.gapMin + Math.random() * (s.gapMax - s.gapMin)) * 60 * 1000);
}

/** True if it's a sending day and inside the sending window in the lead's time zone. */
function inWindow_(ctx, lead, days, now) {
  const tz = normalizeTz_(lead.text('Time Zone'));
  if (!tz) return false;
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    .indexOf(Utilities.formatDate(now, tz, 'EEE')) + 1;      // 1 = Monday … 7 = Sunday
  const hour = Number(Utilities.formatDate(now, tz, 'H'));
  const s = ctx.settings;
  return days.indexOf(day) >= 0 && hour >= s.windowStart && hour < s.windowEnd;
}

/** "Tue, Wed, Thu", "Tuesday – Thursday", "Mon-Fri" → [2,3,4] (1 = Monday). */
function parseDays_(text) {
  const names = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const idx = function (t) { return names.indexOf(String(t).trim().toLowerCase().slice(0, 3)); };
  const out = [];
  String(text || '').toLowerCase().replace(/[–—]/g, '-').split(',').forEach(function (part) {
    const range = part.split(/\s*-\s*|\s+to\s+/);
    if (range.length === 2 && idx(range[0]) >= 0 && idx(range[1]) >= 0) {
      let i = idx(range[0]);
      const end = idx(range[1]);
      for (let k = 0; k < 7; k++) {
        if (out.indexOf(i + 1) < 0) out.push(i + 1);
        if (i === end) break;
        i = (i + 1) % 7;
      }
    } else if (idx(part) >= 0) {
      if (out.indexOf(idx(part) + 1) < 0) out.push(idx(part) + 1);
    }
  });
  return out;
}

/** "Central", "CST", "Eastern Time", "America/Chicago" → an IANA zone, or '' if unknown. */
function normalizeTz_(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  if (/^[A-Za-z_]+(\/[A-Za-z0-9_+\-]+)+$/.test(raw)) return raw;
  const k = raw.toLowerCase().replace(/\(.*?\)/g, '').replace(/time|standard|daylight|zone|us\b/g, '').replace(/[^a-z]/g, '');
  const map = {
    eastern: 'America/New_York', et: 'America/New_York', est: 'America/New_York', edt: 'America/New_York',
    central: 'America/Chicago', ct: 'America/Chicago', cst: 'America/Chicago', cdt: 'America/Chicago',
    mountain: 'America/Denver', mt: 'America/Denver', mst: 'America/Denver', mdt: 'America/Denver',
    arizona: 'America/Phoenix',
    pacific: 'America/Los_Angeles', pt: 'America/Los_Angeles', pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles',
    alaska: 'America/Anchorage', akst: 'America/Anchorage', akdt: 'America/Anchorage',
    hawaii: 'Pacific/Honolulu', hst: 'Pacific/Honolulu',
  };
  return map[k] || '';
}
