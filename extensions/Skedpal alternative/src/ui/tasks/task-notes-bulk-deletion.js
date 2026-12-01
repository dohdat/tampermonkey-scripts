import {
  TASK_NOTES_BLOCK_CONTENT_SELECTOR,
  TASK_NOTES_EDITOR_BLOCK_SELECTOR,
  TASK_NOTES_LIST_CHILDREN_SELECTOR,
  TASK_NOTES_LIST_ROW_SELECTOR
} from "./task-notes-constants.js";

function readSelectedRows(container, markerSelector) {
  const rows = new Map();
  Array.from(container.children).forEach((row, index) => {
    if (!row.matches(TASK_NOTES_LIST_ROW_SELECTOR)) {return;}
    const selected = Boolean(row.querySelector(`:scope > ${markerSelector}`));
    const nested = row.querySelector(`:scope > ${TASK_NOTES_LIST_CHILDREN_SELECTOR}`);
    const children = nested && readSelectedRows(nested, markerSelector);
    if (selected || children?.size) {rows.set(index, { selected, children });}
  });
  return rows;
}

export function readNotesDeletionSelection(holder, markerSelector) {
  const selection = new Map();
  if (!holder.querySelector(`${markerSelector},.ce-block--selected`)) {return selection;}
  for (const block of holder.querySelectorAll(TASK_NOTES_EDITOR_BLOCK_SELECTOR)) {
    const content = block.querySelector(TASK_NOTES_BLOCK_CONTENT_SELECTOR);
    const rows = content?.matches(".cdx-list") ? readSelectedRows(content, markerSelector) : null;
    if (rows?.size) {selection.set(block.dataset.id, rows);}
    else if (block.classList.contains("ce-block--selected")) {selection.set(block.dataset.id, null);}
  }
  return selection;
}

function removeSelectedRows(items, rows) {
  if (!rows?.size) {return items;}
  return items.flatMap((item, index) => {
    const row = rows.get(index);
    if (!row) {return [item];}
    const children = removeSelectedRows(item.items ?? [], row.children);
    // Keep descendants that weren't selected, even when their parent was selected.
    return row.selected ? children : [{ ...item, items: children }];
  });
}

export function removeNotesDeletionSelection(data, selection) {
  const blocks = data.blocks.flatMap((block) => {
    if (!selection.has(block.id)) {return [block];}
    const rows = selection.get(block.id);
    if (!rows) {return [];}
    if (!Array.isArray(block.data?.items)) {return [block];}
    const items = removeSelectedRows(block.data.items, rows);
    return items.length ? [{ ...block, data: { ...block.data, items } }] : [];
  });
  return { ...data, blocks };
}
