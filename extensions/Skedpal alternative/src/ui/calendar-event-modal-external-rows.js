import { findVideoMeetingUrl, parseExternalEventTitle } from "./calendar-external-title.js";
import { state } from "./state/page-state.js";
import { extractTaskNotesPlainText } from "./tasks/task-notes.js";

function getComparableUrl(value) {
  try {
    const url = new URL(value);
    url.hash = "";
    return url.href;
  } catch {
    return value;
  }
}

function getProviderLinkTitle(value) {
  try {
    const { hostname, pathname, protocol } = new URL(value);
    if (protocol !== "https:" && protocol !== "http:") {return "";}
    if (hostname === "mail.google.com") {return "Open in Gmail";}
    if (hostname === "calendar.google.com" ||
        (["google.com", "www.google.com", "g.co"].includes(hostname) && /^\/calendar(?:\/|$)/.test(pathname))) {
      return "Open in Google Calendar";
    }
  } catch {
    return "";
  }
  return "";
}

function addLink(rows, label, value) {
  if (!value || rows.some((row) => getComparableUrl(row.value) === getComparableUrl(value))) {return;}
  const linkTitle = getProviderLinkTitle(value);
  rows.push({ label, value, linkTitle, hideLinkTooltip: Boolean(linkTitle), isLink: true });
}

function extractProviderLinks(description, links) {
  return description.replace(/https?:\/\/[^\s<>"']+/gi, (match) => {
    const withoutPunctuation = match.replace(/[.,;:!?)\]]+$/, "");
    const link = withoutPunctuation.replace(/&(?:amp|#38|#x26);/gi, "&");
    const title = getProviderLinkTitle(link);
    if (!title) {return match;}
    const isCalendarShortcut = /^https?:\/\/g\.co\/calendar\/?$/i.test(link);
    if (!isCalendarShortcut || !links.some((row) => row.linkTitle === title)) {
      addLink(links, "Link", link);
    }
    return match.slice(withoutPunctuation.length);
  }).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

function getContactName(contact) {
  return contact?.displayName || contact?.email || "";
}

function getEventPeopleRows(event) {
  const attendees = Array.isArray(event.attendees) ? event.attendees : [];
  const organizer = event.organizer || attendees.find((attendee) => attendee?.organizer);
  const organizerEmail = organizer?.email?.toLowerCase();
  const guests = attendees.filter((attendee) =>
    !attendee?.organizer && (!organizerEmail || attendee?.email?.toLowerCase() !== organizerEmail)
  ).map(getContactName).filter(Boolean).join(", ");
  return [
    { label: "Organizer", value: getContactName(organizer) },
    { label: "Guests", value: guests }
  ];
}

function getEventLinks(event) {
  const { embeddedUrl } = parseExternalEventTitle(event.title || "");
  const meetingLink = findVideoMeetingUrl(event.description || "", embeddedUrl);
  const calendarLink = typeof event.link === "string" ? event.link.trim() : "";
  const distinctLinks = meetingLink && calendarLink && getComparableUrl(meetingLink) !== getComparableUrl(calendarLink);
  const links = [];
  if (distinctLinks) {
    addLink(links, "Meeting", meetingLink);
    addLink(links, "Calendar Link", calendarLink);
  } else {
    addLink(links, "Link", meetingLink || calendarLink);
  }
  return links;
}

function getCalendarRow(event) {
  const calendar = state.googleCalendarListCache?.find((entry) => entry.id === event.calendarId);
  return {
    label: "Calendar",
    value: calendar?.summary || event.calendarId,
    swatchColor: calendar?.backgroundColor || event.colorHex || ""
  };
}

export function buildExternalDetailRows(event) {
  const links = getEventLinks(event);
  const description = extractProviderLinks(extractTaskNotesPlainText(event.description || ""), links);
  return [
    { label: "Location", value: event.location },
    ...getEventPeopleRows(event),
    ...links,
    { label: "Description", value: description, multiline: true },
    { label: "Availability", value: event.isBlocking === false ? "Free" : "Busy" },
    getCalendarRow(event)
  ].filter((row) => row.value);
}
