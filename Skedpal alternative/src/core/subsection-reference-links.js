export function getSubsectionReferenceLinks(value) {
  return String(value || "")
    .split(/[,\r\n]+/)
    .map((link) => link.trim())
    .filter(Boolean);
}
