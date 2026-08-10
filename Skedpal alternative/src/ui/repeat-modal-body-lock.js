let repeatModalOwnsBodyLock = false;

export function setRepeatModalBodyLock(locked) {
  if (typeof document === "undefined") {return;}
  const bodyClassList = document?.body?.classList;
  if (!bodyClassList) {return;}
  if (locked) {
    repeatModalOwnsBodyLock = !bodyClassList.contains("modal-open");
    bodyClassList.add("modal-open");
    return;
  }
  if (repeatModalOwnsBodyLock) {
    bodyClassList.remove("modal-open");
  }
  repeatModalOwnsBodyLock = false;
}
