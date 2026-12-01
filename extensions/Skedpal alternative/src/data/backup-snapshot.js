import { MS_PER_DAY } from "../constants.js";
import { resolveBackupIntervalDays } from "../core/backup-schedule.js";
import { BACKUP_SNAPSHOT_STORES } from "../core/constants.js";
import { DEFAULT_SETTINGS, openTransaction } from "./db.js";

function readSnapshot(tx, settings, now, onSnapshot) {
  const requests = Object.entries(BACKUP_SNAPSHOT_STORES).map(([key, store]) =>
    [key, tx.objectStore(store).getAll()]
  );
  // Requests finish in order. The final callback can still write to this transaction.
  const [, lastRequest] = requests[requests.length - 1];
  lastRequest.onsuccess = () => {
    const records = Object.fromEntries(requests.map(([key, request]) => [key, request.result]));
    onSnapshot({ createdAt: new Date(now).toISOString(), settings, ...records });
  };
}

export async function captureBackupSnapshot({ save = false, automatic = false, now = Date.now() } = {}) {
  const write = save || automatic;
  const stores = ["settings", ...Object.values(BACKUP_SNAPSHOT_STORES)];
  if (write) {stores.push("backups");}
  const tx = await openTransaction(stores, write ? "readwrite" : "readonly");
  return new Promise((resolve, reject) => {
    let snapshot = null;
    let nextRunAt = null;
    const backups = write ? tx.objectStore("backups") : null;
    const settingsRequest = tx.objectStore("settings").get("settings");
    const latestRequest = automatic ? backups.get("latest") : null;

    function capture() {
      const settings = { ...DEFAULT_SETTINGS, ...settingsRequest.result?.value };
      const intervalMs = resolveBackupIntervalDays(settings) * MS_PER_DAY;
      const latestTime = Date.parse(latestRequest?.result?.createdAt);
      if (automatic && latestTime + intervalMs > now) {
        nextRunAt = latestTime + intervalMs;
        return;
      }
      readSnapshot(tx, settings, now, (result) => {
        snapshot = result;
        nextRunAt = now + intervalMs;
        backups?.put({ id: "latest", ...snapshot });
      });
    }

    (latestRequest || settingsRequest).onsuccess = capture;
    tx.oncomplete = () => resolve({ snapshot, nextRunAt });
    tx.onabort = () => reject(tx.error || new Error("Backup transaction aborted"));
  });
}
