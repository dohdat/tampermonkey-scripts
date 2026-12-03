## Personal SkedPal-Style Scheduler (Chrome MV3)

Manual, deterministic task scheduler that mirrors SkedPal rules and writes to Google Calendar only when you click **Reschedule Now**.

### Features
- Tasks stay flexible until scheduled; carry duration (15m increments), deadline, priority, allowed TimeMaps.
- TimeMaps define per-day availability blocks (each day can have its own start/end); scheduler only places tasks within these blocks.
- Scheduler horizon defaults to 14 days; tasks that cannot start within the horizon are ignored, while active tasks can still be placed inside the horizon even if their deadline is later.
- Runs on demand: deletes previously scheduled task events, pulls FreeBusy, and fills the earliest valid free blocks (deadline asc, priority desc).
- IndexedDB persistence (tasks, timemaps, settings); dark-mode UI with Tasks, TimeMaps, Schedule pages.
- Tailwind styling compiled locally to `styles/tailwind.css` (no CDN at runtime).

### Setup
1) In `manifest.json`, replace `REPLACE_WITH_OAUTH_CLIENT_ID.apps.googleusercontent.com` with a real OAuth client ID configured for Chrome extensions.
   - OAuth scopes required:
     - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
     - `https://www.googleapis.com/auth/calendar.events`
     - `https://www.googleapis.com/auth/calendar.freebusy`
   - Add `https://www.googleapis.com/*` to allowed origins when creating the client.
2) Enable the Google Calendar API for the project owning the client ID.
3) Load the extension unpacked in Chrome:
   - Run `npm run sync:runtime` from `extensions/Skedpal alternative`.
   - Open `chrome://extensions`, enable Developer Mode, and select `extensions/Skedpal alternative/out` with **Load unpacked**.
4) If you change UI markup, rebuild Tailwind with all partials included:
   - `npm run build:css`

### Usage
- Click the extension icon to open the scheduling UI (options page) in a tab, or open it via the extension’s Options.
- **TimeMaps tab:** Create availability windows (days + start/end). These constrain all scheduling.
- **Tasks tab:** Add tasks with duration (15m multiples), priority, deadline, and allowed TimeMaps.
- **Schedule tab:** Adjust horizon if needed, then click **Reschedule Now**.
  - Flow: delete prior `source=personal-skedpal` events -> call FreeBusy -> schedule -> create events with `extendedProperties.private.source = personal-skedpal`.
- Tasks that stay outside the horizon are marked ignored; active tasks with later deadlines can still be scheduled into the current horizon, and tasks that cannot fit remain unscheduled.

### Developer fixture commands

Run these from the extension directory with SkedPal's `out` loaded as an
unpacked extension in your regular Chrome profile. `connect` opens the **SkedPal
Fixture Bridge** tab once. Keep it open while using fixtures. Subsequent
commands open tabs in the background, and `--open` leaves a **Mock data** tab
available to select manually. Each run has a separate IndexedDB database.
Calendar sync and browser reminders are disabled in fixture tabs.

```powershell
npm run dev:fixtures -- connect
npm run dev:fixtures -- create --title "Review the test plan" --run demo --open
npm run dev:fixtures -- list --run demo
npm run dev:fixtures -- update TASK_ID --file changes.json --run demo
npm run dev:fixtures -- delete TASK_ID --run demo
npm run dev:fixtures -- clear --run demo
npm run dev:fixtures -- seed notifications --run alerts-example --open
npm run dev:fixtures -- seed reminder-summary --open
```

Run `connect` again if you close the bridge tab or reload the extension.

`create` and `seed` generate a run ID if omitted. `create --file` accepts a task
object. `seed --file` accepts an object with `tasks`, `timeMaps`, and `settings`.
Use the returned IDs to update or delete tasks. Deleting a task also deletes
its subtasks and attachments in that run. `open --run demo --view tasks` reopens
an existing run.

### Notes
- No background automation; scheduling only happens on button press.
- No task splitting; no DOM scraping; uses IndexedDB (not localStorage).
- The UI shows scheduled vs. unscheduled counts and the last run timestamp. Default theme is dark with no toggle.

### Quick validation
- Create two TimeMaps (e.g., Deep Work weekdays 09:00–12:00, Admin weekdays 13:00–17:00).
- Add tasks with 15–60 minute durations, deadlines within 14 days, and assign TimeMaps.
- Click **Reschedule Now**; confirm Calendar events appear inside the allowed TimeMaps and the Schedule summary updates counts.
