import { isVideoAttachment } from "../../data/task-attachment-files.js";
import { TASK_ATTACHMENT_VIDEO_LABEL } from "../constants.js";

function mountAttachmentVideo(stage, record) {
  if (!stage || !isVideoAttachment(record?.type) || !(record.blob instanceof Blob)) {return null;}
  const url = URL.createObjectURL(record.blob);
  const video = document.createElement("video");
  video.className = "task-image-viewer__video";
  video.controls = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.setAttribute("aria-label", record.name || TASK_ATTACHMENT_VIDEO_LABEL);
  video.setAttribute("data-test-skedpal", "task-image-viewer-video");

  function handleVideoError() {
    video.hidden = true;
  }
  video.addEventListener("error", handleVideoError);
  stage.appendChild(video);
  video.src = url;

  return () => {
    video.removeEventListener("error", handleVideoError);
    video.pause?.();
    video.removeAttribute("src");
    video.load?.();
    video.remove();
    URL.revokeObjectURL(url);
  };
}

export function createAttachmentVideoController() {
  let mountedStage = null;
  let mountedRecord = null;
  let cleanup = null;

  function clear() {
    cleanup?.();
    cleanup = null;
    mountedStage = null;
    mountedRecord = null;
  }

  function sync(stage, record) {
    if (stage === mountedStage && record === mountedRecord) {return;}
    clear();
    cleanup = mountAttachmentVideo(stage, record);
    if (cleanup) {
      mountedStage = stage;
      mountedRecord = record;
    }
  }

  return { clear, sync };
}
