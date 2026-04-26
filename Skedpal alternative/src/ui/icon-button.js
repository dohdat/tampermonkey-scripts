import {
  ICON_BUTTON_BASE_CLASS,
  ICON_BUTTON_PRESET_BY_NAME,
  ICON_BUTTON_VARIANT_CLASS_BY_NAME,
  ICON_BUTTON_VARIANT_DEFAULT
} from "./constants.js";

function resolveIconButtonClassName(className, variant) {
  const baseClassName = className || ICON_BUTTON_BASE_CLASS;
  const variantClassName = ICON_BUTTON_VARIANT_CLASS_BY_NAME[variant] || "";
  const baseClassNames = baseClassName.split(/\s+/);
  if (!variantClassName || baseClassNames.includes(variantClassName)) {
    return baseClassName;
  }
  return `${baseClassName} ${variantClassName}`;
}

function resolveIconButtonPreset({ iconSvg, preset, variant }) {
  const presetConfig = ICON_BUTTON_PRESET_BY_NAME[preset] || {};
  return {
    iconSvg: iconSvg || presetConfig.iconSvg || "",
    variant: variant || presetConfig.variant || ICON_BUTTON_VARIANT_DEFAULT
  };
}

function applyIconButtonAttributes(button, { label, testId, color, dataset }) {
  if (label) {
    button.setAttribute("data-skedpal-tooltip", label);
  }
  button.setAttribute("aria-label", label || "");
  if (testId) {
    button.setAttribute("data-test-skedpal", testId);
  }
  if (color && button.style) {
    button.style.borderColor = color;
    button.style.color = color;
  }
  Object.entries(dataset).forEach(([key, value]) => {
    if (value === undefined || value === null) {return;}
    button.dataset[key] = String(value);
  });
}

function buildIconSpan(iconSvg, iconTestId) {
  const icon = document.createElement("span");
  icon.className = "pointer-events-none";
  icon.innerHTML = iconSvg;
  if (iconTestId) {
    icon.setAttribute("data-test-skedpal", iconTestId);
  }
  return icon;
}

function buildSrOnlyLabel(label, labelTestId) {
  const srOnlyLabel = document.createElement("span");
  srOnlyLabel.className = "sr-only";
  srOnlyLabel.textContent = label || "";
  if (labelTestId) {
    srOnlyLabel.setAttribute("data-test-skedpal", labelTestId);
  }
  return srOnlyLabel;
}

export function buildIconButton({
  label,
  iconSvg = "",
  className = "",
  dataset = {},
  testId = "",
  iconTestId = "",
  labelTestId = "",
  type = "button",
  color = "",
  preset = "",
  variant = ""
}) {
  const resolved = resolveIconButtonPreset({ iconSvg, preset, variant });
  const button = document.createElement("button");
  button.type = type;
  button.className = resolveIconButtonClassName(className, resolved.variant);
  applyIconButtonAttributes(button, { label, testId, color, dataset });
  button.appendChild(buildIconSpan(resolved.iconSvg, iconTestId));
  button.appendChild(buildSrOnlyLabel(label, labelTestId));
  return button;
}
