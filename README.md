# overwatch-dashboard
Organisation Planner

# Overwatch dashboard v12

- **Today:** a midnight-to-23:59 timeline with a live UK-time marker. Timed
  events are coloured markers; all-day events sit above the timeline. Hover,
  focus or tap a marker for the name and time. Use **Tomorrow →** to see
  tomorrow's timeline and event list.
- **Work, Home and Personal:** buttons open separate sections. Each section can
  hold projects. Tasks can belong to a project or sit directly in a section.
- **To do today:** shows today’s calendar events plus open tasks explicitly
  planned for today. Tasks use urgency and any current time block. A deadline alone
  doesn’t put a task on Today. Unfinished jobs stay in their section to replan.
- **Add task:** the standalone button opens a form. Check **To do today** to
  plan it for today, or leave it unchecked to save it in its section. Use
  **Plan for another day** to set a future date.
- **Daily planning:** in Work, Home or Personal, select jobs from the whole
  section or any of its projects, then choose **Add selected to Today**.
  The jobs remain in their projects, and only the selected ones are planned.
- **Sample events** are off by default. Turn them on in Settings if you want
  to try the timeline. After connecting a real calendar, change events in
  Google Calendar; the dashboard reads them. New events can be added from Calendar → Add event.
- **Task inbox:** near Add task on Today; review each suggestion with its context and source when available. Keep a job in its section without planning it, dismiss it with Undo, or submit explicitly selected
  suggestions to add them to Today. New tasks you enter and save yourself
  are deliberate additions. Tasks captured by chat should normally go to
  the inbox unless you explicitly say to skip review. Older unverified imports are separate in the inbox and never count as active tasks.
- **Archive:** the dashboard drops completed tasks from view after 30 calendar
  days. Underlying operation rows are retained privately in Google Sheets.
  There is no automatic permanent deletion or compaction in this version.
- **Calendar:** upcoming events from the last saved snapshot, in a separate utility view.

## Projects and completing tasks

Open a project and choose **Edit project** to set urgency (1–5). Project lists
sort by urgency, without changing urgency for the project's jobs. **Delete
project** removes the project from its section without deleting its jobs or
their history. Unfinished jobs remain in the section, and the project can be
restored from Archive.

Use the completion button on a task row to mark it done. **Undo** is available
immediately; Archive can reopen a completed task to its previous status. Tasks
that aren't in the To do list are grouped as **Blocked** (waiting on something),
**Delegated** (someone else owns the next step), or **Needs a check** (confirm
whether the task still belongs on the list). Suggestions retain their separate
selection and submission workflow.

## Weekly time blocks

Use **Settings → Edit time blocks**. Colours appear on the main timeline. Choose a weekday, add non-overlapping
Work, Home and Personal blocks, and save. Blocks repeat weekly in UK time and sync
through the same private spreadsheet. Today shows the active category; Tomorrow
shows its schedule without changing how today's jobs are sorted. Urgency 5 always
comes first; otherwise the current category leads, with urgency sorting each group.
Outside a block, regular urgency order applies.

## Delegation and recurring tasks

Choose **Delegated** in a task, then pick the person who owns the next step.
The list can be managed through **Edit names** or
**Settings → Delegation names**. Removing a name doesn’t remove it from
existing assignments. Recording delegation never messages anyone.

In **Add task** or **Edit task**, choose **Repeat**, select one or more
days, and set the start date. Every-other-week schedules use the calendar
week of that start date (Monday–Sunday). Repeat jobs surface on Today on
their due days. One tap completes just that occurrence; it goes into Archive
and the job returns on its next date. Missed occurrences don’t pile up.
Manage jobs between occurrences under **Settings → Recurring tasks**.

## Habits

