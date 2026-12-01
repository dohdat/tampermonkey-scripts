import { MS_PER_DAY } from "../constants.js";
import { BACKUP_AUTO_INTERVAL_DAYS } from "./constants.js";

export function parseBackupIntervalDays(value) {
  const days = Number(typeof value === "number" || typeof value === "string" ? value : 0);
  return Number.isInteger(days) && days >= 1 && Number.isSafeInteger(Date.now() + days * MS_PER_DAY)
    ? days
    : null;
}

export function resolveBackupIntervalDays(settings) {
  return parseBackupIntervalDays(settings?.backupIntervalDays) ?? BACKUP_AUTO_INTERVAL_DAYS;
}
