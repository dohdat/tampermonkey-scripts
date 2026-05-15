export function normalizeHolidayDates(holidayDates = []) {
  return (Array.isArray(holidayDates) ? holidayDates : [])
    .map((dateKey) => String(dateKey || "").trim())
    .filter((dateKey) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey));
}

export function buildHolidayDateToggleUpdate(settings = {}, dateKey = "") {
  const holidayDateSet = new Set(normalizeHolidayDates(settings.holidayDates));
  if (holidayDateSet.has(dateKey)) {
    holidayDateSet.delete(dateKey);
  } else {
    holidayDateSet.add(dateKey);
  }
  return {
    ...settings,
    holidayDates: [...holidayDateSet].sort()
  };
}

export async function persistHolidayDateToggle(dateKey, options = {}) {
  const {
    settings = {},
    saveSettingsFn,
    applySettingsFn,
    renderCalendarFn
  } = options;
  const nextSettings = buildHolidayDateToggleUpdate(settings, dateKey);
  await saveSettingsFn(nextSettings);
  applySettingsFn(nextSettings);
  renderCalendarFn();
}

export function handleHolidayToggleClick(event, options = {}) {
  const target = event?.target?.closest?.("[data-holiday-date]");
  const dateKey = target?.dataset?.holidayDate || "";
  if (!dateKey) {return false;}
  event.preventDefault?.();
  event.stopPropagation?.();
  persistHolidayDateToggle(dateKey, options).catch(options.onError);
  return true;
}
