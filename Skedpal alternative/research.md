# Research: unscheduled-repeat notifications and group fallback

## Live reproduction

`Wash my shoes, slippers, and work bag` was read from the extension's
`personal-skedpal` IndexedDB database on 2026-11-05. It is a 30-minute,
completion-based 30-day repeat using the `Non-working hours` TimeMap. Its
next occurrence is 2026-11-08 and it has no scheduled instance.

The task belongs to the `Washing` same-day schedule group with three
completion-based six-day repeats and another 30-day repeat. The group window
is four days. A scheduler replay with `busy: []` left this task unscheduled;
the exact same replay scheduled it when only this task's group metadata was
removed. Therefore this is a group-plan constraint, not Google Calendar busy
time or a missing TimeMap rule.

## Scheduler data flow

```
runReschedule (background.js)
  -> scheduleTasks (core/scheduler.js)
    -> buildScheduleGroupSchedulingState (schedule-group-week-utils.js)
      -> buildNaturalScheduleGroupPlanKeyMap
      -> buildScheduleGroupPlanMap
      -> buildScheduleGroupPlacementFn
    -> runSchedulingLoop
  -> persistSchedule (stores scheduleStatus and lastScheduledRun)
```

- `src/background/background.js:336` calls `scheduleTasks`, then persists the
  returned `unscheduled` task IDs. This is the authoritative result of the
  scheduler run.
- `src/core/scheduler/schedule-group-week-utils.js:200-242` establishes group
  plan keys from the natural schedule and passes the group placement function
  into the normal scheduling loop.
- `src/core/scheduler/schedule-group-utils.js:172-198` builds a consecutive
  plan for each group. `placeScheduleGroupTaskWithPreference` at line 382
  currently returns a failed result when a candidate requires a group plan but
  no plan is available. That turns a grouping preference into a hard block.
- The required behavior is a soft constraint: attempt grouping within
  `scheduleGroupWindowDays`; if no common consecutive plan exists, pass each
  affected candidate to the standard single-block placement path.

## Notification data flow

```
handleReschedule (ui/tasks/tasks-actions.js)
  -> refresh persisted tasks
  -> getScheduleSummaryCounts
  -> maybeNotifyNeedsSchedulingTasks
  -> filterActionableNeedsSchedulingTasks
  -> settings-backed needs-scheduling notification
```

- `src/ui/tasks/tasks-actions.js:538-583` runs this flow only after a
  successful reschedule and supplies `counts.unscheduledTasks`.
- `src/ui/tasks/schedule-summary-notification.js:82-109` persists a stable
  task signature and run timestamp, allowing the notification badge and
  notification-center item to represent a scheduler run.
- `src/ui/tasks/needs-scheduling-notification-utils.js:152-169` currently
  rejects repeating tasks until `hasDueRepeatOccurrence` reports they are due.
  That hides an actual unscheduled result for a future flexible occurrence.
- `src/ui/tasks/tasks-render-helpers.js:383-404` separately derives a
  first-occurrence warning from calendar data. The current uncommitted v0.1.39
  change suppresses that warning for completion-based repeats; it must stay
  suppressed so a recurrence date is never misrepresented as a failed fixed
  date. The scheduler-result notification should replace it.

## Existing tests and constraints

- `test/scheduler.test.js:232-498` covers group dates, window behavior, and
  recurring group occurrences.
- `test/schedule-group-utils.test.js` directly verifies group placement
  behavior.
- `test/needs-scheduling-notification-utils.test.js` covers deferred subtasks,
  partial completion, future starts, and recurrence filtering.
- `test/tasks-actions.test.js` verifies notification state persistence after a
  reschedule.
- `test/tasks-render-helpers.test.js` and `test/report.test.js` cover
  first-occurrence UI warnings. The new behavior must preserve the completion
  repeat suppression introduced in the current worktree.

## Risks

1. Falling back too early could split a group that has a valid later group
   plan. Fallback must occur only after every date in the configured window has
   been tested and no plan is found.
2. Notifying on all repeats before any scheduler run would create noise. The
   notification filter must require `lastScheduledRun`, while retaining the
   existing partial-completion and deferred-subtask exclusions.
3. Existing group behavior for feasible plans must remain unchanged.

## Follow-up: completion-based batches

The original fallback change only made an impossible group schedulable. It did
not make completion-based repeat members form a batch. The root cause is in
`src/core/scheduler/schedule-group-week-utils.js:121-126`: any group with a
repeating candidate calls `assignRecurringPlanKeys`, which groups candidates
only when their natural placements are on the exact same date.

Completion-based daily repeats are different. `src/core/scheduler/occurrences.js:497-500`
creates one next eligible occurrence after the last completion; that date is
not a fixed appointment. When related members were last completed on different
days, their natural placements differ, `assignRecurringPlanKeys` gives them no
shared plan key, and the main loop schedules them independently.

Required policy:

```
fixed-date recurring group -> retain exact-date grouping
completion-based daily group -> use scheduleGroupWindowDays to find one
                                  consecutive shared placement
no shared placement -> independent fallback, preserving schedulability
```

This preserves the four-day window as a batch-search window for the Washing
tasks shown in the calendar, instead of treating each last-completed date as a
fixed schedule date.
