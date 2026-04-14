import {
  THREE,
  minusIconSvg,
  plusIconSvg,
  TASK_IMAGE_FULL_PAGE_LABEL,
  TASK_IMAGE_DOWNLOAD_LABEL,
  TASK_IMAGE_DELETE_ALL_LABEL,
  TASK_IMAGE_DELETE_LABEL,
  TASK_IMAGE_ZOOM_IN_LABEL,
  TASK_IMAGE_ZOOM_OUT_LABEL,
  caretLeftIconSvg,
  caretRightIconSvg,
  closeIconSvg,
  downloadIconSvg,
  fullPageEnterIconSvg,
  removeAllIconSvg,
  removeIconSvg
} from "../constants.js";

function createViewerIconButton({ testId, label, iconSvg, className = "" }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `task-image-viewer__icon-btn ${className}`.trim();
  button.setAttribute("data-test-skedpal", testId);
  button.setAttribute("aria-label", label);
  button.title = label;

  const icon = document.createElement("span");
  icon.className = "task-image-viewer__icon";
  icon.innerHTML = iconSvg || "";
  icon.setAttribute("data-test-skedpal", `${testId}-icon`);

  const srLabel = document.createElement("span");
  srLabel.className = "sr-only";
  srLabel.textContent = label;
  srLabel.setAttribute("data-test-skedpal", `${testId}-label`);

  button.appendChild(icon);
  button.appendChild(srLabel);

  return { button, icon, srLabel };
}

function buildTaskImageViewerHeaderTitleRefs() {
  const titleWrap = document.createElement("div");
  titleWrap.className = "task-image-viewer__title-wrap";
  titleWrap.setAttribute("data-test-skedpal", "task-image-viewer-title-wrap");

  const title = document.createElement("div");
  title.className = "task-image-viewer__title";
  title.setAttribute("data-test-skedpal", "task-image-viewer-title");

  const subtitle = document.createElement("div");
  subtitle.className = "task-image-viewer__subtitle";
  subtitle.setAttribute("data-test-skedpal", "task-image-viewer-subtitle");

  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  return { titleWrap, title, subtitle };
}

function buildTaskImageViewerHeaderActionRefs() {
  const actionWrap = document.createElement("div");
  actionWrap.className = "task-image-viewer__actions";
  actionWrap.setAttribute("data-test-skedpal", "task-image-viewer-actions");

  const actionButtons = [
    createViewerIconButton({
      testId: "task-image-viewer-zoom-in",
      label: TASK_IMAGE_ZOOM_IN_LABEL,
      iconSvg: plusIconSvg
    }),
    createViewerIconButton({
      testId: "task-image-viewer-zoom-out",
      label: TASK_IMAGE_ZOOM_OUT_LABEL,
      iconSvg: minusIconSvg
    }),
    createViewerIconButton({
      testId: "task-image-viewer-full-page",
      label: TASK_IMAGE_FULL_PAGE_LABEL,
      iconSvg: fullPageEnterIconSvg
    }),
    createViewerIconButton({
      testId: "task-image-viewer-download",
      label: TASK_IMAGE_DOWNLOAD_LABEL,
      iconSvg: downloadIconSvg
    }),
    createViewerIconButton({
      testId: "task-image-viewer-delete",
      label: TASK_IMAGE_DELETE_LABEL,
      iconSvg: removeIconSvg,
      className: "task-image-viewer__icon-btn--danger"
    }),
    createViewerIconButton({
      testId: "task-image-viewer-delete-all",
      label: TASK_IMAGE_DELETE_ALL_LABEL,
      iconSvg: removeAllIconSvg,
      className: "task-image-viewer__icon-btn--danger"
    }),
    createViewerIconButton({
      testId: "task-image-viewer-close",
      label: "Close attachment viewer",
      iconSvg: closeIconSvg
    })
  ];

  const actionSeparator = document.createElement("span");
  actionSeparator.className = "task-image-viewer__action-separator";
  actionSeparator.setAttribute("aria-hidden", "true");
  actionSeparator.setAttribute("data-test-skedpal", "task-image-viewer-action-separator");

  actionButtons.slice(0, THREE).forEach(({ button }) => actionWrap.appendChild(button));
  actionWrap.appendChild(actionSeparator);
  actionButtons.slice(THREE).forEach(({ button }) => actionWrap.appendChild(button));
  return { actionWrap, actionButtons, actionSeparator };
}

