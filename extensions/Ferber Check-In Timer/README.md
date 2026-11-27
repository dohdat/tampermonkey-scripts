# Ferber Check-In Timer

A small, offline Chrome extension for pacing graduated check-ins. It starts with the representative schedule in the supplied chart, lets you adjust each interval for a given night, and remembers an active timer if its window closes.

## Install locally

1. Open `chrome://extensions` in Chrome or Chromium.
2. Turn on **Developer mode**.
3. Select **Load unpacked** and choose this `Ferber Check-In Timer` folder.
4. Pin **Ferber Check-In Timer**, then select it to open a timer window. The window stays open when you switch apps or tabs; use the green **Done** button to log the elapsed wait, stop the timer, and close the window.

The extension shows the active countdown in its toolbar icon (with a gray badge when paused and **GO!** when it is time to check in), sends a desktop notification when an interval is complete, and keeps a local daily check-in history. The seven-day chart makes the check-in pattern visible at a glance; daily rows show the number of logged check-ins and total logged waiting time. Each night can keep its own adjusted intervals, including while a timer is active: changing the active interval retains elapsed time, and changing a later interval takes effect when that interval starts. **Skip this check** immediately begins the next interval.

The included schedule is a flexible starting point, not medical advice or a required program. Use the pace that feels appropriate for your family, and seek pediatric guidance when needed.
