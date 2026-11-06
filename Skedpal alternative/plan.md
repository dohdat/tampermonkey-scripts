# Implementation Plan: scheduler-result notifications and soft group windows

## Approach

Keep the existing settings-backed "Needs a schedule" notification as the
single source for actual scheduler failures. It already runs after
`persistSchedule`, so it can report every task whose latest run actually left
it unscheduled. Keep completion-based recurrence warnings out of the
first-occurrence UI path because their next eligible date is not a deadline.

For schedule groups, retain the existing consecutive-plan search and group
ordering when a plan exists. Replace only the hard failure path with normal
single-block scheduling after the configured window has no valid group plan.

## Changes Required

### 1. Notify for every actual unscheduled scheduler result

**File:** `src/ui/tasks/needs-scheduling-notification-utils.js:152`

**Change:** Retain exclusions for partial completion and deferred sequential
subtasks. Require a completed scheduling attempt, then include unscheduled
repeats regardless of whether their next completion-based occurrence is due.

```js
if (!hasScheduleAttempt(task)) { return false; }
return true;
```

**Rationale:** `handleReschedule` passes only the persisted unscheduled set,
so this reports a real scheduler result rather than predicting a failure from
the recurrence date.

### 2. Preserve completion-repeat warning suppression

**File:** `src/ui/tasks/tasks-render-helpers.js:383`

**Change:** Retain the current worktree condition that suppresses the
first-occurrence warning for completion-based daily repeats.

**Rationale:** Their occurrence date is an eligible start date, not a fixed
deadline. The scheduler-result notification from change 1 is the actionable
replacement.

### 3. Fall back to independent scheduling after a failed group plan

**File:** `src/core/scheduler/schedule-group-utils.js:382-416`

**Change:** When a candidate requires a consecutive plan but the four-day
window yields no plan, call `placeScheduleGroupTaskInSingleBlock` with the
candidate's normal free slots instead of returning `buildFailedPlacementResult`.
Keep the existing preferred-date and dynamic-plan paths unchanged when a valid
plan exists.

**Rationale:** The configured window expresses a grouping opportunity, not a
reason to discard an otherwise schedulable task.

### 4. Regression tests

**Files:**

- `test/needs-scheduling-notification-utils.test.js`
- `test/tasks-actions.test.js`
- `test/scheduler.test.js` and/or `test/schedule-group-utils.test.js`
- Update only directly contradicted report/first-occurrence expectations.

**Cases:**

1. A completion-based future occurrence that a reschedule actually leaves
   unscheduled receives the generic "Needs a schedule" notification.
2. A task that has not yet been through a scheduling run does not notify.
3. A group with no common plan inside the configured window schedules its
   members independently.
4. A group with a valid consecutive plan remains grouped.
5. A completion-based repeat does not regain the misleading date-specific
   first-occurrence warning.

## Testing Strategy

1. Run focused notification and group tests during implementation.
2. Run `npm run test:coverage`.
3. Run `npm run reload:extension`.
4. Run `git diff --check`.
5. Use the dedicated Chromium debug profile to verify the live Washing task:
   it should receive a placement after reschedule; an intentionally
   unschedulable task should appear in the generic "Needs a schedule"
   notification.

## Rollback Plan

Revert the two focused source changes and their tests. This restores hard
same-day group enforcement and due-date-only repeat notifications without any
IndexedDB migration.

## Open Questions

None. The requested policy is explicit: every real unscheduled result should
notify, and group membership should fall back to independent placement after
the configured window fails.

## Todo

- [DONE] Update the scheduler-result notification filter.
- [DONE] Add notification regression coverage.
- [DONE] Convert failed group-plan handling to independent-placement fallback.
- [DONE] Add feasible and infeasible group regression coverage.
- [DONE] Run focused and full validation.
- [DONE] Reload and verify the versioned service worker loads in dedicated Chromium.

---

# Follow-up correction: recompute depleted completion batches

The group key for flexible completion-based repeats must use each candidate's
eligibility date (`startFrom`), not a provisional placement that can shift
when higher-priority work competes for the same TimeMap. When that original
group-plan day is consumed before the first member is placed, the scheduler
must still recompute the next shared consecutive block rather than returning
early because the stale preferred-day slots are empty.

## Todo

- [DONE] Key completion batches by their stable eligibility window.
- [DONE] Recompute the group plan when its original day has been consumed.
- [DONE] Add contention coverage proving flexible members remain consecutive.
- [DONE] Version the placement-module import with the extension release so the
  live scheduler cannot retain its prior placement logic.

---

# Follow-up Plan: batch flexible completion-based repeats

## Approach

Keep exact-date grouping for fixed-date repeats. For groups whose candidates
are completion-based daily repeats, use the existing window-key algorithm
instead of the exact-date recurring-key algorithm. The existing consecutive
group-plan search then selects the next available shared block; if it cannot,
the already-implemented independent fallback applies.

## Changes Required

### 1. Categorize completion-based candidates

**File:** `src/core/scheduler/schedule-group-week-utils.js:57-126`

Add a narrow completion-based-repeat predicate (`unit === "day"` and
`dayMode === "completion"`). Route an all-completion-based group through
`assignWindowPlanKeys(entries, groupId, windowDays, ...)`; retain
`assignRecurringPlanKeys` for every other recurring group.

### 2. Scheduler regression coverage

**File:** `test/scheduler.test.js`

Add a group whose completion-based members have different last-completed
dates, are both eligible, and have a later consecutive free block inside four
days. Assert both land on that shared block. Retain the existing tests proving
fixed-date recurring groups keep exact-date occurrence pairing and impossible
groups fall back independently.

## Testing Strategy

1. Run focused scheduler tests.
2. Run `npm run test:coverage`.
3. Reload the unpacked extension.
4. Run `git diff --check`.

## Todo

- [DONE] Route all-completion-based groups through the configured group window.
- [DONE] Add mixed-date completion-repeat batch coverage.
- [DONE] Verify fixed-date recurring groups retain exact-date behavior.
- [DONE] Run focused and full validation, then reload the extension.