Open **Habits** from Personal or the dashboard footer. Log minutes by
activity and date, then see your totals by UK week (Monday–Sunday). Gaming,
TV, Gym and Exercise are starting labels; choose **New activity** for your
own. You can browse previous weeks and edit or remove entries. Entries sync
privately and don't appear on your task list. Habit tracking is manual and
doesn't add goals or reminders.

## Shared list and autosave

Open the dashboard on each device and connect the same Google account and
private Sheet. An optional private setup link can prefill the connection
identifiers. The link grants no access; only authorised Google accounts
can read or write the Sheet. Keep the setup link out of public places.

Edits to existing tasks autosave. New tasks and suggestions still need an
intentional Add or Submit. Active devices check for changes every 20 seconds
and when brought back to the foreground. A failed write stays on that device
until it can sync. **Synced** means no local changes are waiting to upload.

## Phone shortcut

Open the dashboard in Chrome on Android and use **Add to home screen**.
An older shortcut might not replace its cached icon; remove just that shortcut
and add a new one from Chrome. The shortcut opens the same dashboard and
does not change Google sign-in or sync. Urgent alerts, if set up, are delivered
in the private ChatGPT conversation rather than from the browser shortcut.

## Preview and publish

Open `index.html` from the unzipped folder or serve it locally with
`python -m http.server 8000` and visit `http://localhost:8000`.
The fictional demo saves only on the current browser; it never mixes with
the shared list.

Put the dashboard HTML, JS, CSS, manifest, PNG icons and `.nojekyll`
in the root of a new GitHub repo. In **Settings → Pages**, choose **Deploy
from a branch**, choose your default branch and **/(root)**. If replacing
the original dashboard, replace the four app files together. The V1 demo
stays on your browser but is not imported. Existing TaskLog rows still read.

[GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

**Do not publish your workbook, task exports, calendar details or credentials.**
GitHub handles the site code. Google protects the real tasks and calendars.

## Set up a test before migrating

1. Start with a disposable **restricted** Google Sheet. Name its first tab
   `TaskLog` and set A1:D1 to:
   `operation_id | task_id | recorded_at | patch_json`.
2. Enable Google Sheets API and optionally Google Calendar API in a Cloud
   project you control. Set up the OAuth consent screen (for a personal project
   in testing, add your Google account as a test user). Create a **Web application**
   OAuth client. Authorise the site's origin only, for example
   `https://YOUR-USERNAME.github.io`, without a repo path. Add
   `http://localhost:8000` for local tests if wanted.
3. In dashboard **Settings**, enter the public OAuth client ID and the
   spreadsheet URL. No client secret is needed or should be shared. For
   calendar events tick the Calendar option then assign each desired calendar
   to Work, Home or Personal. The dashboard reads a calendar only after you
   choose its section. Keep the Sheet restricted.
4. Test add/complete both ways in the **exact** Overwatch conversation.
   In the chat create a test suggestion, refresh or wait for the dashboard to
   refresh (about 20 seconds while open), select and submit it, then complete it.
   Read the completed ID back from chat. Reverse the flow with a dashboard-created
   test task. Test this Dot separately if you want to dictate to it as well.
   Verify signed-out access and both an all-day and a timed calendar event.
5. After those tests, use the private migration workbook to create a native
   Google Sheet, or transfer the approved rows. Keep the original register
   intact until you've checked the migrated list. Do not upload either
   migration workbook to GitHub.

Google scopes: `https://www.googleapis.com/auth/spreadsheets`,
`https://www.googleapis.com/auth/calendar.calendarlist.readonly` and
`https://www.googleapis.com/auth/calendar.events.readonly`. The Sheets grant
is broader than one file, but the app only reads/writes the configured sheet.
Direct viewing remains read-only. Copying a new Overwatch event uses a separate optional permission. Refreshing an already connected tab restores its
short-lived Google session until expiry (at most about an hour). No refresh
token or full synced task list is stored. Once Google expires the connection,
the open dashboard keeps working from its last loaded copy; edits stay in this
browser's outbox until you reconnect. On a fresh tab without a valid session,
connect to load private tasks. Disconnect clears the tab session; Google
Account's third-party connections can revoke the grant. Use a trusted device.

[Google Identity client setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) ·
[Google Drive app for ChatGPT](https://help.openai.com/en/articles/10929079-google-drive-app-and-setup-in-chatgpt)

## Instructions for the two chats once access is verified

> Keep the scheduled Overwatch morning report independent. It should continue
> the existing Slack and Calendar briefing even when the task sheet is down
> or disconnected. Do not have the scheduled job read or write the task sheet.
>
> For on-demand task updates in this conversation, use [PRIVATE SHEET LINK],
> tab TaskLog, as the single shared list. For captured and extracted jobs,
> append suggestions only when I ask to send them for review. Never add
> every finding by default. Proposed jobs start as suggested; leave them out
> of Today's list until I select and submit them on the dashboard, or I
> explicitly approve adding the specific job directly. If I say a job is
> complete, find the existing task by ID/title and append a completion patch.
> Confirm each write only after seeing the new row. Ask if the task match or
> section is unclear. If this chat has no verified write access, say so;
> never claim it was saved or create a parallel list.

### TaskLog format

Rows: `operation_id`, `task_id`, `recorded_at` (UTC ISO timestamp),
`patch_json`. Use unique operation IDs, stable task IDs, and raw text cells.
Merge patches in row order by task ID. Ignore duplicate operation IDs; do not
sort, delete or overwrite earlier rows. Store only the fields that changed.

- Areas `work`, `home`, `personal`.
- Status `suggested`, `open`, `waiting`, `delegated`, `review`, `done` or
  `dismissed`. `review` is an old or uncertain record, not a fresh suggestion.
- `urgency`: integer 1–5. V1 `priority` falls back to 5 for top and 3 otherwise.
- `plan`, `due`, `doneOn`: UK dates as YYYY-MM-DD; empty string clears.
- `project`: stable project ID in same area, or empty for no project.
  A project is a separate row entity with `{"kind":"project","title":"Policies","area":"work"}`.
- Example captured suggestion: `{"title":"Review the lone worker policy","area":"work","status":"suggested","urgency":4}`.
- Example approval for Today: `{"status":"open","plan":"2026-12-05"}`.
- Example completion for existing ID: `{"status":"done","doneOn":"2026-12-05"}`.
  Replace the example date with the actual UK date.

Do not retire the older register or change the morning automation before verifying
the new list. Read-only access or creation of a new file is not a shared write.

### Add events from Overwatch

From **Calendar → Add event**, enter a title, day, area and either all-day or a time range. Times use Europe/London. In Live mode the event saves to the private TaskLog and appears in the calendar and the appropriate timeline; Demo stays in this browser.

To copy a saved event, choose **Copy to Google** on its row. The first time, enable the optional Google Calendar copy permission in Settings and reconnect, then choose **Copy to Google** again. Google Calendar API must be enabled for the OAuth client. Copy uses `calendar.events.owned` and creates a private event on the connected account’s primary calendar, without guests or invitations. Google and Overwatch are independent copies; the app does not edit or delete Google events. The original remains saved in Overwatch if the copy fails. No credentials or event details are published with the code.


## Purchases (v38)

The Purchases button replaces the Habits shortcut; historical habit data remains accessible in Settings. Purchases are synced through the same private append-only TaskLog. Work, Home and Personal have separate purchase projects, independent of task projects. Purchase records have `purchase:true` and a dismissed backing status, so older task clients and automations never schedule or count them; `purchaseBought` tracks purchase completion. A purchase project is a project with `purchaseFolder:true` and a dismissed backing status. `purchaseGroup` links a purchase to its independent project. Marking an item bought makes any linked blocked task ready to unblock. Add to Today converts the same record to an active task without duplicating it. Ordinary tasks may be moved back through the editor.
