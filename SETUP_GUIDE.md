# SIS Marketing Cold Email Automation: setup guide

Built with Google Sheets and Google Apps Script. It's free and sends through the bd@ Google Workspace inbox.

## What's in the package

| File | What it is |
|---|---|
| `Code.gs` | The automation |
| `Templates.gs` | The 3 draft email templates. Setup copies them into the Templates tab. |
| `appsscript.json` | Project settings: time zone and the Gmail API service |
| `Template_A/B/C_*.html` | The same 3 templates as separate files, so they can be reviewed or replaced |

---

## 1. Install (about 15 minutes)

Do every step **while signed in as bd@systematicitsolutions.com**. The emails go out from whichever account installs the script.

1. In Google Drive, create a new Google Sheet named **SIS – Marketing Outreach**.
2. Open **Extensions → Apps Script**.
3. Open **Project Settings** (the gear icon) and turn on **Show "appsscript.json" manifest file in editor**.
4. In the editor:
   - Replace everything in `Code.gs` with the contents of **Code.gs**.
   - Click **+ → Script**, name it `Templates`, and paste in **Templates.gs**.
   - Open `appsscript.json` and replace its contents with **appsscript.json**. This turns on the Gmail API service.
5. Click **Save**. Then pick **setupSheet** from the function dropdown and click **Run**. Google asks for permission: click **Review permissions**, choose bd@, then **Allow**.
6. Go back to the sheet and reload it. An **Outreach** menu appears.

Setup creates the 5 tabs (Leads, Templates, Settings, Do Not Contact, Log) with dropdowns, checkboxes, the default settings, the 3 draft templates and **3 sample leads**.

## 2. Fill in the Settings tab

| Setting | What to do |
|---|---|
| Company address (footer) | **Required before going live.** The postal address shown in every footer. |
| Google Chat webhook URL | In the Chat space: **Apps & integrations → Webhooks → Add**, then paste the URL here. If left blank, alerts are emailed to Isha instead. |
| Portfolio link | Check that it's the right page for "See our work". |
| Everything else | Already set to the values in the brief. |

## 3. Test (Test mode = ON)

1. Select a sample lead and use **Outreach → Preview email for selected row**. It shows the email, the plain-text version and both follow-ups.
2. Tick **Approved** on up to 5 rows whose Status is Ready.
3. Use **Outreach → Send test batch (up to 5)**. Every email goes to Isha only, with "[TEST]" at the start of the subject.
4. Isha checks the emails on desktop and on mobile.
5. To test follow-ups: select a sent row and use **Outreach → Send next follow-up now**. It arrives in the same thread.
6. To test the stop logic: Isha replies to a test email, then you use **Outreach → Check replies and bounces now**. The row changes to Replied (or Do Not Contact if the reply says "stop"), and the next follow-up is blocked.
7. Delete the sample rows when you're finished.

## 4. Go live

1. Check that **SPF, DKIM and DMARC** are set up for systematicitsolutions.com (DNS in Hostinger, DKIM turned on in the Google Workspace admin).
2. Use **Outreach → Reset test sends**. This clears the test rows and unticks Approved.
3. Set **Test mode = OFF** in Settings.
4. Use **Outreach → Install triggers (start automation)**, signed in as bd@.

The script won't send live emails if the company address is empty or if test rows are still in the sheet.

---

## How it works day to day

**Research team:** fills one row per lead in the **Leads** tab, including the Template column (A, B or C). Leave the blue header columns empty; the automation fills them.

**Every hour**, the automation checks each row:
- If anything is missing, wrong, a duplicate or on Do Not Contact, it sets **Needs Info** and writes the reason in **Automation Note**.
- If the row is complete, it sets **Ready**. It also fills in the Subject Line (alternating 50/50 between the two subject options, with the choice recorded in Subject Variant), the Offer and the Sender.

**Isha:** ticks **Approved** on Ready rows. Only approved rows are sent.

**Every minute**, the automation sends at most **one** email:
1. A follow-up that is due goes first. It checks the thread for a reply right before sending.
2. Otherwise it sends the oldest approved lead, but only on a sending day, between 8 and 11 AM in **the lead's time zone**, and while the daily limit hasn't been reached.
3. After each email it waits a random 2–4 minutes.

**Follow-ups:** follow-up 1 goes out on day 3 and follow-up 2 on day 7, as plain-text replies in the same Gmail thread. Three days after follow-up 2 with no reply, the row becomes **Closed – No Reply**.

**Every hour** it also checks Gmail:
- **Reply:** sets Replied and stops follow-ups, and sends Isha a Chat alert with a link to the email.
- **Reply containing "stop", "unsubscribe" etc.:** sets Do Not Contact and adds the address to the Do Not Contact tab.
- **Bounce:** sets Bounced and adds the address to the Do Not Contact tab.
- **Out-of-office auto-reply:** ignored, so the follow-ups continue.
- Replies sent as a **new email**, for example from the button in the email, are matched by the sender's address.
- Replies from your own team (such as info@ on CC) are ignored.

**Daily summary** at 5 PM in Google Chat: emails sent, replies, stop requests, bounces, errors and remaining leads.

Every action is recorded in the **Log** tab.

## Time zone values that work

`America/New_York`, `America/Chicago`, `America/Denver`, `America/Phoenix`, `America/Los_Angeles`, or simply Eastern, Central, Mountain, Pacific, Arizona, Alaska, Hawaii (EST, CST and similar also work).

## Changing things later

- **Templates:** edit them in the Templates tab. Merge tags must match the brief exactly, e.g. `{{first_name}}`. A row whose template uses a field that's empty is never sent.
- **Daily limit:** raise it by about 10 per week. The script will not go above 50.
- **Pause everything:** **Outreach → Remove triggers**.

## Assumptions to confirm with Isha

- **Follow-up days:** follow-ups may go out Monday to Friday, while first emails stay Tuesday to Thursday. If follow-ups were limited to Tuesday to Thursday too, a day-3 follow-up would often slip by most of a week. You can change this in Settings under **Follow-up sending days**.
- **Daily limit:** it counts first emails only. Follow-ups go out on top of it.
- **Templates:** they are drafts written from the brief. Swap in the approved HTML when you get it by pasting it into the Templates tab.
- **Button:** "Yes, send me…" opens a pre-filled reply email to bd@, so the links stay at 2 (button + portfolio) and there are no tracking links.

## Troubleshooting

| Problem | Fix |
|---|---|
| "The script is running as …" | The triggers were installed from the wrong account. Sign in as bd@ and use **Install triggers** again. |
| A row stays at Needs Info | Read the Automation Note. It names the missing or wrong field. |
| "Follow-up failed" in a note | Fix the cause shown in the Log, then clear the note to retry. |
| Nothing is sending | Check Approved, Status = Ready, the sending days and hours in the lead's time zone, the daily limit, and the Log tab for errors. |
