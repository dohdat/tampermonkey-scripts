import { FIFTY_NINE, TWELVE, TWO } from "./constants.js";

const READABLE_DATE_TIME_REGEX = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)$/i;

function isValidReadableTime(hourValue, minute) {
  return hourValue >= 1 && hourValue <= TWELVE && minute >= 0 && minute <= FIFTY_NINE;
}

function isSameReadableDate(date, year, month, day) {
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function parseReadableDateTimeInput(value) {
  const match = String(value || "").trim().match(READABLE_DATE_TIME_REGEX);
  if (!match) {return null;}
  const [, yearText, monthText, dayText, hourText, minuteText, meridiemText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hourValue = Number(hourText);
  const minute = Number(minuteText);
  if (!isValidReadableTime(hourValue, minute)) {return null;}
  const hour = (hourValue % TWELVE) + (meridiemText.toUpperCase() === "PM" ? TWELVE : 0);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  return !Number.isNaN(date.getTime()) && isSameReadableDate(date, year, month, day) ? date : null;
}

export function parseLocalDateOnlyInput(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {return null;}
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  return !Number.isNaN(date.getTime()) && isSameReadableDate(date, year, month, day) ? date : null;
}

export function formatReadableDateTimeInput(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {return "";}
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(TWO, "0");
  const day = `${date.getDate()}`.padStart(TWO, "0");
  const displayHour = date.getHours() % TWELVE || TWELVE;
  const minute = `${date.getMinutes()}`.padStart(TWO, "0");
  const meridiem = date.getHours() >= TWELVE ? "PM" : "AM";
  return `${year}-${month}-${day} ${displayHour}:${minute} ${meridiem}`;
}
