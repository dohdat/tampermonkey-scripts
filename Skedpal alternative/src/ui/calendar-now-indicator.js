export function buildNowIndicator(documentRef = document) {
  const indicator = documentRef.createElement("div");
  indicator.className = "calendar-now-indicator";
  indicator.setAttribute("data-test-skedpal", "calendar-now-indicator");
  const dot = documentRef.createElement("div");
  dot.className = "calendar-now-dot";
  dot.setAttribute("data-test-skedpal", "calendar-now-dot");
  const line = documentRef.createElement("div");
  line.className = "calendar-now-line";
  line.setAttribute("data-test-skedpal", "calendar-now-line");
  indicator.appendChild(dot);
  indicator.appendChild(line);
  return indicator;
}

export function positionNowIndicator(indicator, now, options = {}) {
  const {
    minutesPerHour,
    hourHeight
  } = options;
  const minutes =
    now.getHours() * minutesPerHour +
    now.getMinutes() +
    now.getSeconds() / minutesPerHour;
  const top = (minutes / minutesPerHour) * hourHeight;
  indicator.style.top = `${top}px`;
}

function buildNowTimeBadge(now, timeLabel, offset) {
  const badge = document.createElement("time");
  badge.className = "calendar-now-time";
  badge.setAttribute("data-test-skedpal", "calendar-now-time");
  badge.setAttribute("datetime", now.toISOString());
  badge.setAttribute("aria-label", `Current time ${timeLabel}`);
  badge.textContent = timeLabel;
  badge.style.setProperty("--calendar-now-offset", offset);
  return badge;
}

export function renderNowIndicator(grid, now, { dayKey, timeLabel, minutesPerHour, hourHeight }) {
  grid.querySelectorAll('[data-test-skedpal="calendar-now-indicator"]').forEach((node) => node.remove());
  const timeColumn = grid.querySelector('[data-test-skedpal="calendar-time-col"]');
  timeColumn?.querySelector('[data-test-skedpal="calendar-now-time"]')?.remove();
  if (!dayKey) {return;}
  const todayColumn = [...grid.querySelectorAll('[data-test-skedpal="calendar-day-col"]')]
    .find((column) => column.dataset.day === dayKey);
  if (!todayColumn) {return;}

  const indicator = buildNowIndicator();
  positionNowIndicator(indicator, now, { minutesPerHour, hourHeight });
  todayColumn.appendChild(indicator);
  if (timeColumn) {
    timeColumn.appendChild(buildNowTimeBadge(now, timeLabel, indicator.style.top));
  }
}
