import { plusIconSvg } from "../constants.js";
import { buildIconButton } from "../icon-button.js";
import { themeColors } from "../theme.js";

export function buildSectionSubsectionInput(sectionId) {
  const subsectionInputWrap = document.createElement("div");
  subsectionInputWrap.className = "flex flex-col gap-2 md:flex-row md:items-center";
  subsectionInputWrap.style.display = "none";
  subsectionInputWrap.dataset.subsectionForm = sectionId;
  subsectionInputWrap.setAttribute("data-test-skedpal", "section-subsection-input-wrap");

  const input = document.createElement("input");
  input.dataset.subsectionInput = sectionId;
  input.placeholder = "Add subsection";
  input.className =
    "w-full rounded-lg border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-lime-400 focus:outline-none";
  input.setAttribute("data-test-skedpal", "section-subsection-input");

  const submitBtn = buildIconButton({
    label: "Add subsection",
    iconSvg: plusIconSvg,
    className: "title-icon-btn shrink-0",
    dataset: { addSubsection: sectionId },
    testId: "section-subsection-submit",
    iconTestId: "section-subsection-submit-icon",
    labelTestId: "section-subsection-submit-label"
  });
  submitBtn.style.borderColor = themeColors.lime400;
  submitBtn.style.color = themeColors.lime400;

  subsectionInputWrap.appendChild(input);
  subsectionInputWrap.appendChild(submitBtn);
  return subsectionInputWrap;
}
