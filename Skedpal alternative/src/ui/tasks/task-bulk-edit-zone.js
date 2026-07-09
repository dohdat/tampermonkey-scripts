import { normalizeTaskZones } from "../task-zones.js";

const BULK_EDIT_ZONE_NONE_VALUE = "__skedpal_no_zone";

function appendBulkEditZoneOption(select, value, label, testAttr) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  option.setAttribute("data-test-skedpal", testAttr);
  select.appendChild(option);
}

export function renderBulkEditZoneOptions(select, settings) {
  if (!select) {return;}
  select.innerHTML = "";
  appendBulkEditZoneOption(select, "", "Keep", "task-bulk-edit-zone-option-keep");
  appendBulkEditZoneOption(
    select,
    BULK_EDIT_ZONE_NONE_VALUE,
    "No zone",
    "task-bulk-edit-zone-option-none"
  );
  normalizeTaskZones(settings?.zones).forEach((zone) => {
    appendBulkEditZoneOption(select, zone.id, zone.name, "task-bulk-edit-zone-option");
  });
  select.value = "";
}

export function parseBulkEditZoneValue(value) {
  if (!value) {return undefined;}
  return value === BULK_EDIT_ZONE_NONE_VALUE ? "" : value;
}
