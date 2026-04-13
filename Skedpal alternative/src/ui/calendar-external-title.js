const URL_PATTERN = /https?:\/\/\S+/i;
const UID_PATTERN = /#?UID:[^\s]+/;

export function parseExternalEventTitle(title) {
  const titleText = typeof title === "string" ? title : "";
  const cleanedTitle = titleText.replace(UID_PATTERN, "").trim();
  const urlMatch = cleanedTitle.match(URL_PATTERN);
  const embeddedUrl = urlMatch ? urlMatch[0] : "";
  const displayTitle = embeddedUrl
    ? cleanedTitle.replace(URL_PATTERN, "").trim()
    : cleanedTitle;
  return {
    displayTitle,
    embeddedUrl
  };
}
