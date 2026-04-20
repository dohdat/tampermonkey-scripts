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