function buildTaskImageViewerHeader() {
  const header = document.createElement("div");
  header.className = "task-image-viewer__header";
  header.setAttribute("data-test-skedpal", "task-image-viewer-header");

  const titleRefs = buildTaskImageViewerHeaderTitleRefs();
  const actionRefs = buildTaskImageViewerHeaderActionRefs();

  header.appendChild(titleRefs.titleWrap);
  header.appendChild(actionRefs.actionWrap);

  return {
    header,
    title: titleRefs.title,
    subtitle: titleRefs.subtitle,
    zoomInBtn: actionRefs.actionButtons[0].button,
    zoomInIcon: actionRefs.actionButtons[0].icon,
    zoomInLabel: actionRefs.actionButtons[0].srLabel,
    zoomOutBtn: actionRefs.actionButtons[1].button,
    zoomOutIcon: actionRefs.actionButtons[1].icon,
    zoomOutLabel: actionRefs.actionButtons[1].srLabel,
    fullPageBtn: actionRefs.actionButtons[2].button,
    fullPageIcon: actionRefs.actionButtons[2].icon,
    fullPageLabel: actionRefs.actionButtons[2].srLabel,
    downloadBtn: actionRefs.actionButtons[3].button,
    downloadLabel: actionRefs.actionButtons[3].srLabel,
    deleteBtn: actionRefs.actionButtons[4].button,
    deleteLabel: actionRefs.actionButtons[4].srLabel,
    deleteAllBtn: actionRefs.actionButtons[5].button,
    deleteAllLabel: actionRefs.actionButtons[5].srLabel,
    closeBtn: actionRefs.actionButtons[6].button,
    actionSeparator: actionRefs.actionSeparator
  };
}

function buildTaskImageViewerStage() {
  const stage = document.createElement("div");
  stage.className = "task-image-viewer__stage";
  stage.setAttribute("data-test-skedpal", "task-image-viewer-stage");

  const { button: prevBtn } = createViewerIconButton({
    testId: "task-image-viewer-prev",
    label: "Previous attachment",
    iconSvg: caretLeftIconSvg,
    className: "task-image-viewer__nav-btn task-image-viewer__nav-btn--prev"
  });
  const { button: nextBtn } = createViewerIconButton({
    testId: "task-image-viewer-next",
    label: "Next attachment",
    iconSvg: caretRightIconSvg,
    className: "task-image-viewer__nav-btn task-image-viewer__nav-btn--next"
  });

  const canvas = document.createElement("div");
  canvas.className = "task-image-viewer__canvas";
  canvas.setAttribute("data-test-skedpal", "task-image-viewer-canvas");

  const imageWrap = document.createElement("div");
  imageWrap.className = "task-image-viewer__image-wrap";
  imageWrap.setAttribute("data-test-skedpal", "task-image-viewer-image-wrap");

  const image = document.createElement("img");
  image.className = "task-image-viewer__image";
  image.setAttribute("data-test-skedpal", "task-image-viewer-image");

  imageWrap.appendChild(image);
  canvas.appendChild(imageWrap);
  stage.appendChild(prevBtn);
  stage.appendChild(canvas);
  stage.appendChild(nextBtn);

  return { stage, prevBtn, nextBtn, imageWrap, image };
}

function buildTaskImageViewerFilmstrip() {
  const filmstrip = document.createElement("div");
  filmstrip.className = "task-image-viewer__filmstrip";
  filmstrip.setAttribute("data-test-skedpal", "task-image-viewer-filmstrip");

  const thumbs = document.createElement("div");
  thumbs.className = "task-image-viewer__thumbs";
  thumbs.setAttribute("data-test-skedpal", "task-image-viewer-thumbs");

  filmstrip.appendChild(thumbs);
  return { filmstrip, thumbs };
}

export function buildTaskImageViewerDom() {
  const overlay = document.createElement("div");
  overlay.className = "task-image-viewer fixed inset-0 z-50 hidden items-center justify-center";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-test-skedpal", "task-image-viewer");

  const panel = document.createElement("div");
  panel.className = "task-image-viewer__panel";
  panel.setAttribute("data-test-skedpal", "task-image-viewer-panel");

  const headerRefs = buildTaskImageViewerHeader();
  const stageRefs = buildTaskImageViewerStage();
  const filmstripRefs = buildTaskImageViewerFilmstrip();

  panel.appendChild(headerRefs.header);
  panel.appendChild(stageRefs.stage);
  panel.appendChild(filmstripRefs.filmstrip);
  overlay.appendChild(panel);
  document.body?.appendChild(overlay);

  return {
    overlay,
    panel,
    title: headerRefs.title,
    subtitle: headerRefs.subtitle,
    zoomOutBtn: headerRefs.zoomOutBtn,
    zoomOutIcon: headerRefs.zoomOutIcon,
    zoomOutLabel: headerRefs.zoomOutLabel,
    zoomInBtn: headerRefs.zoomInBtn,
    zoomInIcon: headerRefs.zoomInIcon,
    zoomInLabel: headerRefs.zoomInLabel,
    fullPageBtn: headerRefs.fullPageBtn,
    fullPageIcon: headerRefs.fullPageIcon,
    fullPageLabel: headerRefs.fullPageLabel,
    downloadBtn: headerRefs.downloadBtn,
    downloadLabel: headerRefs.downloadLabel,
    deleteBtn: headerRefs.deleteBtn,
    deleteLabel: headerRefs.deleteLabel,
    deleteAllBtn: headerRefs.deleteAllBtn,
    deleteAllLabel: headerRefs.deleteAllLabel,
    actionSeparator: headerRefs.actionSeparator,
    closeBtn: headerRefs.closeBtn,
    prevBtn: stageRefs.prevBtn,
    nextBtn: stageRefs.nextBtn,
    imageWrap: stageRefs.imageWrap,
    image: stageRefs.image,
    filmstrip: filmstripRefs.filmstrip,
    thumbs: filmstripRefs.thumbs
  };
}
