import {
  TASK_IMAGE_VIEWER_WHEEL_EASING,
  TASK_IMAGE_VIEWER_WHEEL_EPSILON,
  TASK_IMAGE_VIEWER_WHEEL_LINE_PIXELS,
  TASK_IMAGE_VIEWER_WHEEL_MAX_SCALE,
  TASK_IMAGE_VIEWER_WHEEL_PAGE_PIXELS,
  TASK_IMAGE_VIEWER_WHEEL_PIXELS_PER_SCALE,
  TWO
} from "../constants.js";

function getWheelDeltaInPixels({ deltaMode, deltaY }) {
  if (deltaMode === 1) {return deltaY * TASK_IMAGE_VIEWER_WHEEL_LINE_PIXELS;}
  if (deltaMode === TWO) {return deltaY * TASK_IMAGE_VIEWER_WHEEL_PAGE_PIXELS;}
  return deltaY;
}

function clampPan(offset, imageSize, stageSize) {
  const limit = Math.max(0, (imageSize - stageSize) / TWO);
  return Math.max(-limit, Math.min(limit, offset));
}

function applyWheelZoom(zoom, scale, motion) {
  if (!zoom.beginZoom(scale)) {return;}
  const ratio = scale / zoom.scale;
  const x = clampPan(zoom.left * ratio, motion.imageWidth * scale, motion.stageWidth);
  const y = clampPan(zoom.top * ratio, motion.imageHeight * scale, motion.stageHeight);
  // Keep LightGallery's toolbar and drag behavior synced with the wheel transform.
  zoom.setZoomStyles({ x, y, scale });
  zoom.left = x;
  zoom.top = y;
  zoom.positionChanged = true;
}

export function setupTaskImageViewerWheelZoom({ stage, zoomInBtn }, instance) {
  const zoom = instance?.plugins?.find((plugin) => typeof plugin.setZoomStyles === "function");
  if (!stage || !zoom) {return null;}
  let frame = null;
  let motion = null;

  function getZoomableImage() {
    if (!zoom.containerRect || zoomInBtn?.disabled) {return null;}
    const image = stage.querySelector(".lg-current .lg-image");
    return image?.naturalWidth ? image : null;
  }

  function isCurrentMotion() {
    return motion && motion.index === instance.index && motion.scale === zoom.scale;
  }

  function animateWheelZoom() {
    frame = null;
    if (!isCurrentMotion() || !getZoomableImage()) {
      motion = null;
      return;
    }

    const current = zoom.scale;
    const distance = motion.target - current;
    const scale = Math.abs(distance) <= TASK_IMAGE_VIEWER_WHEEL_EPSILON
      ? motion.target
      : current + distance * TASK_IMAGE_VIEWER_WHEEL_EASING;

    applyWheelZoom(zoom, scale, motion);
    if (scale === motion.target || zoom.scale === current) {
      motion = null;
      return;
    }

    motion.scale = zoom.scale;
    frame = window.requestAnimationFrame(animateWheelZoom);
  }

  function startWheelMotion(image) {
    const bounds = image.getBoundingClientRect();
    return {
      index: instance.index,
      scale: zoom.scale,
      target: zoom.scale,
      imageWidth: bounds.width / zoom.scale,
      imageHeight: bounds.height / zoom.scale,
      stageWidth: stage.clientWidth,
      stageHeight: stage.clientHeight
    };
  }

  function handleWheelZoom(event) {
    if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {return;}
    const image = getZoomableImage();
    if (!image) {return;}
    event.preventDefault();

    if (!isCurrentMotion()) {motion = startWheelMotion(image);}
    const pixels = getWheelDeltaInPixels(event);
    const magnification = Math.exp(-pixels / TASK_IMAGE_VIEWER_WHEEL_PIXELS_PER_SCALE);
    const maximum = Math.max(zoom.scale, TASK_IMAGE_VIEWER_WHEEL_MAX_SCALE);
    const target = Math.min(maximum, motion.target * magnification);
    motion.target = target <= 1 + TASK_IMAGE_VIEWER_WHEEL_EPSILON ? 1 : target;

    if (frame === null && motion.target !== zoom.scale) {
      frame = window.requestAnimationFrame(animateWheelZoom);
    }
  }

  stage.addEventListener("wheel", handleWheelZoom, { passive: false });
  return () => {
    if (frame !== null) {window.cancelAnimationFrame(frame);}
    stage.removeEventListener("wheel", handleWheelZoom);
  };
}
