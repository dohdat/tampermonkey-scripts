import {
  MS_PER_DAY, MS_PER_HOUR, STALE_ONE_OFF_TASK_DAYS_DEFAULT, TASK_DEADLINE_NOTIFICATION_SOURCE, TWO
} from "../../src/constants.js";

export function buildNotificationsFixture(now = Date.now()) {
  const recently = new Date(now - MS_PER_HOUR).toISOString();
  const yesterday = new Date(now - MS_PER_DAY).toISOString();
  const tomorrow = new Date(now + MS_PER_DAY).toISOString();
  const daily = { type: "custom", unit: "day", interval: 1 };
  const overdueDays = STALE_ONE_OFF_TASK_DAYS_DEFAULT + TWO;
  return {
    tasks: [
      {
        id: "fixture-reminder", title: "Water the balcony plants",
        reminders: [{ id: "fixture-reminder-1", remindAt: recently, message: "Check the soil in the herb pots." }]
      },
      {
        id: "fixture-due-soon", title: "Send the workshop agenda", deadline: tomorrow,
        reminders: [{ id: "fixture-deadline-1", source: TASK_DEADLINE_NOTIFICATION_SOURCE, remindAt: recently, deadline: tomorrow }]
      },
      { id: "fixture-overdue", title: "Submit the expense report", deadline: yesterday },
      {
        id: "fixture-occurrence", title: "Plan the weekly menu", repeat: daily,
        startFrom: yesterday, repeatAnchor: yesterday, lastScheduledRun: recently
      },
      { id: "fixture-missed", title: "Review the reading list", missedCount: 1 },
      {
        id: "fixture-backlog", title: "Sort the trip photos",
        createdAt: new Date(now - overdueDays * MS_PER_DAY).toISOString()
      },
      { id: "fixture-unscheduled", title: "Plan the customer interviews", lastScheduledRun: recently }
    ],
    settings: {
      scheduleIssueNotificationsEnabled: true,
      needsSchedulingNoticeCount: 1,
      needsSchedulingNoticeRunAt: recently,
      devFixtureAlerts: {
        latest: "The sample calendar sync finished.",
        fallbackTaskIds: ["fixture-unscheduled"]
      }
    }
  };
}

export function buildReminderSummaryFixture() {
  return { settings: { devFixtureAlerts: { reminderCount: TWO } } };
}
