import { themeColors } from "./theme.js";

export function buildTimeMapOptionLabel({
  className,
  id,
  checked,
  value,
  name,
  color,
  testIdPrefix,
  colorName = true,
  actionNode = null
}) {
  const label = document.createElement("label");
  label.htmlFor = id;
  label.className = className;
  label.setAttribute("data-test-skedpal", `${testIdPrefix}-option`);
  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = value;
  input.id = id;
  input.checked = checked;
  input.className = "h-4 w-4 rounded border-slate-600 bg-slate-900 text-lime-400";
  input.setAttribute("data-test-skedpal", `${testIdPrefix}-option-checkbox`);
  const swatch = document.createElement("span");
  swatch.className = "h-3 w-3 rounded-full border-slate-700";
  swatch.style.backgroundColor = color || themeColors.slate100;
  swatch.style.borderColor = color || themeColors.slate500;
  swatch.setAttribute("data-test-skedpal", `${testIdPrefix}-option-color`);
  const text = document.createElement("span");
  text.className = "min-w-0 truncate";
  text.textContent = name;
  if (colorName && color) {
    text.style.color = color;
  }
  text.setAttribute("data-test-skedpal", `${testIdPrefix}-option-label`);
  label.appendChild(input);
  label.appendChild(swatch);
  label.appendChild(text);
  if (actionNode) {
    label.appendChild(actionNode);
  }
  return label;
}

export function buildTimeMapOptionSection(title, sectionTestId, optionNodes) {
  const section = document.createElement("div");
  section.className = "flex w-full flex-col gap-1.5";
  section.setAttribute("data-test-skedpal", `${sectionTestId}-section`);
  const heading = document.createElement("div");
  heading.className = "px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500";
  heading.textContent = title;
  heading.setAttribute("data-test-skedpal", `${sectionTestId}-heading`);
  const list = document.createElement("div");
  list.className = "flex flex-wrap gap-1.5";
  list.setAttribute("data-test-skedpal", `${sectionTestId}-list`);
  optionNodes.forEach((node) => {
    list.appendChild(node);
  });
  section.appendChild(heading);
  section.appendChild(list);
  return section;
}
