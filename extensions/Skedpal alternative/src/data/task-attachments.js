import { BACKUP_SNAPSHOT_STORES } from "../core/constants.js";
import { openTransaction } from "./db.js";

function withAttachmentIds(owner, records) {
  const currentIds = Array.isArray(owner.imageIds) ? owner.imageIds : [];
  return { ...owner, imageIds: [...new Set([...currentIds, ...records.map(({ id }) => id)])] };
}

function updateAttachmentOwner(parent, ownerId, records) {
  if (!parent) {return null;}
  if (parent.id === ownerId) {return withAttachmentIds(parent, records);}
  if (!parent.subtasks?.some((entry) => entry?.id === ownerId)) {return null;}
  const subtasks = parent.subtasks.map((entry) =>
    entry?.id === ownerId ? withAttachmentIds(entry, records) : entry
  );
  return { ...parent, subtasks };
}

export async function saveAttachmentsForOwner(store, parentId, ownerId, records) {
  const attachmentsStore = BACKUP_SNAPSHOT_STORES.taskImages;
  const tx = await openTransaction([store, attachmentsStore], "readwrite");
  const owners = tx.objectStore(store);
  const attachments = tx.objectStore(attachmentsStore);
  return new Promise((resolve, reject) => {
    let updatedParent = null;
    let writeError = null;
    const request = owners.get(parentId);
    request.onsuccess = () => {
      try {
        updatedParent = updateAttachmentOwner(request.result, ownerId, records);
        if (!updatedParent) {return;}
        records.forEach((record) => attachments.add(record));
        owners.put(updatedParent);
      } catch (error) {
        writeError = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(updatedParent);
    tx.onabort = () => reject(writeError || tx.error || new Error("Attachment save aborted."));
  });
}
