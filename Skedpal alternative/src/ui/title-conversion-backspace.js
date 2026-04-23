import { getTitleConversionRanges } from "./title-date-utils.js";

export function resolveTrailingTitleConversionLiteral(rawTitle, options = {}) {
  const title = typeof rawTitle === "string" ? rawTitle : "";
  if (!title) {
    return { found: false, literal: "" };
  }
  const trimmedEnd = title.trimEnd().length;
  if (!trimmedEnd) {
    return { found: false, literal: "" };
  }
  const ranges = getTitleConversionRanges(title, options);
  if (!ranges.length) {
    return { found: false, literal: "" };
  }
  const lastRange = ranges[ranges.length - 1];
  if (lastRange.end < trimmedEnd) {
    return { found: false, literal: "" };
  }
  return {
    found: true,
    literal: title.slice(lastRange.start, lastRange.end)
  };
}
