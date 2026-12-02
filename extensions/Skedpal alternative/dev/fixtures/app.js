import { FIXTURE_RUN_PARAM, fixtureDatabaseName } from "../../src/data/fixture-scope.js";
import { getSettings } from "../../src/data/db.js";

const runId = new URLSearchParams(location.search).get(FIXTURE_RUN_PARAM);
const channel = new BroadcastChannel(fixtureDatabaseName(runId));

function refreshFixture() {
  location.reload();
}

function disposeFixtureChannel() {
  channel.removeEventListener("message", refreshFixture);
  channel.close();
  window.removeEventListener("pagehide", disposeFixtureChannel);
}

channel.addEventListener("message", refreshFixture);
window.addEventListener("pagehide", disposeFixtureChannel);
const { pageReady } = await import("../../src/ui/page.js");
await pageReady;

const settings = await getSettings();
const alerts = settings.devFixtureAlerts;
const { maybeShowRescheduleFallbackNotification } = await import("../../src/ui/tasks/reschedule-fallback-notice.js");
const taskIds = Array.isArray(alerts?.fallbackTaskIds) ? alerts.fallbackTaskIds : [];
if (Number.isInteger(alerts?.reminderCount) && alerts.reminderCount > 0) {
  const { state } = await import("../../src/ui/state/page-state.js");
  state.reminderBannerCount = alerts.reminderCount;
}
maybeShowRescheduleFallbackNotification({ fallbackTaskIds: taskIds, fallbackTaskCount: taskIds.length });
if (typeof alerts?.latest === "string" && alerts.latest) {
  const { showNotificationBanner } = await import("../../src/ui/notifications.js");
  showNotificationBanner(alerts.latest, { trackActivity: false });
}
