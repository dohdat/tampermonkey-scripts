import { REPORT_SECTION_ICON_BY_ID, REPORT_SECTION_OPTIONS } from "./constants.js";
import { syncSectionNavButton } from "./section-nav-button.js";

function buildReportSectionButton(option, activeSectionId) {
  const isActive = option.id === activeSectionId;
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("data-test-skedpal", "report-section-button");
  button.setAttribute("data-report-section", option.id);
  button.dataset.reportSection = option.id;
  button.textContent = option.label;
  syncSectionNavButton(button, {
    isActive,
    iconSvg: REPORT_SECTION_ICON_BY_ID[option.id] || "",
    iconTestId: "report-section-nav-icon",
    labelTestId: "report-section-label"
  });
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
