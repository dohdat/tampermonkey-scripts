export function buildReportScheduleTime(testId, value, emptyLabel) {
  const date = new Date(value || "");
  const hasTime = Number.isFinite(date.getTime());
  const time = document.createElement(hasTime ? "time" : "span");
  time.className = "report-schedule-time";
  time.setAttribute("data-test-skedpal", testId);
  if (hasTime) {time.setAttribute("datetime", date.toISOString());}
  time.textContent = hasTime
    ? date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : emptyLabel;
  return time;
}

export function buildReportSchedulePriority(testId, priorityRgbVar) {
  const dot = document.createElement("span");
  dot.className = "report-schedule-priority";
  dot.setAttribute("data-test-skedpal", testId);
  dot.setAttribute("aria-hidden", "true");
  dot.style.backgroundColor = `rgba(var(${priorityRgbVar}), .78)`;
  return dot;
}
