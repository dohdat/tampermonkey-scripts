import { REPORT_SECTION_ICON_BY_ID, REPORT_SECTION_OPTIONS } from "./constants.js";

function buildReportSectionButton(option, activeSectionId) {
  const isActive = option.id === activeSectionId;
  const button = document.createElement("button");
  button.type = "button";
  button.className = isActive
    ? "inline-flex w-full items-center gap-2 rounded-xl border-lime-400/60 bg-lime-400/10 px-3 py-2 text-left text-sm text-lime-200"
    : "inline-flex w-full items-center gap-2 rounded-xl border-slate-800 bg-slate-950/40 px-3 py-2 text-left text-sm text-slate-300 hover:border-lime-400/60 hover:bg-slate-800 hover:text-slate-100";
  button.setAttribute("data-test-skedpal", "report-section-button");
  button.setAttribute("data-report-section", option.id);
  button.setAttribute("aria-pressed", isActive ? "true" : "false");
  button.dataset.reportSection = option.id;

  const icon = document.createElement("span");
  icon.className = "inline-flex shrink-0";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", "report-section-nav-icon");
  icon.innerHTML = REPORT_SECTION_ICON_BY_ID[option.id] || "";

  const label = document.createElement("span");
  label.className = "font-semibold";
  label.setAttribute("data-test-skedpal", "report-section-label");
  label.textContent = option.label;

  button.appendChild(icon);
  button.appendChild(label);
  return button;
}

function buildReportSectionNav(activeSectionId) {
  const nav = document.createElement("div");
  nav.className = "grid gap-2";
  nav.setAttribute("data-test-skedpal", "report-section-nav");
  REPORT_SECTION_OPTIONS.forEach((option) => {
    nav.appendChild(buildReportSectionButton(option, activeSectionId));
  });
  return nav;
}

export function buildReportSectionLayout(activeSectionId, sectionCard) {
  const wrap = document.createElement("div");
  wrap.className = "grid gap-3 pt-3 md:grid-cols-[160px_1fr] md:items-start";
  wrap.setAttribute("data-test-skedpal", "report-section-layout");

  const sidebar = document.createElement("div");
  sidebar.className = "rounded-2xl border-slate-800 bg-slate-900/50 p-2";
  sidebar.setAttribute("data-test-skedpal", "report-section-sidebar");
  sidebar.appendChild(buildReportSectionNav(activeSectionId));

  const content = document.createElement("div");
  content.className = "min-w-0";
  content.setAttribute("data-test-skedpal", "report-section-content");
  content.appendChild(sectionCard);

  wrap.appendChild(sidebar);
  wrap.appendChild(content);
  return wrap;
}
