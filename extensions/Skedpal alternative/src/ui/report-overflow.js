const overflowBuilders = new WeakMap();

export function setReportOverflowExpanded(list, expanded) {
  list.classList.toggle("hidden", !expanded);
  const build = overflowBuilders.get(list);
  if (!build) {return;}
  list.replaceChildren();
  if (expanded) {build(list);}
}

export function registerReportOverflow(list, build, expanded = false) {
  overflowBuilders.set(list, build);
  setReportOverflowExpanded(list, expanded);
}
