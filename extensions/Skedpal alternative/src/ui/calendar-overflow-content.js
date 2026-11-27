const overflowContents = new WeakMap();

export function registerCalendarOverflowContent(details, popover, buildEvents) {
  overflowContents.set(details, { popover, buildEvents });
}

export function handleCalendarOverflowToggle(event) {
  const details = event.target;
  const content = overflowContents.get(details);
  if (!content) {return;}
  const { popover, buildEvents } = content;
  popover.replaceChildren(...(details.open ? buildEvents() : []));
}
